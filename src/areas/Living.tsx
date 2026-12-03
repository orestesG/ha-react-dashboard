import { Sofa } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { SwitchTile } from "../components/controls/SwitchTile";
import { LightTile } from "../components/controls/LightTile";
import { CoverTile } from "../components/controls/CoverTile";
import { MediaPlayerCard } from "../components/controls/MediaPlayerCard";
import { ClimateCard } from "../components/controls/ClimateCard";

export function Living() {
  return (
    <AreaCard
      collapseId="living"
      name="Living"
      icon={Sofa}
      iconColor="accent-green"
      tempEntityId="sensor.living_ambiente_temperatura"
      humidityEntityId="sensor.living_ambiente_humedad"
    >
      <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(120px,1fr))]">
        <SwitchTile entityId="switch.living_luz_principal" name="Luz Principal" />
        <SwitchTile entityId="switch.living_luz_cenefa" name="Cenefa" />
      </div>
      <LightTile entityId="light.living_led_espejo" name="Espejo LED" />
      <CoverTile entityId="cover.living_persiana" name="Persiana" />
      <CoverTile entityId="cover.curtain_3_c564" name="Cortina" />
      <MediaPlayerCard entityId="media_player.cuarto_principal_proyector" name="TV" />
      <ClimateCard entityId="climate.living_deshumidificador" name="El Seco" />
    </AreaCard>
  );
}
