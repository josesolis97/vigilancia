import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AvisoEscaneo } from "./aviso-escaneo";

describe("AvisoEscaneo", () => {
  it("muestra titulo, explicacion y un enlace de accion", () => {
    render(
      <AvisoEscaneo
        titulo="Iniciá sesión"
        descripcion="Para registrar el punto necesitás ingresar con tu usuario."
        accion={{ href: "/login", texto: "Ir a iniciar sesión" }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Iniciá sesión" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/necesitás ingresar/)).toBeInTheDocument();
    const enlace = screen.getByRole("link", { name: "Ir a iniciar sesión" });
    expect(enlace).toHaveAttribute("href", "/login");
    expect(enlace.className).toMatch(/h-(12|16)/);
  });
});
