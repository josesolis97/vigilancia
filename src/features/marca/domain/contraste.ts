// Contraste WCAG 2.x para validar la marca configurable por el admin.
// Funciones puras: sin DOM ni dependencias.

export const FONDO_CLARO = "#f6f7f9";
export const FONDO_OSCURO = "#0a111e";
/** WCAG AA texto normal. */
export const MIN_TEXTO = 4.5;
/** WCAG 1.4.11 componentes de UI / indicador de foco. */
export const MIN_COMPONENTE = 3;

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Solo #RRGGBB (sin nombres, rgb(), ni 3 digitos): nada que pueda colar CSS. */
export function esHexValido(valor: string): boolean {
  return HEX.test(valor);
}

function canales(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function aHex([r, g, b]: [number, number, number]): string {
  const h = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Luminancia relativa segun WCAG (sRGB linealizado). */
export function luminanciaRelativa(hex: string): number {
  const [r, g, b] = canales(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razon de contraste (1..21), simetrica. */
export function razonContraste(a: string, b: string): number {
  const la = luminanciaRelativa(a);
  const lb = luminanciaRelativa(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Foreground automatico: blanco o negro, el que mas contraste da. */
export function colorSobre(fondo: string): "#ffffff" | "#000000" {
  return razonContraste(fondo, "#ffffff") >= razonContraste(fondo, "#000000")
    ? "#ffffff"
    : "#000000";
}

/** Regla de legibilidad de texto: el par debe llegar a 4.5:1. */
export function validarParDeColores(
  fondo: string,
  texto: string,
  minimo: number = MIN_TEXTO,
): { ok: boolean; ratio: number } {
  const ratio = razonContraste(fondo, texto);
  return { ok: ratio >= minimo, ratio };
}

export type EvaluacionColor = {
  ok: boolean;
  foreground: "#ffffff" | "#000000";
  ratioForeground: number;
  ratioFondo: number;
  motivos: string[];
};

/**
 * Evalua un color primario: (1) su texto automatico debe leerse (>= 4.5:1) y
 * (2) debe distinguirse del fondo claro de la app (>= 3:1), porque tambien se usa
 * como borde de foco y item activo. El modo oscuro se deriva aparte.
 */
export function evaluarPrimario(
  hex: string,
  fondoClaro: string = FONDO_CLARO,
): EvaluacionColor {
  if (!esHexValido(hex)) {
    return {
      ok: false,
      foreground: "#ffffff",
      ratioForeground: 0,
      ratioFondo: 0,
      motivos: ["Formato inválido: usá un color #RRGGBB."],
    };
  }
  const foreground = colorSobre(hex);
  const ratioForeground = razonContraste(hex, foreground);
  const ratioFondo = razonContraste(hex, fondoClaro);
  const motivos: string[] = [];
  if (ratioForeground < MIN_TEXTO) {
    motivos.push(
      `El texto sobre este color no se lee bien (contraste ${ratioForeground.toFixed(1)}:1, mínimo ${MIN_TEXTO}:1).`,
    );
  }
  if (ratioFondo < MIN_COMPONENTE) {
    motivos.push(
      `Es demasiado claro: sobre el fondo de la app apenas se distingue (contraste ${ratioFondo.toFixed(1)}:1, mínimo ${MIN_COMPONENTE}:1).`,
    );
  }
  return {
    ok: motivos.length === 0,
    foreground,
    ratioForeground,
    ratioFondo,
    motivos,
  };
}

/** Mezcla con blanco, de a pasos, hasta contrastar con el fondo oscuro. */
export function aclararParaFondoOscuro(
  hex: string,
  fondo: string = FONDO_OSCURO,
  minimo: number = MIN_TEXTO,
): string {
  if (razonContraste(hex, fondo) >= minimo) return hex;
  const base = canales(hex);
  for (let t = 0.04; t <= 1.0001; t += 0.04) {
    const mezcla = aHex(
      base.map((c) => c + (255 - c) * t) as [number, number, number],
    );
    if (razonContraste(mezcla, fondo) >= minimo) return mezcla;
  }
  return "#ffffff";
}
