import { Camera, MapPin } from "lucide-react";
import Link from "next/link";

import { cn } from "@/shared/lib/utils";
import { formatearFechaHora } from "@/shared/tiempo/formato";
import { buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { FotoNovedad } from "../application/consultas";
import {
  fotosPendientes,
  textoFotos,
  type NovedadLibro,
} from "../domain/libro";
import { DialogoCorreccion } from "./dialogo-correccion";
import { GravedadBadge } from "./gravedad-badge";

type Ubicacion = { lat: number; lng: number; precisionM: number | null } | null;

type Props = {
  cadena: NovedadLibro[];
  idActual: string;
  tz: string;
  fotos: Map<string, FotoNovedad[]>;
  ubicacion: Map<string, Ubicacion>;
  tipos: { id: string; nombre: string; activo: boolean }[];
  puedeCorregir: boolean;
  /** Id del tipo de cada novedad (para precargar la correccion). */
  tipoIds?: Map<string, string>;
};

function Cuerpo({
  n,
  tz,
  fotos,
  ubicacion,
}: {
  n: NovedadLibro;
  tz: string;
  fotos: FotoNovedad[];
  ubicacion: Ubicacion;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <GravedadBadge gravedad={n.gravedad} />
        {!n.tipoActivo && (
          <StatusBadge tono="neutro">Tipo desactivado</StatusBadge>
        )}
      </div>
      <p className="text-base whitespace-pre-line">{n.texto}</p>
      <dl className="text-muted-foreground grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="sr-only">Objetivo</dt>
          <dd>Objetivo: {n.objetivoNombre}</dd>
        </div>
        <div>
          <dt className="sr-only">Autor</dt>
          <dd>Guardia: {n.guardiaNombre}</dd>
        </div>
        <div>
          <dt className="sr-only">Registrada</dt>
          <dd>Registrada: {formatearFechaHora(n.servidorEn, tz)} hs</dd>
        </div>
        <div>
          <dt className="sr-only">Dispositivo</dt>
          <dd>
            Hora del dispositivo: {formatearFechaHora(n.dispositivoEn, tz)} hs
          </dd>
        </div>
        {n.registradaPor && (
          <div>
            <dt className="sr-only">Cargada por</dt>
            <dd>Cargada por: {n.registradaPor}</dd>
          </div>
        )}
        {ubicacion && (
          <div className="flex items-center gap-1.5">
            <MapPin className="size-3.5" aria-hidden="true" />
            <span className="font-mono">
              {ubicacion.lat.toFixed(5)}, {ubicacion.lng.toFixed(5)}
            </span>
            {ubicacion.precisionM !== null && (
              <span>±{Math.round(ubicacion.precisionM)} m</span>
            )}
          </div>
        )}
      </dl>
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Camera className="size-4" aria-hidden="true" />
          {textoFotos(n)}
        </p>
        {fotos.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fotos.map((f, i) => (
              <li key={f.id}>
                <a href={f.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage */}
                  <img
                    src={f.url}
                    alt={`Foto ${i + 1}`}
                    className="aspect-[4/3] w-full rounded-lg border object-cover"
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {fotosPendientes(n) > 0 && (
          <p className="text-advertencia text-sm">
            Hay fotos declaradas que todavía no se subieron.
          </p>
        )}
      </div>
    </div>
  );
}

export function DetalleNovedad({
  cadena,
  idActual,
  tz,
  fotos,
  ubicacion,
  tipos,
  puedeCorregir,
  tipoIds,
}: Props) {
  const vigente = cadena[cadena.length - 1];
  const corregir = (n: NovedadLibro) =>
    puedeCorregir &&
    n.id === vigente.id && (
      <DialogoCorreccion
        novedad={n}
        tipoActualId={
          tipoIds?.get(n.id) ??
          tipos.find((t) => t.nombre === n.tipoNombre)?.id ??
          ""
        }
        tipos={tipos}
      />
    );

  if (cadena.length === 1) {
    const n = cadena[0];
    return (
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <CardTitle>
            <h2 className="text-xl">{n.tipoNombre}</h2>
          </CardTitle>
          {corregir(n)}
        </CardHeader>
        <CardContent>
          <Cuerpo
            n={n}
            tz={tz}
            fotos={fotos.get(n.id) ?? []}
            ubicacion={ubicacion.get(n.id) ?? null}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <ol aria-label="Cadena de correcciones" className="space-y-4">
      {cadena.map((n, i) => {
        const esVigente = n.id === vigente.id;
        const esActual = n.id === idActual;
        return (
          <li key={n.id}>
            <Card
              className={cn(
                esActual && "border-primary/60 ring-primary/20 ring-2",
              )}
            >
              <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {i === 0 ? (
                      <StatusBadge tono="neutro">Original</StatusBadge>
                    ) : (
                      <StatusBadge tono="info">Corrección {i}</StatusBadge>
                    )}
                    {!esVigente && (
                      <StatusBadge tono="alerta">Corregida</StatusBadge>
                    )}
                    {esVigente && <StatusBadge tono="ok">Vigente</StatusBadge>}
                  </div>
                  <CardTitle>
                    <h2 className="text-xl">{n.tipoNombre}</h2>
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  {esActual ? (
                    <span className="text-muted-foreground text-sm">
                      Estás viendo esta
                    </span>
                  ) : (
                    <Link
                      href={`/panel/novedades/${n.id}`}
                      className={buttonVariants({
                        variant: "ghost",
                        size: "sm",
                      })}
                    >
                      Ver esta
                    </Link>
                  )}
                  {corregir(n)}
                </div>
              </CardHeader>
              <CardContent>
                <Cuerpo
                  n={n}
                  tz={tz}
                  fotos={fotos.get(n.id) ?? []}
                  ubicacion={ubicacion.get(n.id) ?? null}
                />
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
