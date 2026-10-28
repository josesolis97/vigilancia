import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

type Props = {
  titulo: string;
  descripcion?: string;
  /** Acciones primarias de la pagina (botones). */
  acciones?: ReactNode;
  className?: string;
};

export function PageHeader({
  titulo,
  descripcion,
  acciones,
  className,
}: Props) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {titulo}
        </h1>
        {descripcion && (
          <p className="text-muted-foreground max-w-2xl text-sm">
            {descripcion}
          </p>
        )}
      </div>
      {acciones && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {acciones}
        </div>
      )}
    </header>
  );
}
