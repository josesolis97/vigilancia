import { ArrowLeft, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { contextoNovedadGuardia } from "@/features/novedades/application/consultas";
import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { NovedadConCola } from "@/features/offline-sync/ui/pantallas-con-cola";
import { buttonVariants } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Registrar novedad" };

async function Contenido() {
  await connection();
  const [{ objetivo, tipos }, { turno }] = await Promise.all([
    contextoNovedadGuardia(),
    obtenerContextoFichaje(),
  ]);
  if (!objetivo) {
    return (
      <EmptyState
        icono={Timer}
        titulo="Necesitás un turno abierto"
        descripcion="Fichá tu ingreso para poder registrar novedades."
        accion={
          <Link href="/guardia" className={buttonVariants({ size: "touch" })}>
            Ir a fichar
          </Link>
        }
        className="my-auto"
      />
    );
  }
  return (
    <NovedadConCola
      turnoBase={turno}
      objetivoId={objetivo.id}
      objetivoNombre={objetivo.nombre}
      tipos={tipos}
    />
  );
}

export default function PaginaNuevaNovedad() {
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
      <h1 className="text-2xl font-bold">Registrar novedad</h1>
      <Suspense
        fallback={
          <div className="space-y-4" aria-busy="true" aria-label="Cargando">
            <Skeleton className="h-14" />
            <Skeleton className="h-40" />
            <Skeleton className="h-14" />
          </div>
        }
      >
        <Contenido />
      </Suspense>
    </div>
  );
}
