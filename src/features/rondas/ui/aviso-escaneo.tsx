import { ScanLine } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";

/** Mensaje de la ruta /q/[token] cuando el escaneo no puede registrarse. */
export function AvisoEscaneo({
  titulo,
  descripcion,
  accion,
}: {
  titulo: string;
  descripcion: string;
  accion: { href: string; texto: string };
}) {
  return (
    <section className="bg-card mx-auto my-auto w-full max-w-md space-y-4 rounded-2xl border-2 p-6 text-center">
      <span className="bg-muted text-muted-foreground mx-auto grid size-14 place-items-center rounded-full">
        <ScanLine className="size-7" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-bold">{titulo}</h1>
      <p className="text-muted-foreground text-base">{descripcion}</p>
      <Link
        href={accion.href}
        className={buttonVariants({ size: "xl", className: "w-full" })}
      >
        {accion.texto}
      </Link>
    </section>
  );
}
