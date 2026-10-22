"use client";

import { CameraOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type EscanerMotor = {
  start(): Promise<void>;
  stop(): void;
  destroy(): void;
};

export type FabricaEscaner = (
  video: HTMLVideoElement,
  onDecode: (texto: string) => void,
) => EscanerMotor;

export type CodigoCamara = "permiso_denegado" | "sin_camara" | "error";

/** Carga qr-scanner solo en el navegador y solo cuando se abre la camara. */
export const fabricaQrScanner: FabricaEscaner = (video, onDecode) => {
  let motor: Promise<import("qr-scanner").default> | null = null;
  const cargar = () =>
    (motor ??= import("qr-scanner").then(
      (m) =>
        new m.default(video, (r) => onDecode(r.data), {
          preferredCamera: "environment",
          returnDetailedScanResult: true,
          highlightScanRegion: true,
          maxScansPerSecond: 8,
        }),
    ));
  return {
    start: async () => (await cargar()).start(),
    stop: () => void motor?.then((s) => s.stop()),
    destroy: () => void motor?.then((s) => s.destroy()),
  };
};

const MENSAJES: Record<CodigoCamara, string> = {
  permiso_denegado:
    "Sin permiso de la cámara: habilitalo en los ajustes del navegador para poder escanear.",
  sin_camara: "No se encontró una cámara en este dispositivo.",
  error:
    "No se pudo iniciar la cámara. Cerrá otras apps que la usen y reintentá.",
};

function codigoDe(e: unknown): CodigoCamara {
  const nombre = e instanceof Error ? e.name : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError")
    return "permiso_denegado";
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError")
    return "sin_camara";
  return "error";
}

export function EscanerQr({
  onLeido,
  onError,
  fabrica = fabricaQrScanner,
}: {
  onLeido: (texto: string) => void;
  onError: (codigo: CodigoCamara) => void;
  fabrica?: FabricaEscaner;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<CodigoCamara | null>(null);
  // Los callbacks cambian en cada render; el motor se crea una sola vez.
  const callbacks = useRef({ onLeido, onError });
  useEffect(() => {
    callbacks.current = { onLeido, onError };
  });

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let entregado = false;
    const motor = fabrica(el, (texto) => {
      if (entregado) return;
      entregado = true;
      motor.stop();
      callbacks.current.onLeido(texto);
    });
    motor.start().catch((e: unknown) => {
      const codigo = codigoDe(e);
      setError(codigo);
      callbacks.current.onError(codigo);
    });
    return () => motor.destroy();
  }, [fabrica]);

  return (
    <div className="space-y-3">
      <div className="bg-foreground/90 relative aspect-square w-full overflow-hidden rounded-2xl">
        <video
          ref={video}
          playsInline
          muted
          className="size-full object-cover"
          aria-label="Vista de la cámara"
        />
        {error === null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-8 rounded-2xl border-4 border-white/80"
          />
        )}
      </div>
      {error !== null ? (
        <p
          role="alert"
          className="border-peligro/50 bg-peligro-suave text-peligro flex items-start gap-3 rounded-xl border-2 p-4 text-base font-medium"
        >
          <CameraOff className="size-6 shrink-0" aria-hidden="true" />
          {MENSAJES[error]}
        </p>
      ) : (
        <p className="text-muted-foreground text-center text-sm">
          Apuntá la cámara al código QR del punto de control.
        </p>
      )}
    </div>
  );
}
