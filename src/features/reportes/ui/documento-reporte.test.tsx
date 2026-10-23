// @vitest-environment node
import { describe, expect, it } from "vitest";

import { textoDelPdf, textoPorPagina } from "../../../../tests/unit/pdf-texto";
import {
  armarReporte,
  type DatosReporte,
  type ModeloReporte,
} from "../domain/reporte";
import { renderizarPdf } from "../application/generar-pdf";

const AHORA = new Date("2026-10-24T02:30:00Z"); // 23:30 AR del 23/10

const vacio = (): DatosReporte => ({
  empresa: {
    nombre: "Seguridad Norte SA",
    tz: "America/Argentina/Buenos_Aires",
  },
  marca: { nombreVisible: null, colorPrimario: null },
  objetivo: { id: "o1", nombre: "Planta Sur", direccion: "Ruta 9 km 12" },
  desde: "2026-10-20",
  hasta: "2026-10-23",
  limites: {
    inicio: "2026-10-20T03:00:00.000Z",
    fin: "2026-10-24T03:00:00.000Z",
  },
  fichajes: [],
  rondas: [],
  escaneos: [],
  novedades: [],
  guardias: { g1: "Ana Ruiz", g2: "Beto Paz" },
  puntos: { p1: "Porton", p2: "Deposito" },
});

const conDatos = (): DatosReporte => ({
  ...vacio(),
  marca: { nombreVisible: "Norte Seguridad", colorPrimario: "#b91c1c" },
  fichajes: [
    {
      id: "f1",
      guardiaId: "g1",
      tipo: "ingreso",
      instante: "2026-10-23T11:00:00Z",
      fueraDeZona: true,
      precisionBaja: false,
      precisionM: 8,
      corrigeA: null,
    },
    {
      id: "f2",
      guardiaId: "g1",
      tipo: "egreso",
      instante: "2026-10-23T19:30:00Z",
      fueraDeZona: false,
      precisionBaja: true,
      precisionM: 90,
      corrigeA: null,
    },
    {
      id: "f3",
      guardiaId: "g2",
      tipo: "ingreso",
      instante: "2026-10-24T02:30:00Z",
      fueraDeZona: false,
      precisionBaja: false,
      precisionM: 8,
      corrigeA: null,
    },
  ],
  rondas: [
    {
      id: "r1",
      plan: "Ronda nocturna",
      inicio: "2026-10-23T12:00:00Z",
      ventanaFin: "2026-10-23T12:35:00Z",
      estado: "completa",
      sincronizadaTarde: true,
      puntos: [
        { id: "p1", nombre: "Porton", orden: 1 },
        { id: "p2", nombre: "Deposito", orden: 2 },
      ],
    },
    {
      id: "r2",
      plan: "Ronda nocturna",
      inicio: "2026-10-23T14:00:00Z",
      ventanaFin: "2026-10-23T14:35:00Z",
      estado: "incompleta",
      sincronizadaTarde: false,
      puntos: [
        { id: "p1", nombre: "Porton", orden: 1 },
        { id: "p2", nombre: "Deposito", orden: 2 },
      ],
    },
  ],
  escaneos: [
    {
      id: "e1",
      rondaId: "r1",
      puntoId: "p1",
      guardiaId: "g1",
      instante: "2026-10-23T12:05:00Z",
      valido: true,
      motivos: [],
      distanciaM: 4.2,
      precisionM: 9,
      relojSospechoso: false,
    },
    {
      id: "e2",
      rondaId: "r1",
      puntoId: "p2",
      guardiaId: "g1",
      instante: "2026-10-23T12:10:00Z",
      valido: true,
      motivos: [],
      distanciaM: 6,
      precisionM: 9,
      relojSospechoso: false,
    },
    {
      id: "e3",
      rondaId: "r2",
      puntoId: "p1",
      guardiaId: "g1",
      instante: "2026-10-23T14:05:00Z",
      valido: true,
      motivos: [],
      distanciaM: 3,
      precisionM: 9,
      relojSospechoso: false,
    },
    {
      id: "e4",
      rondaId: "r2",
      puntoId: "p2",
      guardiaId: "g1",
      instante: "2026-10-23T14:08:00Z",
      valido: false,
      motivos: ["fuera_de_radio"],
      distanciaM: 80,
      precisionM: 12,
      relojSospechoso: true,
    },
    {
      id: "e5",
      rondaId: null,
      puntoId: "p1",
      guardiaId: "g1",
      instante: "2026-10-23T20:00:00Z",
      valido: false,
      motivos: ["fuera_de_ventana"],
      distanciaM: 5,
      precisionM: 9,
      relojSospechoso: false,
    },
  ],
  novedades: [
    {
      id: "n1",
      guardiaId: "g1",
      tipo: "Intrusion",
      gravedad: "critica",
      texto: "Portón forzado en el acceso norte",
      corrigeA: null,
      instante: "2026-10-23T15:00:00Z",
      fotos: 2,
      fotosDeclaradas: 3,
    },
    {
      id: "n2",
      guardiaId: "g2",
      tipo: "Aviso",
      gravedad: "info",
      texto: "Era personal de mantenimiento, sin daños",
      corrigeA: "n1",
      instante: "2026-10-23T16:00:00Z",
      fotos: 0,
      fotosDeclaradas: 0,
    },
  ],
});

async function pdf(d: DatosReporte, logo = null as never) {
  const modelo: ModeloReporte = armarReporte(d, AHORA);
  return renderizarPdf(modelo, logo);
}

describe("documento del reporte PDF (R8.2)", () => {
  it("es un PDF valido", async () => {
    const bytes = await pdf(conDatos());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(2000);
  });

  it("encabezado: empresa (marca), objetivo, rango y generacion en hora AR", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Norte Seguridad");
    expect(t).toContain("Planta Sur");
    expect(t).toContain("Ruta 9 km 12");
    expect(t).toContain("20/10/2026 al 23/10/2026");
    // 02:30Z del 24/10 es 23:30 del 23/10 en Buenos Aires.
    expect(t).toContain("23/10/2026 23:30");
  });

  it("sin marca usa el nombre de la empresa", async () => {
    const t = await textoDelPdf(await pdf(vacio()));
    expect(t).toContain("Seguridad Norte SA");
  });

  it("resumen: rondas por estado y % de cumplimiento, fichajes y novedades", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Resumen");
    expect(t).toMatch(/Rondas programadas 2/);
    expect(t).toMatch(/Completas 1/);
    expect(t).toMatch(/Incompletas 1/);
    expect(t).toMatch(/Vencidas 0/);
    expect(t).toContain("Cumplimiento 50 %");
    expect(t).toMatch(/Novedades 2/);
  });

  it("fichajes: ingreso, egreso, duracion, marcas y turno abierto", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Fichajes");
    expect(t).toContain("Ana Ruiz");
    expect(t).toContain("23/10/2026 08:00"); // 11:00Z
    expect(t).toContain("23/10/2026 16:30"); // 19:30Z
    expect(t).toContain("8 h 30 min");
    expect(t).toContain("Fuera de zona");
    expect(t).toContain("Precisión baja");
    expect(t).toContain("Beto Paz");
    expect(t).toContain("23/10/2026 23:30"); // ingreso de Beto a las 23:30 AR
    expect(t).toContain("Sin egreso");
  });

  it("rondas: puntos escaneados / total, sincronizada tarde, escaneos y motivos", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Ronda nocturna");
    expect(t).toContain("2 de 2 puntos");
    expect(t).toContain("1 de 2 puntos");
    expect(t).toContain("Sincronizada tarde");
    expect(t).toContain("Válido");
    expect(t).toContain("Inválido");
    expect(t).toContain("Fuera del radio del punto");
    expect(t).toContain("80 m");
    expect(t).toContain("Reloj sospechoso");
    expect(t).toContain("Escaneos fuera de ronda");
    expect(t).toContain("Fuera de la ventana horaria");
  });

  it("novedades: original y correccion vinculada, gravedad y fotos", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Novedades");
    expect(t).toContain("Portón forzado en el acceso norte");
    expect(t).toContain("Corregida");
    expect(t).toContain("Corrección");
    expect(t).toContain("Era personal de mantenimiento, sin daños");
    expect(t).toContain("Crítica");
    expect(t).toContain("2 fotos (1 pendiente de subir)");
    expect(t.indexOf("Portón forzado")).toBeLessThan(
      t.indexOf("Era personal de mantenimiento"),
    );
  });

  it("rango sin actividad: PDF valido con las tres secciones 'sin actividad'", async () => {
    const bytes = await pdf(vacio());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const t = await textoDelPdf(bytes);
    expect(t).toContain("Sin actividad en el período");
    expect(t).toContain("Sin actividad: no hay fichajes en el período.");
    expect(t).toContain("Sin actividad: no hay rondas en el período.");
    expect(t).toContain("Sin actividad: no hay novedades en el período.");
    expect(t).toContain("Planta Sur");
  });

  it("con actividad no muestra el aviso general de sin actividad", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).not.toContain("Sin actividad en el período");
    expect(t).not.toContain("no hay fichajes");
    expect(t).not.toContain("no hay rondas");
    expect(t).not.toContain("no hay novedades");
  });

  it("no incluye coordenadas ni datos personales", async () => {
    const d = conDatos();
    const t = await textoDelPdf(await pdf(d));
    // Ningun par lat,lng ni numeros con 4+ decimales (coordenadas crudas).
    expect(t).not.toMatch(/-?\d{1,3}\.\d{4,}/);
    for (const prohibido of ["DNI", "Teléfono", "Telefono", "Legajo", "@"]) {
      expect(t).not.toContain(prohibido);
    }
  });

  it("pagina el contenido largo y numera las paginas", async () => {
    const d = conDatos();
    d.novedades = Array.from({ length: 60 }, (_, i) => ({
      id: `nn${i}`,
      guardiaId: "g1",
      tipo: "Aviso",
      gravedad: "media" as const,
      texto: `Novedad numero ${i + 1} con un texto de relleno para ocupar espacio en la pagina`,
      corrigeA: null,
      instante: new Date(
        Date.parse("2026-10-21T12:00:00Z") + i * 3_600_000,
      ).toISOString(),
      fotos: 0,
      fotosDeclaradas: 0,
    }));
    const paginas = await textoPorPagina(await pdf(d));
    expect(paginas.length).toBeGreaterThan(2);
    const n = paginas.length;
    paginas.forEach((p, i) => {
      expect(p).toContain(`Página ${i + 1} de ${n}`);
    });
    // El encabezado completo solo en la primera; las demas llevan el nombre del objetivo.
    expect(paginas[0]).toContain("Reporte de actividad");
    expect(paginas[1]).toContain("Planta Sur");
    expect(paginas.join(" ")).toContain("Novedad numero 60");
  }, 30_000);

  it("el nombre con acentos y enie se dibuja bien", async () => {
    const d = vacio();
    d.objetivo = { ...d.objetivo, nombre: "Depósito Ñandú" };
    const t = await textoDelPdf(await pdf(d));
    expect(t).toContain("Depósito Ñandú");
  });
});
