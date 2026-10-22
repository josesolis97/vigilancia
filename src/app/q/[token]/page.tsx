import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  cerrarSesion,
  obtenerSesion,
} from "@/features/auth/application/sesion";
import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { obtenerMarca } from "@/features/marca/application/consultas";
import { EstilosMarca } from "@/features/marca/ui/estilos-marca";
import { registrarEscaneo } from "@/features/rondas/application/acciones-escaneo";
import { extraerToken } from "@/features/rondas/domain/token-qr";
import { AvisoEscaneo } from "@/features/rondas/ui/aviso-escaneo";
import { EscaneoDirecto } from "@/features/rondas/ui/escaneo-directo";
import { GuardiaShell } from "@/shared/shell/guardia-shell";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Escaneo de punto" };

// Destino del QR impreso (https://{host}/q/{token}): lo abre la camara nativa del telefono.
async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  const { token: crudo } = await params;
  await connection();
  const token = extraerToken(crudo);
  const sesion = await obtenerSesion();

  if (!sesion) {
    return (
      <main className="flex min-h-svh p-4">
        <AvisoEscaneo
          titulo="Iniciá sesión para registrar el punto"
          descripcion="Este es un código QR de un punto de control. Ingresá con tu usuario de guardia y volvé a escanearlo."
          accion={{ href: "/login", texto: "Iniciar sesión" }}
        />
      </main>
    );
  }

  const marca = await obtenerMarca();
  const envolver = (hijos: React.ReactNode) => (
    <>
      <EstilosMarca marca={marca} />
      <GuardiaShell
        nombre={sesion.nombre}
        empresaNombre={marca?.nombreVisible ?? sesion.empresaNombre}
        logoUrl={marca?.logoUrl ?? null}
        cerrarSesion={cerrarSesion}
      >
        {hijos}
      </GuardiaShell>
    </>
  );

  if (sesion.rol !== "guardia") {
    return envolver(
      <AvisoEscaneo
        titulo="Solo los guardias registran puntos"
        descripcion="Tu usuario no es de guardia, así que el escaneo no se registra. Podés ver el resultado de las rondas desde el panel."
        accion={{ href: "/panel", texto: "Ir al panel" }}
      />,
    );
  }
  if (!token) {
    return envolver(
      <AvisoEscaneo
        titulo="Código QR no reconocido"
        descripcion="Este enlace no corresponde a un punto de control. Probá con el QR impreso del punto."
        accion={{ href: "/guardia", texto: "Ir a mis rondas" }}
      />,
    );
  }

  const { turno, precisionMaxM } = await obtenerContextoFichaje();
  if (!turno) {
    return envolver(
      <AvisoEscaneo
        titulo="Primero fichá tu ingreso"
        descripcion="Para registrar un punto de control tenés que tener un turno abierto. Fichá tu ingreso y volvé a escanear."
        accion={{ href: "/guardia", texto: "Fichar ingreso" }}
      />,
    );
  }
  return envolver(
    <EscaneoDirecto
      token={token}
      enviar={registrarEscaneo}
      precisionMaxM={precisionMaxM}
    />,
  );
}

export default function PaginaEscaneo({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md space-y-4 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      }
    >
      <Contenido params={params} />
    </Suspense>
  );
}
