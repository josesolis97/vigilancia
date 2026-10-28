import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { obtenerSesion } from "@/features/auth/application/sesion";
import { guardarMarca } from "@/features/marca/application/acciones";
import { obtenerMarca } from "@/features/marca/application/consultas";
import { FormularioMarca } from "@/features/marca/ui/formulario-marca";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Marca" };

async function Contenido() {
  const [sesion, marca] = await Promise.all([obtenerSesion(), obtenerMarca()]);
  if (sesion?.rol !== "admin") {
    return (
      <Card>
        <EmptyState
          icono={ShieldAlert}
          titulo="Solo para administradores"
          descripcion="Pedile a un administrador de tu empresa que cambie la marca."
        />
      </Card>
    );
  }
  return (
    <FormularioMarca
      accion={guardarMarca}
      empresaNombre={sesion.empresaNombre}
      inicial={{
        nombreVisible: marca?.nombreVisible ?? null,
        colorPrimario: marca?.colorPrimario ?? null,
        colorAcento: marca?.colorAcento ?? null,
        logoUrl: marca?.logoUrl ?? null,
      }}
    />
  );
}

export default function PaginaMarca() {
  return (
    <>
      <PageHeader
        titulo="Marca"
        descripcion="Personalizá el nombre, el logo y los colores. Se aplican al panel y a la app de los guardias."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Contenido />
      </Suspense>
    </>
  );
}
