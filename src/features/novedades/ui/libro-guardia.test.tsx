import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { NovedadLibro } from "../domain/libro";
import { LibroGuardia } from "./libro-guardia";

const nov = (id: string, extra: Partial<NovedadLibro> = {}): NovedadLibro => ({
  id,
  objetivoId: "o1",
  objetivoNombre: "Planta Norte",
  guardiaNombre: "Ana",
  registradaPor: null,
  tipoNombre: "Portón abierto",
  tipoActivo: true,
  gravedad: "alta",
  texto: `Texto de ${id}`,
  servidorEn: "2026-10-22T15:30:00Z",
  dispositivoEn: "2026-10-22T15:29:00Z",
  corrigeA: null,
  adjuntosDeclarados: 0,
  adjuntosSubidos: 0,
  ...extra,
});

const tz = "America/Argentina/Buenos_Aires";

describe("LibroGuardia", () => {
  it("muestra un estado vacio con la indicacion de registrar", () => {
    render(<LibroGuardia novedades={[]} corregidas={new Set()} tz={tz} />);
    expect(screen.getByText(/todavía no hay novedades/i)).toBeInTheDocument();
  });

  it("lista las novedades con tipo, gravedad, hora y texto", () => {
    render(
      <LibroGuardia novedades={[nov("a")]} corregidas={new Set()} tz={tz} />,
    );
    const item = within(screen.getByRole("listitem"));
    expect(item.getByText("Portón abierto")).toBeInTheDocument();
    expect(item.getByText("Alta")).toBeInTheDocument();
    expect(item.getByText(/12:30/)).toBeInTheDocument();
    expect(item.getByText("Texto de a")).toBeInTheDocument();
  });

  it("marca la original corregida y la correccion, y el tipo desactivado se ve igual", () => {
    render(
      <LibroGuardia
        novedades={[
          nov("b", { corrigeA: "a", registradaPor: "Sara" }),
          nov("a", { tipoNombre: "Viejo", tipoActivo: false }),
        ]}
        corregidas={new Set(["a"])}
        tz={tz}
      />,
    );
    const [b, a] = screen.getAllByRole("listitem");
    expect(within(b).getByText("Corrección")).toBeInTheDocument();
    expect(within(b).getByText(/cargada por Sara/i)).toBeInTheDocument();
    expect(within(a).getByText("Corregida")).toBeInTheDocument();
    expect(within(a).getByText("Viejo")).toBeInTheDocument();
  });

  it("avisa fotos pendientes de subir", () => {
    render(
      <LibroGuardia
        novedades={[nov("a", { adjuntosDeclarados: 1, adjuntosSubidos: 0 })]}
        corregidas={new Set()}
        tz={tz}
      />,
    );
    expect(screen.getByText(/falta subir 1/i)).toBeInTheDocument();
  });
});
