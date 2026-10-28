import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { EstadoMarca } from "../application/acciones";
import { FormularioMarca } from "./formulario-marca";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const accion = vi.fn(async (): Promise<EstadoMarca> => ({
  errores: {},
  mensaje: null,
  ok: true,
}));

function montar(inicial = {}) {
  render(
    <FormularioMarca
      accion={accion}
      empresaNombre="Empresa X"
      inicial={{
        nombreVisible: null,
        colorPrimario: null,
        colorAcento: null,
        logoUrl: null,
        ...inicial,
      }}
    />,
  );
}

const primario = () => screen.getByLabelText(/color primario \(hex\)/i);
const acento = () => screen.getByLabelText(/color de acento \(hex\)/i);
const guardar = () => screen.getByRole("button", { name: /guardar/i });
const vistaPrevia = () => screen.getByTestId("vista-previa");

describe("FormularioMarca", () => {
  it("parte con los valores actuales y permite guardar", () => {
    montar({ nombreVisible: "Cas Seguridad", colorPrimario: "#0066cc" });
    expect(screen.getByLabelText(/nombre visible/i)).toHaveValue(
      "Cas Seguridad",
    );
    expect(primario()).toHaveValue("#0066cc");
    expect(guardar()).toBeEnabled();
  });

  it("un primario valido se aplica a la vista previa y muestra su contraste", async () => {
    montar();
    await userEvent.type(primario(), "#0066cc");
    expect(vistaPrevia().style.getPropertyValue("--primary")).toBe("#0066cc");
    expect(screen.getByText(/contraste del texto/i)).toHaveTextContent(
      /5\.\d:1/,
    );
    expect(guardar()).toBeEnabled();
  });

  it("un primario demasiado claro se rechaza: avisa, no lo aplica y bloquea guardar", async () => {
    montar();
    await userEvent.type(primario(), "#fde68a");
    expect(await screen.findByRole("alert")).toHaveTextContent(/claro/i);
    expect(vistaPrevia().style.getPropertyValue("--primary")).toBe("");
    expect(guardar()).toBeDisabled();
  });

  it("un hex incompleto bloquea guardar sin romper la vista previa", async () => {
    montar();
    await userEvent.type(primario(), "#12");
    expect(guardar()).toBeDisabled();
    expect(vistaPrevia().style.getPropertyValue("--primary")).toBe("");
  });

  it("el acento se aplica a la vista previa", async () => {
    montar();
    await userEvent.type(acento(), "#d97706");
    expect(vistaPrevia().style.getPropertyValue("--acento")).toBe("#d97706");
  });

  it("restablecer colores vuelve al tema por defecto", async () => {
    montar({ colorPrimario: "#0066cc", colorAcento: "#d97706" });
    await userEvent.click(
      screen.getByRole("button", { name: /restablecer colores/i }),
    );
    expect(primario()).toHaveValue("");
    expect(acento()).toHaveValue("");
    expect(vistaPrevia().style.getPropertyValue("--primary")).toBe("");
  });

  it("la vista previa muestra el nombre visible y, sin nombre, el de la empresa", async () => {
    montar();
    expect(vistaPrevia()).toHaveTextContent("Empresa X");
    await userEvent.type(screen.getByLabelText(/nombre visible/i), "Cas");
    expect(vistaPrevia()).toHaveTextContent("Cas");
  });

  it("rechaza un logo que no es PNG/JPG/WebP", async () => {
    montar();
    const archivo = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    await userEvent.upload(screen.getByLabelText(/logo/i), archivo, {
      applyAccept: false,
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/png|jpg|webp/i);
    expect(guardar()).toBeDisabled();
  });
});
