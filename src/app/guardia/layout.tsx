import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import {
  cerrarSesion,
  obtenerSesion,
} from "@/features/auth/application/sesion";
import { obtenerMarca } from "@/features/marca/application/consultas";
import { EstilosMarca } from "@/features/marca/ui/estilos-marca";
import { EstadoSync } from "@/features/offline-sync/ui/estado-sync";
import { ProveedorCola } from "@/features/offline-sync/ui/proveedor-cola";
import { GuardiaShell } from "@/shared/shell/guardia-shell";
import { Skeleton } from "@/shared/ui/skeleton";

async function ConSesion({ children }: { children: ReactNode }) {
  const [sesion, marca] = await Promise.all([obtenerSesion(), obtenerMarca()]);
  if (!sesion) redirect("/login");
  return (
    <>
      <EstilosMarca marca={marca} />
      <ProveedorCola
        sesion={{
          nombre: sesion.nombre,
          empresaNombre: marca?.nombreVisible ?? sesion.empresaNombre,
          empresaId: sesion.empresaId,
          userId: sesion.userId,
          logoUrl: marca?.logoUrl ?? null,
        }}
      >
        <GuardiaShell
          nombre={sesion.nombre}
          empresaNombre={marca?.nombreVisible ?? sesion.empresaNombre}
          logoUrl={marca?.logoUrl ?? null}
          cerrarSesion={cerrarSesion}
          estadoSync={<EstadoSync />}
        >
          {children}
        </GuardiaShell>
      </ProveedorCola>
    </>
  );
}

function EsqueletoGuardia() {
  return (
    <div className="mx-auto max-w-md space-y-4 p-4">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export default function LayoutGuardia({ children }: LayoutProps<"/guardia">) {
  return (
    <Suspense fallback={<EsqueletoGuardia />}>
      <ConSesion>{children}</ConSesion>
    </Suspense>
  );
}
