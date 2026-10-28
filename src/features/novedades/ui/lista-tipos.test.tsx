import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TipoNovedad } from "../application/consultas-tipos";
import { ListaTipos } from "./lista-tipos";

vi.mock("../application/acciones-tipos", () => ({
  crearTipo: vi.fn(),
  actualizarTipo: vi.fn(),
  cambiarActivoTipo: vi.fn(),
  eliminarTipo: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const tipos: TipoNovedad[] = [
  {
    id: "t1",
    nombre: "Robo",
    gravedad: "critica",
    requiere_foto: true,
    activo: true,
  },
  {
    id: "t2",
    nombre: "Ronda sin novedad",
    gravedad: "info",
    requiere_foto: false,
    activo: false,
  },
];

describe("ListaTipos", () => {
  it("muestra un estado vacio explicito", () => {
    render(<ListaTipos tipos={[]} />);
    expect(screen.getByText(/todavía no hay tipos/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("lista los tipos con gravedad, foto y estado (inactivos incluidos)", () => {
    render(<ListaTipos tipos={tipos} />);
    const filas = screen.getAllByRole("row");
    expect(filas).toHaveLength(3); // encabezado + 2
    const robo = within(filas[1]);
    expect(robo.getByText("Robo")).toBeInTheDocument();
    expect(robo.getByText("Crítica")).toBeInTheDocument();
    expect(robo.getByText("Obligatoria")).toBeInTheDocument();
    expect(robo.getByText("Activo")).toBeInTheDocument();
    const info = within(filas[2]);
    expect(info.getByText("Informativa")).toBeInTheDocument();
    expect(info.getByText("No requerida")).toBeInTheDocument();
    expect(info.getByText("Inactivo")).toBeInTheDocument();
  });

  it("ofrece editar y des/activar; eliminar solo en tipos inactivos", () => {
    render(<ListaTipos tipos={tipos} />);
    const filas = screen.getAllByRole("row");
    const robo = within(filas[1]);
    expect(robo.getByRole("button", { name: /editar/i })).toBeInTheDocument();
    expect(
      robo.getByRole("button", { name: /desactivar/i }),
    ).toBeInTheDocument();
    expect(robo.queryByRole("button", { name: /eliminar/i })).toBeNull();
    const viejo = within(filas[2]);
    expect(
      viejo.getByRole("button", { name: /reactivar/i }),
    ).toBeInTheDocument();
    expect(
      viejo.getByRole("button", { name: /eliminar/i }),
    ).toBeInTheDocument();
  });
});
