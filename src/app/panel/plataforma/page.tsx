import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { obtenerSesion } from "@/features/auth/application/sesion";
import { listarEmpresas } from "@/features/plataforma/application/consultas";
import { DialogoNuevaEmpresa } from "@/features/plataforma/ui/dialogo-nueva-empresa";
import { ListaEmpresas } from "@/features/plataforma/ui/lista-empresas";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Plataforma" };

const DESCRIPCION =
  "Empresas cliente de la plataforma. Cada una ve solo sus propios datos; una empresa suspendida pierde el acceso pero conserva todo.";

async function Contenido() {
  const sesion = await obtenerSesion();
  if (!sesion?.plataforma) {
    return (
      <>
        <PageHeader titulo="Plataforma" />
        <Card>
          <EmptyState
            icono={ShieldAlert}
            titulo="Solo para el operador de la plataforma"
            descripcion="Esta sección gestiona las empresas cliente."
          />
        </Card>
      </>
    );
  }
  const empresas = await listarEmpresas();
  return (
    <>
      <PageHeader
        titulo="Plataforma"
        descripcion={DESCRIPCION}
        acciones={<DialogoNuevaEmpresa />}
      />
      <ListaEmpresas empresas={empresas} empresaPropiaId={sesion.empresaId} />
    </>
  );
}

function Esqueleto() {
  return (
    <>
      <PageHeader titulo="Plataforma" descripcion={DESCRIPCION} />
      <Skeleton className="h-72 w-full" />
    </>
  );
}

export default function PaginaPlataforma() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
