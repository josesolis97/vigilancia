"use client";

import { ImageUp, Loader2, RotateCcw } from "lucide-react";
import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { toast } from "sonner";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { Label } from "@/shared/ui/label";

import type { EstadoMarca } from "../application/acciones";
import { esHexValido, evaluarPrimario } from "../domain/contraste";
import { validarLogo } from "../domain/validaciones";
import { VistaPreviaMarca } from "./vista-previa-marca";

type Props = {
  accion: (previo: EstadoMarca, datos: FormData) => Promise<EstadoMarca>;
  empresaNombre: string;
  inicial: {
    nombreVisible: string | null;
    colorPrimario: string | null;
    colorAcento: string | null;
    logoUrl: string | null;
  };
};

const SIN_ESTADO: EstadoMarca = { errores: {}, mensaje: null, ok: false };
const COLOR_PICKER_DEFECTO = "#1e3a5f";

function SelectorColor({
  nombre,
  etiqueta,
  ayuda,
  valor,
  error,
  alCambiar,
}: {
  nombre: string;
  etiqueta: string;
  ayuda: string;
  valor: string;
  error?: string;
  alCambiar: (v: string) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        type="color"
        aria-label={`Elegir ${etiqueta.toLowerCase()}`}
        value={esHexValido(valor) ? valor : COLOR_PICKER_DEFECTO}
        onChange={(e) => alCambiar(e.target.value)}
        className="border-input mt-6 size-10 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
      />
      <Campo
        className="flex-1"
        nombre={nombre}
        etiqueta={`${etiqueta} (hex)`}
        ayuda={ayuda}
        error={error}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        placeholder="#1E3A5F"
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
      />
    </div>
  );
}

export function FormularioMarca({ accion, empresaNombre, inicial }: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, SIN_ESTADO);
  const [nombre, setNombre] = useState(inicial.nombreVisible ?? "");
  const [primario, setPrimario] = useState(inicial.colorPrimario ?? "");
  const [acento, setAcento] = useState(inicial.colorAcento ?? "");
  const [logoLocal, setLogoLocal] = useState<string | null>(null);
  const [errorLogo, setErrorLogo] = useState<string | null>(null);
  const [modo, setModo] = useState<"claro" | "oscuro">("claro");
  const entradaLogo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!estado.mensaje) return;
    if (estado.ok) toast.success(estado.mensaje);
    else toast.error(estado.mensaje);
  }, [estado]);

  useEffect(
    () => () => {
      if (logoLocal) URL.revokeObjectURL(logoLocal);
    },
    [logoLocal],
  );

  const evaluacion = useMemo(
    () => (primario.trim() ? evaluarPrimario(primario.trim()) : null),
    [primario],
  );
  const errorPrimario =
    evaluacion && !evaluacion.ok
      ? evaluacion.motivos.join(" ")
      : estado.errores.color_primario;
  const acentoInvalido = acento.trim() !== "" && !esHexValido(acento.trim());
  const errorAcento = acentoInvalido
    ? "Usá el formato #RRGGBB (por ejemplo #D97706)."
    : estado.errores.color_acento;

  function alElegirLogo(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    setLogoLocal(null);
    setErrorLogo(null);
    if (!archivo) return;
    const v = validarLogo({ tipo: archivo.type, tamano: archivo.size });
    if (!v.ok) return setErrorLogo(v.error);
    setLogoLocal(URL.createObjectURL(archivo));
  }

  const hayError = Boolean(
    (evaluacion && !evaluacion.ok) || acentoInvalido || errorLogo,
  );
  const primarioAplicable = evaluacion?.ok ? primario.trim() : null;
  const acentoAplicable =
    acento.trim() && esHexValido(acento.trim()) ? acento.trim() : null;
  const nombreMostrado = nombre.trim() || empresaNombre;

  return (
    <form action={enviar} className="grid gap-6 lg:grid-cols-[1fr_26rem]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Identidad</h2>
            </CardTitle>
            <CardDescription>
              Lo que ven tu equipo y tus guardias en el panel y en la app.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Campo
              nombre="nombre_visible"
              etiqueta="Nombre visible"
              ayuda={`Si lo dejás vacío se usa "${empresaNombre}".`}
              error={estado.errores.nombre_visible}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={80}
            />
            <div className="space-y-1.5">
              <Label htmlFor="logo">Logo</Label>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => entradaLogo.current?.click()}
                >
                  <ImageUp className="size-4" /> Elegir archivo
                </Button>
                <input
                  ref={entradaLogo}
                  id="logo"
                  name="logo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={alElegirLogo}
                  className="text-muted-foreground file:hidden text-sm"
                  aria-describedby="logo-ayuda"
                />
              </div>
              <p id="logo-ayuda" className="text-muted-foreground text-xs">
                PNG, JPG o WebP, hasta 512 KB. Se ve mejor cuadrado.
              </p>
              {(errorLogo ?? estado.errores.logo) && (
                <p role="alert" className="text-peligro text-xs font-medium">
                  {errorLogo ?? estado.errores.logo}
                </p>
              )}
              {inicial.logoUrl && (
                <label className="flex items-center gap-2 pt-1 text-sm">
                  <input type="checkbox" name="quitar_logo" />
                  Eliminar imagen actual
                </label>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Colores</h2>
            </CardTitle>
            <CardDescription>
              El texto sobre cada color se elige solo (blanco o negro) para
              mantener la legibilidad.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <SelectorColor
              nombre="color_primario"
              etiqueta="Color primario"
              ayuda="Botones, menú activo y foco. Debe distinguirse del fondo."
              valor={primario}
              error={errorPrimario}
              alCambiar={setPrimario}
            />
            {evaluacion?.ok && (
              <p className="text-muted-foreground text-xs">
                Contraste del texto: {evaluacion.ratioForeground.toFixed(1)}:1
                (mínimo recomendado 4.5:1)
              </p>
            )}
            <SelectorColor
              nombre="color_acento"
              etiqueta="Color de acento"
              ayuda="Acciones destacadas, como Fichar egreso."
              valor={acento}
              error={errorAcento}
              alCambiar={setAcento}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPrimario("");
                setAcento("");
              }}
            >
              <RotateCcw className="size-4" /> Restablecer colores
            </Button>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={pendiente || hayError}>
            {pendiente && <Loader2 className="size-4 animate-spin" />}
            Guardar marca
          </Button>
        </div>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Vista previa</h2>
          <div
            role="group"
            aria-label="Modo de la vista previa"
            className="bg-muted flex rounded-lg p-0.5 text-xs"
          >
            {(["claro", "oscuro"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={modo === m}
                onClick={() => setModo(m)}
                className={cn(
                  "rounded-md px-3 py-1 font-medium capitalize",
                  modo === m
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground",
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <VistaPreviaMarca
          nombre={nombreMostrado}
          logoUrl={logoLocal ?? inicial.logoUrl}
          colorPrimario={primarioAplicable}
          colorAcento={acentoAplicable}
          modo={modo}
        />
        <p className="text-muted-foreground text-xs">
          Así se verá en el panel. En modo oscuro el color primario se aclara
          automáticamente para seguir siendo legible.
        </p>
      </aside>
    </form>
  );
}
