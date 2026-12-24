import { WashingMachine } from "lucide-react";
import { AreaCard } from "../components/widgets/AreaCard";
import { WasherCard } from "../components/controls/WasherCard";

export function Lavadero() {
  return (
    <AreaCard collapseId="lavadero" name="Lavadero" icon={WashingMachine} iconColor="accent-blue">
      <WasherCard entityId="sensor.lavadero_lavarropas_estado" name="Lavarropas" />
    </AreaCard>
  );
}
