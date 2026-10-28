import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GuardiaShell } from "./guardia-shell";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));

describe("GuardiaShell", () => {
  it("ofrece cambiar la contraseña desde la barra", () => {
    render(
      <GuardiaShell
        nombre="Ana"
        empresaNombre="Empresa X"
        cerrarSesion={vi.fn(async () => {})}
      >
        <p>contenido</p>
      </GuardiaShell>,
    );
    expect(
      screen.getByRole("link", { name: /cambiar contraseña/i }),
    ).toHaveAttribute("href", "/cambiar-clave");
    expect(
      screen.getByRole("button", { name: /cerrar sesión/i }),
    ).toBeInTheDocument();
  });
});
