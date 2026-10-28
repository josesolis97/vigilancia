import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { NovedadLibro } from "../domain/libro";
import { DetalleNovedad } from "./detalle-novedad";

vi.mock("../application/acciones", () => ({ corregirNovedad: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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

const tipos = [
  {
    id: "t1",
    nombre: "Robo",
    gravedad: "critica" as const,
    requiere_foto: true,
    activo: true,
  },
];

const base = {
  tz: "America/Argentina/Buenos_Aires",
  fotos: new Map<string, { id: string; url: string }[]>(),
  ubicacion: new Map<
    string,
    { lat: number; lng: number; precisionM: number | null } | null
  >(),
  tipos,
  puedeCorregir: true,
  idActual: "a",
};

describe("DetalleNovedad", () => {
  it("muestra la novedad con su contexto", () => {
    render(<DetalleNovedad {...base} cadena={[nov("a")]} />);
    expect(screen.getByRole("heading", { name: "Robo" })).toBeInTheDocument();
    expect(screen.getByText("Texto de a")).toBeInTheDocument();
    expect(screen.getByText(/Planta Norte/)).toBeInTheDocument();
    expect(screen.getByText(/Ana/)).toBeInTheDocument();
    expect(screen.getByText("Crítica")).toBeInTheDocument();
  });

  it("sin correcciones no muestra la cadena", () => {
    render(<DetalleNovedad {...base} cadena={[nov("a")]} />);
    expect(
      screen.queryByRole("list", { name: /cadena de correcciones/i }),
    ).toBeNull();
  });

  it("muestra la cadena en orden: original, correccion vigente; resalta la actual", () => {
    render(
      <DetalleNovedad
        {...base}
        idActual="a"
        cadena={[
          nov("a"),
          nov("b", {
            corrigeA: "a",
            registradaPor: "Sara",
            texto: "Texto de b",
          }),
        ]}
      />,
    );
    const lista = screen.getByRole("list", { name: /cadena de correcciones/i });
    const items = within(lista).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Original")).toBeInTheDocument();
    expect(within(items[0]).getByText("Corregida")).toBeInTheDocument();
    expect(within(items[1]).getByText("Vigente")).toBeInTheDocument();
    expect(within(items[1]).getByText(/Sara/)).toBeInTheDocument();
    expect(within(items[0]).getByText("Estás viendo esta")).toBeInTheDocument();
    expect(
      within(items[1]).getByRole("link", { name: /ver esta/i }),
    ).toHaveAttribute("href", "/panel/novedades/b");
  });

  it("muestra las fotos con su URL firmada y las pendientes", () => {
    render(
      <DetalleNovedad
        {...base}
        cadena={[nov("a", { adjuntosDeclarados: 2, adjuntosSubidos: 1 })]}
        fotos={new Map([["a", [{ id: "f1", url: "https://x/firmada" }]]])}
      />,
    );
    expect(screen.getByRole("img", { name: /foto 1/i })).toHaveAttribute(
      "src",
      "https://x/firmada",
    );
    expect(screen.getByText(/falta subir 1/i)).toBeInTheDocument();
    expect(screen.getByText(/todavía no se subieron/i)).toBeInTheDocument();
  });

  it("muestra la ubicacion puntual si existe", () => {
    render(
      <DetalleNovedad
        {...base}
        cadena={[nov("a")]}
        ubicacion={
          new Map([["a", { lat: -34.6037, lng: -58.3816, precisionM: 12 }]])
        }
      />,
    );
    expect(screen.getByText(/-34\.60370, -58\.38160/)).toBeInTheDocument();
    expect(screen.getByText(/±12 m/)).toBeInTheDocument();
  });

  it("ofrece corregir solo en la ultima de la cadena y solo a gestion", () => {
    const { rerender } = render(
      <DetalleNovedad {...base} cadena={[nov("a")]} />,
    );
    expect(
      screen.getByRole("button", { name: /corregir/i }),
    ).toBeInTheDocument();
    rerender(
      <DetalleNovedad {...base} puedeCorregir={false} cadena={[nov("a")]} />,
    );
    expect(screen.queryByRole("button", { name: /corregir/i })).toBeNull();
    rerender(
      <DetalleNovedad
        {...base}
        cadena={[nov("a"), nov("b", { corrigeA: "a" })]}
      />,
    );
    // Solo la vigente (b) ofrece corregir.
    expect(screen.getAllByRole("button", { name: /corregir/i })).toHaveLength(
      1,
    );
  });

  it("el tipo desactivado se muestra igual en el historial", () => {
    render(
      <DetalleNovedad
        {...base}
        cadena={[nov("a", { tipoNombre: "Viejo", tipoActivo: false })]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Viejo" })).toBeInTheDocument();
    expect(screen.getByText(/desactivado/i)).toBeInTheDocument();
  });
});
