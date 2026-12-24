import { useState } from "react";
import { AlertTriangle, Lock, Pause, Play, Square, WashingMachine, Waves } from "lucide-react";
import { useEntity } from "../../hooks/useEntity";
import { useHAStore } from "../../store/ha-store";
import { callService } from "../../lib/ha-client";
import { MetricChip } from "../ui/MetricChip";

interface WasherCardProps {
  /** sensor.<slug>_estado de LocalThings; el resto de las entidades comparte el slug */
  entityId: string;
  name: string;
}

// LocalThings expone el programa como código; estos son los nombres de la tabla 02 de Samsung
const PROGRAMS: Record<string, string> = {
  "1b": "Algodón", "35": "Algodón Eco", "1e": "Rápido 15'", "1f": "Frío intenso", "34": "Mezcla",
  "33": "Toallas", "24": "Ropa de cama", "32": "Camisas", "25": "Sintéticos", "26": "Delicados",
  "20": "Higiene", "22": "Lana", "23": "Impermeable", "2f": "Ropa deportiva", "21": "Color",
  "2d": "Silencioso", "30": "Día nublado", "27": "Enjuague + centrifugado", "28": "Solo centrifugado",
  "36": "Lavado + secado", "37": "Lavado con aire", "38": "Secado de algodón", "39": "Secado de sintéticos",
  "3a": "Limpieza de tambor",
};

const PHASES: Record<string, string> = {
  delaywash: "Inicio demorado", weightsensing: "Pesando la ropa", laundrysensing: "Pesando la ropa",
  predrain: "Desagotando", prewash: "Prelavado", wash: "Lavando", rinse: "Enjuagando", spin: "Centrifugando",
  drying: "Secando", aidrying: "Secando", airwashing: "Lavado con aire", cooling: "Enfriando",
  steaming: "Vapor", sanitizing: "Desinfectando", finish: "Terminado",
};

const TEMPERATURES: Record<string, string> = { cold: "Fría" };
const SPINS: Record<string, string> = { rinse_hold: "Sin desagote", no_spin: "Sin centrifugar" };

const known = (state: string | undefined) => (state === undefined || state === "unknown" || state === "unavailable" ? undefined : state);

interface OptionSelectProps {
  entityId: string;
  label: string;
  format: (option: string) => string;
  disabled: boolean;
  onChange: (entityId: string, option: string) => void;
  className?: string;
}

function OptionSelect({ entityId, label, format, disabled, onChange, className = "" }: OptionSelectProps) {
  const { state, attributes } = useEntity(entityId);
  const value = known(state);
  const options = (attributes?.options as string[] | undefined) ?? [];
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="block text-xs text-text-secondary mb-1">{label}</span>
      <select
        value={value ?? ""}
        disabled={disabled || value === undefined}
        onChange={(e) => onChange(entityId, e.target.value)}
        className="w-full h-11 px-3 rounded-xl bg-bg-secondary text-text-primary text-sm border border-transparent focus-visible:outline-none focus-visible:border-accent-blue disabled:opacity-40"
      >
        {value === undefined && <option value="">—</option>}
        {options.map((o) => <option key={o} value={o}>{format(o)}</option>)}
      </select>
    </label>
  );
}

export function WasherCard({ entityId, name }: WasherCardProps) {
  const slug = entityId.replace(/^sensor\./, "").replace(/_estado$/, "");
  const { state, loading } = useEntity(entityId);
  const power = useEntity(`binary_sensor.${slug}_encendido`).state;
  const smartControl = useEntity(`binary_sensor.${slug}_smart_control`).state;
  const childLock = useEntity(`binary_sensor.${slug}_bloqueo_infantil`).isOn;
  const phase = known(useEntity(`sensor.${slug}_fase`).state);
  const percent = Number(known(useEntity(`sensor.${slug}_avance`).state) ?? 0);
  const minutesLeft = known(useEntity(`sensor.${slug}_tiempo_restante`).state);
  const finish = known(useEntity(`sensor.${slug}_fin_estimado`).state);
  const drumCycles = known(useEntity(`sensor.${slug}_limpieza_tambor_ciclos`).state);
  const connection = useHAStore((s) => s.connection);

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const offline = known(state) === undefined;
  const isRunning = state === "active";
  const isPaused = state === "pause";
  const inCycle = isRunning || isPaused;
  // Sin Smart Control el lavarropas ignora las órdenes (y LocalThings las rechaza)
  const canControl = !offline && smartControl === "on" && !busy && connection !== null;

  const run = async (domain: string, service: string, target: string, data?: Record<string, unknown>) => {
    if (!connection) return;
    setBusy(true);
    setFailed(false);
    try {
      await callService(connection, domain, service, data, { entity_id: target });
    } catch {
      setFailed(true);   // callService ya lo dejó en el log de HA
    } finally {
      setBusy(false);
    }
  };
  const press = (button: string) => void run("button", "press", `button.${slug}_${button}`);
  const select = (target: string, option: string) => void run("select", "select_option", target, { option });

  if (loading) {
    return (
      <div className="rounded-2xl p-5 bg-bg-tertiary animate-pulse space-y-3">
        <div className="h-5 w-24 rounded-lg bg-bg-secondary" />
        <div className="h-10 w-20 rounded-xl bg-bg-secondary" />
      </div>
    );
  }

  const status = offline ? "Sin conexión"
    : isPaused ? "Pausado"
    : isRunning ? PHASES[phase ?? ""] ?? "En marcha"
    : power === "off" ? "Apagado" : "Listo";
  const finishTime = finish && new Date(finish).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

  const actionBtn = "min-w-0 flex items-center justify-center gap-2 px-3 h-11 rounded-xl text-sm font-medium transition enabled:active:scale-95 disabled:opacity-40";
  const primaryBtn = "bg-accent-blue text-white";
  const secondaryBtn = "bg-bg-secondary text-text-secondary enabled:hover:text-text-primary";

  return (
    <div className="bg-bg-tertiary rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <WashingMachine size={18} className={`shrink-0 ${inCycle ? "text-accent-blue" : "text-text-secondary"}`} />
          <span className="text-sm font-medium text-text-primary truncate">{name}</span>
        </div>
        <span className={`shrink-0 text-xs font-medium px-2 py-1 rounded-full ${inCycle ? "bg-accent-blue/20 text-accent-blue" : "bg-bg-secondary text-text-secondary"}`}>
          {status}
        </span>
      </div>

      {inCycle ? (
        <div className="space-y-2">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-3xl font-semibold text-text-primary">{minutesLeft ?? "—"}<span className="text-base font-medium text-text-secondary"> min</span></p>
              <p className="text-xs text-text-secondary">Restante</p>
            </div>
            {finishTime && (
              <div className="text-right">
                <p className="text-xl font-medium text-text-primary">{finishTime}</p>
                <p className="text-xs text-text-secondary">Termina</p>
              </div>
            )}
          </div>
          <div className="h-1.5 rounded-full bg-bg-secondary overflow-hidden" role="progressbar" aria-label="Avance del lavado" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-accent-blue transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <OptionSelect className="col-span-2" entityId={`select.${slug}_programa`} label="Programa" format={(o) => PROGRAMS[o] ?? o} disabled={!canControl} onChange={select} />
          <OptionSelect entityId={`select.${slug}_temperatura`} label="Temperatura" format={(o) => TEMPERATURES[o] ?? `${o}°`} disabled={!canControl} onChange={select} />
          <OptionSelect entityId={`select.${slug}_centrifugado`} label="Centrifugado" format={(o) => SPINS[o] ?? `${o} rpm`} disabled={!canControl} onChange={select} />
        </div>
      )}

      <div className="flex gap-2">
        {isRunning ? (
          <button type="button" onClick={() => press("pausar")} disabled={!canControl} className={`flex-1 ${actionBtn} ${secondaryBtn}`}>
            <Pause size={16} className="shrink-0" /> Pausar
          </button>
        ) : (
          <button type="button" onClick={() => press("iniciar")} disabled={!canControl} className={`flex-1 ${actionBtn} ${primaryBtn}`}>
            <Play size={16} className="shrink-0" /> {isPaused ? "Reanudar" : "Iniciar"}
          </button>
        )}
        {inCycle && (
          <button type="button" onClick={() => press("detener")} disabled={!canControl} className={`flex-1 ${actionBtn} ${secondaryBtn}`}>
            <Square size={16} className="shrink-0" /> Detener
          </button>
        )}
      </div>

      {(childLock || drumCycles !== undefined) && !offline && (
        <div className="flex flex-wrap gap-2">
          {childLock && <MetricChip icon={<Lock size={12} />} value="Bloqueo infantil" color="yellow" />}
          {drumCycles !== undefined && <MetricChip icon={<Waves size={12} />} value="Tambor" unit={`limpiar en ${drumCycles}`} color={Number(drumCycles) <= 3 ? "orange" : "blue"} />}
        </div>
      )}

      {failed ? (
        <p className="flex items-center gap-2 text-xs text-accent-red">
          <AlertTriangle size={14} className="shrink-0" /> El lavarropas no aceptó la orden
        </p>
      ) : !offline && smartControl !== "on" && (
        <p className="text-xs text-text-secondary">Activá Smart Control en el lavarropas para manejarlo desde acá.</p>
      )}
    </div>
  );
}
