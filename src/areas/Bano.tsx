import { ShowerHead } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { SwitchTile } from "../components/controls/SwitchTile";

export function Bano() {
  return (
    <AreaCard collapseId="bano" name="Baño" icon={ShowerHead} iconColor="accent-blue">
      <SwitchTile entityId="switch.bano_calefon" name="Calefón" />
    </AreaCard>
  );
}
