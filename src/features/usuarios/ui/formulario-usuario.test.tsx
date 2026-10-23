import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FormularioUsuario } from "./formulario-usuario";

const objetivos = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito Sur" },
];

describe("FormularioUsuario (crear)", () => {
  it("un guardia (por defecto) elige objetivos; supervisor y admin no", async () => {
    render(
      <FormularioUsuario
        modo="crear"
        objetivos={objetivos}
        enviar={vi.fn()}
        alExito={() => {}}
      />,
    );
    expect(
      screen.getByRole("checkbox", { name: "Planta Norte" }),
    ).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/rol/i), "supervisor");
    expect(screen.queryByRole("checkbox", { name: "Planta Norte" })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText(/rol/i), "guardia");
    expect(
      screen.getByRole("checkbox", { name: "Planta Norte" }),
    ).toBeInTheDocument();
  });

  it("envia email, nombre, rol y los objetivos tildados", async () => {
    const enviar = vi.fn().mockResolvedValue({ ok: true, id: "u1" });
    const alExito = vi.fn();
    render(
      <FormularioUsuario
        modo="crear"
        objetivos={objetivos}
        enviar={enviar}
        alExito={alExito}
      />,
    );
    await userEvent.type(screen.getByLabelText(/email/i), "ana@x.com");
    await userEvent.type(screen.getByLabelText(/nombre/i), "Ana Pérez");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Depósito Sur" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /crear usuario/i }),
    );

    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    const datos = enviar.mock.calls[0][0] as FormData;
    expect(datos.get("email")).toBe("ana@x.com");
    expect(datos.get("nombre")).toBe("Ana Pérez");
    expect(datos.get("rol")).toBe("guardia");
    expect(datos.getAll("objetivos")).toEqual(["o2"]);
    await waitFor(() =>
      expect(alExito).toHaveBeenCalledWith({ ok: true, id: "u1" }),
    );
  });

  it("muestra los errores por campo y conserva lo tipeado", async () => {
    const enviar = vi.fn().mockResolvedValue({
      ok: false,
      mensaje: "Revisá los datos del formulario.",
      errores: { email: "Ya existe un usuario con ese email." },
    });
    const alExito = vi.fn();
    render(
      <FormularioUsuario
        modo="crear"
        objetivos={objetivos}
        enviar={enviar}
        alExito={alExito}
      />,
    );
    await userEvent.type(screen.getByLabelText(/email/i), "ana@x.com");
    await userEvent.type(screen.getByLabelText(/nombre/i), "Ana Pérez");
    await userEvent.click(
      screen.getByRole("button", { name: /crear usuario/i }),
    );

    expect(
      await screen.findByText("Ya existe un usuario con ese email."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveValue("ana@x.com");
    expect(screen.getByLabelText(/nombre/i)).toHaveValue("Ana Pérez");
    expect(alExito).not.toHaveBeenCalled();
  });

  it("muestra el mensaje general cuando no hay errores por campo", async () => {
    const enviar = vi
      .fn()
      .mockResolvedValue({
        ok: false,
        mensaje: "Solo un administrador activo puede gestionar usuarios.",
      });
    render(
      <FormularioUsuario
        modo="crear"
        objetivos={[]}
        enviar={enviar}
        alExito={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText(/email/i), "ana@x.com");
    await userEvent.type(screen.getByLabelText(/nombre/i), "Ana Pérez");
    await userEvent.click(
      screen.getByRole("button", { name: /crear usuario/i }),
    );
    expect(
      await screen.findByText(/solo un administrador activo/i),
    ).toBeInTheDocument();
  });

  it("sin objetivos cargados avisa que se pueden asignar despues", () => {
    render(
      <FormularioUsuario
        modo="crear"
        objetivos={[]}
        enviar={vi.fn()}
        alExito={() => {}}
      />,
    );
    expect(screen.getByText(/no hay objetivos/i)).toBeInTheDocument();
  });
});

describe("FormularioUsuario (editar)", () => {
  const inicial = {
    email: "beto@x.com",
    nombre: "Beto",
    rol: "guardia" as const,
    objetivoIds: ["o1"],
  };

  it("el email se ve pero no se edita; los objetivos asignados vienen tildados", () => {
    render(
      <FormularioUsuario
        modo="editar"
        objetivos={objetivos}
        inicial={inicial}
        enviar={vi.fn()}
        alExito={() => {}}
      />,
    );
    expect(screen.getByText("beto@x.com")).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Planta Norte" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Depósito Sur" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: /guardar cambios/i }),
    ).toBeInTheDocument();
  });

  it("con el rol bloqueado (uno mismo) igual envia el rol actual", async () => {
    const enviar = vi.fn().mockResolvedValue({ ok: true });
    render(
      <FormularioUsuario
        modo="editar"
        objetivos={[]}
        inicial={{ ...inicial, rol: "admin", objetivoIds: [] }}
        rolBloqueado
        enviar={enviar}
        alExito={() => {}}
      />,
    );
    expect(screen.getByLabelText(/rol/i)).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: /guardar cambios/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalled());
    expect((enviar.mock.calls[0][0] as FormData).get("rol")).toBe("admin");
  });
});
