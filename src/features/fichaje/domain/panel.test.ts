import { describe, expect, it } from "vitest";

import {
  armarTurnos,
  duracionTexto,
  paginar,
  parsearFiltros,
  validarCorreccion,
  type FilaFichaje,
} from "./panel";

const G1 = "g1";
const G2 = "g2";
const O1 = "o1";

let n = 0;
function fila(
  p: Partial<FilaFichaje> & Pick<FilaFichaje, "tipo" | "instante">,
): FilaFichaje {
  n += 1;
  return {
    id: `f${n}`,
    guardiaId: G1,
    guardia: "Ana Guardia",
    objetivoId: O1,
    objetivo: "Planta Norte",
    servidorEn: p.instante,
    precisionM: 10,
    distanciaM: 20,
    radioM: 100,
    fueraDeZona: false,
    precisionBaja: false,
    corrigeA: null,
    motivo: null,
    registradoPor: "Ana Guardia",
    ...p,
  };
}

const T = (hora: string, dia = "23") => `2026-10-${dia}T${hora}:00.000Z`;

describe("armarTurnos: pares ingreso/egreso", () => {
  it("un ingreso y un egreso forman un turno cerrado con su duracion", () => {
    const ing = fila({ id: "i1", tipo: "ingreso", instante: T("08:00") });
    const egr = fila({ id: "e1", tipo: "egreso", instante: T("16:30") });
    const [t, ...resto] = armarTurnos([egr, ing], new Set());
    expect(resto).toHaveLength(0);
    expect(t).toMatchObject({
      guardiaId: G1,
      guardia: "Ana Guardia",
      objetivo: "Planta Norte",
      estado: "cerrado",
      duracionMin: 510,
    });
    expect(t.ingreso?.id).toBe("i1");
    expect(t.egreso?.id).toBe("e1");
  });

  it("un ingreso sin egreso esta abierto solo si el servidor lo informa", () => {
    const ing = fila({ id: "i1", tipo: "ingreso", instante: T("08:00") });
    expect(armarTurnos([ing], new Set(["i1"]))[0]).toMatchObject({
      estado: "abierto",
      duracionMin: null,
      egreso: null,
    });
    expect(armarTurnos([ing], new Set())[0].estado).toBe("sin_egreso");
  });

  it("un egreso sin ingreso en los datos queda como turno sin ingreso", () => {
    const [t] = armarTurnos(
      [fila({ tipo: "egreso", instante: T("16:00") })],
      new Set(),
    );
    expect(t).toMatchObject({
      estado: "sin_ingreso",
      ingreso: null,
      duracionMin: null,
    });
  });

  it("dos ingresos seguidos: el primero queda sin egreso", () => {
    const a = fila({ id: "a", tipo: "ingreso", instante: T("08:00") });
    const b = fila({ id: "b", tipo: "ingreso", instante: T("12:00") });
    const ts = armarTurnos([a, b], new Set(["b"]));
    expect(ts.map((t) => [t.ingreso?.id, t.estado])).toEqual([
      ["b", "abierto"],
      ["a", "sin_egreso"],
    ]);
  });

  it("un turno nocturno cruza la medianoche", () => {
    const [t] = armarTurnos(
      [
        fila({ tipo: "ingreso", instante: T("22:00", "22") }),
        fila({ tipo: "egreso", instante: T("06:00", "23") }),
      ],
      new Set(),
    );
    expect(t).toMatchObject({ estado: "cerrado", duracionMin: 480 });
  });

  it("no mezcla fichajes de distintos guardias", () => {
    const ts = armarTurnos(
      [
        fila({ id: "a1", tipo: "ingreso", instante: T("08:00") }),
        fila({
          id: "b1",
          guardiaId: G2,
          guardia: "Beto",
          tipo: "ingreso",
          instante: T("09:00"),
        }),
        fila({ id: "a2", tipo: "egreso", instante: T("16:00") }),
        fila({
          id: "b2",
          guardiaId: G2,
          guardia: "Beto",
          tipo: "egreso",
          instante: T("17:00"),
        }),
      ],
      new Set(),
    );
    expect(ts).toHaveLength(2);
    expect(ts.map((t) => [t.guardia, t.duracionMin])).toEqual([
      ["Beto", 480],
      ["Ana Guardia", 480],
    ]);
  });

  it("ordena del mas reciente al mas antiguo", () => {
    const ts = armarTurnos(
      [
        fila({ id: "x1", tipo: "ingreso", instante: T("08:00", "20") }),
        fila({ id: "x2", tipo: "egreso", instante: T("16:00", "20") }),
        fila({ id: "y1", tipo: "ingreso", instante: T("08:00", "22") }),
        fila({ id: "y2", tipo: "egreso", instante: T("16:00", "22") }),
        fila({ id: "z1", tipo: "ingreso", instante: T("08:00", "21") }),
      ],
      new Set(),
    );
    expect(
      ts.map((t) => (t.ingreso ?? t.egreso)!.instante.slice(8, 10)),
    ).toEqual(["22", "21", "20"]);
  });

  it("a igual instante el ingreso va antes que el egreso", () => {
    const [t] = armarTurnos(
      [
        fila({ id: "e", tipo: "egreso", instante: T("08:00") }),
        fila({ id: "i", tipo: "ingreso", instante: T("08:00") }),
      ],
      new Set(),
    );
    expect(t).toMatchObject({ estado: "cerrado", duracionMin: 0 });
  });

  it("los flags y la distancia viajan por evento y se resumen en el turno", () => {
    const [t] = armarTurnos(
      [
        fila({
          id: "i",
          tipo: "ingreso",
          instante: T("08:00"),
          fueraDeZona: true,
          distanciaM: 480,
          precisionM: 12,
        }),
        fila({
          id: "e",
          tipo: "egreso",
          instante: T("16:00"),
          precisionBaja: true,
          distanciaM: 30,
        }),
      ],
      new Set(),
    );
    expect(t.fueraDeZona).toBe(true);
    expect(t.precisionBaja).toBe(true);
    expect(t.ingreso).toMatchObject({
      fueraDeZona: true,
      distanciaM: 480,
      precisionM: 12,
      radioM: 100,
    });
    expect(t.egreso).toMatchObject({
      fueraDeZona: false,
      precisionBaja: true,
      distanciaM: 30,
    });
  });

  it("la duracion se redondea al minuto mas cercano", () => {
    const [t] = armarTurnos(
      [
        fila({
          id: "i",
          tipo: "ingreso",
          instante: "2026-10-23T08:00:00.000Z",
        }),
        fila({ id: "e", tipo: "egreso", instante: "2026-10-23T08:00:40.000Z" }),
      ],
      new Set(),
    );
    expect(t.duracionMin).toBe(1);
  });

  it("ante empates el resultado no depende del orden de entrada", () => {
    const a = fila({ id: "a", tipo: "ingreso", instante: T("08:00") });
    const b = fila({ id: "b", tipo: "ingreso", instante: T("08:00") });
    const abiertos = new Set(["b"]);
    const directo = armarTurnos([a, b], abiertos).map((t) => [
      t.clave,
      t.estado,
    ]);
    const inverso = armarTurnos([b, a], abiertos).map((t) => [
      t.clave,
      t.estado,
    ]);
    expect(inverso).toEqual(directo);
  });

  it("sin filas no hay turnos", () => {
    expect(armarTurnos([], new Set())).toEqual([]);
  });
});

describe("armarTurnos: correcciones", () => {
  const original = fila({
    id: "o1",
    tipo: "ingreso",
    instante: T("08:00"),
    registradoPor: "Ana Guardia",
  });
  const correccion = fila({
    id: "c1",
    tipo: "ingreso",
    instante: T("08:15"),
    corrigeA: "o1",
    motivo: "Llego antes",
    registradoPor: "Sup Uno",
    servidorEn: T("20:00"),
  });
  const egreso = fila({ id: "e1", tipo: "egreso", instante: T("16:00") });

  it("el evento muestra la version vigente y conserva el valor original", () => {
    const [t] = armarTurnos([original, correccion, egreso], new Set());
    expect(t.ingreso).toMatchObject({
      id: "c1",
      instante: T("08:15"),
      corregido: true,
      original: { tipo: "ingreso", instante: T("08:00") },
    });
    expect(t.corregido).toBe(true);
    expect(t.duracionMin).toBe(465); // 08:15 -> 16:00
    expect(t.egreso?.corregido).toBe(false);
    expect(t.egreso?.original).toBeNull();
  });

  it("expone la cadena completa, del original a la vigente, con motivo y autor", () => {
    const [t] = armarTurnos([original, correccion, egreso], new Set());
    expect(t.ingreso?.versiones).toEqual([
      expect.objectContaining({
        id: "o1",
        esOriginal: true,
        motivo: null,
        registradoPor: "Ana Guardia",
        instante: T("08:00"),
      }),
      expect.objectContaining({
        id: "c1",
        esOriginal: false,
        motivo: "Llego antes",
        registradoPor: "Sup Uno",
        instante: T("08:15"),
      }),
    ]);
  });

  it("una cadena de dos correcciones queda ordenada y la vigente es la ultima", () => {
    const c2 = fila({
      id: "c2",
      tipo: "ingreso",
      instante: T("08:05"),
      corrigeA: "c1",
      motivo: "Segundo ajuste",
      registradoPor: "Admin",
    });
    const [t] = armarTurnos([c2, egreso, correccion, original], new Set());
    expect(t.ingreso?.id).toBe("c2");
    expect(t.ingreso?.versiones.map((v) => v.id)).toEqual(["o1", "c1", "c2"]);
    expect(t.ingreso?.original).toEqual({
      tipo: "ingreso",
      instante: T("08:00"),
    });
  });

  it("la correccion puede cambiar el tipo: el evento vigente es el que cuenta", () => {
    const aEgreso = fila({
      id: "c9",
      tipo: "egreso",
      instante: T("09:00"),
      corrigeA: "o1",
      motivo: "Era una salida",
    });
    const [t] = armarTurnos([original, aEgreso], new Set());
    expect(t).toMatchObject({ estado: "sin_ingreso", ingreso: null });
    expect(t.egreso?.original).toEqual({
      tipo: "ingreso",
      instante: T("08:00"),
    });
  });

  it("el turno abierto se reconoce por el id VIGENTE del ingreso", () => {
    const ts = armarTurnos([original, correccion], new Set(["c1"]));
    expect(ts[0].estado).toBe("abierto");
    expect(armarTurnos([original, correccion], new Set(["o1"]))[0].estado).toBe(
      "sin_egreso",
    );
  });

  it("si el original quedo fuera de los datos, la cadena empieza en lo que hay", () => {
    const [t] = armarTurnos([correccion], new Set());
    expect(t.ingreso?.versiones.map((v) => v.id)).toEqual(["c1"]);
    expect(t.ingreso?.original).toBeNull();
    expect(t.ingreso?.corregido).toBe(true);
  });

  it("datos corruptos con un ciclo no cuelgan el armado", () => {
    const a = fila({
      id: "a",
      tipo: "ingreso",
      instante: T("08:00"),
      corrigeA: "b",
    });
    const b = fila({
      id: "b",
      tipo: "ingreso",
      instante: T("09:00"),
      corrigeA: "a",
    });
    expect(armarTurnos([a, b], new Set())).toEqual([]);
  });
});

describe("duracionTexto", () => {
  it.each([
    [null, "—"],
    [0, "0 min"],
    [1, "1 min"],
    [59, "59 min"],
    [60, "1 h"],
    [61, "1 h 1 min"],
    [480, "8 h"],
    [510, "8 h 30 min"],
    [1500, "25 h"],
  ])("%s -> %s", (min, esperado) => {
    expect(duracionTexto(min)).toBe(esperado);
  });
});

describe("paginar", () => {
  const items = Array.from({ length: 45 }, (_, i) => i + 1);

  it("devuelve la pagina pedida y los totales", () => {
    const p = paginar(items, 2, 20);
    expect(p.items).toEqual(items.slice(20, 40));
    expect(p).toMatchObject({ pagina: 2, paginas: 3, total: 45 });
  });

  it("la ultima pagina trae el resto", () => {
    expect(paginar(items, 3, 20).items).toHaveLength(5);
  });

  it("una pagina fuera de rango se acota", () => {
    expect(paginar(items, 99, 20).pagina).toBe(3);
    expect(paginar(items, 0, 20).pagina).toBe(1);
    expect(paginar(items, -4, 20).pagina).toBe(1);
  });

  it("sin items hay una pagina vacia", () => {
    expect(paginar([], 1, 20)).toEqual({
      items: [],
      pagina: 1,
      paginas: 1,
      total: 0,
    });
  });

  it("un multiplo exacto no genera una pagina de mas", () => {
    expect(
      paginar(
        Array.from({ length: 40 }, (_, i) => i),
        1,
        20,
      ).paginas,
    ).toBe(2);
  });
});

describe("parsearFiltros", () => {
  const HOY = "2026-10-23";
  const UUID = "bbbbbbbb-0000-0000-0000-000000000001";

  it("sin parametros: ultimos 7 dias (hoy incluido), sin filtros, pagina 1", () => {
    expect(parsearFiltros({}, HOY)).toEqual({
      filtros: {
        objetivoId: null,
        guardiaId: null,
        desde: "2026-10-17",
        hasta: HOY,
        pagina: 1,
      },
      aviso: null,
    });
  });

  it("toma objetivo, guardia, rango y pagina validos", () => {
    const { filtros, aviso } = parsearFiltros(
      {
        objetivo: UUID,
        guardia: UUID.replace("01", "02"),
        desde: "2026-10-01",
        hasta: "2026-10-10",
        pagina: "3",
      },
      HOY,
    );
    expect(filtros).toEqual({
      objetivoId: UUID,
      guardiaId: UUID.replace("01", "02"),
      desde: "2026-10-01",
      hasta: "2026-10-10",
      pagina: 3,
    });
    expect(aviso).toBeNull();
  });

  it("un id que no es UUID se ignora", () => {
    expect(
      parsearFiltros({ objetivo: "x", guardia: "'; drop" }, HOY).filtros,
    ).toMatchObject({
      objetivoId: null,
      guardiaId: null,
    });
  });

  it("un rango invalido vuelve al predeterminado y avisa", () => {
    const r = parsearFiltros({ desde: "2026-10-10", hasta: "2026-10-01" }, HOY);
    expect(r.filtros).toMatchObject({ desde: "2026-10-17", hasta: HOY });
    expect(r.aviso).toMatch(/posterior/);
  });

  it("un rango de mas de 31 dias vuelve al predeterminado y avisa", () => {
    const r = parsearFiltros({ desde: "2026-08-01", hasta: "2026-10-01" }, HOY);
    expect(r.filtros.desde).toBe("2026-10-17");
    expect(r.aviso).toMatch(/31/);
  });

  it("acepta exactamente 31 dias", () => {
    const r = parsearFiltros({ desde: "2026-09-23", hasta: "2026-10-23" }, HOY);
    expect(r.aviso).toBeNull();
    expect(r.filtros.desde).toBe("2026-09-23");
  });

  it("si solo viene una fecha, se completa la otra con el predeterminado", () => {
    const solo = parsearFiltros({ desde: "2026-10-20" }, HOY);
    expect(solo.filtros).toMatchObject({ desde: "2026-10-20", hasta: HOY });
    const hasta = parsearFiltros({ hasta: "2026-10-20" }, HOY);
    expect(hasta.filtros).toMatchObject({
      desde: "2026-10-14",
      hasta: "2026-10-20",
    });
  });

  it.each(["0", "-1", "abc", "1.5", ""])(
    "pagina invalida %j es 1",
    (pagina) => {
      expect(parsearFiltros({ pagina }, HOY).filtros.pagina).toBe(1);
    },
  );

  it("toma el primer valor si el parametro viene repetido", () => {
    expect(
      parsearFiltros({ objetivo: [UUID, "otro"] }, HOY).filtros.objetivoId,
    ).toBe(UUID);
  });
});

describe("validarCorreccion", () => {
  const tz = "America/Argentina/Buenos_Aires";
  const ahora = new Date("2026-10-23T20:00:00.000Z"); // 17:00 AR
  const actual = {
    tipo: "ingreso" as const,
    instante: "2026-10-23T11:00:00.000Z",
  }; // 08:00 AR
  const ok = {
    tipo: "ingreso",
    fecha: "2026-10-23",
    hora: "08:15",
    motivo: "Llego antes",
  };

  it("acepta una correccion valida y devuelve el instante UTC", () => {
    expect(validarCorreccion(ok, { tz, ahora, actual })).toEqual({
      ok: true,
      valor: {
        tipo: "ingreso",
        dispositivoEn: "2026-10-23T11:15:00.000Z",
        motivo: "Llego antes",
      },
    });
  });

  it("recorta el motivo", () => {
    const r = validarCorreccion(
      { ...ok, motivo: "  Llego antes  " },
      { tz, ahora, actual },
    );
    expect(r.ok && r.valor.motivo).toBe("Llego antes");
  });

  it("el motivo es obligatorio: 3 a 500 caracteres", () => {
    for (const motivo of ["", "  ", "ab", "x".repeat(501)]) {
      const r = validarCorreccion({ ...ok, motivo }, { tz, ahora, actual });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errores.motivo).toBeDefined();
    }
    expect(
      validarCorreccion({ ...ok, motivo: "abc" }, { tz, ahora, actual }).ok,
    ).toBe(true);
    expect(
      validarCorreccion(
        { ...ok, motivo: "x".repeat(500) },
        { tz, ahora, actual },
      ).ok,
    ).toBe(true);
  });

  it("el tipo debe ser ingreso o egreso", () => {
    const r = validarCorreccion({ ...ok, tipo: "otro" }, { tz, ahora, actual });
    expect(!r.ok && r.errores.tipo).toBeDefined();
  });

  it("fecha y hora deben ser validas", () => {
    for (const parte of [
      { fecha: "" },
      { fecha: "2026-02-30" },
      { hora: "" },
      { hora: "25:00" },
    ]) {
      const r = validarCorreccion({ ...ok, ...parte }, { tz, ahora, actual });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errores.fecha ?? r.errores.hora).toBeDefined();
    }
  });

  it("no puede ser del futuro (tolera 5 minutos de reloj)", () => {
    // ahora = 17:00 AR
    const futura = validarCorreccion(
      { ...ok, hora: "17:10" },
      { tz, ahora, actual },
    );
    expect(!futura.ok && futura.errores.fecha).toMatch(/posterior/);
    expect(
      validarCorreccion({ ...ok, hora: "17:05" }, { tz, ahora, actual }).ok,
    ).toBe(true);
    expect(
      validarCorreccion({ ...ok, hora: "17:06" }, { tz, ahora, actual }).ok,
    ).toBe(false);
  });

  it("sin cambios (mismo tipo y mismo minuto) no se guarda", () => {
    const r = validarCorreccion(
      { ...ok, hora: "08:00" },
      { tz, ahora, actual },
    );
    expect(!r.ok && r.errores.general).toMatch(/cambios/);
  });

  it("sin cambios se mide al minuto: los segundos del valor actual no cuentan", () => {
    const conSegundos = {
      tipo: "ingreso" as const,
      instante: "2026-10-23T11:00:40.000Z",
    };
    const r = validarCorreccion(
      { ...ok, hora: "08:00" },
      { tz, ahora, actual: conSegundos },
    );
    expect(!r.ok && r.errores.general).toMatch(/cambios/);
  });

  it("cambiar solo el tipo si es un cambio", () => {
    const r = validarCorreccion(
      { ...ok, tipo: "egreso", hora: "08:00" },
      { tz, ahora, actual },
    );
    expect(r.ok).toBe(true);
  });

  it("el dia local de la empresa define el instante (23:30 AR)", () => {
    const r = validarCorreccion(
      { ...ok, fecha: "2026-10-22", hora: "23:30" },
      { tz, ahora, actual },
    );
    expect(r.ok && r.valor.dispositivoEn).toBe("2026-10-23T02:30:00.000Z");
  });
});
