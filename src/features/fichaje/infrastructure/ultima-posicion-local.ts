import type {
  PosicionFechada,
  UltimaPosicionPort,
} from "../application/ubicacion-port";

/** Prefijo `vigilancia:`: MenuUsuario lo borra al cerrar sesion. */
const CLAVE = "vigilancia:ultima-posicion";

function almacen(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function esPosicionFechada(v: unknown): v is PosicionFechada {
  const p = v as Partial<PosicionFechada> | null;
  return (
    typeof p?.lat === "number" &&
    typeof p.lng === "number" &&
    typeof p.precisionM === "number" &&
    typeof p.en === "string" &&
    !Number.isNaN(Date.parse(p.en))
  );
}

/** Ultima posicion en localStorage. Sin almacenamiento disponible no recuerda nada. */
export const ultimaPosicionLocal: UltimaPosicionPort = {
  leer() {
    try {
      const v: unknown = JSON.parse(almacen()?.getItem(CLAVE) ?? "null");
      return esPosicionFechada(v) ? v : null;
    } catch {
      return null;
    }
  },
  guardar(p) {
    try {
      almacen()?.setItem(CLAVE, JSON.stringify(p));
    } catch {
      // Modo privado o cuota llena: sin respaldo, el escaneo sigue funcionando.
    }
  },
};
