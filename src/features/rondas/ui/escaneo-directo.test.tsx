import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  UbicacionError,
  crearUbicacionConGate,
  type PosicionFechada,
  type UbicacionPort,
  type UltimaPosicionPort,
} from "@/features/fichaje/application/ubicacion-port";

import type { DatosEscaneo, ResultadoEscaneo } from "../application/escanear";
import { EscaneoDirecto } from "./escaneo-directo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";
const ok = (extra: object = {}) =>
  ({
    ok: true,
    valido: true,
    motivos: [],
    distanciaM: 4,
    relojSospechoso: false,
    rondaEjecucionId: "r1",
    puntoControlId: "p1",
    puntoNombre: "Portón",
    radioM: 30,
    ...extra,
  }) as ResultadoEscaneo;

/** Ultima posicion en memoria: cada test arranca sin posicion previa. */
function memoria(inicial: PosicionFechada | null = null): UltimaPosicionPort {
  let valor = inicial;
  return {
    leer: () => valor,
    guardar: (p) => {
      valor = p;
    },
  };
}

function montar(
  opciones: {
    enviar?: (d: DatosEscaneo) => Promise<ResultadoEscaneo>;
    ultima?: UltimaPosicionPort;
    turno?: boolean;
    posicion?: () => Promise<{ lat: number; lng: number; precisionM: number }>;
    onIr?: (ruta: string) => void;
  } = {},
) {
  const posicionPuntual = vi.fn(
    opciones.posicion ?? (async () => ({ lat: 1, lng: 2, precisionM: 7 })),
  );
  const enviar = vi.fn(opciones.enviar ?? (async () => ok()));
  const onIr = opciones.onIr ?? vi.fn();
  render(
    <EscaneoDirecto
      token={TOKEN}
      enviar={enviar}
      ubicacion={crearUbicacionConGate(
        { posicionPuntual } as UbicacionPort,
        () => opciones.turno ?? true,
      )}
      precisionMaxM={50}
      ultima={opciones.ultima ?? memoria()}
      onIr={onIr}
    />,
  );
  return { enviar, posicionPuntual, onIr };
}

beforeEach(() => sessionStorage.clear());

describe("EscaneoDirecto (/q/[token])", () => {
  it("registra el escaneo apenas abre, sin ronda indicada", async () => {
    const { enviar, posicionPuntual } = montar();
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledOnce();
    expect(enviar.mock.calls[0][0]).toMatchObject({
      qrToken: TOKEN,
      rondaEjecucionId: null,
      lat: 1,
      lng: 2,
      precisionM: 7,
    });
  });

  it("recargar la pagina reutiliza el mismo UUID (idempotente)", async () => {
    const primero = montar();
    await screen.findByText("Punto registrado");
    const id1 = primero.enviar.mock.calls[0][0].id;
    document.body.innerHTML = "";
    const segundo = montar();
    await vi.waitFor(() => expect(segundo.enviar).toHaveBeenCalled());
    expect(segundo.enviar.mock.calls[0][0].id).toBe(id1);
  });

  it("muestra los motivos si el servidor lo marca invalido", async () => {
    montar({
      enviar: async () =>
        ok({ valido: false, motivos: ["sin_turno"], puntoNombre: null }),
    });
    expect(await screen.findByText("Escaneo no válido")).toBeInTheDocument();
    expect(screen.getByText(/no tenés un turno abierto/i)).toBeInTheDocument();
  });

  it("sin turno abierto explica y no toca ubicacion ni envia", async () => {
    const { enviar, posicionPuntual } = montar({ turno: false });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /turno abierto/i,
    );
    expect(posicionPuntual).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sin ubicacion igual envia el escaneo como sin_gps (subsuelo)", async () => {
    const { enviar } = montar({
      posicion: async () => {
        throw new UbicacionError("permiso_denegado");
      },
    });
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledWith(
      expect.objectContaining({
        origenUbicacion: "sin_gps",
        lat: null,
        lng: null,
        precisionM: null,
      }),
    );
  });

  it("sin ubicacion usa la ultima posicion reciente del telefono", async () => {
    const en = new Date(Date.now() - 5 * 60_000).toISOString();
    const { enviar } = montar({
      posicion: async () => {
        throw new UbicacionError("timeout");
      },
      ultima: memoria({ lat: 3, lng: 4, precisionM: 6, en }),
    });
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    expect(enviar).toHaveBeenCalledWith(
      expect.objectContaining({
        origenUbicacion: "previa",
        lat: 3,
        lng: 4,
        precisionM: 6,
        ubicacionEn: en,
      }),
    );
  });

  it("un fallo de envio ofrece reintentar", async () => {
    const enviar = vi
      .fn<(d: DatosEscaneo) => Promise<ResultadoEscaneo>>()
      .mockResolvedValueOnce({ ok: false, motivo: "error" })
      .mockResolvedValueOnce(ok());
    montar({ enviar });
    await userEvent.click(
      await screen.findByRole("button", { name: /reintentar/i }),
    );
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    expect(enviar.mock.calls[1][0].id).toBe(enviar.mock.calls[0][0].id);
  });

  it("reintentar un escaneo invalido usa un UUID nuevo", async () => {
    const enviar = vi
      .fn<(d: DatosEscaneo) => Promise<ResultadoEscaneo>>()
      .mockResolvedValueOnce(ok({ valido: false, motivos: ["fuera_de_radio"] }))
      .mockResolvedValueOnce(ok());
    montar({ enviar });
    await userEvent.click(
      await screen.findByRole("button", { name: /^reintentar$/i }),
    );
    await screen.findByText("Punto registrado");
    expect(enviar.mock.calls[1][0].id).not.toBe(enviar.mock.calls[0][0].id);
  });

  it("el boton principal lleva a las rondas del guardia", async () => {
    const onIr = vi.fn();
    montar({ onIr });
    await userEvent.click(
      await screen.findByRole("button", { name: /escanear otro punto/i }),
    );
    expect(onIr).toHaveBeenCalledWith("/guardia");
  });
});

describe("EscaneoDirecto: sin conexion", () => {
  it("un escaneo guardado en el dispositivo lo informa y lleva a las rondas", async () => {
    const { onIr } = montar({
      enviar: async () => ({
        ok: false,
        motivo: "encolado",
        puntoControlId: "p1",
        puntoNombre: "Portón",
      }),
    });
    expect(await screen.findByText("Escaneo guardado")).toBeInTheDocument();
    expect(screen.getByText("Portón")).toBeInTheDocument();
    expect(
      screen.getByText(/se enviará cuando haya conexión/i),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /ir a mis rondas/i }),
    );
    expect(onIr).toHaveBeenCalledWith("/guardia");
  });
});
