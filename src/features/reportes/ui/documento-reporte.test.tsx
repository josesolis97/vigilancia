// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  coloresDeRelleno,
  textoDelPdf,
  textoPorPagina,
} from "../../../../tests/unit/pdf-texto";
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
    expect(t).toContain("Período 20/10/2026 al 23/10/2026");
    // 02:30Z del 24/10 es 23:30 del 23/10 en Buenos Aires.
    expect(t).toContain("23/10/2026 23:30 (America/Argentina/Buenos_Aires)");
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
    expect(t).toContain(
      "Por gravedad Crítica 1, Alta 0, Media 0, Informativa 1",
    );
    expect(t).toMatch(/Correcciones 1/);
    expect(t).toMatch(/Turnos registrados 2/);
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
    // Solo el turno de Beto esta abierto; el de Ana (con egreso) no.
    expect(t.match(/Sin egreso en el período/g)).toHaveLength(1);
    // Sin observaciones propias, Ana lleva las dos marcas; no un guion.
  });

  it("rondas: puntos escaneados / total, sincronizada tarde, escaneos y motivos", async () => {
    const t = await textoDelPdf(await pdf(conDatos()));
    expect(t).toContain("Ronda nocturna");
    expect(t).toContain(
      "Ronda nocturna - 23/10/2026 09:00 Ventana hasta 23/10/2026 09:35 Completa 2 de 2 puntos Sincronizada tarde",
    );
    expect(t).toContain(
      "Ronda nocturna - 23/10/2026 11:00 Ventana hasta 23/10/2026 11:35 Incompleta 1 de 2 puntos",
    );
    expect(t).toContain("2 de 2 puntos");
    expect(t).toContain("1 de 2 puntos");
    expect(t).toContain("Sincronizada tarde");
    expect(t).toContain("Válido");
    expect(t).toContain("Inválido");
    expect(t).toContain("Fuera del radio del punto");
    expect(t).toContain("80 m");
    expect(t).toContain("a 4 m, precisión 9 m"); // 4,2 m redondeado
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
    // Solo la original figura como corregida (no la correccion).
    expect(t.match(/Corregida/g)).toHaveLength(1);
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

  it("color de la banda: el de la marca, con texto legible encima", async () => {
    const oscuro = await coloresDeRelleno(await pdf(conDatos())); // #b91c1c
    expect(oscuro.slice(0, 3)).toEqual(["#b91c1c", "#ffffff", "#ffffff"]);

    const claro = vacio();
    claro.marca = { nombreVisible: null, colorPrimario: "#ffd400" };
    expect((await coloresDeRelleno(await pdf(claro))).slice(0, 3)).toEqual([
      "#ffd400",
      "#000000",
      "#000000",
    ]);

    // Sin marca: el azul por defecto del sistema.
    expect((await coloresDeRelleno(await pdf(vacio()))).slice(0, 3)).toEqual([
      "#1e3a5f",
      "#ffffff",
      "#ffffff",
    ]);
  });

  it("la gravedad critica se destaca en rojo (ademas de decirse con texto)", async () => {
    const d = conDatos();
    d.marca = { nombreVisible: null, colorPrimario: null };
    const colores = await coloresDeRelleno(await pdf(d));
    expect(colores).toContain("#b91c1c");
    const sinCriticas = conDatos();
    sinCriticas.marca = { nombreVisible: null, colorPrimario: null };
    sinCriticas.novedades = sinCriticas.novedades.map((n) => ({
      ...n,
      gravedad: "info" as const,
    }));
    expect(await coloresDeRelleno(await pdf(sinCriticas))).not.toContain(
      "#b91c1c",
    );
  });

  it("fichajes: egreso sin ingreso en el periodo y correcciones de supervisor", async () => {
    const d = vacio();
    d.fichajes = [
      {
        id: "f1",
        guardiaId: "g1",
        tipo: "egreso",
        instante: "2026-10-21T09:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: null,
      },
      {
        id: "f2",
        guardiaId: "g2",
        tipo: "ingreso",
        instante: "2026-10-22T10:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: null,
      },
      {
        id: "f3",
        guardiaId: "g2",
        tipo: "ingreso",
        instante: "2026-10-22T09:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: "f2",
      },
      {
        id: "f4",
        guardiaId: "g2",
        tipo: "egreso",
        instante: "2026-10-22T17:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: null,
      },
    ];
    const t = await textoDelPdf(await pdf(d));
    expect(t).toContain("Ingreso previo al período");
    // El egreso sin ingreso no es "sin egreso"; el turno corregido y cerrado tampoco.
    expect(t).not.toContain("Sin egreso en el período");
    expect(t).toContain(
      "Corregido: ingreso original 22/10/2026 07:00 (ingreso)",
    );
    expect(t).toContain("22/10/2026 06:00"); // el ingreso corregido (09:00Z)
    expect(t).toContain("8 h"); // 06:00 a 14:00
  });

  it("rondas: sin escaneos, abiertas y escaneo sin distancia", async () => {
    const d = vacio();
    d.rondas = [
      {
        id: "r1",
        plan: "Ronda abierta",
        inicio: "2026-10-23T20:00:00Z",
        ventanaFin: "2026-10-24T20:00:00Z",
        estado: "en_curso",
        sincronizadaTarde: false,
        puntos: [{ id: "p1", nombre: "Porton", orden: 1 }],
      },
      {
        id: "r2",
        plan: "Ronda sola",
        inicio: "2026-10-22T20:00:00Z",
        ventanaFin: "2026-10-22T20:30:00Z",
        estado: "vencida",
        sincronizadaTarde: false,
        puntos: [{ id: "p1", nombre: "Porton", orden: 1 }],
      },
    ];
    d.escaneos = [
      {
        id: "e1",
        rondaId: "r1",
        puntoId: "p1",
        guardiaId: "g1",
        instante: "2026-10-23T20:10:00Z",
        valido: false,
        motivos: [],
        distanciaM: null,
        precisionM: 9.4,
        relojSospechoso: false,
      },
    ];
    // Estado efectivo calculado con la hora de generacion (24/10 02:30Z): r1 sigue abierta.
    const t = await textoDelPdf(await pdf(d));
    expect(t).toContain("En curso / pendientes 1");
    expect(t).toContain("Vencidas 1");
    expect(t).toContain("Sin escaneos registrados.");
    expect(t).toContain("Inválido: sin detalle");
    expect(t).toContain("precisión 9 m");
    expect(t).not.toMatch(/a \d+ m, precisión 9 m/);
    expect(t).not.toContain("Sincronizada tarde");
    expect(t).not.toContain("Reloj sospechoso");
    expect(t).not.toContain("Escaneos fuera de ronda");
  });

  it("novedades: una sola entrada no figura como corregida; la cadena fuera de periodo lo aclara", async () => {
    const d = vacio();
    d.novedades = [
      {
        id: "n1",
        guardiaId: "g1",
        tipo: "Aviso",
        gravedad: "media",
        texto: "Novedad suelta",
        corrigeA: null,
        instante: "2026-10-22T15:00:00Z",
        fotos: 1,
        fotosDeclaradas: 1,
      },
      {
        id: "n2",
        guardiaId: "g1",
        tipo: "Aviso",
        gravedad: "alta",
        texto: "Original corregida",
        corrigeA: null,
        instante: "2026-10-23T15:00:00Z",
        fotos: 0,
        fotosDeclaradas: 0,
      },
      {
        id: "n3",
        guardiaId: "g2",
        tipo: "Aviso",
        gravedad: "info",
        texto: "La correccion llego despues",
        corrigeA: "n2",
        instante: "2026-10-25T15:00:00Z",
        fotos: 0,
        fotosDeclaradas: 0,
      },
    ];
    const t = await textoDelPdf(await pdf(d));
    const suelta = t.slice(
      t.indexOf("Novedad suelta") - 80,
      t.indexOf("Novedad suelta"),
    );
    expect(suelta).not.toContain("Corregida");
    expect(t).toContain("1 foto");
    expect(t).toContain("(fuera del período)");
    expect(t).toContain("Corregida");
    expect(t).toContain("Corrección");
    expect(t.indexOf("Original corregida")).toBeLessThan(
      t.indexOf("La correccion llego despues"),
    );
  });

  it("resumen: cada contador sale de su estado (conteos todos distintos)", async () => {
    const d = vacio();
    const punto = [{ id: "p1", nombre: "Porton", orden: 1 }];
    const ronda = (
      id: string,
      estado: "completa" | "incompleta" | "vencida" | "en_curso" | "pendiente",
      i: number,
    ) => ({
      id,
      plan: "Ronda",
      inicio: new Date(
        Date.parse("2026-10-22T10:00:00Z") + i * 3_600_000,
      ).toISOString(),
      // Cerradas en el pasado; las abiertas, hacia el futuro respecto de la generacion.
      ventanaFin:
        estado === "en_curso" || estado === "pendiente"
          ? "2026-10-30T00:00:00Z"
          : new Date(
              Date.parse("2026-10-22T10:30:00Z") + i * 3_600_000,
            ).toISOString(),
      estado,
      sincronizadaTarde: false,
      puntos: punto,
    });
    const estados = [
      ...Array(2).fill("completa"),
      ...Array(3).fill("incompleta"),
      ...Array(4).fill("vencida"),
      "en_curso",
      "pendiente",
    ] as const;
    d.rondas = estados.map((e, i) => ronda(`r${i}`, e, i));
    const t = await textoDelPdf(await pdf(d));
    expect(t).toContain("Rondas programadas 11");
    expect(t).toMatch(/Completas 2 /);
    expect(t).toMatch(/Incompletas 3 /);
    expect(t).toMatch(/Vencidas 4 /);
    expect(t).toContain("En curso / pendientes 2");
    expect(t).toContain("Cumplimiento 22,2 %");
  });

  it("un turno cerrado y sin marcas muestra un guion en observaciones", async () => {
    const d = vacio();
    d.fichajes = [
      {
        id: "f1",
        guardiaId: "g1",
        tipo: "ingreso",
        instante: "2026-10-22T09:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: null,
      },
      {
        id: "f2",
        guardiaId: "g1",
        tipo: "egreso",
        instante: "2026-10-22T17:00:00Z",
        fueraDeZona: false,
        precisionBaja: false,
        precisionM: 8,
        corrigeA: null,
      },
    ];
    const t = await textoDelPdf(await pdf(d));
    expect(t).toContain("8 h - Rondas");
  });
});
