import type { Metadata } from "next";
import { Suspense } from "react";

import { FormularioRecuperar } from "@/features/auth/ui/formulario-recuperar";
import { NOMBRE_APP } from "@/shared/app-info";
import { Logo } from "@/shared/ui/logo";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Recuperar contraseña" };

async function Formulario({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  return <FormularioRecuperar enlaceVencido={error === "enlace"} />;
}

export default function PaginaRecuperarClave({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Logo nombre={NOMBRE_APP} />
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">
            Recuperar contraseña
          </h1>
          <p className="text-muted-foreground text-sm">
            Ingresá el email de tu cuenta y te enviamos un enlace para elegir
            una contraseña nueva.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <Formulario searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
