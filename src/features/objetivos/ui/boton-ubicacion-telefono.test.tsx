import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  UbicacionError,
  type Posicion,
  type UbicacionPort,
} from "@/features/fichaje/application/ubicacion-port";

import { BotonUbicacionTelefono } from "./boton-ubicacion-telefono";

function montar(posicion: () => Promise<Posicion>) {
  const posicionPuntual = vi.fn(posicion);
  render(
    <form>
      <input name="lat" aria-label="Latitud" defaultValue="" />
      <input name="lng" aria-label="Longitud" defaultValue="" />
      <BotonUbicacionTelefono
        ubicacion={{ posicionPuntual } as UbicacionPort}
      />
    </form>,
  );
  return { posicionPuntual };
}

const tomar = () =>
  userEvent.click(
    screen.getByRole("button", { name: /usar ubicación del teléfono/i }),
  );

describe("BotonUbicacionTelefono", () => {
  it("no pide la ubicacion hasta que se toca el boton", () => {
    const { posicionPuntual } = montar(async () => ({
      lat: 1,
      lng: 2,
      precisionM: 5,
    }));
    expect(posicionPuntual).not.toHaveBeenCalled();
  });

  it("completa latitud y longitud del formulario, que siguen editables", async () => {
    montar(async () => ({
      lat: -34.60372345,
      lng: -58.38159111,
      precisionM: 8,
    }));
    await tomar();
    expect(await screen.findByRole("status")).toHaveTextContent(/±8 m/);
    const lat = screen.getByLabelText("Latitud");
    expect(lat).toHaveValue("-34.603723");
    expect(screen.getByLabelText("Longitud")).toHaveValue("-58.381591");
    await userEvent.clear(lat);
    await userEvent.type(lat, "-34.5");
    expect(lat).toHaveValue("-34.5");
  });

  it("avisa si la lectura es poco precisa", async () => {
    montar(async () => ({ lat: 1, lng: 2, precisionM: 120 }));
    await tomar();
    expect(await screen.findByRole("status")).toHaveTextContent(
      /poco precisa/i,
    );
  });

  it("sin permiso explica que se puede cargar a mano y no toca los campos", async () => {
    montar(async () => {
      throw new UbicacionError("permiso_denegado");
    });
    await tomar();
    expect(await screen.findByRole("alert")).toHaveTextContent(/a mano/i);
    expect(screen.getByLabelText("Latitud")).toHaveValue("");
  });
});
