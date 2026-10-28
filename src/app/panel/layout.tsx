import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import {
  cerrarSesion,
  obtenerSesion,
} from "@/features/auth/application/sesion";
import { obtenerMarca } from "@/features/marca/application/consultas";
import { EstilosMarca } from "@/features/marca/ui/estilos-marca";
import { PanelShell } from "@/shared/shell/panel-shell";
import { Skeleton } from "@/shared/ui/skeleton";

async function ConSesion({ children }: { children: ReactNode }) {
  const [sesion, marca] = await Promise.all([obtenerSesion(), obtenerMarca()]);
  if (!sesion) redirect("/login");
  return (
    <>
      <EstilosMarca marca={marca} />
      <PanelShell
        sesion={{
          ...sesion,
          empresaNombre: marca?.nombreVisible ?? sesion.empresaNombre,
          logoUrl: marca?.logoUrl ?? null,
        }}
        cerrarSesion={cerrarSesion}
      >
        {children}
      </PanelShell>
    </>
  );
}

function EsqueletoPanel() {
  return (
    <div className="flex min-h-svh">
      <Skeleton className="hidden h-svh w-64 rounded-none md:block" />
      <div className="flex-1 space-y-6 p-8">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}

export default function LayoutPanel({ children }: LayoutProps<"/panel">) {
  return (
    <Suspense fallback={<EsqueletoPanel />}>
      <ConSesion>{children}</ConSesion>
    </Suspense>
  );
}
