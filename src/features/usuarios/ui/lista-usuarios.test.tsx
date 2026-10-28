import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { UsuarioFila } from "../application/consultas";
import { ListaUsuarios } from "./lista-usuarios";

vi.mock("../application/acciones", () => ({
  crearUsuarioAccion: vi.fn(),
  editarUsuarioAccion: vi.fn(),
  cambiarEstadoUsuarioAccion: vi.fn(),
  restablecerClaveAccion: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const usuarios: UsuarioFila[] = [
  {
    id: "u1",
    email: "ana@x.com",
    nombre: "Ana Pérez",
    rol: "guardia",
    activo: true,
    debeCambiarClave: false,
    objetivos: [
      { id: "o1", nombre: "Planta Norte" },
      { id: "o2", nombre: "Depósito Sur" },
    ],
  },
  {
    id: "u2",
    email: "beto@x.com",
    nombre: "Beto Ramos",
    rol: "supervisor",
    activo: true,
    debeCambiarClave: true,
    objetivos: [],
  },
  {
    id: "u3",
    email: "carla@x.com",
    nombre: "Carla Admin",
    rol: "admin",
    activo: true,
    debeCambiarClave: false,
    objetivos: [],
  },
  {
    id: "u4",
    email: "dani@x.com",
    nombre: "Dani Baja",
    rol: "guardia",
    activo: false,
    debeCambiarClave: false,
    objetivos: [],
  },
];

const opciones = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito Sur" },
];

function filas() {
  return screen.getAllByRole("row").slice(1);
}

describe("ListaUsuarios", () => {
  it("lista nombre, email, rol, estado y objetivos asignados", () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    expect(filas()).toHaveLength(4);
    const ana = within(screen.getByRole("row", { name: /Ana Pérez/ }));
    expect(ana.getByText("ana@x.com")).toBeInTheDocument();
    expect(ana.getByText("Guardia")).toBeInTheDocument();
    expect(ana.getByText("Planta Norte")).toBeInTheDocument();
    expect(ana.getByText("Depósito Sur")).toBeInTheDocument();
    expect(ana.getByText("Activo")).toBeInTheDocument();
    const dani = within(screen.getByRole("row", { name: /Dani Baja/ }));
    expect(dani.getByText("Inactivo")).toBeInTheDocument();
  });

  it("marca a quien tiene la clave temporal pendiente de cambio", () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    const beto = within(screen.getByRole("row", { name: /Beto Ramos/ }));
    expect(beto.getByText(/clave temporal/i)).toBeInTheDocument();
    const ana = within(screen.getByRole("row", { name: /Ana Pérez/ }));
    expect(ana.queryByText(/clave temporal/i)).toBeNull();
  });

  it("busca por nombre o email", async () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    await userEvent.type(
      screen.getByRole("searchbox", { name: /buscar/i }),
      "ramos",
    );
    expect(filas()).toHaveLength(1);
    expect(screen.getByText("Beto Ramos")).toBeInTheDocument();
  });

  it("filtra por rol", async () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    await userEvent.selectOptions(
      screen.getByLabelText(/filtrar por rol/i),
      "guardia",
    );
    expect(filas()).toHaveLength(2);
    expect(screen.queryByText("Beto Ramos")).toBeNull();
  });

  it("sin coincidencias muestra un estado vacio con la opcion de limpiar", async () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    await userEvent.type(
      screen.getByRole("searchbox", { name: /buscar/i }),
      "zzzz",
    );
    expect(screen.getByText(/ningún usuario coincide/i)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /limpiar filtros/i }),
    );
    expect(filas()).toHaveLength(4);
  });

  it("no ofrece desactivarse a uno mismo ni restablecer la propia clave", () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    const yo = within(screen.getByRole("row", { name: /Carla Admin/ }));
    expect(yo.getByText(/vos/i)).toBeInTheDocument();
    expect(yo.queryByRole("button", { name: /desactivar/i })).toBeNull();
    expect(yo.queryByRole("button", { name: /restablecer/i })).toBeNull();
    expect(yo.getByRole("button", { name: /editar/i })).toBeInTheDocument();
  });

  it("ofrece desactivar a los activos y reactivar a los inactivos", () => {
    render(
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={opciones}
        usuarioActualId="u3"
      />,
    );
    const ana = within(screen.getByRole("row", { name: /Ana Pérez/ }));
    expect(
      ana.getByRole("button", { name: /desactivar/i }),
    ).toBeInTheDocument();
    const dani = within(screen.getByRole("row", { name: /Dani Baja/ }));
    expect(
      dani.getByRole("button", { name: /reactivar/i }),
    ).toBeInTheDocument();
    expect(dani.queryByRole("button", { name: /restablecer/i })).toBeNull();
  });

  it("estado vacio cuando no hay usuarios", () => {
    render(<ListaUsuarios usuarios={[]} objetivos={[]} usuarioActualId="u3" />);
    expect(screen.getByText(/todavía no hay usuarios/i)).toBeInTheDocument();
  });
});
