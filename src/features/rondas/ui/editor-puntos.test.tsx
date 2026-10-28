import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ResultadoPuntos } from "../application/acciones";
import { EditorPuntos } from "./editor-puntos";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const entrada = { id: "p1", nombre: "Entrada" };
const fondo = { id: "p2", nombre: "Fondo" };
const techo = { id: "p3", nombre: "Techo" };

function montar(
  props: Partial<Parameters<typeof EditorPuntos>[0]> = {},
  guardar = vi.fn(async (): Promise<ResultadoPuntos> => ({ ok: true })),
) {
  render(
    <EditorPuntos
      seleccionados={[entrada, fondo]}
      disponibles={[techo]}
      guardar={guardar}
      {...props}
    />,
  );
  return guardar;
}

const nombres = () =>
  screen
    .getAllByRole("listitem")
    .map((li) => li.textContent?.match(/Entrada|Fondo|Techo/)?.[0]);

describe("EditorPuntos", () => {
  it("lista los puntos en orden numerado", () => {
    montar();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("1")).toBeInTheDocument();
    expect(within(items[1]).getByText("Fondo")).toBeInTheDocument();
  });

  it("estado vacio explicito y guardar deshabilitado sin cambios", () => {
    montar({ seleccionados: [], disponibles: [techo] });
    expect(screen.getByText(/todav.a no hay puntos/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /guardar puntos/i }),
    ).toBeDisabled();
  });

  it("sube y baja puntos y los extremos quedan deshabilitados", async () => {
    montar();
    expect(
      screen.getByRole("button", { name: "Subir Entrada" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar Fondo" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Subir Fondo" }));
    expect(nombres()).toEqual(["Fondo", "Entrada"]);
    await userEvent.click(screen.getByRole("button", { name: "Bajar Fondo" }));
    expect(nombres()).toEqual(["Entrada", "Fondo"]);
  });

  it("quita un punto y pasa a estar disponible para agregarlo de nuevo", async () => {
    montar();
    await userEvent.click(
      screen.getByRole("button", { name: "Quitar Entrada" }),
    );
    expect(nombres()).toEqual(["Fondo"]);
    const select = screen.getByLabelText(/punto a agregar/i);
    expect(
      within(select).getByRole("option", { name: "Entrada" }),
    ).toBeInTheDocument();
  });

  it("agrega el punto elegido al final", async () => {
    montar();
    await userEvent.selectOptions(
      screen.getByLabelText(/punto a agregar/i),
      "p3",
    );
    await userEvent.click(screen.getByRole("button", { name: /^agregar$/i }));
    expect(nombres()).toEqual(["Entrada", "Fondo", "Techo"]);
  });

  it("guarda los ids en el orden mostrado", async () => {
    const guardar = montar();
    await userEvent.click(screen.getByRole("button", { name: "Subir Fondo" }));
    await userEvent.click(
      screen.getByRole("button", { name: /guardar puntos/i }),
    );
    expect(guardar).toHaveBeenCalledWith(["p2", "p1"]);
    // Tras guardar, lo mostrado pasa a ser lo guardado: no hay cambios pendientes.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /guardar puntos/i }),
      ).toBeDisabled(),
    );
  });

  it("muestra el motivo si el servidor rechaza el guardado", async () => {
    const guardar = vi.fn(async () => ({
      ok: false as const,
      mensaje: "Punto inválido.",
    }));
    montar({}, guardar);
    await userEvent.click(screen.getByRole("button", { name: "Subir Fondo" }));
    await userEvent.click(
      screen.getByRole("button", { name: /guardar puntos/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Punto inválido.",
    );
  });
});
