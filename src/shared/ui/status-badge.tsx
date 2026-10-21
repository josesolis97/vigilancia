import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

const estado = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tono: {
        ok: "border-exito/25 bg-exito-suave text-exito",
        alerta: "border-advertencia/25 bg-advertencia-suave text-advertencia",
        peligro: "border-peligro/25 bg-peligro-suave text-peligro",
        info: "border-info/25 bg-info-suave text-info",
        neutro: "border-border bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { tono: "neutro" },
  },
);

type Props = ComponentProps<"span"> & VariantProps<typeof estado>;

/** Estado semantico (ok/alerta/peligro/info): color + punto, nunca solo color. */
export function StatusBadge({ tono, className, children, ...resto }: Props) {
  return (
    <span className={cn(estado({ tono }), className)} {...resto}>
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full bg-current opacity-80"
      />
      {children}
    </span>
  );
}
