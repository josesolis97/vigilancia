export const TZ_POR_DEFECTO = "America/Argentina/Buenos_Aires";

/** HH:mm (24 h) en la zona indicada; evita diferencias servidor/navegador. */
export function formatearHora(iso: string, tz = TZ_POR_DEFECTO): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(new Date(iso));
}

/** dd/MM/AAAA HH:mm en la zona indicada (reportes: el rango puede cruzar de anio). */
export function formatearFechaHoraCompleta(
  iso: string,
  tz = TZ_POR_DEFECTO,
): string {
  const partes = new Intl.DateTimeFormat("es-AR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  })
    .formatToParts(new Date(iso))
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  const dos = (v: string) => v.padStart(2, "0");
  return `${dos(partes.day)}/${dos(partes.month)}/${partes.year} ${dos(partes.hour)}:${dos(partes.minute)}`;
}

/** "AAAA-MM-DD" (dia calendario) a "dd/MM/AAAA". */
export function formatearDiaISO(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

/** dd/MM HH:mm en la zona indicada. */
export function formatearFechaHora(iso: string, tz = TZ_POR_DEFECTO): string {
  const partes = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  })
    .formatToParts(new Date(iso))
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  // es-AR puede omitir el cero inicial aun con "2-digit": se normaliza.
  const dos = (v: string) => v.padStart(2, "0");
  return `${dos(partes.day)}/${dos(partes.month)} ${dos(partes.hour)}:${dos(partes.minute)}`;
}
