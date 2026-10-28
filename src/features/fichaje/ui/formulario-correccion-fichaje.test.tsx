import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FormularioCorreccionFichaje } from "./formulario-correccion-fichaje";

const TZ = "America/Argentina/Buenos_Aires";
const base = {
  tipoActual: "ingreso" as const,
  instanteActual: "2026-10-23T11:00:00.000Z", // 08:00 AR
  tz: TZ,
};

describe("FormularioCorreccionFichaje", () => {
  it("precarga tipo, fecha y hora locales de la empresa", () => {
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={vi.fn()}
        alExito={() => {}}
      />,
    );
    expect(screen.getByLabelText("Tipo")).toHaveValue("ingreso");
    expect(screen.getByLabelText(/^Fecha/)).toHaveValue("2026-10-23");
    expect(screen.getByLabelText(/^Hora/)).toHaveValue("08:00");
  });

  it("el motivo es obligatorio y explica que el original se conserva", () => {
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={vi.fn()}
        alExito={() => {}}
      />,
    );
    expect(screen.getByLabelText(/motivo de la corrección/i)).toBeRequired();
    expect(screen.getByText(/queda en el historial/i)).toBeInTheDocument();
  });

  it("envia tipo, fecha, hora y motivo con un id de correccion", async () => {
    const enviar = vi.fn().mockResolvedValue({ ok: true, id: "x" });
    const alExito = vi.fn();
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={enviar}
        alExito={alExito}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText("Tipo"), "egreso");
    await userEvent.clear(screen.getByLabelText(/^Hora/));
    await userEvent.type(screen.getByLabelText(/^Hora/), "08:15");
    await userEvent.type(
      screen.getByLabelText(/motivo de la corrección/i),
      "Fichó sin señal",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    const [datos, id] = enviar.mock.calls[0] as [FormData, string];
    expect(datos.get("tipo")).toBe("egreso");
    expect(datos.get("fecha")).toBe("2026-10-23");
    expect(datos.get("hora")).toBe("08:15");
    expect(datos.get("motivo")).toBe("Fichó sin señal");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(alExito).toHaveBeenCalled());
  });

  it("ante un error muestra los mensajes por campo, conserva lo tipeado y reintenta con el MISMO id", async () => {
    const enviar = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        mensaje: "Revisá los datos del formulario.",
        errores: { motivo: "Contanos el motivo (entre 3 y 500 caracteres)." },
      })
      .mockResolvedValueOnce({ ok: true, id: "x" });
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={enviar}
        alExito={() => {}}
      />,
    );
    await userEvent.type(
      screen.getByLabelText(/motivo de la corrección/i),
      "ab",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    expect(await screen.findByText(/contanos el motivo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/motivo de la corrección/i)).toHaveValue("ab");

    await userEvent.type(
      screen.getByLabelText(/motivo de la corrección/i),
      "c",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(2));
    expect(enviar.mock.calls[1][1]).toBe(enviar.mock.calls[0][1]);
  });

  it("muestra el mensaje general cuando no hay errores por campo", async () => {
    const enviar = vi.fn().mockResolvedValue({
      ok: false,
      mensaje: "Este fichaje ya fue corregido. Recargá la página.",
      errores: { general: "Este fichaje ya fue corregido por otra persona." },
    });
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={enviar}
        alExito={() => {}}
      />,
    );
    await userEvent.type(
      screen.getByLabelText(/motivo de la corrección/i),
      "abc",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    expect(
      await screen.findByText(/ya fue corregido por otra persona/i),
    ).toBeInTheDocument();
  });

  it("no cierra el dialogo si falla", async () => {
    const alExito = vi.fn();
    const enviar = vi.fn().mockResolvedValue({
      ok: false,
      mensaje: "No se pudo guardar la corrección. Probá de nuevo.",
    });
    render(
      <FormularioCorreccionFichaje
        {...base}
        enviar={enviar}
        alExito={alExito}
      />,
    );
    await userEvent.type(
      screen.getByLabelText(/motivo de la corrección/i),
      "abc",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    expect(await screen.findByText(/no se pudo guardar/i)).toBeInTheDocument();
    expect(alExito).not.toHaveBeenCalled();
  });
});
