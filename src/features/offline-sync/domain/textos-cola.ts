import type { ItemCola, ResumenCola } from "./cola";

export type { ItemCola };

export function etiquetaItem(item: ItemCola, puntoNombre?: string | null) {
  switch (item.tipo) {
    case "fichaje":
      return `Fichaje de ${item.payload.tipo}`;
    case "escaneo":
      return `Escaneo de ${puntoNombre ?? "punto"}`;
    case "novedad":
      return "Novedad";
    case "adjunto":
      return "Foto de novedad";
  }
}

const TEXTOS: Record<string, string> = {
  turno_ya_abierto: "Ya tenías un turno abierto.",
  sin_turno_abierto: "No había un turno abierto para este registro.",
  objetivo_distinto: "El turno abierto era de otro objetivo.",
  no_autorizado: "No tenés permiso para este registro.",
  ubicacion_requerida: "Faltó la ubicación del registro.",
  foto_requerida: "El tipo de novedad exige al menos una foto.",
  tipo_inactivo: "El tipo de novedad ya no está disponible.",
  tipo_invalido: "El tipo de novedad no existe.",
  texto_requerido: "La novedad no tenía texto.",
  texto_demasiado_largo: "El texto de la novedad era demasiado largo.",
  ya_corregida: "La novedad ya fue corregida.",
  novedad_rechazada: "Su novedad fue rechazada, por eso la foto no se envió.",
  foto_perdida: "La foto ya no está en el dispositivo.",
  storage_denegado: "El servidor no aceptó la foto.",
  storage_rechazado: "El servidor rechazó la foto (tipo o tamaño).",
  adjunto_rechazado: "El servidor rechazó la foto.",
};

export function textoErrorCola(motivo: string | null): string {
  return (motivo && TEXTOS[motivo]) || "El servidor rechazó este registro.";
}

const plural = (n: number, uno: string, varios: string) =>
  `${n} ${n === 1 ? uno : varios}`;

export function resumenTexto(e: {
  online: boolean;
  sincronizando: boolean;
  resumen: Pick<ResumenCola, "pendientes" | "errores">;
}): string {
  const { pendientes, errores } = e.resumen;
  if (e.sincronizando) return "Sincronizando…";
  const partes: string[] = [];
  if (pendientes > 0) {
    partes.push(plural(pendientes, "pendiente", "pendientes") + " de enviar");
  }
  if (errores > 0) partes.push(plural(errores, "con error", "con error"));
  if (!e.online) {
    return partes.length > 0
      ? `Sin conexión · ${partes.join(" · ")}`
      : "Sin conexión · tus registros se guardan en el dispositivo";
  }
  return partes.join(" · ");
}
