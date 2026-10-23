import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PanelShell } from "./panel-shell";

const ruta = "/panel/objetivos";
vi.mock("next/navigation", () => ({ usePathname: () => ruta }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));

const sesion = {
  nombre: "Ana Admin",
  rol: "admin" as const,
  empresaNombre: "Empresa X",
};

function montar(rol: "admin" | "supervisor" = "admin") {
  return render(
    <PanelShell
      sesion={{ ...sesion, rol }}
      cerrarSesion={vi.fn(async () => {})}
    >
      <p>contenido</p>
    </PanelShell>,
  );
}

describe("PanelShell", () => {
  it("muestra la empresa, el contenido y la navegacion principal", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(screen.getAllByText("Empresa X").length).toBeGreaterThan(0);
    expect(screen.getByText("contenido")).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Objetivos" }),
    ).toHaveAttribute("href", "/panel/objetivos");
  });

  it("Rondas esta habilitado y enlaza a /panel/rondas", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(within(nav).getByRole("link", { name: "Rondas" })).toHaveAttribute(
      "href",
      "/panel/rondas",
    );
  });

  it("marca la seccion activa con aria-current", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(
      within(nav).getByRole("link", { name: "Objetivos" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Inicio" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("Novedades es un enlace habilitado al libro", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(
      within(nav).getByRole("link", { name: /novedades/i }),
    ).toHaveAttribute("href", "/panel/novedades");
  });

  it("Reportes es un enlace habilitado a /panel/reportes", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(
      within(nav).getByRole("link", { name: /reportes/i }),
    ).toHaveAttribute("href", "/panel/reportes");
  });

  it("los modulos futuros no son enlaces y se anuncian como proximamente", () => {
    montar();
    const nav = screen.getByRole("navigation", { name: /principal/i });
    expect(within(nav).queryByRole("link", { name: /fichajes/i })).toBeNull();
    const fichajes = within(nav)
      .getByText("Fichajes")
      .closest("[aria-disabled]");
    expect(fichajes).toHaveAttribute("aria-disabled", "true");
    expect(fichajes).toHaveTextContent(/pr.ximamente/i);
  });

  it("Usuarios aparece para el admin pero no para el supervisor", () => {
    const { unmount } = montar("admin");
    expect(
      within(screen.getByRole("navigation", { name: /principal/i })).getByRole(
        "link",
        { name: "Usuarios" },
      ),
    ).toHaveAttribute("href", "/panel/usuarios");
    unmount();
    montar("supervisor");
    expect(
      within(
        screen.getByRole("navigation", { name: /principal/i }),
      ).queryByRole("link", { name: "Usuarios" }),
    ).toBeNull();
  });

  it("el menu de usuario ofrece cambiar la contraseña", async () => {
    montar();
    await userEvent.click(
      screen.getByRole("button", { name: /menú de usuario/i }),
    );
    expect(
      await screen.findByRole("menuitem", { name: /cambiar contraseña/i }),
    ).toHaveAttribute("href", "/cambiar-clave");
  });

  it("muestra las migas de pan de la ruta actual", () => {
    montar();
    const migas = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(within(migas).getByText("Objetivos")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(migas).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "href",
      "/panel",
    );
  });
});
