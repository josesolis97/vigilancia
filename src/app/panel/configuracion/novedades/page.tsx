import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { obtenerSesion } from "@/features/auth/application/sesion";
import { listarTipos } from "@/features/novedades/application/consultas-tipos";
import { DialogoTipo } from "@/features/novedades/ui/dialogo-tipo";
import { ListaTipos } from "@/features/novedades/ui/lista-tipos";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Tipos de novedad" };

async function Contenido() {
  const [sesion, tipos] = await Promise.all([obtenerSesion(), listarTipos()]);
  if (sesion?.rol !== "admin") {
    return (
      <Card>
        <EmptyState
          icono={ShieldAlert}
          titulo="Solo para administradores"
          descripcion="Pedile a un administrador de tu empresa que gestione los tipos de novedad."
        />
      </Card>
    );
  }
  return (
    <>
      <div className="flex justify-end">
        <DialogoTipo />
      </div>
      <ListaTipos tipos={tipos} />
    </>
  );
}

export default function PaginaTiposNovedad() {
  return (
    <>
      <PageHeader
        titulo="Tipos de novedad"
        descripcion="Definí qué tipos de novedad pueden registrar los guardias, su gravedad y si exigen foto."
      />
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <Contenido />
      </Suspense>
    </>
  );
}
