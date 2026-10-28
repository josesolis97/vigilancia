import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BotonConfirmar } from "./boton-confirmar";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function montar(accion = vi.fn(async () => {})) {
  render(
    <BotonConfirmar
      accion={accion}
      titulo="¿Desactivar objetivo?"
      descripcion="Los guardias dejarán de poder fichar."
      etiquetaConfirmar="Desactivar"
      mensajeExito="Objetivo desactivado."
    >
      Desactivar objetivo
    </BotonConfirmar>,
  );
  return accion;
}

describe("BotonConfirmar", () => {
  it("pide confirmacion y no ejecuta la accion al abrir", async () => {
    const accion = montar();
    await userEvent.click(
      screen.getByRole("button", { name: "Desactivar objetivo" }),
    );
    expect(
      await screen.findByRole("alertdialog", { name: /desactivar objetivo/i }),
    ).toBeInTheDocument();
    expect(accion).not.toHaveBeenCalled();
  });

  it("cancelar cierra el dialogo sin ejecutar", async () => {
    const accion = montar();
    await userEvent.click(
      screen.getByRole("button", { name: "Desactivar objetivo" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /cancelar/i }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(accion).not.toHaveBeenCalled();
  });

  it("confirmar ejecuta la accion una vez y avisa con un toast", async () => {
    const accion = montar();
    await userEvent.click(
      screen.getByRole("button", { name: "Desactivar objetivo" }),
    );
    const dialogo = await screen.findByRole("alertdialog");
    await userEvent.click(
      screen.getByRole("button", { name: /^desactivar$/i }),
    );
    await waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Objetivo desactivado."),
    );
    expect(dialogo).toBeDefined();
  });

  it("si la accion falla muestra un toast de error", async () => {
    montar(
      vi.fn(async () => {
        throw new Error("rls");
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Desactivar objetivo" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /^desactivar$/i }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
