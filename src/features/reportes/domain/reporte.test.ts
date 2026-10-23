import { describe, expect, it } from "vitest";

import {
  armarReporte,
  estadoEfectivo,
  porcentajeCumplimiento,
  type DatosReporte,
  type EscaneoFila,
  type FichajeFila,
  type NovedadFila,
  type RondaFila,
} from "./reporte";

const AHORA = new Date("2026-10-23T18:00:00Z");

const base = (): DatosReporte => ({
  empresa: { nombre: "Seguridad Norte", tz: "America/Argentina/Buenos_Aires" },
  marca: { nombreVisible: null, colorPrimario: null },
  objetivo: { id: "o1", nombre: "Planta Sur", direccion: "Ruta 9 km 12" },
  desde: "2026-10-23",
  hasta: "2026-10-23",
  limites: {
    inicio: "2026-10-23T03:00:00.000Z",
    fin: "2026-10-24T03:00:00.000Z",
  },
  fichajes: [],
  rondas: [],
  escaneos: [],
  novedades: [],
  guardias: { g1: "Ana Ruiz", g2: "Beto Paz" },
  puntos: { p1: "Porton", p2: "Deposito", p3: "Muelle", p4: "Oficina" },
});

const fich = (
  id: string,
  tipo: "ingreso" | "egreso",
  instante: string,
  extra: Partial<FichajeFila> = {},
): FichajeFila => ({
  id,
  guardiaId: "g1",
  tipo,
  instante,
  fueraDeZona: false,
  precisionBaja: false,
  precisionM: 8,
  corrigeA: null,
  ...extra,
});

const ronda = (id: string, extra: Partial<RondaFila> = {}): RondaFila => ({
  id,
  plan: "Ronda nocturna",
  inicio: "2026-10-23T10:00:00Z",
  ventanaFin: "2026-10-23T11:00:00Z",
  estado: "pendiente",
  sincronizadaTarde: false,
  puntos: [
    { id: "p1", nombre: "Porton", orden: 1 },
    { id: "p2", nombre: "Deposito", orden: 2 },
  ],
  ...extra,
});

const esc = (
  id: string,
  rondaId: string | null,
  puntoId: string | null,
  extra: Partial<EscaneoFila> = {},
): EscaneoFila => ({
  id,
  rondaId,
  puntoId,
  guardiaId: "g1",
  instante: "2026-10-23T10:05:00Z",
  valido: true,
  motivos: [],
  distanciaM: 4,
  precisionM: 9,
  relojSospechoso: false,
  ...extra,
});

const nov = (
  id: string,
  instante: string,
  extra: Partial<NovedadFila> = {},
): NovedadFila => ({
  id,
  guardiaId: "g1",
  tipo: "Intrusion",
  gravedad: "alta",
  texto: "Se encontro un portón abierto",
  corrigeA: null,
  instante,
  fotos: 0,
  fotosDeclaradas: 0,
  ...extra,
});

describe("estadoEfectivo (mismo criterio que panel_rondas_hoy)", () => {
  const ahora = new Date("2026-10-23T12:00:00Z");
  const fin = "2026-10-23T11:00:00Z";
  it("pendiente con la ventana cerrada es vencida", () => {
    expect(estadoEfectivo("pendiente", fin, ahora)).toBe("vencida");
  });
  it("en_curso con la ventana cerrada es incompleta", () => {
    expect(estadoEfectivo("en_curso", fin, ahora)).toBe("incompleta");
  });
  it("con la ventana abierta no cambia", () => {
    expect(estadoEfectivo("pendiente", "2026-10-23T13:00:00Z", ahora)).toBe(
      "pendiente",
    );
    expect(estadoEfectivo("en_curso", "2026-10-23T13:00:00Z", ahora)).toBe(
      "en_curso",
    );
  });
  it("los estados finales no cambian", () => {
    for (const e of ["completa", "incompleta", "vencida"] as const) {
      expect(estadoEfectivo(e, fin, ahora)).toBe(e);
    }
  });
  it("a la hora exacta de fin la ventana aun no cerro", () => {
    expect(estadoEfectivo("pendiente", fin, new Date(fin))).toBe("pendiente");
  });
});

describe("porcentajeCumplimiento", () => {
  const conteo = (c: number, i: number, v: number, p = 0, e = 0) => ({
    completa: c,
    incompleta: i,
    vencida: v,
    pendiente: p,
    en_curso: e,
  });
  it("completas sobre las rondas ya exigibles (cerradas)", () => {
    expect(porcentajeCumplimiento(conteo(3, 1, 0))).toBe(75);
    expect(porcentajeCumplimiento(conteo(1, 1, 1))).toBe(33.3);
    expect(porcentajeCumplimiento(conteo(2, 0, 1))).toBe(66.7);
  });
  it("las rondas aun abiertas no cuentan en contra", () => {
    expect(porcentajeCumplimiento(conteo(2, 0, 0, 5, 3))).toBe(100);
  });
  it("sin rondas exigibles es null (no 0 ni 100)", () => {
    expect(porcentajeCumplimiento(conteo(0, 0, 0))).toBeNull();
    expect(porcentajeCumplimiento(conteo(0, 0, 0, 2, 1))).toBeNull();
  });
  it("0% cuando ninguna se completo", () => {
    expect(porcentajeCumplimiento(conteo(0, 2, 2))).toBe(0);
  });
});

describe("armarReporte: encabezado", () => {
  it("copia empresa, objetivo, rango y hora de generacion", () => {
    const m = armarReporte(base(), AHORA);
    expect(m.encabezado).toMatchObject({
      empresa: "Seguridad Norte",
      objetivo: "Planta Sur",
      direccion: "Ruta 9 km 12",
      desde: "2026-10-23",
      hasta: "2026-10-23",
      generadoEn: AHORA.toISOString(),
      tz: "America/Argentina/Buenos_Aires",
    });
  });

  it("usa el nombre visible de la marca si existe y el de la empresa si no", () => {
    const d = base();
    d.marca = { nombreVisible: "Norte Seguridad SA", colorPrimario: null };
    expect(armarReporte(d, AHORA).encabezado.empresa).toBe(
      "Norte Seguridad SA",
    );
    d.marca = { nombreVisible: "   ", colorPrimario: null };
    expect(armarReporte(d, AHORA).encabezado.empresa).toBe("Seguridad Norte");
  });

  it("color primario de marca valido; invalido o ausente = color por defecto", () => {
    const d = base();
    const defecto = armarReporte(d, AHORA).encabezado.color;
    expect(defecto).toBe("#1e3a5f");
    d.marca = { nombreVisible: null, colorPrimario: "#B91C1C" };
    expect(armarReporte(d, AHORA).encabezado.color).toBe("#b91c1c");
    d.marca = { nombreVisible: null, colorPrimario: "rojo" };
    expect(armarReporte(d, AHORA).encabezado.color).toBe(defecto);
    for (const malo of [
      "url(x)",
      "#b91c1cff",
      "x#b91c1c",
      "#b91c1c;x",
      "#b91c1",
    ]) {
      d.marca = { nombreVisible: null, colorPrimario: malo };
      expect(armarReporte(d, AHORA).encabezado.color).toBe(defecto);
    }
  });
});

describe("armarReporte: fichajes", () => {
  it("empareja ingreso y egreso con la duracion y los marcadores", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "ingreso", "2026-10-23T09:00:00Z", { fueraDeZona: true }),
      fich("f2", "egreso", "2026-10-23T17:30:00Z", { precisionBaja: true }),
    ];
    const { turnos } = armarReporte(d, AHORA).fichajes;
    expect(turnos).toEqual([
      {
        guardia: "Ana Ruiz",
        ingreso: "2026-10-23T09:00:00Z",
        egreso: "2026-10-23T17:30:00Z",
        duracionMin: 510,
        fueraDeZona: true,
        precisionBaja: true,
        correcciones: [],
      },
    ]);
  });

  it("un ingreso sin egreso queda abierto, sin duracion", () => {
    const d = base();
    d.fichajes = [fich("f1", "ingreso", "2026-10-23T22:00:00Z")];
    const [t] = armarReporte(d, AHORA).fichajes.turnos;
    expect(t).toMatchObject({
      ingreso: "2026-10-23T22:00:00Z",
      egreso: null,
      duracionMin: null,
    });
  });

  it("un egreso sin ingreso en el rango queda con ingreso nulo", () => {
    const d = base();
    d.fichajes = [fich("f2", "egreso", "2026-10-23T06:00:00Z")];
    const [t] = armarReporte(d, AHORA).fichajes.turnos;
    expect(t).toMatchObject({
      ingreso: null,
      egreso: "2026-10-23T06:00:00Z",
      duracionMin: null,
    });
  });

  it("separa los turnos de cada guardia y los ordena por hora", () => {
    const d = base();
    d.fichajes = [
      fich("f3", "ingreso", "2026-10-23T14:00:00Z", { guardiaId: "g2" }),
      fich("f4", "egreso", "2026-10-23T20:00:00Z", { guardiaId: "g2" }),
      fich("f1", "ingreso", "2026-10-23T08:00:00Z"),
      fich("f2", "egreso", "2026-10-23T12:00:00Z"),
      fich("f5", "ingreso", "2026-10-23T22:00:00Z"),
    ];
    const turnos = armarReporte(d, AHORA).fichajes.turnos;
    expect(turnos.map((t) => [t.guardia, t.ingreso, t.duracionMin])).toEqual([
      ["Ana Ruiz", "2026-10-23T08:00:00Z", 240],
      ["Beto Paz", "2026-10-23T14:00:00Z", 360],
      ["Ana Ruiz", "2026-10-23T22:00:00Z", null],
    ]);
  });

  it("turnos que empiezan a la misma hora: orden alfabetico por guardia", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "ingreso", "2026-10-23T08:00:00Z", { guardiaId: "g2" }),
      fich("f2", "ingreso", "2026-10-23T08:00:00Z", { guardiaId: "g1" }),
    ];
    const turnos = armarReporte(d, AHORA).fichajes.turnos;
    expect(turnos.map((t) => t.guardia)).toEqual(["Ana Ruiz", "Beto Paz"]);
  });

  it("la correccion reemplaza al original y deja constancia", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "ingreso", "2026-10-23T09:00:00Z"),
      fich("f2", "egreso", "2026-10-23T17:00:00Z"),
      fich("f3", "ingreso", "2026-10-23T08:30:00Z", { corrigeA: "f1" }),
    ];
    const { turnos } = armarReporte(d, AHORA).fichajes;
    expect(turnos).toHaveLength(1);
    expect(turnos[0]).toMatchObject({
      ingreso: "2026-10-23T08:30:00Z",
      duracionMin: 510,
      correcciones: [
        {
          evento: "ingreso",
          original: { tipo: "ingreso", instante: "2026-10-23T09:00:00Z" },
        },
      ],
    });
  });

  it("una correccion cuyo original no esta en los datos no revienta", () => {
    const d = base();
    d.fichajes = [
      fich("f3", "ingreso", "2026-10-23T08:30:00Z", { corrigeA: "fuera" }),
    ];
    const [t] = armarReporte(d, AHORA).fichajes.turnos;
    expect(t.correcciones).toEqual([{ evento: "ingreso", original: null }]);
  });

  it("una correccion puede cambiar el tipo (ingreso mal marcado como egreso)", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "egreso", "2026-10-23T09:00:00Z"),
      fich("f2", "egreso", "2026-10-23T17:00:00Z"),
      fich("f3", "ingreso", "2026-10-23T09:00:00Z", { corrigeA: "f1" }),
    ];
    const [t] = armarReporte(d, AHORA).fichajes.turnos;
    expect(t).toMatchObject({ duracionMin: 480 });
    expect(t.correcciones[0].original).toMatchObject({ tipo: "egreso" });
  });

  it("dos ingresos seguidos: el primero queda abierto", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "ingreso", "2026-10-23T08:00:00Z"),
      fich("f2", "ingreso", "2026-10-23T09:00:00Z"),
      fich("f3", "egreso", "2026-10-23T10:00:00Z"),
    ];
    const turnos = armarReporte(d, AHORA).fichajes.turnos;
    expect(turnos.map((t) => [t.ingreso, t.egreso])).toEqual([
      ["2026-10-23T08:00:00Z", null],
      ["2026-10-23T09:00:00Z", "2026-10-23T10:00:00Z"],
    ]);
  });

  it("ingreso y egreso en el mismo instante: el ingreso va primero", () => {
    const d = base();
    d.fichajes = [
      fich("a-egreso", "egreso", "2026-10-23T09:00:00Z"),
      fich("z-ingreso", "ingreso", "2026-10-23T09:00:00Z"),
    ];
    const { turnos } = armarReporte(d, AHORA).fichajes;
    expect(turnos).toHaveLength(1);
    expect(turnos[0]).toMatchObject({ duracionMin: 0 });
  });

  it("sin fichajes: sin actividad", () => {
    const f = armarReporte(base(), AHORA).fichajes;
    expect(f.turnos).toEqual([]);
    expect(f.sinActividad).toBe(true);
  });

  it("con fichajes no es sin actividad", () => {
    const d = base();
    d.fichajes = [fich("f1", "ingreso", "2026-10-23T08:00:00Z")];
    expect(armarReporte(d, AHORA).fichajes.sinActividad).toBe(false);
  });

  it("guardia desconocido (sin nombre) se muestra como 'Guardia'", () => {
    const d = base();
    d.fichajes = [
      fich("f1", "ingreso", "2026-10-23T08:00:00Z", { guardiaId: "zz" }),
    ];
    expect(armarReporte(d, AHORA).fichajes.turnos[0].guardia).toBe("Guardia");
  });
});

describe("armarReporte: rondas", () => {
  it("cuenta por estado efectivo y calcula el cumplimiento", () => {
    const d = base();
    d.rondas = [
      ronda("r1", { estado: "completa" }),
      ronda("r2", { estado: "incompleta" }),
      ronda("r3", { estado: "pendiente" }), // ventana cerrada: vencida
      ronda("r4", { estado: "pendiente", ventanaFin: "2026-10-23T23:00:00Z" }),
    ];
    const r = armarReporte(d, AHORA).rondas;
    expect(r.total).toBe(4);
    expect(r.porEstado).toEqual({
      completa: 1,
      incompleta: 1,
      vencida: 1,
      pendiente: 1,
      en_curso: 0,
    });
    expect(r.cumplimientoPct).toBe(33.3);
    expect(r.sinActividad).toBe(false);
  });

  it("puntos escaneados cuenta puntos validos distintos de la ronda", () => {
    const d = base();
    d.rondas = [ronda("r1", { estado: "en_curso" })];
    d.escaneos = [
      esc("e1", "r1", "p1"),
      esc("e2", "r1", "p1", { valido: false, motivos: ["duplicado_punto"] }),
      esc("e3", "r1", "p2", { valido: false, motivos: ["fuera_de_radio"] }),
    ];
    const [r] = armarReporte(d, AHORA).rondas.detalle;
    expect(r.puntosOk).toBe(1);
    expect(r.puntosTotal).toBe(2);
  });

  it("un escaneo valido de un punto fuera del snapshot no cuenta", () => {
    const d = base();
    d.rondas = [ronda("r1", { estado: "en_curso" })]; // puntos p1 y p2
    d.escaneos = [esc("e1", "r1", "p1"), esc("e2", "r1", "p3")];
    expect(armarReporte(d, AHORA).rondas.detalle[0].puntosOk).toBe(1);
  });

  it("un punto escaneado valido dos veces cuenta una vez", () => {
    const d = base();
    d.rondas = [ronda("r1")];
    d.escaneos = [esc("e1", "r1", "p1"), esc("e2", "r1", "p1")];
    expect(armarReporte(d, AHORA).rondas.detalle[0].puntosOk).toBe(1);
  });

  it("los escaneos validos de otra ronda no cuentan", () => {
    const d = base();
    d.rondas = [ronda("r1"), ronda("r2", { inicio: "2026-10-23T12:00:00Z" })];
    d.escaneos = [esc("e1", "r2", "p1"), esc("e2", "r2", "p2")];
    const det = armarReporte(d, AHORA).rondas.detalle;
    expect(det.find((r) => r.id === "r1")?.puntosOk).toBe(0);
    expect(det.find((r) => r.id === "r2")?.puntosOk).toBe(2);
  });

  it("ronda completada por escaneos sincronizados tarde muestra N de N", () => {
    const d = base();
    d.rondas = [ronda("r1", { estado: "completa", sincronizadaTarde: true })];
    d.escaneos = [
      esc("e1", "r1", "p1", { instante: "2026-10-23T10:10:00Z" }),
      esc("e2", "r1", "p2", { instante: "2026-10-23T10:20:00Z" }),
    ];
    const [r] = armarReporte(d, AHORA).rondas.detalle;
    expect(r).toMatchObject({
      estado: "completa",
      puntosOk: 2,
      puntosTotal: 2,
      sincronizadaTarde: true,
    });
  });

  it("el detalle lista los escaneos con resultado y motivos legibles, en orden de hora", () => {
    const d = base();
    d.rondas = [ronda("r1", { estado: "en_curso" })];
    d.escaneos = [
      esc("e2", "r1", "p2", {
        instante: "2026-10-23T10:20:00Z",
        valido: false,
        motivos: ["fuera_de_radio", "precision_baja"],
        distanciaM: 80,
        precisionM: 70,
        relojSospechoso: true,
      }),
      esc("e1", "r1", "p1", { instante: "2026-10-23T10:05:00Z" }),
    ];
    const [r] = armarReporte(d, AHORA).rondas.detalle;
    expect(r.escaneos).toEqual([
      {
        id: "e1",
        instante: "2026-10-23T10:05:00Z",
        punto: "Porton",
        guardia: "Ana Ruiz",
        valido: true,
        motivos: [],
        distanciaM: 4,
        precisionM: 9,
        relojSospechoso: false,
      },
      {
        id: "e2",
        instante: "2026-10-23T10:20:00Z",
        punto: "Deposito",
        guardia: "Ana Ruiz",
        valido: false,
        motivos: ["Fuera del radio del punto", "Precisión insuficiente"],
        distanciaM: 80,
        precisionM: 70,
        relojSospechoso: true,
      },
    ]);
  });

  it("el nombre del punto sale del snapshot de la ronda (aunque se haya renombrado despues)", () => {
    const d = base();
    d.rondas = [ronda("r1")];
    d.puntos = { ...d.puntos, p1: "Portón principal (nuevo nombre)" };
    d.escaneos = [esc("e1", "r1", "p1")];
    expect(armarReporte(d, AHORA).rondas.detalle[0].escaneos[0].punto).toBe(
      "Porton",
    );
  });

  it("un escaneo de un guardia desconocido muestra Guardia", () => {
    const d = base();
    d.rondas = [ronda("r1")];
    d.escaneos = [esc("e1", "r1", "p1", { guardiaId: "zz" })];
    expect(armarReporte(d, AHORA).rondas.detalle[0].escaneos[0].guardia).toBe(
      "Guardia",
    );
  });

  it("un motivo desconocido se muestra tal cual", () => {
    const d = base();
    d.rondas = [ronda("r1")];
    d.escaneos = [esc("e1", "r1", "p1", { valido: false, motivos: ["raro"] })];
    expect(
      armarReporte(d, AHORA).rondas.detalle[0].escaneos[0].motivos,
    ).toEqual(["raro"]);
  });

  it("las rondas se ordenan por hora de inicio", () => {
    const d = base();
    d.rondas = [
      ronda("r2", { inicio: "2026-10-23T14:00:00Z" }),
      ronda("r1", { inicio: "2026-10-23T10:00:00Z" }),
    ];
    expect(armarReporte(d, AHORA).rondas.detalle.map((r) => r.id)).toEqual([
      "r1",
      "r2",
    ]);
  });

  it("escaneos sin ronda se informan aparte, ordenados y con punto o 'Desconocido'", () => {
    const d = base();
    d.escaneos = [
      esc("e2", null, null, {
        instante: "2026-10-23T12:00:00Z",
        valido: false,
        motivos: ["token_desconocido"],
      }),
      esc("e1", null, "p3", {
        instante: "2026-10-23T11:00:00Z",
        valido: false,
        motivos: ["fuera_de_ventana"],
      }),
    ];
    const r = armarReporte(d, AHORA).rondas;
    expect(r.escaneosFueraDeRonda.map((e) => [e.id, e.punto])).toEqual([
      ["e1", "Muelle"],
      ["e2", "Punto desconocido"],
    ]);
    expect(r.sinActividad).toBe(false);
  });

  it("sin rondas ni escaneos: sin actividad y cumplimiento nulo", () => {
    const r = armarReporte(base(), AHORA).rondas;
    expect(r.total).toBe(0);
    expect(r.cumplimientoPct).toBeNull();
    expect(r.sinActividad).toBe(true);
  });
});

describe("armarReporte: novedades", () => {
  it("lista en orden cronologico con gravedad y cuenta por gravedad", () => {
    const d = base();
    d.novedades = [
      nov("n2", "2026-10-23T15:00:00Z", { gravedad: "critica" }),
      nov("n1", "2026-10-23T12:00:00Z", { gravedad: "info" }),
      nov("n3", "2026-10-23T18:00:00Z", { gravedad: "info" }),
    ];
    const n = armarReporte(d, AHORA).novedades;
    expect(n.cadenas.map((c) => c.miembros[0].id)).toEqual(["n1", "n2", "n3"]);
    expect(n.total).toBe(3);
    expect(n.porGravedad).toEqual({ info: 2, media: 0, alta: 0, critica: 1 });
    expect(n.sinActividad).toBe(false);
  });

  it("una novedad corregida muestra la original y su correccion en cadena", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-23T12:00:00Z", { texto: "Portón abierto" }),
      nov("n2", "2026-10-23T13:00:00Z", {
        corrigeA: "n1",
        texto: "Portón cerrado, falsa alarma",
        gravedad: "info",
      }),
    ];
    const n = armarReporte(d, AHORA).novedades;
    expect(n.cadenas).toHaveLength(1);
    expect(n.cadenas[0].miembros.map((m) => [m.id, m.esCorreccion])).toEqual([
      ["n1", false],
      ["n2", true],
    ]);
    expect(n.cadenas[0].miembros[0].texto).toBe("Portón abierto");
    expect(n.cadenas[0].miembros[1].texto).toBe("Portón cerrado, falsa alarma");
    expect(n.total).toBe(2);
    expect(n.correcciones).toBe(1);
  });

  it("cadenas de varias correcciones quedan completas y en orden", () => {
    const d = base();
    d.novedades = [
      nov("n3", "2026-10-23T14:00:00Z", { corrigeA: "n2" }),
      nov("n1", "2026-10-23T12:00:00Z"),
      nov("n2", "2026-10-23T13:00:00Z", { corrigeA: "n1" }),
    ];
    const [c] = armarReporte(d, AHORA).novedades.cadenas;
    expect(c.miembros.map((m) => m.id)).toEqual(["n1", "n2", "n3"]);
  });

  it("la correccion posterior al rango se incluye y se marca fuera de rango", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-23T12:00:00Z"),
      nov("n2", "2026-10-24T15:00:00Z", { corrigeA: "n1" }),
    ];
    const [c] = armarReporte(d, AHORA).novedades.cadenas;
    expect(c.miembros.map((m) => [m.id, m.fueraDeRango])).toEqual([
      ["n1", false],
      ["n2", true],
    ]);
  });

  it("la original previa al rango acompana a una correccion dentro del rango", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-22T12:00:00Z"),
      nov("n2", "2026-10-23T12:00:00Z", { corrigeA: "n1" }),
    ];
    const n = armarReporte(d, AHORA).novedades;
    expect(n.cadenas[0].miembros.map((m) => [m.id, m.fueraDeRango])).toEqual([
      ["n1", true],
      ["n2", false],
    ]);
    // Solo se cuentan las del rango.
    expect(n.total).toBe(1);
    expect(n.correcciones).toBe(1);
  });

  it("el limite superior del rango es exclusivo y el inferior inclusivo", () => {
    const d = base();
    d.novedades = [
      nov("a", "2026-10-23T03:00:00.000Z"),
      nov("b", "2026-10-24T03:00:00.000Z", { corrigeA: "a" }),
    ];
    const [c] = armarReporte(d, AHORA).novedades.cadenas;
    expect(c.miembros.map((m) => m.fueraDeRango)).toEqual([false, true]);
  });

  it("una cadena enteramente fuera del rango no se lista", () => {
    const d = base();
    d.novedades = [nov("n1", "2026-10-20T12:00:00Z")];
    const n = armarReporte(d, AHORA).novedades;
    expect(n.cadenas).toEqual([]);
    expect(n.total).toBe(0);
    expect(n.sinActividad).toBe(true);
  });

  it("cuenta fotos y las pendientes de subir", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-23T12:00:00Z", { fotos: 2, fotosDeclaradas: 3 }),
      nov("n2", "2026-10-23T13:00:00Z", { fotos: 1, fotosDeclaradas: 1 }),
      nov("n3", "2026-10-23T14:00:00Z", { fotos: 0, fotosDeclaradas: 0 }),
    ];
    const m = armarReporte(d, AHORA).novedades.cadenas.map(
      (c) => c.miembros[0],
    );
    expect(m.map((x) => [x.fotos, x.fotosPendientes])).toEqual([
      [2, 1],
      [1, 0],
      [0, 0],
    ]);
  });

  it("una correccion cuya original no esta en los datos se lista igual", () => {
    const d = base();
    d.novedades = [
      nov("n2", "2026-10-23T12:00:00Z", { corrigeA: "n-ausente" }),
    ];
    const n = armarReporte(d, AHORA).novedades;
    expect(n.cadenas).toHaveLength(1);
    expect(n.cadenas[0].miembros[0]).toMatchObject({
      id: "n2",
      esCorreccion: true,
    });
    expect(n.total).toBe(1);
  });

  it("muestra el nombre del guardia y el del tipo; sin nombre, Guardia", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-23T12:00:00Z"),
      nov("n2", "2026-10-23T13:00:00Z", { guardiaId: "zz" }),
    ];
    const m = armarReporte(d, AHORA).novedades.cadenas.map(
      (c) => c.miembros[0],
    );
    expect(m.map((x) => x.guardia)).toEqual(["Ana Ruiz", "Guardia"]);
    expect(m[0].tipo).toBe("Intrusion");
  });

  it("mas fotos subidas que declaradas: ninguna pendiente (no negativo)", () => {
    const d = base();
    d.novedades = [
      nov("n1", "2026-10-23T12:00:00Z", { fotos: 3, fotosDeclaradas: 1 }),
    ];
    const [m] = armarReporte(d, AHORA).novedades.cadenas[0].miembros;
    expect(m.fotosPendientes).toBe(0);
  });

  it("sin novedades: sin actividad", () => {
    const n = armarReporte(base(), AHORA).novedades;
    expect(n.cadenas).toEqual([]);
    expect(n.total).toBe(0);
    expect(n.sinActividad).toBe(true);
  });
});

describe("armarReporte: sin actividad global (R8.4)", () => {
  it("rango vacio: todo vacio y sinActividad", () => {
    const m = armarReporte(base(), AHORA);
    expect(m.sinActividad).toBe(true);
  });

  it("con cualquier actividad deja de serlo", () => {
    const d = base();
    d.novedades = [nov("n1", "2026-10-23T12:00:00Z")];
    expect(armarReporte(d, AHORA).sinActividad).toBe(false);
  });
});

describe("privacidad: el modelo no lleva coordenadas ni datos personales", () => {
  it("ninguna clave del modelo es lat, lng o dato personal", () => {
    const d = base();
    d.fichajes = [fich("f1", "ingreso", "2026-10-23T08:00:00Z")];
    d.rondas = [ronda("r1")];
    d.escaneos = [esc("e1", "r1", "p1")];
    d.novedades = [nov("n1", "2026-10-23T12:00:00Z")];
    const claves = new Set<string>();
    const recorrer = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(recorrer);
      else if (v && typeof v === "object") {
        for (const [k, x] of Object.entries(v)) {
          claves.add(k.toLowerCase());
          recorrer(x);
        }
      }
    };
    recorrer(armarReporte(d, AHORA));
    for (const prohibida of [
      "lat",
      "lng",
      "latitud",
      "longitud",
      "dni",
      "telefono",
      "legajo",
      "email",
    ]) {
      expect(claves.has(prohibida)).toBe(false);
    }
  });
});
