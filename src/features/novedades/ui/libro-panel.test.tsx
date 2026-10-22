import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { NovedadLibro } from "../domain/libro";
import { LibroPanel } from "./libro-panel";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...r
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));

const nov = (id: string, extra: Partial<NovedadLibro> = {}): NovedadLibro => ({
  id,
  objetivoId: "o1",
  objetivoNombre: "Planta Norte",
  guardiaNombre: "Ana",
  registradaPor: null,
  tipoNombre: "Robo",
  tipoActivo: true,
  gravedad: "critica",
  texto: `Texto de ${id}`,
  servidorEn: "2026-10-22T15:30:00Z",
  dispositivoEn: "2026-10-22T15:29:00Z",
  corrigeA: null,
  adjuntosDeclarados: 0,
  adjuntosSubidos: 0,
  ...extra,
});

const base = {
  objetivos: [
    { id: "o1", nombre: "Planta Norte" },
    { id: "o2", nombre: "Depósito" },
  ],
  filtro: {},
  tz: "America/Argentina/Buenos_Aires",
  pagina: 1,
  hayMas: false,
  corregidas: new Set<string>(),
};

describe("LibroPanel", () => {
  it("muestra un estado vacio explicito sin novedades", () => {
    render(<LibroPanel {...base} novedades={[]} />);
    expect(screen.getByText(/no hay novedades/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("con filtros activos el vacio lo aclara", () => {
    render(
      <LibroPanel {...base} novedades={[]} filtro={{ gravedad: "alta" }} />,
    );
    expect(screen.getByText(/ninguna novedad coincide/i)).toBeInTheDocument();
  });

  it("lista cada novedad con gravedad, tipo, objetivo, guardia y enlace al detalle", () => {
    render(<LibroPanel {...base} novedades={[nov("a")]} />);
    const fila = screen.getAllByRole("row")[1];
    const f = within(fila);
    expect(f.getByText("Crítica")).toBeInTheDocument();
    expect(f.getByText("Robo")).toBeInTheDocument();
    expect(f.getByText("Planta Norte")).toBeInTheDocument();
    expect(f.getByText("Ana")).toBeInTheDocument();
    expect(f.getByText("12:30")).toBeInTheDocument(); // hora AR
    expect(f.getByRole("link", { name: /texto de a/i })).toHaveAttribute(
      "href",
      "/panel/novedades/a",
    );
  });

  it("marca las corregidas y las correcciones", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("b", { corrigeA: "a" }), nov("a")]}
        corregidas={new Set(["a"])}
      />,
    );
    const filas = screen.getAllByRole("row");
    expect(within(filas[1]).getByText("Corrección")).toBeInTheDocument();
    expect(within(filas[2]).getByText("Corregida")).toBeInTheDocument();
    expect(within(filas[1]).queryByText("Corregida")).toBeNull();
  });

  it("el historial muestra el tipo desactivado con su nombre y lo aclara", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("a", { tipoNombre: "Tipo viejo", tipoActivo: false })]}
      />,
    );
    expect(screen.getByText("Tipo viejo")).toBeInTheDocument();
    expect(screen.getByText(/desactivado/i)).toBeInTheDocument();
  });

  it("indica fotos pendientes", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("a", { adjuntosDeclarados: 2, adjuntosSubidos: 1 })]}
      />,
    );
    expect(screen.getByText(/falta subir 1/i)).toBeInTheDocument();
  });

  it("los filtros reflejan la seleccion y envian por GET", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("a")]}
        filtro={{ objetivoId: "o2", gravedad: "alta" }}
      />,
    );
    expect(screen.getByLabelText(/objetivo/i)).toHaveValue("o2");
    expect(screen.getByLabelText(/gravedad/i)).toHaveValue("alta");
    const form = screen
      .getByRole("button", { name: /filtrar/i })
      .closest("form")!;
    expect(form).toHaveAttribute("method", "get");
  });

  it("paginacion: anterior/siguiente conservan los filtros", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("a")]}
        pagina={2}
        hayMas
        filtro={{ gravedad: "alta" }}
      />,
    );
    expect(screen.getByRole("link", { name: /anterior/i })).toHaveAttribute(
      "href",
      "/panel/novedades?gravedad=alta",
    );
    expect(screen.getByRole("link", { name: /siguiente/i })).toHaveAttribute(
      "href",
      "/panel/novedades?gravedad=alta&pagina=3",
    );
  });

  it("la paginacion tambien conserva el objetivo filtrado", () => {
    render(
      <LibroPanel
        {...base}
        novedades={[nov("a")]}
        pagina={1}
        hayMas
        filtro={{ objetivoId: "o2" }}
      />,
    );
    // En la pagina 1 con mas resultados ya aparece "Siguiente".
    expect(screen.getByRole("link", { name: /siguiente/i })).toHaveAttribute(
      "href",
      "/panel/novedades?objetivo=o2&pagina=2",
    );
    expect(screen.queryByRole("link", { name: /anterior/i })).toBeNull();
  });

  it("con filtros ofrece Limpiar; sin filtros no", () => {
    const { unmount } = render(
      <LibroPanel
        {...base}
        novedades={[nov("a")]}
        filtro={{ gravedad: "alta" }}
      />,
    );
    expect(screen.getByRole("link", { name: /limpiar/i })).toHaveAttribute(
      "href",
      "/panel/novedades",
    );
    unmount();
    render(<LibroPanel {...base} novedades={[nov("a")]} />);
    expect(screen.queryByRole("link", { name: /limpiar/i })).toBeNull();
  });

  it("en la primera pagina sin mas resultados no hay paginacion", () => {
    render(<LibroPanel {...base} novedades={[nov("a")]} />);
    expect(screen.queryByRole("link", { name: /anterior/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /siguiente/i })).toBeNull();
  });
});
