import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FormularioCambiarClave } from "./formulario-cambiar-clave";

const SIN_ERRORES = { errores: {}, mensaje: null };

describe("FormularioCambiarClave", () => {
  it("forzado: explica que hay que cambiar la clave temporal", () => {
    render(<FormularioCambiarClave accion={vi.fn()} forzado />);
    expect(screen.getByText(/clave temporal/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /volver/i })).toBeNull();
  });

  it("voluntario: ofrece volver", () => {
    render(<FormularioCambiarClave accion={vi.fn()} forzado={false} />);
    expect(screen.queryByText(/clave temporal/i)).toBeNull();
    expect(screen.getByRole("link", { name: /volver/i })).toBeInTheDocument();
  });

  it("envia actual, nueva y confirmacion", async () => {
    const accion = vi.fn().mockResolvedValue(SIN_ERRORES);
    render(<FormularioCambiarClave accion={accion} forzado />);
    await userEvent.type(
      screen.getByLabelText(/contraseña actual/i),
      "Temporal-2468",
    );
    await userEvent.type(
      screen.getByLabelText(/^contraseña nueva/i),
      "Nueva-Clave-9753",
    );
    await userEvent.type(screen.getByLabelText(/repetir/i), "Nueva-Clave-9753");
    await userEvent.click(
      screen.getByRole("button", { name: /cambiar contraseña/i }),
    );
    await waitFor(() => expect(accion).toHaveBeenCalled());
    const datos = accion.mock.calls[0][1] as FormData;
    expect(datos.get("actual")).toBe("Temporal-2468");
    expect(datos.get("nueva")).toBe("Nueva-Clave-9753");
    expect(datos.get("confirmacion")).toBe("Nueva-Clave-9753");
  });

  it("muestra los errores y NO borra lo tipeado", async () => {
    const accion = vi.fn().mockResolvedValue({
      errores: { actual: "La contraseña actual no es correcta." },
      mensaje: "Revisá los datos del formulario.",
    });
    render(<FormularioCambiarClave accion={accion} forzado />);
    await userEvent.type(screen.getByLabelText(/contraseña actual/i), "mala");
    await userEvent.type(
      screen.getByLabelText(/^contraseña nueva/i),
      "Nueva-Clave-9753",
    );
    await userEvent.type(screen.getByLabelText(/repetir/i), "Nueva-Clave-9753");
    await userEvent.click(
      screen.getByRole("button", { name: /cambiar contraseña/i }),
    );
    expect(
      await screen.findByText("La contraseña actual no es correcta."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/contraseña actual/i)).toHaveValue("mala");
    expect(screen.getByLabelText(/^contraseña nueva/i)).toHaveValue(
      "Nueva-Clave-9753",
    );
  });

  it("lista los requisitos de la clave nueva", () => {
    render(<FormularioCambiarClave accion={vi.fn()} forzado={false} />);
    expect(screen.getByText(/al menos 10 caracteres/i)).toBeInTheDocument();
  });

  it("permite ver u ocultar cada contraseña", async () => {
    render(<FormularioCambiarClave accion={vi.fn()} forzado />);
    const campo = screen.getByLabelText(/^contraseña nueva/i);
    expect(campo).toHaveAttribute("type", "password");
    await userEvent.click(
      screen.getAllByRole("button", { name: /mostrar contraseña/i })[1],
    );
    expect(campo).toHaveAttribute("type", "text");
  });
});
