import { Armchair } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { SwitchTile } from "../components/controls/SwitchTile";
import { LightTile } from "../components/controls/LightTile";
import { CoverTile } from "../components/controls/CoverTile";
import { ClimateCard } from "../components/controls/ClimateCard";
import { useEntity } from "../hooks/useEntity";
import { Activity } from "lucide-react";

function MotionSensor({ entityId }: { entityId: string }) {
  const { entity } = useEntity(entityId);
  const isActive = entity?.state === "on";
  return (
    <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${isActive ? "bg-accent-green/20 text-accent-green" : "bg-bg-tertiary text-text-secondary"}`}>
      <Activity size={16} />
      <span>Movimiento</span>
      <span className="ml-auto">{isActive ? "Detectado" : "—"}</span>
    </div>
  );
}

export function Oficina() {
  return (
    <AreaCard
      collapseId="oficina"
      name="Oficina"
      icon={Armchair}
      iconColor="accent-purple"
      tempEntityId="sensor.cuarto_secundario_broadlink_temperatura"
      humidityEntityId="sensor.cuarto_secundario_broadlink_humedad"
    >
      <SwitchTile entityId="switch.cuarto_secundario_luz" name="Luz" />
      <LightTile entityId="light.cuarto_secundario_led_monitor_luz" name="LED Monitor" />
      <LightTile entityId="light.cuarto_secundario_led_cielo" name="Luces LED" />
      <CoverTile entityId="cover.cuarto_secundario_persiana" name="Persiana" />
      <ClimateCard entityId="climate.cuarto_secundario_aire" name="Aire" displayScriptId="script.luz_display_aire_chico" displayOffEntityId="input_boolean.cuarto_secundario_aire_display_apagado" />
      <SwitchTile entityId="switch.bano_calo_ventilador" name="Suko" />
      <MotionSensor entityId="binary_sensor.cuarto_secundario_movimiento_ocupacion" />
    </AreaCard>
  );
}
