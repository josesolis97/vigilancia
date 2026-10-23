import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { esRolUsuario, rutaInicial } from "@/features/auth/domain/acceso";
import { cambiarClaveAccion } from "@/features/usuarios/application/acciones";
import { FormularioCambiarClave } from "@/features/usuarios/ui/formulario-cambiar-clave";
import { NOMBRE_APP } from "@/shared/app-info";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { Logo } from "@/shared/ui/logo";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Cambiar contraseña" };

async function Contenido() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const rol = data?.claims?.rol;
  if (!esRolUsuario(rol)) redirect("/login");
  const forzado = data?.claims?.debe_cambiar_clave === true;
  return (
    <>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">
          {forzado ? "Elegí tu contraseña" : "Cambiar contraseña"}
        </h1>
        <p className="text-muted-foreground text-sm">
          {forzado
            ? "Por seguridad, antes de continuar tenés que reemplazar la clave temporal."
            : "Ingresá tu contraseña actual y elegí una nueva."}
        </p>
      </div>
      <FormularioCambiarClave
        accion={cambiarClaveAccion}
        forzado={forzado}
        volverA={rutaInicial(rol)}
      />
    </>
  );
}

export default function PaginaCambiarClave() {
  return (
    <main className="flex min-h-svh items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Logo nombre={NOMBRE_APP} />
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Contenido />
        </Suspense>
      </div>
    </main>
  );
}
