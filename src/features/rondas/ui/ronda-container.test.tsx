import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  UbicacionError,
  crearUbicacionConGate,
  type PosicionFechada,
  type UbicacionPort,
  type UltimaPosicionPort,
} from "@/features/fichaje/application/ubicacion-port";

import type { RondaGuardia } from "../application/consultas-guardia";
import type { DatosEscaneo, ResultadoEscaneo } from "../application/escanear";
import type { FabricaEscaner } from "./escaner-qr";
import { RondaContainer } from "./ronda-container";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";
const ronda = (extra: Partial<RondaGuardia> = {}): RondaGuardia => ({
  id: "r1",
  programadaInicio: "2026-10-21T11:00:00.000Z",
  ventanaFin: "2026-10-21T11:35:00.000Z",
  estado: "pendiente",
  sincronizadaTarde: false,
  planNombre: "Perimetral",
  ordenObligatorio: false,
  puntos: [
    { id: "a", nombre: "Portón", orden: 1, escaneado: false },
    { id: "b", nombre: "Depósito", orden: 2, escaneado: false },
  ],
  ...extra,
});
const AHORA = "2026-10-21T11:10:00.000Z";

const valido = (extra: Partial<Extract<ResultadoEscaneo, { ok: true }>> = {}) =>
  ({
    ok: true,
    valido: true,
    motivos: [],
    distanciaM: 6,
    relojSospechoso: false,
    rondaEjecucionId: "r1",
    puntoControlId: "a",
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
    ronda?: RondaGuardia;
    ultima?: UltimaPosicionPort;
    enviar?: (d: DatosEscaneo) => Promise<ResultadoEscaneo>;
    turno?: boolean;
    posicion?: () => Promise<{ lat: number; lng: number; precisionM: number }>;
  } = {},
) {
  const posicionPuntual = vi.fn(
    opciones.posicion ??
      (async () => ({ lat: -34.6, lng: -58.4, precisionM: 9 })),
  );
  const puerto = { posicionPuntual } as UbicacionPort;
  const enviar = vi.fn(opciones.enviar ?? (async () => valido()));
  let decodificar: (t: string) => void = () => {};
  const fabrica: FabricaEscaner = (_v, onDecode) => {
    decodificar = onDecode;
    return { start: async () => {}, stop: () => {}, destroy: () => {} };
  };
  render(
    <RondaContainer
      ronda={opciones.ronda ?? ronda()}
      ahora={AHORA}
      precisionMaxM={50}
      enviar={enviar}
      ubicacion={crearUbicacionConGate(puerto, () => opciones.turno ?? true)}
      ultima={opciones.ultima ?? memoria()}
      fabrica={fabrica}
    />,
  );
  return { enviar, posicionPuntual, leer: (t: string) => decodificar(t) };
}

async function abrirCamara() {
  await userEvent.click(
    screen.getByRole("button", { name: /escanear punto/i }),
  );
}

describe("RondaContainer", () => {
  it("muestra la ronda, su progreso y el boton de escanear", () => {
    montar();
    expect(screen.getByText("Perimetral")).toBeInTheDocument();
    expect(screen.getByText("0 de 2 puntos")).toBeInTheDocument();
    expect(screen.getByText("Portón")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /escanear punto/i }),
    ).toBeInTheDocument();
  });

  it("lee el QR, toma la ubicacion UNA vez y registra con la ronda", async () => {
    const { enviar, posicionPuntual, leer } = montar();
    await abrirCamara();
    leer(`https://app.example.com/q/${TOKEN}`);
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledOnce();
    expect(enviar.mock.calls[0][0]).toMatchObject({
      qrToken: TOKEN,
      rondaEjecucionId: "r1",
      lat: -34.6,
      lng: -58.4,
      precisionM: 9,
    });
    expect(enviar.mock.calls[0][0].id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("al registrar un punto valido actualiza el progreso", async () => {
    const { leer } = montar();
    await abrirCamara();
    leer(TOKEN);
    await screen.findByText("Punto registrado");
    expect(screen.getByText("1 de 2 puntos")).toBeInTheDocument();
  });

  it("un resultado invalido muestra los motivos y no avanza el progreso", async () => {
    const { leer } = montar({
      enviar: async () =>
        valido({ valido: false, motivos: ["fuera_de_radio"], distanciaM: 80 }),
    });
    await abrirCamara();
    leer(TOKEN);
    expect(await screen.findByText("Escaneo no válido")).toBeInTheDocument();
    expect(screen.getByText(/Estás a 80 m del punto/)).toBeInTheDocument();
    expect(screen.getByText("0 de 2 puntos")).toBeInTheDocument();
  });

  it("un QR que no es de punto de control no pide ubicacion ni envia", async () => {
    const { enviar, posicionPuntual, leer } = montar();
    await abrirCamara();
    leer("https://example.com/otra-cosa");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no es un código de punto de control/i,
    );
    expect(posicionPuntual).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sin turno no toca la ubicacion ni envia", async () => {
    const { enviar, posicionPuntual, leer } = montar({ turno: false });
    await abrirCamara();
    leer(TOKEN);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /turno abierto/i,
    );
    expect(posicionPuntual).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sin ubicacion igual envia el escaneo como sin_gps (subsuelo)", async () => {
    const { enviar, leer } = montar({
      posicion: async () => {
        throw new UbicacionError("permiso_denegado");
      },
    });
    await abrirCamara();
    leer(TOKEN);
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

  it("sin ubicacion usa la posicion del escaneo anterior (hasta 20 min)", async () => {
    const posiciones = [
      async () => ({ lat: -34.6, lng: -58.4, precisionM: 9 }),
      async () => {
        throw new UbicacionError("timeout");
      },
    ];
    let n = 0;
    const { enviar, leer } = montar({ posicion: () => posiciones[n++]() });
    await abrirCamara();
    leer(TOKEN);
    await userEvent.click(
      await screen.findByRole("button", { name: /escanear otro punto/i }),
    );
    leer(TOKEN);
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(2));
    expect(enviar.mock.calls[1][0]).toMatchObject({
      origenUbicacion: "previa",
      lat: -34.6,
      lng: -58.4,
      precisionM: 9,
    });
  });

  it("si falla el envio permite reenviar con el MISMO id", async () => {
    const enviar = vi
      .fn<(d: DatosEscaneo) => Promise<ResultadoEscaneo>>()
      .mockResolvedValueOnce({ ok: false, motivo: "error" })
      .mockResolvedValueOnce(valido());
    const { leer } = montar({ enviar });
    await abrirCamara();
    leer(TOKEN);
    await userEvent.click(
      await screen.findByRole("button", { name: /reintentar envío/i }),
    );
    expect(await screen.findByText("Punto registrado")).toBeInTheDocument();
    const [a, b] = [enviar.mock.calls[0][0], enviar.mock.calls[1][0]];
    expect(b.id).toBe(a.id);
  });

  it("una ronda cerrada no ofrece escanear", () => {
    montar({ ronda: ronda({ estado: "vencida" }) });
    expect(
      screen.queryByRole("button", { name: /escanear punto/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/esta ronda ya cerró/i)).toBeInTheDocument();
  });

  it("una ronda completa lo informa", () => {
    montar({
      ronda: ronda({
        estado: "completa",
        puntos: ronda().puntos.map((p) => ({ ...p, escaneado: true })),
      }),
    });
    expect(screen.getByText(/ronda completa/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /escanear punto/i }),
    ).not.toBeInTheDocument();
  });

  it("al escanear el ultimo punto la ronda pasa a completa", async () => {
    const { leer } = montar({
      ronda: ronda({
        puntos: [
          { id: "a", nombre: "Portón", orden: 1, escaneado: true },
          { id: "b", nombre: "Depósito", orden: 2, escaneado: false },
        ],
      }),
      enviar: async () => valido({ puntoControlId: "b" }),
    });
    await abrirCamara();
    leer(TOKEN);
    await screen.findByText("Punto registrado");
    expect(screen.getByText("Completa")).toBeInTheDocument();
    expect(screen.getByText("2 de 2 puntos")).toBeInTheDocument();
  });

  it("reintentar tras un escaneo invalido usa un UUID nuevo", async () => {
    const enviar = vi
      .fn<(d: DatosEscaneo) => Promise<ResultadoEscaneo>>()
      .mockResolvedValueOnce(
        valido({ valido: false, motivos: ["fuera_de_radio"] }),
      )
      .mockResolvedValueOnce(valido());
    const { leer } = montar({ enviar });
    await abrirCamara();
    leer(TOKEN);
    await userEvent.click(
      await screen.findByRole("button", { name: /^reintentar$/i }),
    );
    leer(TOKEN);
    await screen.findByText("Punto registrado");
    expect(enviar.mock.calls[1][0].id).not.toBe(enviar.mock.calls[0][0].id);
  });

  it("escanear otro punto vuelve a abrir la camara", async () => {
    const { leer } = montar();
    await abrirCamara();
    leer(TOKEN);
    await userEvent.click(
      await screen.findByRole("button", { name: /escanear otro punto/i }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Vista de la cámara")).toBeInTheDocument(),
    );
  });
});

describe("RondaContainer: escaneo sin conexion (R6.1, R6.2)", () => {
  const encolado = (puntoControlId: string | null = "a") =>
    ({
      ok: false,
      motivo: "encolado",
      puntoControlId,
      puntoNombre: "Portón",
    }) as ResultadoEscaneo;

  it("un escaneo guardado en el dispositivo se informa y marca el punto como pendiente de enviar", async () => {
    const m = montar({ enviar: async () => encolado() });
    await abrirCamara();
    m.leer(TOKEN);
    expect(await screen.findByText("Escaneo guardado")).toBeInTheDocument();
    expect(
      screen.getByText(/se enviará cuando haya conexión/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Pendiente de enviar")).toBeInTheDocument();
    // No cuenta como hecho hasta que el servidor lo valide.
    expect(screen.getByText(/0 de 2 puntos/)).toBeInTheDocument();
  });

  it("sin punto conocido igual informa el guardado y no marca ningun punto", async () => {
    const m = montar({ enviar: async () => encolado(null) });
    await abrirCamara();
    m.leer(TOKEN);
    expect(await screen.findByText("Escaneo guardado")).toBeInTheDocument();
    expect(screen.queryByText("Pendiente de enviar")).not.toBeInTheDocument();
  });

  it("se puede seguir escaneando otro punto despues de un escaneo guardado", async () => {
    const m = montar({ enviar: async () => encolado() });
    await abrirCamara();
    m.leer(TOKEN);
    await userEvent.click(
      await screen.findByRole("button", { name: /escanear otro punto/i }),
    );
    expect(m.posicionPuntual).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /cancelar/i }),
      ).toBeInTheDocument(),
    );
  });

  it("los puntos que ya vienen marcados en cola (tras reabrir la app) se muestran pendientes", () => {
    montar({
      ronda: ronda({
        puntos: [
          {
            id: "a",
            nombre: "Portón",
            orden: 1,
            escaneado: false,
            enCola: true,
          },
          { id: "b", nombre: "Depósito", orden: 2, escaneado: false },
        ],
      }),
    });
    expect(screen.getAllByText("Pendiente de enviar")).toHaveLength(1);
  });
});
