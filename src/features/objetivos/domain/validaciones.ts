export type ResultadoValidacion<T> =
  { ok: true; valor: T } | { ok: false; errores: Record<string, string> };

export type DatosObjetivo = {
  nombre: string;
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  radio_m: number;
};

export type DatosPunto = {
  nombre: string;
  lat: number;
  lng: number;
  radio_m: number;
  orden_sugerido: number | null;
  /** Subsuelo/sotano: el escaneo vale sin GPS (el QR prueba la presencia). */
  interior: boolean;
};

type Crudo = Record<string, string | undefined>;

const RADIO_PUNTO_DEFECTO = 30;
const RADIO_OBJETIVO_DEFECTO = 100;

function numero(valor: string | undefined): number | null {
  // Coma decimal: el teclado numerico del telefono en espanol escribe "-34,6037".
  const t = (valor ?? "").trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

function enRango(n: number, min: number, max: number): boolean {
  return n >= min && n <= max;
}

function leerLat(v: string | undefined, errores: Record<string, string>) {
  const n = numero(v);
  if (n !== null && !(Number.isFinite(n) && enRango(n, -90, 90))) {
    errores.lat = "La latitud debe estar entre -90 y 90.";
  }
  return n;
}

function leerLng(v: string | undefined, errores: Record<string, string>) {
  const n = numero(v);
  if (n !== null && !(Number.isFinite(n) && enRango(n, -180, 180))) {
    errores.lng = "La longitud debe estar entre -180 y 180.";
  }
  return n;
}

function leerRadio(
  v: string | undefined,
  defecto: number,
  errores: Record<string, string>,
) {
  const n = numero(v);
  if (n === null) return defecto;
  if (!Number.isInteger(n) || n <= 0) {
    errores.radio_m = "El radio debe ser un entero mayor a 0.";
  }
  return n;
}

export function validarObjetivo(d: Crudo): ResultadoValidacion<DatosObjetivo> {
  const errores: Record<string, string> = {};
  const nombre = (d.nombre ?? "").trim();
  if (!nombre) errores.nombre = "El nombre es obligatorio.";
  const lat = leerLat(d.lat, errores);
  const lng = leerLng(d.lng, errores);
  if (lat !== null && lng === null) errores.lng = "Falta la longitud.";
  if (lng !== null && lat === null) errores.lat = "Falta la latitud.";
  const radio_m = leerRadio(d.radio_m, RADIO_OBJETIVO_DEFECTO, errores);
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      nombre,
      direccion: (d.direccion ?? "").trim() || null,
      lat,
      lng,
      radio_m,
    },
  };
}

export function validarPunto(d: Crudo): ResultadoValidacion<DatosPunto> {
  const errores: Record<string, string> = {};
  const nombre = (d.nombre ?? "").trim();
  if (!nombre) errores.nombre = "El nombre es obligatorio.";
  const lat = leerLat(d.lat, errores);
  const lng = leerLng(d.lng, errores);
  if (lat === null) errores.lat ??= "La latitud es obligatoria.";
  if (lng === null) errores.lng ??= "La longitud es obligatoria.";
  const radio_m = leerRadio(d.radio_m, RADIO_PUNTO_DEFECTO, errores);
  const orden = numero(d.orden_sugerido);
  if (orden !== null && !Number.isInteger(orden)) {
    errores.orden_sugerido = "El orden debe ser un entero.";
  }
  if (Object.keys(errores).length > 0 || lat === null || lng === null) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    valor: {
      nombre,
      lat,
      lng,
      radio_m,
      orden_sugerido: orden,
      interior: d.interior === "on",
    },
  };
}
