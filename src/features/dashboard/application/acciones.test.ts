import { beforeEach, describe, expect, it, vi } from "vitest";

const obtenerPanel = vi.fn();
vi.mock("./consultas", () => ({
  obtenerPanel: (...args: unknown[]) => obtenerPanel(...args),
}));
const cliente = { from: vi.fn() };
vi.mock("@/shared/supabase/servidor", () => ({
  crearClienteServidor: async () => cliente,
}));

import { PANEL_VACIO } from "../domain/panel";
import { cargarPanel } from "./acciones";

const ID = "bbbbbbbb-0000-4000-8000-0000000009e1";

beforeEach(() => {
  obtenerPanel.mockReset();
  obtenerPanel.mockResolvedValue(PANEL_VACIO);
});

describe("cargarPanel (server action del panel)", () => {
  it("lee el panel con el cliente de la sesion y el filtro pedido", async () => {
    const r = await cargarPanel(ID);
    expect(r).toBe(PANEL_VACIO);
    expect(obtenerPanel).toHaveBeenCalledWith(cliente, { objetivoId: ID });
  });

  it("sin filtro consulta todos los objetivos", async () => {
    await cargarPanel(null);
    expect(obtenerPanel).toHaveBeenCalledWith(cliente, { objetivoId: null });
  });

  it("un valor que no es UUID se descarta (no llega a la consulta)", async () => {
    await cargarPanel("1 or 1=1");
    expect(obtenerPanel).toHaveBeenCalledWith(cliente, { objetivoId: null });
  });

  it("si la lectura falla (p. ej. sin sesion) el error se propaga", async () => {
    obtenerPanel.mockRejectedValueOnce(new Error("permission denied"));
    await expect(cargarPanel(ID)).rejects.toThrow("permission denied");
  });
});
