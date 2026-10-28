import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DialogoClaveTemporal } from "./dialogo-clave-temporal";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("DialogoClaveTemporal (se muestra una sola vez)", () => {
  let escribir: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    escribir = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: escribir },
      configurable: true,
    });
  });

  it("muestra el email, la clave y avisa que no se vuelve a ver", () => {
    render(
      <DialogoClaveTemporal
        email="ana@x.com"
        claveTemporal="Abcd2345Efgh6789"
        alCerrar={() => {}}
      />,
    );
    expect(screen.getByText("ana@x.com")).toBeInTheDocument();
    expect(screen.getByText("Abcd2345Efgh6789")).toBeInTheDocument();
    expect(screen.getByText(/una sola vez/i)).toBeInTheDocument();
    expect(screen.getByText(/deberá cambiarla/i)).toBeInTheDocument();
  });

  it("copia la clave al portapapeles", async () => {
    render(
      <DialogoClaveTemporal
        email="ana@x.com"
        claveTemporal="Abcd2345Efgh6789"
        alCerrar={() => {}}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: /copiar contraseña/i }),
    );
    expect(escribir).toHaveBeenCalledWith("Abcd2345Efgh6789");
    expect(
      await screen.findByRole("button", { name: /copiada/i }),
    ).toBeInTheDocument();
  });

  it("avisa si el portapapeles falla", async () => {
    escribir.mockRejectedValue(new Error("denegado"));
    const { toast } = await import("sonner");
    render(
      <DialogoClaveTemporal
        email="ana@x.com"
        claveTemporal="Abcd2345Efgh6789"
        alCerrar={() => {}}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: /copiar contraseña/i }),
    );
    expect(toast.error).toHaveBeenCalled();
  });

  it("al confirmar llama a alCerrar", async () => {
    const alCerrar = vi.fn();
    render(
      <DialogoClaveTemporal
        email="ana@x.com"
        claveTemporal="Abcd2345Efgh6789"
        alCerrar={alCerrar}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /listo/i }));
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it("no se cierra al hacer clic fuera (evita perder la clave por accidente)", async () => {
    const alCerrar = vi.fn();
    render(
      <DialogoClaveTemporal
        email="ana@x.com"
        claveTemporal="Abcd2345Efgh6789"
        alCerrar={alCerrar}
      />,
    );
    fireEvent.pointerDown(document.body);
    fireEvent.pointerUp(document.body);
    fireEvent.click(document.body);
    expect(alCerrar).not.toHaveBeenCalled();
  });
});
