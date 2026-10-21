import { ShieldCheck } from "lucide-react";

import { cn } from "@/shared/lib/utils";

type Props = {
  nombre: string;
  /** Logo cargado por la empresa (05d); si falta se usa la marca por defecto. */
  logoUrl?: string | null;
  compacto?: boolean;
  className?: string;
};

/** Marca de la empresa: logo (o escudo por defecto) + nombre visible. */
export function Logo({ nombre, logoUrl, compacto = false, className }: Props) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span
        className={cn(
          "bg-primary text-primary-foreground grid shrink-0 place-items-center overflow-hidden rounded-lg",
          compacto ? "size-8" : "size-9",
        )}
        aria-hidden="true"
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo remoto de Storage, tamano fijo
          <img src={logoUrl} alt="" className="size-full object-contain" />
        ) : (
          <ShieldCheck className={compacto ? "size-5" : "size-5.5"} />
        )}
      </span>
      <span className="truncate text-sm leading-tight font-semibold tracking-tight">
        {nombre}
      </span>
    </div>
  );
}
