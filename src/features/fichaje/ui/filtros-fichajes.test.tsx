import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FiltrosFichajes } from "./filtros-fichajes";
import { PaginacionFichajes } from "./paginacion-fichajes";

const objetivos = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito Sur" },
];
const guardias = [
  { id: "g1", nombre: "Ana" },
  { id: "g2", nombre: "Beto" },
];
const filtros = {
  objetivoId: "o2",
  guardiaId: null,
  desde: "2026-10-17",
  hasta: "2026-10-23",
  pagina: 1,
};

describe("FiltrosFichajes", () => {
  it("es un formulario GET con los valores actuales", () => {
    render(
      <FiltrosFichajes
        objetivos={objetivos}
        guardias={guardias}
        filtros={filtros}
        aviso={null}
      />,
    );
    const form = screen.getByRole("search");
    expect(form).toHaveAttribute("method", "get");
    expect(screen.getByLabelText("Objetivo")).toHaveValue("o2");
    expect(screen.getByLabelText("Guardia")).toHaveValue("");
    expect(screen.getByLabelText("Desde")).toHaveValue("2026-10-17");
    expect(screen.getByLabelText("Hasta")).toHaveValue("2026-10-23");
    expect(
      within(screen.getByLabelText("Guardia")).getByRole("option", {
        name: "Todos los guardias",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /limpiar/i })).toHaveAttribute(
      "href",
      "/panel/fichajes",
    );
  });

  it("los nombres de campo son los de la URL (objetivo, guardia, desde, hasta)", () => {
    render(
      <FiltrosFichajes
        objetivos={objetivos}
        guardias={guardias}
        filtros={filtros}
        aviso={null}
      />,
    );
    expect(screen.getByLabelText("Objetivo")).toHaveAttribute(
      "name",
      "objetivo",
    );
    expect(screen.getByLabelText("Guardia")).toHaveAttribute("name", "guardia");
    expect(screen.getByLabelText("Desde")).toHaveAttribute("name", "desde");
    expect(screen.getByLabelText("Hasta")).toHaveAttribute("name", "hasta");
  });

  it("muestra el aviso cuando el rango pedido era invalido", () => {
    render(
      <FiltrosFichajes
        objetivos={[]}
        guardias={[]}
        filtros={filtros}
        aviso="El rango no puede superar los 31 días (pediste 92)."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/31 días/);
  });
});

describe("PaginacionFichajes", () => {
  const href = (n: number) => `/panel/fichajes?pagina=${n}`;

  it("no se muestra con una sola pagina", () => {
    const { container } = render(
      <PaginacionFichajes
        pagina={1}
        paginas={1}
        total={5}
        tamano={20}
        hrefDe={href}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("indica el rango visible y enlaza a la siguiente", () => {
    render(
      <PaginacionFichajes
        pagina={1}
        paginas={3}
        total={45}
        tamano={20}
        hrefDe={href}
      />,
    );
    expect(screen.getByText(/1–20 de 45/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /siguiente/i })).toHaveAttribute(
      "href",
      href(2),
    );
    expect(screen.queryByRole("link", { name: /anterior/i })).toBeNull();
  });

  it("en el medio hay anterior y siguiente; en la ultima el rango se acota", () => {
    const { rerender } = render(
      <PaginacionFichajes
        pagina={2}
        paginas={3}
        total={45}
        tamano={20}
        hrefDe={href}
      />,
    );
    expect(screen.getByRole("link", { name: /anterior/i })).toHaveAttribute(
      "href",
      href(1),
    );
    expect(screen.getByRole("link", { name: /siguiente/i })).toHaveAttribute(
      "href",
      href(3),
    );
    rerender(
      <PaginacionFichajes
        pagina={3}
        paginas={3}
        total={45}
        tamano={20}
        hrefDe={href}
      />,
    );
    expect(screen.getByText(/41–45 de 45/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /siguiente/i })).toBeNull();
  });
});
