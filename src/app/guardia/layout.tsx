import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import {
  cerrarSesion,
  obtenerSesion,
} from "@/features/auth/application/sesion";
import { GuardiaShell } from "@/shared/shell/guardia-shell";
import { Skeleton } from "@/shared/ui/skeleton";

async function ConSesion({ children }: { children: ReactNode }) {
  const sesion = await obtenerSesion();
  if (!sesion) redirect("/login");
  return (
    <GuardiaShell
      nombre={sesion.nombre}
      empresaNombre={sesion.empresaNombre}
      cerrarSesion={cerrarSesion}
    >
      {children}
    </GuardiaShell>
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
