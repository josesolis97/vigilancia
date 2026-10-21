import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import {
  cerrarSesion,
  obtenerSesion,
} from "@/features/auth/application/sesion";
import { PanelShell } from "@/shared/shell/panel-shell";
import { Skeleton } from "@/shared/ui/skeleton";

async function ConSesion({ children }: { children: ReactNode }) {
  const sesion = await obtenerSesion();
  if (!sesion) redirect("/login");
  return (
    <PanelShell sesion={sesion} cerrarSesion={cerrarSesion}>
      {children}
    </PanelShell>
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
