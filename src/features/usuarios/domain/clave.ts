/** Reglas de claves: fortaleza, cambio propio y generacion de claves temporales (puras). */

export const LARGO_MIN_CLAVE = 10;
// bcrypt (GoTrue) solo considera los primeros 72 bytes.
export const LARGO_MAX_CLAVE = 72;
export const LARGO_CLAVE_TEMPORAL = 16;

const MAYUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O
const MINUSCULAS = "abcdefghijkmnopqrstuvwxyz"; // sin l
const DIGITOS = "23456789"; // sin 0 ni 1
export const ALFABETO_CLAVE = MAYUSCULAS + MINUSCULAS + DIGITOS;

const OBVIAS = [
  "password",
  "contrasena",
  "contraseña",
  "12345",
  "qwerty",
  "admin",
  "vigilancia",
];

export type EvaluacionClave = { ok: true } | { ok: false; motivos: string[] };

export function evaluarClave(clave: string): EvaluacionClave {
  const motivos: string[] = [];
  if (clave.length < LARGO_MIN_CLAVE) {
    motivos.push(`Usá al menos ${LARGO_MIN_CLAVE} caracteres.`);
  }
  if (clave.length > LARGO_MAX_CLAVE) {
    motivos.push(`Usá como máximo ${LARGO_MAX_CLAVE} caracteres.`);
  }
  if (!/[A-Z]/.test(clave)) motivos.push("Agregá una letra mayúscula.");
  if (!/[a-z]/.test(clave)) motivos.push("Agregá una letra minúscula.");
  if (!/[0-9]/.test(clave)) motivos.push("Agregá un número.");
  const baja = clave.toLowerCase();
  if (OBVIAS.some((o) => baja.includes(o))) {
    motivos.push("Evitá palabras obvias como «password» o «123456».");
  }
  return motivos.length === 0 ? { ok: true } : { ok: false, motivos };
}

export type CambioDeClave = {
  actual?: string;
  nueva?: string;
  confirmacion?: string;
};

/** Valida el formulario de cambio propio. Las claves NO se recortan. */
export function validarCambioDeClave(
  crudo: CambioDeClave,
):
  | { ok: true; valor: { actual: string; nueva: string } }
  | { ok: false; errores: Record<string, string> } {
  const actual = crudo.actual ?? "";
  const nueva = crudo.nueva ?? "";
  const errores: Record<string, string> = {};
  if (actual === "") errores.actual = "Ingresá tu contraseña actual.";
  const fuerza = evaluarClave(nueva);
  if (!fuerza.ok) {
    errores.nueva = fuerza.motivos.join(" ");
  } else if (nueva === actual) {
    errores.nueva = "La contraseña nueva tiene que ser distinta de la actual.";
  }
  if ((crudo.confirmacion ?? "") !== nueva) {
    errores.confirmacion = "Las contraseñas no coinciden.";
  }
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { actual, nueva } };
}

/** Valida la clave nueva cuando no hay clave actual (recuperacion por mail). */
export function validarClaveNueva(crudo: {
  nueva?: string;
  confirmacion?: string;
}):
  | { ok: true; valor: { nueva: string } }
  | { ok: false; errores: Record<string, string> } {
  const nueva = crudo.nueva ?? "";
  const errores: Record<string, string> = {};
  const fuerza = evaluarClave(nueva);
  if (!fuerza.ok) errores.nueva = fuerza.motivos.join(" ");
  if ((crudo.confirmacion ?? "") !== nueva) {
    errores.confirmacion = "Las contraseñas no coinciden.";
  }
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { nueva } };
}

type FuenteAleatoria = (n: number) => Uint8Array;

/** Entero uniforme en [0, maximo) por muestreo por rechazo (sin sesgo de modulo). */
function entero(maximo: number, fuente: FuenteAleatoria): number {
  const limite = 256 - (256 % maximo);
  for (;;) {
    for (const byte of fuente(16)) {
      if (byte < limite) return byte % maximo;
    }
  }
}

const elegir = (alfabeto: string, fuente: FuenteAleatoria) =>
  alfabeto[entero(alfabeto.length, fuente)];

/**
 * Clave temporal aleatoria (16 caracteres, sin ambiguos) con al menos una mayuscula, una
 * minuscula y un digito. `fuente` debe ser criptograficamente segura (crypto.getRandomValues).
 */
export function generarClaveTemporal(fuente: FuenteAleatoria): string {
  for (;;) {
    const caracteres = [
      elegir(MAYUSCULAS, fuente),
      elegir(MINUSCULAS, fuente),
      elegir(DIGITOS, fuente),
    ];
    while (caracteres.length < LARGO_CLAVE_TEMPORAL) {
      caracteres.push(elegir(ALFABETO_CLAVE, fuente));
    }
    // Fisher-Yates para que las clases garantizadas no queden siempre al principio.
    for (let i = caracteres.length - 1; i > 0; i--) {
      const j = entero(i + 1, fuente);
      [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
    }
    const clave = caracteres.join("");
    if (evaluarClave(clave).ok) return clave;
  }
}
