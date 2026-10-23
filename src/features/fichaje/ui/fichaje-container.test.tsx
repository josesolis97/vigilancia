import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, type Mock } from "vitest";

import type { DatosFichaje, ResultadoEnvio } from "../application/fichar";
import { UbicacionError, type Posicion } from "../application/ubicacion-port";

type Enviar = (datos: DatosFichaje) => Promise<ResultadoEnvio>;
import { FichajeContainer } from "./fichaje-container";

const OBJETIVOS = [{ id: "o1", nombre: "Planta Norte" }];
const buena: Posicion = { lat: -34.6, lng: -58.4, precisionM: 10 };
const mala: Posicion = { lat: -34.6, lng: -58.4, precisionM: 120 };

function montar(opts: {
  lecturas: (Posicion | Error)[];
  turno?: { objetivoId: string; desde: string } | null;
  enviar?: Mock<Enviar>;
}) {
  const cola = [...opts.lecturas];
  const paraFichaje = vi.fn(async () => {
    const x = cola.shift()!;
    if (x instanceof Error) throw x;
    return x;
  });
  const enviar =
    opts.enviar ?? vi.fn<Enviar>(async () => ({ ok: true as const }));
  render(
    <FichajeContainer
      objetivos={OBJETIVOS}
      turnoInicial={opts.turno ?? null}
      precisionMaxM={50}
      ubicacion={{ paraFichaje, enTurno: vi.fn() }}
      enviar={enviar}
    />,
  );
  return { paraFichaje, enviar };
}

describe("FichajeContainer (R3.4, R3.5)", () => {
  it("ingreso con buena precision envia el fichaje con la posicion leida", async () => {
    const { enviar } = montar({ lecturas: [buena] });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(enviar.mock.calls[0][0]).toMatchObject({
      tipo: "ingreso",
      objetivoId: "o1",
      lat: -34.6,
      lng: -58.4,
      precisionM: 10,
    });
    expect(
      await screen.findByRole("button", { name: /fichar egreso/i }),
    ).toBeInTheDocument();
  });

  it("sin permiso de ubicacion informa el error y NO crea fichaje", async () => {
    const { enviar } = montar({
      lecturas: [new UbicacionError("permiso_denegado")],
    });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /permiso de ubicaci/i,
    );
    expect(enviar).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    ).toBeInTheDocument();
  });

  it("precision baja avisa, no envia y permite reintentar", async () => {
    const { enviar, paraFichaje } = montar({ lecturas: [mala, buena] });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/precisi.n/i);
    expect(enviar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /reintentar/i }));
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(paraFichaje).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[0][0].precisionM).toBe(10);
  });

  it("con precision baja se puede fichar igual (queda marcado en servidor)", async () => {
    const { enviar } = montar({ lecturas: [mala] });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /fichar igual/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(enviar.mock.calls[0][0].precisionM).toBe(120);
  });

  it("en turno ofrece egreso y muestra desde cuando", async () => {
    const { enviar } = montar({
      lecturas: [buena],
      turno: { objetivoId: "o1", desde: "2026-01-01T08:00:00Z" },
    });
    expect(
      screen.queryByRole("button", { name: /fichar ingreso/i }),
    ).toBeNull();
    expect(screen.getByText(/en turno/i)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /fichar egreso/i }),
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    expect(enviar.mock.calls[0][0].tipo).toBe("egreso");
    expect(
      await screen.findByRole("button", { name: /fichar ingreso/i }),
    ).toBeInTheDocument();
  });

  it("si el servidor rechaza muestra el motivo y mantiene el estado", async () => {
    const enviar = vi.fn<Enviar>(async () => ({
      ok: false,
      motivo: "turno_ya_abierto",
    }));
    montar({ lecturas: [buena], enviar });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /turno abierto/i,
    );
    expect(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    ).toBeInTheDocument();
  });

  it("un fichaje guardado sin conexion lo dice y igual cambia el turno local", async () => {
    const enviar = vi.fn<Enviar>(async () => ({ ok: true, pendiente: true }));
    montar({ lecturas: [buena], enviar });
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /guardado en el dispositivo.*conexión/i,
    );
    expect(
      screen.getByRole("button", { name: /fichar egreso/i }),
    ).toBeInTheDocument();
  });

  it("las rondas pueden depender del turno actual y aparecen al fichar el ingreso", async () => {
    const cola = [buena];
    render(
      <FichajeContainer
        objetivos={OBJETIVOS}
        turnoInicial={null}
        precisionMaxM={50}
        ubicacion={{ paraFichaje: async () => cola.shift()!, enTurno: vi.fn() }}
        enviar={async () => ({ ok: true })}
        rondas={(t) => <p>Rondas de {t.objetivoId}</p>}
      />,
    );
    expect(screen.queryByText(/rondas de o1/i)).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /fichar ingreso/i }),
    );
    expect(await screen.findByText("Rondas de o1")).toBeInTheDocument();
  });
});
