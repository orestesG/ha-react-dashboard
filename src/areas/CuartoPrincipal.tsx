import { Bed } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { SwitchTile } from "../components/controls/SwitchTile";
import { LightTile } from "../components/controls/LightTile";
import { CoverTile } from "../components/controls/CoverTile";
import { ClimateCard } from "../components/controls/ClimateCard";

export function CuartoPrincipal() {
  return (
    <AreaCard
      collapseId="cuarto"
      name="Cuarto Principal"
      icon={Bed}
      iconColor="accent-blue"
      tempEntityId="sensor.cuarto_principal_broadlink_temperatura"
      humidityEntityId="sensor.cuarto_principal_broadlink_humedad"
    >
      <SwitchTile entityId="switch.cuarto_principal_luz" name="Luz" />
      <LightTile entityId="light.cuarto_principal_led_cielo" name="LED Cielo" />
      <CoverTile entityId="cover.cuarto_principal_persiana" name="Persiana" />
      <ClimateCard entityId="climate.aire_cuarto_principal_2" name="Aire" displayScriptId="script.luz_display_aire_principal" displayOffEntityId="input_boolean.aire_cuarto_principal_display_apagado" />
    </AreaCard>
  );
}
