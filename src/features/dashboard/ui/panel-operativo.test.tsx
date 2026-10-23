import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  PANEL_VACIO,
  type DatosPanel,
  type EscaneoInvalido,
  type GuardiaEnTurno,
  type NovedadReciente,
  type RondaHoy,
} from "../domain/panel";
import { PanelOperativo } from "./panel-operativo";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...r
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));

const TZ = "America/Argentina/Buenos_Aires";

const guardia = (extra: Partial<GuardiaEnTurno> = {}): GuardiaEnTurno => ({
  guardiaId: "g1",
  guardia: "Ana Pérez",
  objetivoId: "o1",
  objetivo: "Planta Norte",
  desde: "2026-10-22T11:00:00Z", // 08:00 AR
  fueraDeZona: false,
  precisionBaja: false,
  ...extra,
});

const ronda = (
  id: string,
  estadoEfectivo: RondaHoy["estadoEfectivo"],
  extra: Partial<RondaHoy> = {},
): RondaHoy => ({
  id,
  objetivoId: "o1",
  objetivo: "Planta Norte",
  plan: `Plan ${id}`,
  programadaInicio: "2026-10-22T12:00:00Z", // 09:00 AR
  ventanaFin: "2026-10-22T12:20:00Z", // 09:20 AR
  estado: "pendiente",
  estadoEfectivo,
  puntosTotal: 3,
  puntosOk: 1,
  sincronizadaTarde: false,
  ...extra,
});

const novedad = (
  id: string,
  gravedad: NovedadReciente["gravedad"],
  extra: Partial<NovedadReciente> = {},
): NovedadReciente => ({
  id,
  objetivoId: "o1",
  objetivo: "Planta Norte",
  guardia: "Ana Pérez",
  tipo: "Intrusión",
  gravedad,
  texto: `Texto ${id}`,
  servidorEn: "2026-10-22T15:30:00Z", // 12:30 AR
  corregida: false,
  ...extra,
});

const escaneo = (
  id: string,
  extra: Partial<EscaneoInvalido> = {},
): EscaneoInvalido => ({
  id,
  objetivoId: "o1",
  objetivo: "Planta Norte",
  guardia: "Beto Díaz",
  punto: "Portón",
  motivos: ["fuera_de_radio"],
  distanciaM: 48.4,
  relojSospechoso: false,
  servidorEn: "2026-10-22T14:05:00Z", // 11:05 AR
  ...extra,
});

const objetivos = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito" },
];

function pintar(datos: DatosPanel, extra: { objetivoId?: string | null } = {}) {
  return render(
    <PanelOperativo
      datos={datos}
      objetivos={objetivos}
      objetivoId={extra.objetivoId ?? null}
      tz={TZ}
      alFiltrar={() => {}}
    />,
  );
}

const seccion = (nombre: RegExp) =>
  screen.getByRole("region", { name: nombre });

/** Tarjeta de indicador por su etiqueta (dentro de la lista "Indicadores"). */
const tarjeta = (nombre: RegExp) =>
  within(screen.getByRole("list", { name: /indicadores/i }))
    .getByText(nombre)
    .closest("li") as HTMLElement;

describe("PanelOperativo: estados vacios explicitos (R7.1)", () => {
  it("sin datos cada seccion explica que no hay nada (no hay error ni pantalla en blanco)", () => {
    pintar(PANEL_VACIO);
    expect(screen.getByText("Nadie está en turno")).toBeInTheDocument();
    expect(
      screen.getByText("No hay rondas programadas hoy"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin novedades registradas")).toBeInTheDocument();
    expect(screen.getByText("Sin escaneos inválidos hoy")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("los indicadores muestran 0", () => {
    pintar(PANEL_VACIO);
    for (const nombre of [
      /guardias en turno/i,
      /rondas pendientes/i,
      /rondas vencidas/i,
      /rondas incompletas/i,
      /novedades críticas/i,
      /escaneos inválidos/i,
    ]) {
      expect(within(tarjeta(nombre)).getByText("0")).toBeInTheDocument();
    }
  });

  it("con un objetivo filtrado el vacio lo aclara", () => {
    pintar(PANEL_VACIO, { objetivoId: "o2" });
    expect(screen.getAllByText(/en Depósito/)).toHaveLength(4);
  });
});

describe("PanelOperativo: tono de los indicadores (lo urgente se ve)", () => {
  it("sin datos todos los indicadores son neutros salvo pendientes (informativo)", () => {
    pintar(PANEL_VACIO);
    for (const nombre of [
      /guardias en turno/i,
      /rondas vencidas/i,
      /rondas incompletas/i,
      /novedades críticas/i,
      /escaneos inválidos/i,
    ]) {
      expect(tarjeta(nombre)).toHaveAttribute("data-tono", "neutro");
    }
    expect(tarjeta(/rondas pendientes/i)).toHaveAttribute("data-tono", "info");
  });

  it("vencidas y criticas en peligro; incompletas y escaneos invalidos en alerta", () => {
    pintar({
      enTurno: [],
      rondas: [ronda("v", "vencida"), ronda("i", "incompleta")],
      novedades: [novedad("c", "critica")],
      escaneosInvalidos: [escaneo("e")],
    });
    expect(tarjeta(/rondas vencidas/i)).toHaveAttribute("data-tono", "peligro");
    expect(tarjeta(/rondas incompletas/i)).toHaveAttribute(
      "data-tono",
      "alerta",
    );
    expect(tarjeta(/novedades críticas/i)).toHaveAttribute(
      "data-tono",
      "peligro",
    );
    expect(tarjeta(/escaneos inválidos/i)).toHaveAttribute(
      "data-tono",
      "alerta",
    );
  });

  it("una novedad que no es critica no enciende el indicador de criticas", () => {
    pintar({ ...PANEL_VACIO, novedades: [novedad("a", "alta")] });
    expect(tarjeta(/novedades críticas/i)).toHaveAttribute(
      "data-tono",
      "neutro",
    );
  });
});

describe("PanelOperativo: lo que no aplica no se muestra", () => {
  it("sin marcas, no aparecen 'Sincronizada tarde', 'Corregida' ni 'Reloj sospechoso'", () => {
    pintar({
      enTurno: [],
      rondas: [ronda("a", "completa")],
      novedades: [novedad("n", "info")],
      escaneosInvalidos: [escaneo("e")],
    });
    expect(screen.queryByText("Sincronizada tarde")).toBeNull();
    expect(screen.queryByText("Corregida")).toBeNull();
    expect(screen.queryByText("Reloj sospechoso")).toBeNull();
    expect(screen.queryByText(/atención inmediata/i)).toBeNull();
  });

  it("con un objetivo filtrado no se repite el nombre del objetivo en cada ronda", () => {
    pintar(
      { ...PANEL_VACIO, rondas: [ronda("a", "pendiente")] },
      { objetivoId: "o1" },
    );
    expect(
      within(seccion(/rondas de hoy/i)).queryByText("Planta Norte"),
    ).toBeNull();
  });

  it("sin filtro, cada ronda dice a que objetivo pertenece", () => {
    pintar({ ...PANEL_VACIO, rondas: [ronda("a", "pendiente")] });
    expect(
      within(seccion(/rondas de hoy/i)).getByText("Planta Norte"),
    ).toBeInTheDocument();
  });

  it("el indicador de guardias en turno cuenta guardias, no rondas", () => {
    pintar({
      ...PANEL_VACIO,
      enTurno: [guardia(), guardia({ guardiaId: "g2" })],
      rondas: [
        ronda("1", "pendiente"),
        ronda("2", "pendiente"),
        ronda("3", "pendiente"),
      ],
    });
    expect(
      within(tarjeta(/guardias en turno/i)).getByText("2"),
    ).toBeInTheDocument();
  });
});

describe("PanelOperativo: guardias en turno", () => {
  it("lista guardia, objetivo y hora de ingreso en hora local", () => {
    pintar({
      ...PANEL_VACIO,
      enTurno: [
        guardia(),
        guardia({
          guardiaId: "g2",
          guardia: "Beto Díaz",
          objetivo: "Depósito",
          desde: "2026-10-22T09:30:00Z", // 06:30 AR
        }),
      ],
    });
    const lista = seccion(/guardias en turno/i);
    expect(within(lista).getByText("Ana Pérez")).toBeInTheDocument();
    expect(within(lista).getByText("Beto Díaz")).toBeInTheDocument();
    expect(within(lista).getByText(/desde las 08:00/i)).toBeInTheDocument();
    expect(within(lista).getByText(/desde las 06:30/i)).toBeInTheDocument();
    expect(within(lista).getByText("Depósito")).toBeInTheDocument();
    expect(screen.queryByText("Nadie está en turno")).not.toBeInTheDocument();
  });

  it("avisa fuera de zona y precision baja del ingreso (con texto, no solo color)", () => {
    pintar({
      ...PANEL_VACIO,
      enTurno: [guardia({ fueraDeZona: true, precisionBaja: true })],
    });
    expect(screen.getByText("Fuera de zona")).toBeInTheDocument();
    expect(screen.getByText("Precisión baja")).toBeInTheDocument();
  });

  it("sin avisos no los muestra", () => {
    pintar({ ...PANEL_VACIO, enTurno: [guardia()] });
    expect(screen.queryByText("Fuera de zona")).not.toBeInTheDocument();
    expect(screen.queryByText("Precisión baja")).not.toBeInTheDocument();
  });
});

describe("PanelOperativo: rondas de hoy", () => {
  it("muestra horario, plan, avance y estado efectivo", () => {
    pintar({
      ...PANEL_VACIO,
      rondas: [ronda("a", "vencida", { puntosOk: 0 })],
    });
    const s = seccion(/rondas de hoy/i);
    expect(within(s).getByText("Plan a")).toBeInTheDocument();
    expect(within(s).getByText("09:00–09:20")).toBeInTheDocument();
    expect(within(s).getByText("0 de 3 puntos")).toBeInTheDocument();
    expect(within(s).getByText("Vencida")).toBeInTheDocument();
  });

  it("las que requieren accion (vencida, incompleta) van primero", () => {
    pintar({
      ...PANEL_VACIO,
      rondas: [
        ronda("ok", "completa"),
        ronda("pen", "pendiente"),
        ronda("venc", "vencida"),
        ronda("inc", "incompleta"),
      ],
    });
    const items = within(seccion(/rondas de hoy/i)).getAllByRole("listitem");
    expect(items.map((i) => within(i).getByRole("link").textContent)).toEqual([
      "Plan venc",
      "Plan inc",
      "Plan pen",
      "Plan ok",
    ]);
  });

  it("enlaza al detalle de la ejecucion", () => {
    pintar({ ...PANEL_VACIO, rondas: [ronda("a", "pendiente")] });
    expect(screen.getByRole("link", { name: /plan a/i })).toHaveAttribute(
      "href",
      "/panel/rondas/ejecuciones/a",
    );
  });

  it("marca las sincronizadas tarde", () => {
    pintar({
      ...PANEL_VACIO,
      rondas: [ronda("a", "completa", { sincronizadaTarde: true })],
    });
    expect(screen.getByText("Sincronizada tarde")).toBeInTheDocument();
  });

  it("los indicadores cuentan por estado efectivo", () => {
    pintar({
      ...PANEL_VACIO,
      rondas: [
        ronda("1", "vencida"),
        ronda("2", "vencida"),
        ronda("3", "incompleta"),
        ronda("4", "pendiente"),
        ronda("5", "pendiente"),
        ronda("6", "pendiente"),
        ronda("7", "completa"),
      ],
    });
    const valor = (nombre: RegExp) =>
      within(tarjeta(nombre)).getByText(/^\d+\+?$/).textContent;
    expect(valor(/rondas vencidas/i)).toBe("2");
    expect(valor(/rondas incompletas/i)).toBe("1");
    expect(valor(/rondas pendientes/i)).toBe("3");
  });
});

describe("PanelOperativo: novedades recientes (gravedad destacada)", () => {
  it("destaca la critica con marca, texto 'Crítica' y sin depender solo del color", () => {
    pintar({
      ...PANEL_VACIO,
      novedades: [novedad("c", "critica"), novedad("m", "media")],
    });
    const s = seccion(/novedades recientes/i);
    const items = within(s).getAllByRole("listitem");
    const critica = items.find((i) => i.textContent?.includes("Texto c"))!;
    const media = items.find((i) => i.textContent?.includes("Texto m"))!;
    expect(critica).toHaveAttribute("data-critica", "true");
    expect(within(critica).getByText("Crítica")).toBeInTheDocument();
    expect(
      within(critica).getByText(/atención inmediata/i),
    ).toBeInTheDocument();
    expect(media).not.toHaveAttribute("data-critica");
    expect(within(media).getByText("Media")).toBeInTheDocument();
  });

  it("respeta el orden recibido (mas nueva primero)", () => {
    pintar({
      ...PANEL_VACIO,
      novedades: [novedad("nueva", "info"), novedad("vieja", "critica")],
    });
    const items = within(seccion(/novedades recientes/i)).getAllByRole(
      "listitem",
    );
    expect(items[0].textContent).toContain("Texto nueva");
    expect(items[1].textContent).toContain("Texto vieja");
  });

  it("muestra tipo, autor, objetivo, hora local y enlace al detalle", () => {
    pintar({ ...PANEL_VACIO, novedades: [novedad("n1", "alta")] });
    const s = seccion(/novedades recientes/i);
    expect(within(s).getByText("Intrusión")).toBeInTheDocument();
    expect(within(s).getByText(/Ana Pérez/)).toBeInTheDocument();
    expect(within(s).getByText(/Planta Norte/)).toBeInTheDocument();
    expect(within(s).getByText(/12:30/)).toBeInTheDocument();
    expect(within(s).getByRole("link", { name: /texto n1/i })).toHaveAttribute(
      "href",
      "/panel/novedades/n1",
    );
  });

  it("indica las corregidas", () => {
    pintar({
      ...PANEL_VACIO,
      novedades: [novedad("n1", "info", { corregida: true })],
    });
    expect(screen.getByText("Corregida")).toBeInTheDocument();
  });

  it("el indicador de criticas cuenta solo las criticas", () => {
    pintar({
      ...PANEL_VACIO,
      novedades: [
        novedad("1", "critica"),
        novedad("2", "critica"),
        novedad("3", "alta"),
      ],
    });
    expect(
      within(tarjeta(/novedades críticas/i)).getByText("2"),
    ).toBeInTheDocument();
  });
});

describe("PanelOperativo: escaneos invalidos", () => {
  it("muestra motivo en texto, guardia, punto, distancia y hora", () => {
    pintar({ ...PANEL_VACIO, escaneosInvalidos: [escaneo("e1")] });
    const s = seccion(/escaneos inválidos/i);
    expect(
      within(s).getByText("Fuera del radio del punto"),
    ).toBeInTheDocument();
    expect(within(s).getByText(/Beto Díaz/)).toBeInTheDocument();
    expect(within(s).getByText(/Portón/)).toBeInTheDocument();
    expect(within(s).getByText(/a 48 m/)).toBeInTheDocument();
    expect(within(s).getByText(/11:05/)).toBeInTheDocument();
  });

  it("un token desconocido no tiene objetivo ni punto: se dice sin inventar datos", () => {
    pintar({
      ...PANEL_VACIO,
      escaneosInvalidos: [
        escaneo("e2", {
          objetivoId: null,
          objetivo: null,
          punto: null,
          motivos: ["token_desconocido"],
          distanciaM: null,
        }),
      ],
    });
    const s = seccion(/escaneos inválidos/i);
    expect(
      within(s).getByText("Código desconocido o dado de baja"),
    ).toBeInTheDocument();
    expect(within(s).getByText(/punto no identificado/i)).toBeInTheDocument();
    expect(within(s).queryByText(/a \d+ m/)).not.toBeInTheDocument();
  });

  it("lista varios motivos y marca el reloj sospechoso", () => {
    pintar({
      ...PANEL_VACIO,
      escaneosInvalidos: [
        escaneo("e3", {
          motivos: ["fuera_de_radio", "precision_baja"],
          relojSospechoso: true,
        }),
      ],
    });
    expect(screen.getByText("Fuera del radio del punto")).toBeInTheDocument();
    expect(screen.getByText("Precisión insuficiente")).toBeInTheDocument();
    expect(screen.getByText("Reloj sospechoso")).toBeInTheDocument();
  });

  it("con 15 escaneos el indicador marca 15+ (la lista esta acotada)", () => {
    pintar({
      ...PANEL_VACIO,
      escaneosInvalidos: Array.from({ length: 15 }, (_, i) => escaneo(`e${i}`)),
    });
    expect(
      within(tarjeta(/escaneos inválidos/i)).getByText("15+"),
    ).toBeInTheDocument();
  });
});

describe("PanelOperativo: sin GPS continuo (R7.4)", () => {
  it("aclara que solo se muestran fichajes y escaneos y no hay seguimiento en vivo", () => {
    pintar(PANEL_VACIO);
    expect(
      screen.getByText(/solo hechos de fichaje y escaneo/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sin seguimiento gps continuo/i),
    ).toBeInTheDocument();
  });

  it("no hay mapa ni coordenadas en ninguna seccion", () => {
    const { container } = pintar({
      enTurno: [guardia()],
      rondas: [ronda("a", "pendiente")],
      novedades: [novedad("n", "critica")],
      escaneosInvalidos: [escaneo("e")],
    });
    expect(container.querySelector("iframe, canvas, [data-mapa]")).toBeNull();
    expect(container.textContent).not.toMatch(/-?\d{1,2}\.\d{4,}/);
  });
});
