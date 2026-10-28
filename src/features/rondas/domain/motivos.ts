import type { MotivoInvalido } from "./validar-escaneo";

export type ContextoMotivo = {
  distanciaM?: number | null;
  radioM?: number | null;
  precisionM?: number | null;
  precisionMaxM?: number | null;
};

const redondear = (n: number) => Math.round(n);

/** Explicacion en espanol, pensada para un guardia en campo (R4.5). */
export function textoMotivo(
  motivo: MotivoInvalido,
  ctx: ContextoMotivo = {},
): string {
  switch (motivo) {
    case "token_desconocido":
      return "Este código QR no es válido o el punto fue dado de baja.";
    case "sin_turno":
      return "No tenés un turno abierto. Fichá tu ingreso antes de escanear.";
    case "objetivo_incorrecto":
      return "Este punto pertenece a otro objetivo, distinto al de tu turno.";
    case "punto_ajeno":
      return "Este punto no forma parte de esta ronda.";
    case "fuera_de_radio":
      return ctx.distanciaM != null && ctx.radioM != null
        ? `Estás a ${redondear(ctx.distanciaM)} m del punto; tenés que estar a menos de ${redondear(ctx.radioM)} m.`
        : "Estás demasiado lejos del punto de control.";
    case "precision_baja":
      return ctx.precisionM != null && ctx.precisionMaxM != null
        ? `La ubicación del teléfono es poco precisa (${redondear(ctx.precisionM)} m, máximo ${redondear(ctx.precisionMaxM)} m). Salí a un lugar abierto y reintentá.`
        : "La ubicación del teléfono es poco precisa. Salí a un lugar abierto y reintentá.";
    case "sin_ubicacion":
      return "El teléfono no tiene ubicación y este punto la exige. Activá la ubicación o salí a un lugar abierto y reintentá.";
    case "ubicacion_vencida":
      return "La última ubicación del teléfono es demasiado vieja. Salí a un lugar abierto y reintentá.";
    case "fuera_de_ventana":
      return "La ronda no está dentro de su horario de ejecución.";
    case "duplicado_punto":
      return "Este punto ya quedó registrado en esta ronda.";
    case "orden_incorrecto":
      return "Esta ronda exige un orden: escaneá primero el punto que corresponde.";
  }
}

/** Etiqueta corta para tablas del panel (supervisor). */
export function etiquetaMotivo(motivo: MotivoInvalido): string {
  switch (motivo) {
    case "token_desconocido":
      return "Código desconocido o dado de baja";
    case "sin_turno":
      return "Sin turno abierto";
    case "objetivo_incorrecto":
      return "Punto de otro objetivo";
    case "punto_ajeno":
      return "Punto fuera de la ronda";
    case "fuera_de_radio":
      return "Fuera del radio del punto";
    case "precision_baja":
      return "Precisión insuficiente";
    case "sin_ubicacion":
      return "Sin ubicación";
    case "ubicacion_vencida":
      return "Ubicación vencida";
    case "fuera_de_ventana":
      return "Fuera de la ventana horaria";
    case "duplicado_punto":
      return "Punto ya registrado";
    case "orden_incorrecto":
      return "Fuera de orden";
  }
}

export function tituloResultado(valido: boolean): string {
  return valido ? "Punto registrado" : "Escaneo no válido";
}
