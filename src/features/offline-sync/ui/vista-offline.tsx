"use client";

import { ArrowLeft, CloudOff, Timer } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { extraerToken } from "@/features/rondas/domain/token-qr";
import { buttonVariants } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";

import { rondaDeCache, type InicioOffline } from "../application/cache-offline";
import { InicioGuardia } from "./inicio-guardia";
import {
  EscaneoConCola,
  NovedadConCola,
  RondaConCola,
} from "./pantallas-con-cola";

function Aviso({
  titulo,
  descripcion,
}: {
  titulo: string;
  descripcion: string;
}) {
  return (
    <EmptyState
      icono={CloudOff}
      titulo={titulo}
      descripcion={descripcion}
      accion={
        <Link href="/guardia" className={buttonVariants({ size: "touch" })}>
          Volver al inicio
        </Link>
      }
      className="my-auto"
    />
  );
}

function Volver({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Link
        href="/guardia"
        className={buttonVariants({
          variant: "ghost",
          size: "touch",
          className: "-ml-3 w-fit",
        })}
      >
        <ArrowLeft /> Inicio
      </Link>
      {children}
    </div>
  );
}

/**
 * Las pantallas del guardia que funcionan sin red, a partir del cache de IndexedDB: fichaje,
 * rondas, escaneo (incluido el enlace del QR) y registro de novedades. El resto (el libro)
 * necesita conexion.
 */
export function VistaOffline({
  pathname,
  inicio,
}: {
  pathname: string;
  inicio: InicioOffline | null;
}) {
  const [ahora] = useState(() => new Date().toISOString());

  if (!inicio) {
    return (
      <Aviso
        titulo="Todavía no hay datos guardados"
        descripcion="Abrí la app una vez con conexión para descargar tus objetivos, rondas y tipos de novedad. Después vas a poder trabajar sin señal."
      />
    );
  }

  const ruta = pathname.replace(/\/+$/, "") || "/";

  if (ruta === "/guardia") {
    return <InicioGuardia datos={inicio} guardarCache={false} />;
  }

  const ronda = /^\/guardia\/rondas\/([^/]+)$/.exec(ruta);
  if (ronda) {
    const guardada = rondaDeCache(inicio, ronda[1]);
    if (!guardada) {
      return (
        <Aviso
          titulo="Esa ronda no está guardada"
          descripcion="Necesitás conexión para abrirla. Podés elegir otra desde el inicio."
        />
      );
    }
    return (
      <Volver>
        <RondaConCola
          ronda={guardada.ronda}
          ahora={ahora}
          tz={guardada.tz}
          precisionMaxM={inicio.precisionMaxM}
          turnoBase={inicio.turno}
        />
      </Volver>
    );
  }

  if (ruta === "/guardia/novedades/nueva") {
    const objetivoId = inicio.turno?.objetivoId;
    const objetivo = inicio.objetivos.find((o) => o.id === objetivoId);
    if (!objetivoId) {
      return (
        <EmptyState
          icono={Timer}
          titulo="Necesitás un turno abierto"
          descripcion="Fichá tu ingreso para poder registrar novedades."
          accion={
            <Link href="/guardia" className={buttonVariants({ size: "touch" })}>
              Ir a fichar
            </Link>
          }
          className="my-auto"
        />
      );
    }
    return (
      <Volver>
        <h1 className="text-2xl font-bold">Registrar novedad</h1>
        <NovedadConCola
          objetivoId={objetivoId}
          objetivoNombre={objetivo?.nombre ?? "Objetivo"}
          tipos={inicio.tiposNovedad}
          turnoBase={inicio.turno}
        />
      </Volver>
    );
  }

  const q = /^\/q\/([^/]+)$/.exec(ruta);
  if (q) {
    const token = extraerToken(q[1]);
    if (token) {
      return (
        <EscaneoConCola
          token={token}
          precisionMaxM={inicio.precisionMaxM}
          turnoBase={inicio.turno}
        />
      );
    }
  }

  return (
    <Aviso
      titulo="Esta pantalla necesita conexión"
      descripcion="Sin señal podés fichar, escanear puntos y registrar novedades. El resto vuelve cuando recuperes la conexión."
    />
  );
}
