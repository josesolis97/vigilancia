import { ScanLine } from "lucide-react";

type Props = {
  objetivo: string;
  punto: string;
  /** SVG ya generado por el dominio (generarQrSvg). */
  svg: string;
};

/** Tarjeta imprimible (siempre fondo blanco / tinta negra, tambien en modo oscuro). */
export function TarjetaQr({ objetivo, punto, svg }: Props) {
  return (
    <article className="break-inside-avoid rounded-xl border border-neutral-300 bg-white p-5 text-neutral-950 print:rounded-lg print:border-neutral-400">
      <p className="text-xs font-medium tracking-wider text-neutral-600 uppercase">
        {objetivo}
      </p>
      <div
        role="img"
        aria-label={`Código QR del punto ${punto}`}
        className="mx-auto my-4 aspect-square w-full max-w-64 [&>svg]:block [&>svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <h2 className="text-center text-lg leading-tight font-bold">{punto}</h2>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-neutral-700">
        <ScanLine className="size-3.5 shrink-0" aria-hidden="true" />
        Escaneá este código con la app al llegar al punto.
      </p>
    </article>
  );
}
