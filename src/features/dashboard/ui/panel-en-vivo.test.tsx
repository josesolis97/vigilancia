import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Suscripcion } from "../application/en-vivo";
import {
  PANEL_VACIO,
  type DatosPanel,
  type NovedadReciente,
} from "../domain/panel";
import { PanelEnVivo } from "./panel-en-vivo";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));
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
const objetivos = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito" },
];

const critica = (id: string): NovedadReciente => ({
  id,
  objetivoId: "o1",
  objetivo: "Planta Norte",
  guardia: "Ana Pérez",
  tipo: "Intrusión",
  gravedad: "critica",
  texto: `Intrusión ${id}`,
  servidorEn: "2026-10-22T15:30:00Z",
  corregida: false,
});

function suscripcionFalsa() {
  let alCambio: () => void = () => {};
  let alEstado: (c: boolean) => void = () => {};
  const cerrar = vi.fn();
  const suscribir: Suscripcion = (c, e) => {
    alCambio = c;
    alEstado = e;
    return cerrar;
  };
  return {
    suscribir,
    cerrar,
    evento: () => alCambio(),
    conexion: (c: boolean) => alEstado(c),
  };
}

function pintar(
  opciones: {
    inicial?: DatosPanel;
    objetivoId?: string | null;
    cargar?: (id: string | null) => Promise<DatosPanel>;
    suscribir?: Suscripcion;
  } = {},
) {
  const cargar =
    opciones.cargar ?? vi.fn(async (): Promise<DatosPanel> => PANEL_VACIO);
  const s = suscripcionFalsa();
  const vista = render(
    <PanelEnVivo
      inicial={opciones.inicial ?? PANEL_VACIO}
      generadoEn="2026-10-22T15:00:00Z"
      objetivoId={opciones.objetivoId ?? null}
      objetivos={objetivos}
      tz={TZ}
      cargar={cargar}
      suscribir={opciones.suscribir ?? s.suscribir}
    />,
  );
  return { ...vista, cargar, s };
}

beforeEach(() => {
  replace.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("PanelEnVivo: Realtime (R7.2)", () => {
  it("una novedad critica que llega por Realtime aparece sin recargar la pagina", async () => {
    vi.useFakeTimers();
    const conCritica: DatosPanel = {
      ...PANEL_VACIO,
      novedades: [critica("n1")],
    };
    const { cargar, s } = pintar({
      cargar: vi.fn(async () => conCritica),
    });
    expect(screen.getByText("Sin novedades registradas")).toBeInTheDocument();

    await act(async () => {
      s.evento();
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(cargar).toHaveBeenCalledWith(null);
    const lista = screen.getByRole("region", { name: /novedades recientes/i });
    expect(within(lista).getByText("Intrusión n1")).toBeInTheDocument();
    expect(within(lista).getByText(/atención inmediata/i)).toBeInTheDocument();
    expect(screen.queryByText("Sin novedades registradas")).toBeNull();
  });

  it("consulta con el filtro de objetivo vigente", async () => {
    vi.useFakeTimers();
    const { cargar, s } = pintar({ objetivoId: "o2" });
    await act(async () => {
      s.evento();
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(cargar).toHaveBeenCalledWith("o2");
  });

  it("estado: 'Se actualiza cada 30 s' hasta que Realtime conecta; luego 'En vivo'", async () => {
    const { s } = pintar();
    expect(screen.getByText(/se actualiza cada 30 s/i)).toBeInTheDocument();
    await act(async () => s.conexion(true));
    expect(screen.getByText("En vivo")).toBeInTheDocument();
    expect(screen.queryByText(/se actualiza cada 30 s/i)).toBeNull();
    await act(async () => s.conexion(false));
    expect(screen.getByText(/se actualiza cada 30 s/i)).toBeInTheDocument();
  });
});

describe("PanelEnVivo: polling de respaldo (R7.2, <= 30 s)", () => {
  it("sin ningun evento, a los 30 s trae datos nuevos", async () => {
    vi.useFakeTimers();
    const conCritica: DatosPanel = {
      ...PANEL_VACIO,
      novedades: [critica("n9")],
    };
    const { cargar } = pintar({ cargar: vi.fn(async () => conCritica) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_999);
    });
    expect(cargar).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Intrusión n9")).toBeInTheDocument();
  });

  it("si la consulta falla conserva los ultimos datos y avisa, y se recupera sola", async () => {
    vi.useFakeTimers();
    const previos: DatosPanel = { ...PANEL_VACIO, novedades: [critica("n1")] };
    const cargar = vi
      .fn<(id: string | null) => Promise<DatosPanel>>()
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue({ ...previos, novedades: [critica("n2")] });
    pintar({ inicial: previos, cargar });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByText("Intrusión n1")).toBeInTheDocument();
    expect(screen.getByText(/no se pudo actualizar/i)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByText("Intrusión n2")).toBeInTheDocument();
    expect(screen.queryByText(/no se pudo actualizar/i)).toBeNull();
  });

  it("al desmontar cancela la suscripcion y el sondeo", async () => {
    vi.useFakeTimers();
    const { cargar, s, unmount } = pintar();
    unmount();
    expect(s.cerrar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(cargar).not.toHaveBeenCalled();
  });
});

describe("PanelEnVivo: actualizacion manual y hora", () => {
  it("el boton Actualizar consulta al instante", async () => {
    const user = userEvent.setup();
    const { cargar } = pintar();
    await user.click(screen.getByRole("button", { name: /actualizar/i }));
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("mientras consulta el boton queda deshabilitado y despues se habilita", async () => {
    const user = userEvent.setup();
    let resolver: (d: DatosPanel) => void = () => {};
    const cargar = vi.fn(
      () =>
        new Promise<DatosPanel>((r) => {
          resolver = r;
        }),
    );
    pintar({ cargar });
    const boton = screen.getByRole("button", { name: /actualizar/i });
    expect(boton).toBeEnabled();
    await user.click(boton);
    expect(boton).toBeDisabled();
    await act(async () => resolver(PANEL_VACIO));
    expect(boton).toBeEnabled();
  });

  it("el boton tiene nombre accesible 'Actualizar ahora'", () => {
    pintar();
    expect(
      screen.getByRole("button", { name: "Actualizar ahora" }),
    ).toBeInTheDocument();
  });

  it("el HTML del servidor no promete 'En vivo' antes de conectar", () => {
    const html = renderToString(
      <PanelEnVivo
        inicial={PANEL_VACIO}
        generadoEn="2026-10-22T15:00:00Z"
        objetivoId={null}
        objetivos={objetivos}
        tz={TZ}
        cargar={async () => PANEL_VACIO}
        suscribir={suscripcionFalsa().suscribir}
      />,
    );
    expect(html).toContain("Se actualiza cada 30 s");
    expect(html).not.toContain("En vivo");
  });

  it("muestra la hora de la ultima actualizacion en hora local", async () => {
    pintar();
    // generadoEn = 15:00Z = 12:00 en Buenos Aires
    expect(screen.getByText(/actualizado 12:00/i)).toBeInTheDocument();
  });

  it("tras actualizar muestra la hora nueva", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-22T16:45:10Z"));
    pintar();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByText(/actualizado 13:45/i)).toBeInTheDocument();
  });
});

describe("PanelEnVivo: filtro por objetivo (R7.3)", () => {
  it("elegir un objetivo navega con ?objetivo=<id>", async () => {
    const user = userEvent.setup();
    pintar();
    await user.selectOptions(screen.getByLabelText("Objetivo"), "o2");
    expect(replace).toHaveBeenCalledWith("/panel?objetivo=o2");
  });

  it("volver a 'Todos' deja la URL sin filtro", async () => {
    const user = userEvent.setup();
    pintar({ objetivoId: "o1" });
    await user.selectOptions(screen.getByLabelText("Objetivo"), "");
    expect(replace).toHaveBeenCalledWith("/panel");
  });

  it("refleja el objetivo filtrado en el selector", () => {
    pintar({ objetivoId: "o1" });
    expect(screen.getByLabelText("Objetivo")).toHaveValue("o1");
  });
});
