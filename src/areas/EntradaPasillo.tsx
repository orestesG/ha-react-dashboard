import { DoorOpen } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { SwitchTile } from "../components/controls/SwitchTile";

export function EntradaPasillo() {
  return (
    <AreaCard collapseId="pasillo" name="Entrada & Pasillo" icon={DoorOpen} iconColor="accent-yellow">
      <SwitchTile entityId="switch.entrada_luz" name="Luz Entrada" />
      <SwitchTile entityId="switch.pasillo_luz" name="Luz Pasillo" />
    </AreaCard>
  );
}
