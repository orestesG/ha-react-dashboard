import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useEntity } from "../../hooks/useEntity";
import { useHAStore } from "../../store/ha-store";
import { callService } from "../../lib/ha-client";
import { AppIcon } from "../ui/AppIcon";
import { FavoriteStar } from "../ui/FavoriteStar";
import {
  ArrowLeft, Cable, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Gamepad2, House, Minus, Move, Pause, Pointer, Play, Plus, Power,
  SkipBack, SkipForward, Tv, VolumeX, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface MediaPlayerCardProps {
  entityId: string;
  name: string;
}

// Los televisores Samsung nuevos no informan sus apps: se abren por su id de Tizen
const APPS = [
  { id: "3201907018807", name: "Netflix", icon: "netflix" },
  { id: "111299001912", name: "YouTube", icon: "youtube" },
  { id: "3201910019365", name: "Prime", icon: "primevideo" },
  { id: "3201901017640", name: "Disney+", icon: "disneyplus" },
  { id: "3202301029760", name: "HBO", icon: "hbo" },
  { id: "3201606009684", name: "Spotify", icon: "spotify" },
];

/** MediaPlayerEntityFeature.TURN_ON */
const TURN_ON = 128;

interface RemoteKey {
  key: string;
  label: string;
  icon?: LucideIcon;
}

// Tres filas de cinco: navegación a la izquierda, pad en el centro y volumen a la derecha
const REMOTE_ROWS: (RemoteKey | null)[][] = [
  [{ key: "KEY_HOME", label: "Inicio", icon: House }, null, { key: "KEY_UP", label: "Arriba", icon: ChevronUp }, null, { key: "KEY_VOLUP", label: "Subir volumen", icon: Plus }],
  [{ key: "KEY_RETURN", label: "Volver", icon: ArrowLeft }, { key: "KEY_LEFT", label: "Izquierda", icon: ChevronLeft }, { key: "KEY_ENTER", label: "OK" }, { key: "KEY_RIGHT", label: "Derecha", icon: ChevronRight }, { key: "KEY_VOLDOWN", label: "Bajar volumen", icon: Minus }],
  [null, null, { key: "KEY_DOWN", label: "Abajo", icon: ChevronDown }, null, { key: "KEY_MUTE", label: "Silenciar", icon: VolumeX }],
];

// Con el panel táctil las flechas sobran: queda una sola fila
const TOUCH_ROW = ["KEY_HOME", "KEY_RETURN", "KEY_VOLDOWN", "KEY_MUTE", "KEY_VOLUP"].map((key) => REMOTE_ROWS.flat().find((k) => k?.key === key) ?? null);

/** Píxeles que hay que deslizar para mover el foco un lugar */
const SWIPE_STEP = 56;

/** Panel táctil: deslizar mueve el foco, tocar es OK. HA solo manda teclas, no puede mover un cursor libre */
function TouchPad({ onKey }: { onKey: (key: string) => void }) {
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !e.isPrimary) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_STEP) return;
    onKey(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "KEY_RIGHT" : "KEY_LEFT") : (dy > 0 ? "KEY_DOWN" : "KEY_UP"));
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !e.isPrimary) return;
    drag.current = null;
    // Un deslizamiento corto no es un toque: no manda nada
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) onKey("KEY_ENTER");
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; }}
      className="h-52 rounded-2xl bg-bg-tertiary border border-border-main active:border-accent-blue flex flex-col items-center justify-center gap-2 text-text-secondary touch-none select-none cursor-pointer transition-colors"
    >
      <Pointer size={22} />
      <p className="text-xs">Deslizá para moverte, tocá para OK</p>
    </div>
  );
}

const remoteBtn = "h-12 rounded-xl bg-bg-tertiary text-text-primary text-sm font-medium flex items-center justify-center transition-all active:scale-95";

/** Control remoto y apps de un televisor Samsung (integración samsungtv) */
function RemotePad({ entityId, remoteId, sources, arrows }: { entityId: string; remoteId: string; sources: string[]; arrows: boolean }) {
  const connection = useHAStore((s) => s.connection);
  const call = (domain: string, service: string, data: Record<string, unknown>, target: string) => {
    if (connection) void callService(connection, domain, service, data, { entity_id: target }).catch(() => { /* ya quedó en el log de HA */ });
  };
  const sendKey = (command: string) => call("remote", "send_command", { command }, remoteId);
  return (
    <div className="space-y-3">
      {!arrows && <TouchPad onKey={sendKey} />}
      <div className="grid grid-cols-5 gap-2">
        {(arrows ? REMOTE_ROWS.flat() : TOUCH_ROW).map((k, i) => k === null ? <span key={i} /> : (
          <button key={k.key} type="button" aria-label={k.label} onClick={() => sendKey(k.key)} className={remoteBtn}>
            {k.icon ? <k.icon size={18} /> : k.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {APPS.map((app) => (
          <button key={app.id} type="button" onClick={() => call("media_player", "play_media", { media_content_type: "app", media_content_id: app.id }, entityId)} className={`${remoteBtn} min-w-0 px-2 gap-1.5`}>
            <AppIcon app={app.icon} />
            <span className="truncate">{app.name}</span>
          </button>
        ))}
        {sources.map((source) => (
          <button key={source} type="button" onClick={() => call("media_player", "select_source", { source }, entityId)} className={`${remoteBtn} min-w-0 px-2 gap-1.5`}>
            {source === "TV" ? <Tv size={18} className="shrink-0" /> : <Cable size={18} className="shrink-0" />}
            <span className="truncate">{source}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function MediaPlayerCard({ entityId, name }: MediaPlayerCardProps) {
  const { entity, loading } = useEntity(entityId);
  const remoteId = entityId.replace("media_player.", "remote.");
  const hasRemote = useEntity(remoteId).entity !== undefined;
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [arrows, setArrows] = useState(false);
  const [waking, setWaking] = useState(false);
  const connection = useHAStore((s) => s.connection);

  const state = entity?.state;
  const mediaTitle = entity?.attributes?.media_title as string | undefined;
  const mediaArtist = entity?.attributes?.media_artist as string | undefined;
  const isPlaying = state === "playing";
  const isOff = state === "off" || state === "unavailable";

  const togglePower = async () => {
    if (!connection) return;
    // samsungtv no sabe encender: se usa la tecla del control. Como esa tecla alterna y HA
    // demora en ver el cambio, el botón queda bloqueado para que otro toque no lo apague
    if (isOff && hasRemote && !(Number(entity?.attributes?.supported_features) & TURN_ON)) {
      setWaking(true);
      setTimeout(() => setWaking(false), 30_000);
      await callService(connection, "remote", "send_command", { command: "KEY_POWER" }, { entity_id: remoteId }).catch(() => setWaking(false));
      return;
    }
    await callService(
      connection,
      "media_player",
      isOff ? "turn_on" : "turn_off",
      undefined,
      { entity_id: entityId }
    );
  };

  const togglePlay = async () => {
    if (!connection) return;
    await callService(connection, "media_player", "media_play_pause", undefined, { entity_id: entityId });
  };

  const nextTrack = async () => {
    if (!connection) return;
    await callService(connection, "media_player", "media_next_track", undefined, { entity_id: entityId });
  };

  const prevTrack = async () => {
    if (!connection) return;
    await callService(connection, "media_player", "media_previous_track", undefined, { entity_id: entityId });
  };

  if (loading) {
    return (
      <div className="rounded-2xl p-4 bg-bg-tertiary animate-pulse space-y-3">
        <div className="h-5 w-24 rounded-lg bg-bg-secondary" />
        <div className="h-4 w-40 rounded-lg bg-bg-secondary" />
      </div>
    );
  }

  return (
    <div className="bg-bg-tertiary rounded-2xl p-4 space-y-3">
      {/* Header — same structure as ClimateCard */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Tv size={18} className={isOff ? "text-text-secondary" : "text-accent-blue"} />
          <div className="min-w-0">
            <p className="text-sm font-medium text-text-primary truncate">{name}</p>
            {!isOff && mediaTitle && (
              <p className="text-xs text-text-secondary truncate">
                {mediaTitle}{mediaArtist ? ` · ${mediaArtist}` : ""}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`text-xs font-medium px-2 py-1 rounded-full ${
            isOff
              ? "bg-bg-secondary text-text-secondary"
              : isPlaying
              ? "bg-accent-green/20 text-accent-green"
              : "bg-accent-yellow/20 text-accent-yellow"
          }`}>
            {isOff ? (waking ? "Encendiendo…" : "Off") : isPlaying ? "Playing" : state === "on" ? "On" : "Paused"}
          </span>
          <FavoriteStar entityId={entityId} />
          <button
            onClick={togglePower}
            disabled={isOff && waking}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all active:scale-95 disabled:animate-pulse ${
              isOff
                ? "bg-accent-green/20 text-accent-green hover:bg-accent-green/30"
                : "bg-accent-red/20 text-accent-red hover:bg-accent-red/30"
            }`}
          >
            <Power size={16} />
          </button>
        </div>
      </div>

      {/* Media controls — only when active */}
      {!isOff && (
        <div className="flex items-center justify-center gap-2">
          <button
            onClick={prevTrack}
            className="w-11 h-11 rounded-xl bg-bg-secondary text-text-secondary hover:text-text-primary flex items-center justify-center transition-all active:scale-95"
          >
            <SkipBack size={18} />
          </button>

          <button
            onClick={togglePlay}
            className="w-11 h-11 rounded-xl bg-bg-secondary text-text-primary flex items-center justify-center transition-all active:scale-95 hover:bg-bg-secondary/80"
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} />}
          </button>

          <button
            onClick={nextTrack}
            className="w-11 h-11 rounded-xl bg-bg-secondary text-text-secondary hover:text-text-primary flex items-center justify-center transition-all active:scale-95"
          >
            <SkipForward size={18} />
          </button>

          {hasRemote && (
            <button
              onClick={() => setRemoteOpen(true)}
              aria-label="Control remoto y apps"
              aria-haspopup="dialog"
              className="w-11 h-11 rounded-xl bg-bg-secondary text-text-secondary hover:text-text-primary flex items-center justify-center transition-all active:scale-95"
            >
              <Gamepad2 size={18} />
            </button>
          )}
        </div>
      )}

      {remoteOpen && createPortal(
        // stopPropagation: el evento de React sube del portal a la ventana que contiene la card
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); setRemoteOpen(false); }}>
          <div className="max-w-sm w-full max-h-full overflow-y-auto bg-bg-secondary border border-border-main rounded-2xl p-5 space-y-4" role="dialog" aria-modal="true" aria-label={`Control remoto: ${name}`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 -my-2 -mr-2">
              <h2 className="text-base font-semibold text-text-primary truncate flex-1">{name}</h2>
              <button onClick={() => setArrows(!arrows)} className="h-11 shrink-0 px-3 flex items-center gap-2 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-bg-tertiary transition-colors">
                {arrows ? <Pointer size={16} /> : <Move size={16} />} {arrows ? "Panel táctil" : "Flechas"}
              </button>
              <button onClick={() => setRemoteOpen(false)} aria-label="Cerrar control remoto" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-text-secondary hover:text-text-primary hover:bg-bg-tertiary transition-colors">
                <X size={18} />
              </button>
            </div>
            <RemotePad entityId={entityId} remoteId={remoteId} arrows={arrows} sources={(entity?.attributes?.source_list as string[] | undefined) ?? []} />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
