export type Posicion = { lat: number; lng: number; precisionM: number };

/** Puerto de ubicacion: SOLO lecturas puntuales, nunca seguimiento continuo (R3.5). */
export interface UbicacionPort {
  posicionPuntual(): Promise<Posicion>;
}

export type CodigoUbicacion = "permiso_denegado" | "no_disponible" | "timeout";

export class UbicacionError extends Error {
  readonly codigo: CodigoUbicacion;
  constructor(codigo: CodigoUbicacion, mensaje?: string) {
    super(mensaje ?? codigo);
    this.name = "UbicacionError";
    this.codigo = codigo;
  }
}

export class SinTurnoError extends Error {
  constructor() {
    super("No hay turno abierto: no se solicita ubicacion.");
    this.name = "SinTurnoError";
  }
}

export type UbicacionConGate = {
  /** Lectura puntual de ingreso/egreso: unica permitida sin turno abierto. */
  paraFichaje(): Promise<Posicion>;
  /** Escaneo/novedad: exige turno abierto (si no, no toca el puerto). */
  enTurno(): Promise<Posicion>;
};

export function crearUbicacionConGate(
  puerto: UbicacionPort,
  turnoAbierto: () => boolean,
): UbicacionConGate {
  return {
    paraFichaje: () => puerto.posicionPuntual(),
    enTurno: async () => {
      if (!turnoAbierto()) throw new SinTurnoError();
      return puerto.posicionPuntual();
    },
  };
}
