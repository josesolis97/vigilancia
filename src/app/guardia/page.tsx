import type { Metadata } from "next";
import { Suspense } from "react";

import { registrarFichaje } from "@/features/fichaje/application/acciones";
import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { FichajeContainer } from "@/features/fichaje/ui/fichaje-container";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Fichaje" };

async function Contenido() {
  const { objetivos, turno, precisionMaxM } = await obtenerContextoFichaje();
  return (
    <FichajeContainer
      objetivos={objetivos}
      turnoInicial={turno}
      precisionMaxM={precisionMaxM}
      enviar={registrarFichaje}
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
