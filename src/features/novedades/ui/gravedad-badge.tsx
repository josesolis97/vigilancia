import { StatusBadge } from "@/shared/ui/status-badge";

import { ETIQUETA_GRAVEDAD, type Gravedad } from "../domain/tipo-novedad";

const TONO: Record<Gravedad, "info" | "neutro" | "alerta" | "peligro"> = {
  info: "info",
  media: "neutro",
  alta: "alerta",
  critica: "peligro",
};

/** Gravedad con color + punto + texto (nunca solo color). */
export function GravedadBadge({ gravedad }: { gravedad: Gravedad }) {
  return (
    <StatusBadge tono={TONO[gravedad]}>
      {ETIQUETA_GRAVEDAD[gravedad]}
    </StatusBadge>
  );
}
