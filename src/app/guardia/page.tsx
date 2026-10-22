import { Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { registrarFichaje } from "@/features/fichaje/application/acciones";
import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { FichajeContainer } from "@/features/fichaje/ui/fichaje-container";
import { rondasDelTurno } from "@/features/rondas/application/consultas-guardia";
import { RondasGuardia } from "@/features/rondas/ui/rondas-guardia";
import { buttonVariants } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Fichaje" };

async function RondasDeHoy() {
  await connection();
  const datos = await rondasDelTurno(new Date());
  if (!datos) return null;
  return (
    <section aria-labelledby="rondas-hoy" className="space-y-3">
      <div>
        <h2 id="rondas-hoy" className="text-xl font-bold">
          Rondas de hoy
        </h2>
        <p className="text-muted-foreground text-sm">{datos.objetivoNombre}</p>
      </div>
      <RondasGuardia
        rondas={datos.rondas}
        ahora={new Date().toISOString()}
        tz={datos.tz}
      />
    </section>
  );
}

async function Contenido() {
  const { objetivos, turno, precisionMaxM } = await obtenerContextoFichaje();
  return (
    <FichajeContainer
      objetivos={objetivos}
      turnoInicial={turno}
      precisionMaxM={precisionMaxM}
      enviar={registrarFichaje}
      novedades={
        <Link
          href="/guardia/novedades"
          className={buttonVariants({ variant: "outline", size: "touch" })}
        >
          <Megaphone /> Novedades
        </Link>
      }
      rondas={
        <Suspense fallback={<Skeleton className="h-40 rounded-2xl" />}>
          <RondasDeHoy />
        </Suspense>
      }
    />
  );
}

function Esqueleto() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-36 rounded-2xl" />
      <Skeleton className="h-14" />
      <Skeleton className="h-16 rounded-xl" />
    </div>
  );
}

export default function PaginaGuardia() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
