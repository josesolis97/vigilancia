import { ArrowLeft, Plus, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  contextoNovedadGuardia,
  libroDelObjetivo,
} from "@/features/novedades/application/consultas";
import { LibroGuardia } from "@/features/novedades/ui/libro-guardia";
import { buttonVariants } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Novedades" };

async function Contenido() {
  await connection();
  const { objetivo, tz } = await contextoNovedadGuardia();
  if (!objetivo) {
    return (
      <EmptyState
        icono={Timer}
        titulo="Sin turno abierto"
        descripcion="Fichá tu ingreso para ver y registrar las novedades de tu puesto."
        accion={
          <Link href="/guardia" className={buttonVariants({ size: "touch" })}>
            Ir a fichar
          </Link>
        }
        className="my-auto"
      />
    );
  }
  const { novedades, corregidas } = await libroDelObjetivo(objetivo.id);
  return (
    <>
      <p className="text-muted-foreground -mt-2 text-base">{objetivo.nombre}</p>
      <Link
        href="/guardia/novedades/nueva"
        className={buttonVariants({ size: "xl" })}
      >
        <Plus /> Registrar novedad
      </Link>
      <LibroGuardia novedades={novedades} corregidas={corregidas} tz={tz} />
    </>
  );
}

export default function PaginaNovedadesGuardia() {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Link
        href="/guardia"
        className={buttonVariants({
          variant: "ghost",
          size: "touch",
          className: "-ml-3 w-fit",
        })}
      >
        <ArrowLeft /> Inicio
      </Link>
      <h1 className="text-2xl font-bold">Novedades</h1>
      <Suspense
        fallback={
          <div className="space-y-3" aria-busy="true" aria-label="Cargando">
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
        }
      >
        <Contenido />
      </Suspense>
    </div>
  );
}
