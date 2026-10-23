import { describe, expect, it } from "vitest";

import {
  contarCriticas,
  contarRondas,
  esCritica,
  PANEL_VACIO,
  panelVacio,
  parseObjetivoId,
  progresoRonda,
  textoMotivoPanel,
  type NovedadReciente,
  type RondaHoy,
} from "./panel";

const ronda = (estadoEfectivo: RondaHoy["estadoEfectivo"]): RondaHoy => ({
  id: crypto.randomUUID(),
  objetivoId: "o",
  objetivo: "Planta",
  plan: "Plan",
  programadaInicio: "2026-01-10T11:00:00.000Z",
  ventanaFin: "2026-01-10T11:15:00.000Z",
  estado: "pendiente",
  estadoEfectivo,
  puntosTotal: 3,
  puntosOk: 1,
  sincronizadaTarde: false,
});

const novedad = (gravedad: NovedadReciente["gravedad"]): NovedadReciente => ({
  id: crypto.randomUUID(),
  objetivoId: "o",
  objetivo: "Planta",
  guardia: "Ana",
  tipo: "Aviso",
  gravedad,
  texto: "x",
  servidorEn: "2026-01-10T11:00:00.000Z",
  corregida: false,
});

describe("contarRondas: tarjetas por estado efectivo", () => {
  it("sin rondas todo es cero", () => {
    expect(contarRondas([])).toEqual({
      pendiente: 0,
      en_curso: 0,
      completa: 0,
      incompleta: 0,
      vencida: 0,
    });
  });

  it("cuenta cada estado por separado", () => {
    const r = [
      ronda("pendiente"),
      ronda("pendiente"),
      ronda("vencida"),
      ronda("incompleta"),
      ronda("incompleta"),
      ronda("incompleta"),
      ronda("completa"),
      ronda("en_curso"),
    ];
    expect(contarRondas(r)).toEqual({
      pendiente: 2,
      en_curso: 1,
      completa: 1,
      incompleta: 3,
      vencida: 1,
    });
  });

  it("usa el estado efectivo, no el guardado", () => {
    const r = { ...ronda("vencida"), estado: "pendiente" as const };
    expect(contarRondas([r])).toMatchObject({ vencida: 1, pendiente: 0 });
  });
});

describe("novedades criticas", () => {
  it("solo la gravedad critica se destaca", () => {
    expect(esCritica("critica")).toBe(true);
    for (const g of ["info", "media", "alta"] as const) {
      expect(esCritica(g)).toBe(false);
    }
  });

  it("contarCriticas cuenta solo las criticas", () => {
    expect(contarCriticas([])).toBe(0);
    expect(
      contarCriticas([
        novedad("critica"),
        novedad("alta"),
        novedad("critica"),
        novedad("info"),
      ]),
    ).toBe(2);
  });
});

describe("panelVacio: estado vacio general", () => {
  it("true cuando no hay nada en ninguna seccion", () => {
    expect(panelVacio(PANEL_VACIO)).toBe(true);
  });

  it("false si hay algo en CUALQUIERA de las cuatro secciones", () => {
    expect(
      panelVacio({
        ...PANEL_VACIO,
        enTurno: [
          {
            guardiaId: "g",
            guardia: "Ana",
            objetivoId: "o",
            objetivo: "P",
            desde: "x",
            fueraDeZona: false,
            precisionBaja: false,
          },
        ],
      }),
    ).toBe(false);
    expect(panelVacio({ ...PANEL_VACIO, rondas: [ronda("pendiente")] })).toBe(
      false,
    );
    expect(panelVacio({ ...PANEL_VACIO, novedades: [novedad("info")] })).toBe(
      false,
    );
    expect(
      panelVacio({
        ...PANEL_VACIO,
        escaneosInvalidos: [
          {
            id: "e",
            objetivoId: null,
            objetivo: null,
            guardia: "Ana",
            punto: null,
            motivos: ["token_desconocido"],
            distanciaM: null,
            relojSospechoso: false,
            servidorEn: "x",
          },
        ],
      }),
    ).toBe(false);
  });
});

describe("progresoRonda", () => {
  it("formatea 'N de M'", () => {
    expect(progresoRonda({ puntosOk: 2, puntosTotal: 3 })).toBe("2 de 3");
    expect(progresoRonda({ puntosOk: 0, puntosTotal: 0 })).toBe("0 de 0");
  });
});

describe("parseObjetivoId: filtro por objetivo desde la URL", () => {
  const ID = "bbbbbbbb-0000-4000-8000-0000000009e1";

  it("acepta un UUID", () => {
    expect(parseObjetivoId(ID)).toBe(ID);
    expect(parseObjetivoId(ID.toUpperCase())).toBe(ID.toUpperCase());
  });

  it("sin valor, vacio o 'todos' no hay filtro", () => {
    expect(parseObjetivoId(undefined)).toBeNull();
    expect(parseObjetivoId("")).toBeNull();
    expect(parseObjetivoId("todos")).toBeNull();
  });

  it("un valor que no es UUID se ignora (no llega a la consulta)", () => {
    expect(parseObjetivoId("1; drop table objetivo")).toBeNull();
    expect(parseObjetivoId(`${ID}x`)).toBeNull();
    expect(parseObjetivoId(`x${ID}`)).toBeNull();
    expect(parseObjetivoId("../../etc")).toBeNull();
  });

  it("con varios valores (?objetivo=a&objetivo=b) toma el primero valido", () => {
    expect(parseObjetivoId([ID, "otro"])).toBe(ID);
    expect(parseObjetivoId(["otro", ID])).toBeNull();
    expect(parseObjetivoId([])).toBeNull();
  });
});

describe("textoMotivoPanel", () => {
  it("usa la etiqueta corta del panel para los motivos conocidos", () => {
    expect(textoMotivoPanel("fuera_de_radio")).toBe(
      "Fuera del radio del punto",
    );
    expect(textoMotivoPanel("sin_turno")).toBe("Sin turno abierto");
  });

  it("un motivo desconocido se muestra tal cual (no desaparece)", () => {
    expect(textoMotivoPanel("motivo_nuevo")).toBe("motivo_nuevo");
  });
});
