import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

type Props = Omit<ComponentProps<typeof Input>, "name" | "id"> & {
  nombre: string;
  etiqueta: string;
  /** Texto de ayuda bajo el campo. */
  ayuda?: string;
  /** Mensaje de error de validacion (se anuncia con role="alert"). */
  error?: string;
};

/** Campo de formulario accesible: etiqueta, ayuda y error asociados al input. */
export function Campo({
  nombre,
  etiqueta,
  ayuda,
  error,
  className,
  required,
  ...resto
}: Props) {
  const idAyuda = ayuda ? `${nombre}-ayuda` : undefined;
  const idError = error ? `${nombre}-error` : undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={nombre}>
        {etiqueta}
        {required && (
          <span aria-hidden="true" className="text-peligro">
            *
          </span>
        )}
      </Label>
      <Input
        id={nombre}
        name={nombre}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [idAyuda, idError].filter(Boolean).join(" ") || undefined
        }
        {...resto}
      />
      {ayuda && (
        <p id={idAyuda} className="text-muted-foreground text-xs">
          {ayuda}
        </p>
      )}
      {error && (
        <p
          id={idError}
          role="alert"
          className="text-peligro text-xs font-medium"
        >
          {error}
        </p>
      )}
    </div>
  );
}
