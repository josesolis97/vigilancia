import { AlertCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { esSesionDeRecuperacion } from "@/features/auth/domain/recuperacion";
import { FormularioClaveNueva } from "@/features/auth/ui/formulario-clave-nueva";
import { NOMBRE_APP } from "@/shared/app-info";
import { crearClienteServidor } from "@/shared/supabase/servidor";
import { Button } from "@/shared/ui/button";
import { Logo } from "@/shared/ui/logo";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Elegir contraseña nueva" };

async function Contenido() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const valida = esSesionDeRecuperacion(data?.claims?.amr);
  if (!valida) {
    return (
      <div className="space-y-5">
        <div className="border-peligro/30 bg-peligro-suave text-peligro flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p role="alert">
            El enlace no es válido o ya venció. Pedí uno nuevo para elegir tu
            contraseña.
          </p>
        </div>
        <Button asChild size="lg" className="h-11 w-full">
          <Link href="/recuperar-clave">Pedir un enlace nuevo</Link>
        </Button>
      </div>
    );
  }
  return <FormularioClaveNueva />;
}

export default function PaginaRestablecerClave() {
  return (
    <main className="flex min-h-svh items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Logo nombre={NOMBRE_APP} />
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">
            Elegí tu contraseña nueva
          </h1>
          <p className="text-muted-foreground text-sm">
            Vas a usarla para ingresar de ahora en más.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <Contenido />
        </Suspense>
      </div>
    </main>
  );
}
