import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

type Props = {
  icono: LucideIcon;
  titulo: string;
  descripcion?: string;
  accion?: ReactNode;
  className?: string;
};

export function EmptyState({
  icono: Icono,
  titulo,
  descripcion,
  accion,
  className,
}: Props) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 px-6 py-12 text-center",
        className,
      )}
    >
      <span className="bg-muted text-muted-foreground grid size-11 place-items-center rounded-full">
        <Icono className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="font-medium">{titulo}</p>
        {descripcion && (
          <p className="text-muted-foreground max-w-sm text-sm">
            {descripcion}
          </p>
        )}
      </div>
      {accion}
    </div>
  );
}
