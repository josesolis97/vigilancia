import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FormularioReporte } from "./formulario-reporte";

const OBJETIVOS = [
  { id: "11111111-1111-4111-8111-111111111111", nombre: "Planta Sur" },
  { id: "22222222-2222-4222-8222-222222222222", nombre: "Depósito Norte" },
];

function respuestaPdf(nombre = "reporte-planta-sur-2026-10-17_2026-10-23.pdf") {
  return new Response("%PDF-1.7 x", {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombre}"`,
    },
  });
}

const montar = (descargar = vi.fn(async () => respuestaPdf())) => {
  const guardar = vi.fn();
  render(
    <FormularioReporte
      objetivos={OBJETIVOS}
      hoy="2026-10-23"
      descargar={descargar}
      guardar={guardar}
    />,
  );
  return { descargar, guardar };
};

beforeEach(() => vi.clearAllMocks());

describe("FormularioReporte", () => {
  it("ofrece los objetivos y el rango de los ultimos 7 dias por defecto", () => {
    montar();
    const objetivo = screen.getByLabelText("Objetivo");
    expect(objetivo).toHaveValue(OBJETIVOS[0].id);
    expect(
      screen.getByRole("option", { name: "Depósito Norte" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Desde")).toHaveValue("2026-10-17");
    expect(screen.getByLabelText("Hasta")).toHaveValue("2026-10-23");
    expect(
      screen.getByRole("button", { name: /descargar pdf/i }),
    ).toBeEnabled();
  });

  it("pide al servidor el objetivo y el rango elegidos y guarda el archivo", async () => {
    const { descargar, guardar } = montar();
    const u = userEvent.setup();
    await u.selectOptions(screen.getByLabelText("Objetivo"), OBJETIVOS[1].id);
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    await waitFor(() => expect(guardar).toHaveBeenCalled());
    expect(descargar).toHaveBeenCalledWith(
      `/api/reportes/${OBJETIVOS[1].id}?desde=2026-10-17&hasta=2026-10-23`,
    );
    const [blob, nombre] = guardar.mock.calls[0];
    expect(nombre).toBe("reporte-planta-sur-2026-10-17_2026-10-23.pdf");
    expect((blob as Blob).type).toBe("application/pdf");
  });

  it("sin tocar nada pide el primer objetivo", async () => {
    const { descargar } = montar();
    await userEvent.click(
      screen.getByRole("button", { name: /descargar pdf/i }),
    );
    await waitFor(() => expect(descargar).toHaveBeenCalled());
    expect(descargar).toHaveBeenCalledWith(
      `/api/reportes/${OBJETIVOS[0].id}?desde=2026-10-17&hasta=2026-10-23`,
    );
  });

  it("rango de mas de 31 dias: error visible y no consulta al servidor", async () => {
    const { descargar } = montar();
    const u = userEvent.setup();
    const desde = screen.getByLabelText("Desde");
    await u.clear(desde);
    await u.type(desde, "2026-08-01");
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/31 días/);
    expect(descargar).not.toHaveBeenCalled();
  });

  it("hasta anterior a desde: error visible y no consulta al servidor", async () => {
    const { descargar } = montar();
    const u = userEvent.setup();
    const hasta = screen.getByLabelText("Hasta");
    await u.clear(hasta);
    await u.type(hasta, "2026-10-01");
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/posterior/i);
    expect(descargar).not.toHaveBeenCalled();
  });

  it("fecha vacia: error visible", async () => {
    const { descargar } = montar();
    const u = userEvent.setup();
    await u.clear(screen.getByLabelText("Desde"));
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Completá las fechas",
    );
    expect(descargar).not.toHaveBeenCalled();
  });

  it("corregir el rango limpia el error", async () => {
    montar();
    const u = userEvent.setup();
    const desde = screen.getByLabelText("Desde");
    await u.clear(desde);
    await u.type(desde, "2026-08-01");
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    expect(await screen.findByRole("alert")).toBeVisible();
    await u.clear(desde);
    await u.type(desde, "2026-10-20");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("muestra el mensaje del servidor cuando responde con error", async () => {
    const descargar = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: "rango_excede_maximo",
            mensaje: "Rango demasiado largo (servidor).",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    );
    const { guardar } = montar(descargar);
    await userEvent.click(
      screen.getByRole("button", { name: /descargar pdf/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Rango demasiado largo (servidor).",
    );
    expect(guardar).not.toHaveBeenCalled();
  });

  it("403 y 404 explican el motivo", async () => {
    for (const [status, texto] of [
      [403, /permiso/i],
      [404, /objetivo/i],
    ] as const) {
      const descargar = vi.fn(async () => new Response("{}", { status }));
      const { unmount } = render(
        <FormularioReporte
          objetivos={OBJETIVOS}
          hoy="2026-10-23"
          descargar={descargar}
          guardar={vi.fn()}
        />,
      );
      await userEvent.click(
        screen.getByRole("button", { name: /descargar pdf/i }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(texto);
      unmount();
    }
  });

  it("un fallo de red muestra un error y permite reintentar", async () => {
    const descargar = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(respuestaPdf());
    const { guardar } = montar(descargar);
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/reintent/i);
    expect(
      screen.getByRole("button", { name: /descargar pdf/i }),
    ).toBeEnabled();
    await u.click(screen.getByRole("button", { name: /descargar pdf/i }));
    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("mientras genera, el boton se deshabilita y avisa", async () => {
    let terminar!: (r: Response) => void;
    const descargar = vi.fn(
      () => new Promise<Response>((resolver) => (terminar = resolver)),
    );
    montar(descargar);
    await userEvent.click(
      screen.getByRole("button", { name: /descargar pdf/i }),
    );
    const boton = await screen.findByRole("button", { name: /generando/i });
    expect(boton).toBeDisabled();
    terminar(respuestaPdf());
    await screen.findByRole("button", { name: /descargar pdf/i });
  });

  it("sin objetivos: estado vacio y sin boton", () => {
    render(
      <FormularioReporte
        objetivos={[]}
        hoy="2026-10-23"
        descargar={vi.fn()}
        guardar={vi.fn()}
      />,
    );
    expect(screen.getByText(/no hay objetivos/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /descargar pdf/i })).toBeNull();
  });
});
