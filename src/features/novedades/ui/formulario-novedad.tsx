"use client";

import {
  Camera,
  CircleCheck,
  Loader2,
  Send,
  TriangleAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import type { UbicacionConGate } from "@/features/fichaje/application/ubicacion-port";
import { cn } from "@/shared/lib/utils";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";
import { Textarea } from "@/shared/ui/textarea";

import {
  enviarNovedad,
  leerPosicionParaNovedad,
  MSG_NOVEDAD,
  reintentarFotos,
  type FotoPendiente,
  type RegistrarNovedad,
} from "../application/registrar";
import { MAX_FOTOS } from "../domain/foto";
import { ETIQUETA_GRAVEDAD, tiposSeleccionables } from "../domain/tipo-novedad";
import { TEXTO_MAX, validarNovedad } from "../domain/validar-novedad";
import {
  comprimirImagen,
  ImagenInvalidaError,
} from "../infrastructure/comprimir-imagen";
import type { SubidorAdjuntos } from "../infrastructure/subidor-adjuntos";
import type { TipoElegible } from "../application/consultas";

type Foto = { clave: string; blob: Blob; url: string };

type Resultado = {
  novedadId: string;
  empresaId: string;
  pendientes: FotoPendiente[];
};

type Props = {
  objetivoId: string;
  objetivoNombre: string;
  tipos: TipoElegible[];
  registrar: RegistrarNovedad;
  subidor: SubidorAdjuntos;
  /** Gate de ubicacion: solo lectura puntual y solo en turno (R3.5). */
  ubicacion: Pick<UbicacionConGate, "enTurno">;
  /** Inyectable para tests; por defecto, canvas del navegador. */
  comprimir?: (archivo: Blob) => Promise<Blob>;
};

export function FormularioNovedad({
  objetivoId,
  objetivoNombre,
  tipos,
  registrar,
  subidor,
  ubicacion,
  comprimir = comprimirImagen,
}: Props) {
  const [tipoId, setTipoId] = useState("");
  const [texto, setTexto] = useState("");
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [reintentando, setReintentando] = useState(false);
  // Mismo UUID hasta que se registre: un reintento tras un corte no duplica (R6.4).
  const idEnvio = useRef(crypto.randomUUID());
  const fotosRef = useRef(fotos);
  useEffect(() => {
    fotosRef.current = fotos;
  });

  const elegibles = tiposSeleccionables(tipos);
  const tipo = elegibles.find((t) => t.id === tipoId);

  useEffect(
    () => () => fotosRef.current.forEach((f) => URL.revokeObjectURL(f.url)),
    [],
  );

  async function alElegirFotos(ev: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(ev.target.files ?? []);
    ev.target.value = "";
    if (archivos.length === 0) return;
    setAvisoFoto(null);
    setProcesando(true);
    const nuevas: Foto[] = [];
    let aviso: string | null = null;
    for (const archivo of archivos) {
      if (fotosRef.current.length + nuevas.length >= MAX_FOTOS) {
        aviso = `Podés adjuntar hasta ${MAX_FOTOS} fotos.`;
        break;
      }
      try {
        const blob = await comprimir(archivo);
        nuevas.push({
          clave: crypto.randomUUID(),
          blob,
          url: URL.createObjectURL(blob),
        });
      } catch (e) {
        aviso =
          e instanceof ImagenInvalidaError
            ? e.message
            : "No se pudo procesar la foto.";
      }
    }
    setFotos((previas) => [...previas, ...nuevas]);
    if (nuevas.length > 0) {
      setErrores((previos) => {
        const resto = { ...previos };
        delete resto.fotos;
        return resto;
      });
    }
    setAvisoFoto(aviso);
    setProcesando(false);
  }

  function quitar(clave: string) {
    setFotos((previas) => {
      const f = previas.find((x) => x.clave === clave);
      if (f) URL.revokeObjectURL(f.url);
      return previas.filter((x) => x.clave !== clave);
    });
    setAvisoFoto(null);
  }

  async function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (enviando || procesando) return;
    const v = validarNovedad({ tipoId, texto, fotos: fotos.length }, tipos);
    if (!v.ok) {
      setErrores(v.errores);
      return;
    }
    setErrores({});
    setErrorEnvio(null);
    setEnviando(true);
    const posicion = await leerPosicionParaNovedad(ubicacion);
    const r = await enviarNovedad({
      datos: {
        id: idEnvio.current,
        objetivoId,
        tipoId: v.valor.tipoId,
        texto: v.valor.texto,
        dispositivoEn: new Date().toISOString(),
        posicion,
      },
      fotos: fotos.map((f) => f.blob),
      registrar,
      subidor,
    });
    setEnviando(false);
    if (!r.ok) return setErrorEnvio(MSG_NOVEDAD[r.motivo]);
    setResultado({
      novedadId: r.novedadId,
      empresaId: r.empresaId,
      pendientes: r.pendientes,
    });
  }

  async function reintentar() {
    if (!resultado) return;
    setReintentando(true);
    const quedan = await reintentarFotos({
      empresaId: resultado.empresaId,
      novedadId: resultado.novedadId,
      pendientes: resultado.pendientes,
      subidor,
    });
    setResultado({ ...resultado, pendientes: quedan });
    setReintentando(false);
  }

  function otra() {
    fotos.forEach((f) => URL.revokeObjectURL(f.url));
    setFotos([]);
    setTexto("");
    setTipoId("");
    setErrores({});
    setErrorEnvio(null);
    setAvisoFoto(null);
    setResultado(null);
    idEnvio.current = crypto.randomUUID();
  }

  if (resultado) {
    const faltan = resultado.pendientes.length;
    return (
      <section aria-label="Resultado" className="space-y-4">
        <div className="border-exito/50 bg-exito-suave flex items-start gap-3 rounded-2xl border-2 p-5">
          <CircleCheck
            className="text-exito size-10 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h2 className="text-exito text-2xl leading-tight font-bold">
              Novedad registrada
            </h2>
            <p className="text-base">{objetivoNombre}</p>
          </div>
        </div>
        {faltan > 0 && (
          <div
            role="alert"
            className="border-advertencia/50 bg-advertencia-suave space-y-3 rounded-xl border-2 p-4"
          >
            <p className="flex items-start gap-3 text-base font-medium">
              <TriangleAlert
                className="text-advertencia size-6 shrink-0"
                aria-hidden="true"
              />
              {`La novedad quedó guardada, pero falta subir ${faltan} ${faltan === 1 ? "foto" : "fotos"}. Revisá la conexión y reintentá.`}
            </p>
            <Button
              type="button"
              size="touch"
              className="w-full"
              disabled={reintentando}
              onClick={reintentar}
            >
              {reintentando && <Loader2 className="animate-spin" />}
              Reintentar subir fotos
            </Button>
          </div>
        )}
        <div className="grid gap-2">
          <Button type="button" size="touch" variant="outline" onClick={otra}>
            Registrar otra
          </Button>
          <Link
            href="/guardia/novedades"
            className={buttonVariants({ variant: "ghost", size: "touch" })}
          >
            Ver el libro
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={alEnviar} className="flex flex-1 flex-col gap-5" noValidate>
      <p className="text-muted-foreground text-base">
        Objetivo: <strong className="text-foreground">{objetivoNombre}</strong>
      </p>

      <div className="space-y-2">
        <Label htmlFor="tipo" className="text-base">
          Tipo de novedad
        </Label>
        <SelectNativo
          id="tipo"
          tactil
          value={tipoId}
          onChange={(e) => setTipoId(e.target.value)}
          aria-invalid={errores.tipo ? true : undefined}
        >
          <option value="" disabled>
            Elegí un tipo
          </option>
          {elegibles.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </SelectNativo>
        {tipo && (
          <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
            <span>Gravedad: {ETIQUETA_GRAVEDAD[tipo.gravedad]}</span>
            {tipo.requiere_foto && (
              <span className="bg-advertencia-suave text-advertencia inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium">
                <Camera className="size-3.5" aria-hidden="true" />
                Foto obligatoria
              </span>
            )}
          </p>
        )}
        {errores.tipo && <MensajeError>{errores.tipo}</MensajeError>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="texto" className="text-base">
          Contá qué pasó
        </Label>
        <Textarea
          id="texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={5}
          maxLength={TEXTO_MAX + 100}
          placeholder="Describí lo que viste, con el mayor detalle posible."
          className="min-h-32 text-base"
          aria-invalid={errores.texto ? true : undefined}
        />
        {errores.texto && <MensajeError>{errores.texto}</MensajeError>}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-base font-medium">
            Fotos{" "}
            <span className="text-muted-foreground font-normal tabular-nums">
              ({fotos.length}/{MAX_FOTOS})
            </span>
          </span>
          <label
            htmlFor="fotos"
            className={cn(
              buttonVariants({ variant: "outline", size: "touch" }),
              "cursor-pointer",
              (procesando || fotos.length >= MAX_FOTOS) &&
                "pointer-events-none opacity-50",
            )}
          >
            {procesando ? <Loader2 className="animate-spin" /> : <Camera />}
            {procesando ? "Procesando…" : "Agregar fotos"}
          </label>
          <input
            id="fotos"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={alElegirFotos}
            disabled={procesando}
          />
        </div>
        {fotos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {fotos.map((f, i) => (
              <li key={f.clave} className="relative aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:) */}
                <img
                  src={f.url}
                  alt={`Foto ${i + 1}`}
                  className="size-full rounded-lg border object-cover"
                />
                <button
                  type="button"
                  onClick={() => quitar(f.clave)}
                  aria-label={`Quitar foto ${i + 1}`}
                  className="bg-background/90 absolute -top-2 -right-2 grid size-8 place-items-center rounded-full border shadow-sm"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {avisoFoto && <MensajeError>{avisoFoto}</MensajeError>}
        {errores.fotos && <MensajeError>{errores.fotos}</MensajeError>}
      </div>

      {errorEnvio && (
        <p
          role="alert"
          className="border-peligro/50 bg-peligro-suave text-peligro flex items-start gap-3 rounded-xl border-2 p-4 text-base font-medium"
        >
          <TriangleAlert className="size-6 shrink-0" aria-hidden="true" />
          {errorEnvio}
        </p>
      )}

      <div className="bg-background/95 sticky bottom-0 -mx-4 mt-auto border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <Button type="submit" size="xl" disabled={enviando || procesando}>
          {enviando ? <Loader2 className="animate-spin" /> : <Send />}
          {enviando ? "Registrando…" : "Registrar novedad"}
        </Button>
      </div>
    </form>
  );
}

function MensajeError({ children }: { children: string }) {
  return (
    <p role="alert" className="text-peligro text-sm font-medium">
      {children}
    </p>
  );
}
