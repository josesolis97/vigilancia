import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ListaObjetivos } from "./lista-objetivos";

describe("ListaObjetivos", () => {
  it("muestra un estado vacio explicito", () => {
    render(<ListaObjetivos objetivos={[]} />);
    expect(screen.getByText(/no hay objetivos/i)).toBeInTheDocument();
  });

  it("lista objetivos con enlace al detalle y marca los inactivos", () => {
    render(
      <ListaObjetivos
        objetivos={[
          {
            id: "a1",
            nombre: "Planta Norte",
            direccion: "Calle 1",
            lat: null,
            lng: null,
            activo: true,
          },
          {
            id: "b2",
            nombre: "Deposito",
            direccion: null,
            lat: null,
            lng: null,
            activo: false,
          },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Planta Norte" })).toHaveAttribute(
      "href",
      "/panel/objetivos/a1",
    );
    expect(screen.getByText(/inactivo/i)).toBeInTheDocument();
    expect(screen.getByText("Activo")).toBeInTheDocument();
    // Tabla de datos: 1 fila de encabezado + 2 objetivos.
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(
      screen.getByRole("columnheader", { name: /direcci.n/i }),
    ).toBeInTheDocument();
  });
});
