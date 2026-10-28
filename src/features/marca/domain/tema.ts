import {
  aclararParaFondoOscuro,
  colorSobre,
  esHexValido,
  evaluarPrimario,
} from "./contraste";

export type MarcaConfig = {
  nombreVisible: string | null;
  logoPath: string | null;
  colorPrimario: string | null;
  colorAcento: string | null;
};

type Variables = Record<string, string>;

function paraPrimario(hex: string, foreground: string): Variables {
  return {
    "--primary": hex,
    "--primary-foreground": foreground,
    "--ring": hex,
    "--sidebar-primary": hex,
    "--sidebar-primary-foreground": foreground,
    "--sidebar-ring": hex,
  };
}

/**
 * Variables CSS de marca (claro/oscuro). Solo emite lo valido; lo demas queda con el
 * tema por defecto. Los valores salen de #RRGGBB validado, nunca de texto libre.
 */
export function variablesDeMarca(marca: MarcaConfig | null): {
  claro: Variables;
  oscuro: Variables;
} {
  const claro: Variables = {};
  const oscuro: Variables = {};
  const primario = marca?.colorPrimario;
  if (primario && evaluarPrimario(primario).ok) {
    Object.assign(claro, paraPrimario(primario, colorSobre(primario)));
    const oscurecido = aclararParaFondoOscuro(primario);
    Object.assign(oscuro, paraPrimario(oscurecido, colorSobre(oscurecido)));
  }
  const acento = marca?.colorAcento;
  if (acento && esHexValido(acento)) {
    const par = {
      "--acento": acento,
      "--acento-foreground": colorSobre(acento),
    };
    Object.assign(claro, par);
    Object.assign(oscuro, par);
  }
  return { claro, oscuro };
}

const aDeclaraciones = (v: Variables) =>
  Object.entries(v)
    .map(([k, valor]) => `${k}:${valor};`)
    .join("");

/** Texto CSS para inyectar en <style>; vacio si no hay nada que sobreescribir. */
export function cssDeMarca(marca: MarcaConfig | null): string {
  const { claro, oscuro } = variablesDeMarca(marca);
  if (Object.keys(claro).length === 0 && Object.keys(oscuro).length === 0) {
    return "";
  }
  return `:root{${aDeclaraciones(claro)}}.dark{${aDeclaraciones(oscuro)}}`;
}
