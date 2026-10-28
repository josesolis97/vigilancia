import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

type Props = ComponentProps<"select"> & {
  /** Altura tactil para uso con guantes (48 px) en lugar de 36 px. */
  tactil?: boolean;
};

/** <select> nativo con el estilo del sistema: mejor selector en moviles. */
export function SelectNativo({ className, tactil = false, ...props }: Props) {
  return (
    <div className="relative">
      <select
        className={cn(
          "border-input bg-background text-foreground focus-visible:ring-ring/40 focus-visible:border-ring w-full appearance-none rounded-md border pr-9 pl-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:bg-muted disabled:cursor-not-allowed disabled:opacity-90",
          tactil ? "h-14 rounded-lg text-base" : "h-9",
          className,
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
      />
    </div>
  );
}
