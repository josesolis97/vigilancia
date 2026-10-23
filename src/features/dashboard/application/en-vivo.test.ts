import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AGRUPAR_EVENTOS_MS,
  INTERVALO_SONDEO_MS,
  iniciarEnVivo,
  suscribirCambiosPanel,
  TABLAS_PANEL,
  type ClienteRealtime,
  type EstadoEnVivo,
  type Suscripcion,
} from "./en-vivo";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Suscripcion falsa que deja disparar eventos y cambios de conexion a mano. */
function suscripcionFalsa() {
  let alCambio: () => void = () => {};
  let alEstado: (c: boolean) => void = () => {};
  const cerrar = vi.fn();
  const suscribir: Suscripcion = (c, e) => {
    alCambio = c;
    alEstado = e;
    return cerrar;
  };
  return {
    suscribir,
    cerrar,
    evento: () => alCambio(),
    conexion: (c: boolean) => alEstado(c),
  };
}

describe("iniciarEnVivo: sondeo (R7.2, <= 30 s)", () => {
  it("no consulta al arrancar (los datos iniciales ya vienen cargados)", () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({ refrescar });
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("consulta cada 30 s aunque Realtime no funcione", async () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({ refrescar });
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS - 1);
    expect(refrescar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refrescar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS);
    expect(refrescar).toHaveBeenCalledTimes(2);
  });

  it("el intervalo nunca supera los 30 s aunque se pida mas", async () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({ refrescar, intervaloMs: 120_000 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("acepta un intervalo menor", async () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({ refrescar, intervaloMs: 10_000 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(refrescar).toHaveBeenCalledTimes(3);
  });

  it("detener corta el sondeo", async () => {
    const refrescar = vi.fn(async () => {});
    const detener = iniciarEnVivo({ refrescar });
    detener();
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS * 3);
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("un error al consultar no detiene el sondeo y se informa", async () => {
    const refrescar = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("sin red"))
      .mockResolvedValue(undefined);
    const alError = vi.fn();
    iniciarEnVivo({ refrescar, alError });
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS);
    expect(alError).toHaveBeenCalledWith(expect.any(Error));
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS);
    expect(refrescar).toHaveBeenCalledTimes(2);
  });

  it("no solapa consultas: si una sigue en curso, la siguiente espera y corre una vez", async () => {
    let terminar: () => void = () => {};
    const refrescar = vi.fn(
      () =>
        new Promise<void>((r) => {
          terminar = r;
        }),
    );
    const s = suscripcionFalsa();
    iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS); // 1ra en curso
    s.evento();
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS);
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS);
    expect(refrescar).toHaveBeenCalledTimes(1);
    terminar();
    await vi.advanceTimersByTimeAsync(0);
    expect(refrescar).toHaveBeenCalledTimes(2);
    terminar();
    await vi.advanceTimersByTimeAsync(0);
    expect(refrescar).toHaveBeenCalledTimes(2);
  });
});

describe("iniciarEnVivo: Realtime", () => {
  it("un evento dispara una consulta tras agrupar rafagas", async () => {
    const refrescar = vi.fn(async () => {});
    const s = suscripcionFalsa();
    iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    s.evento();
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS - 1);
    expect(refrescar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("una rafaga de eventos genera una sola consulta", async () => {
    const refrescar = vi.fn(async () => {});
    const s = suscripcionFalsa();
    iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    for (let i = 0; i < 5; i++) {
      s.evento();
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("estado: arranca en sondeo, pasa a en_vivo al conectar y vuelve a sondeo al caer", () => {
    const estados: EstadoEnVivo[] = [];
    const s = suscripcionFalsa();
    iniciarEnVivo({
      refrescar: async () => {},
      suscribir: s.suscribir,
      alEstado: (e) => estados.push(e),
    });
    expect(estados).toEqual(["sondeo"]);
    s.conexion(true);
    s.conexion(true);
    s.conexion(false);
    expect(estados).toEqual(["sondeo", "en_vivo", "sondeo"]);
  });

  it("al conectar (o reconectar) consulta una vez: cubre lo ocurrido antes de estar suscripto", async () => {
    const refrescar = vi.fn(async () => {});
    const s = suscripcionFalsa();
    iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    s.conexion(false);
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS * 2);
    expect(refrescar).not.toHaveBeenCalled();
    s.conexion(true);
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("reconfirmar la conexion no vuelve a consultar", async () => {
    const refrescar = vi.fn(async () => {});
    const s = suscripcionFalsa();
    iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    s.conexion(true);
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS);
    s.conexion(true);
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS * 2);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("detener no deja timers vivos (ni el sondeo, ni una consulta agrupada pendiente, ni eventos tardios)", () => {
    const s = suscripcionFalsa();
    const detener = iniciarEnVivo({
      refrescar: async () => {},
      suscribir: s.suscribir,
    });
    expect(vi.getTimerCount()).toBe(1); // el sondeo
    s.evento();
    expect(vi.getTimerCount()).toBe(2); // + consulta agrupada
    detener();
    expect(vi.getTimerCount()).toBe(0);
    s.evento(); // evento tardio del socket
    expect(vi.getTimerCount()).toBe(0);
  });

  it("un evento tardio tras detener no agenda nada", () => {
    const s = suscripcionFalsa();
    const detener = iniciarEnVivo({
      refrescar: async () => {},
      suscribir: s.suscribir,
    });
    detener();
    s.evento();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("detener quita el listener de visibilidad", () => {
    const quitar = vi.spyOn(document, "removeEventListener");
    const detener = iniciarEnVivo({ refrescar: async () => {} });
    detener();
    expect(quitar).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    quitar.mockRestore();
  });

  it("sin suscripcion el estado queda en sondeo", () => {
    const estados: EstadoEnVivo[] = [];
    iniciarEnVivo({
      refrescar: async () => {},
      alEstado: (e) => estados.push(e),
    });
    expect(estados).toEqual(["sondeo"]);
  });

  it("si suscribir falla igual se sondea cada 30 s", async () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({
      refrescar,
      suscribir: () => {
        throw new Error("websocket bloqueado");
      },
    });
    await vi.advanceTimersByTimeAsync(INTERVALO_SONDEO_MS);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("detener cierra la suscripcion y descarta eventos tardios", async () => {
    const refrescar = vi.fn(async () => {});
    const s = suscripcionFalsa();
    const detener = iniciarEnVivo({ refrescar, suscribir: s.suscribir });
    s.evento();
    detener();
    expect(s.cerrar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS * 2);
    s.evento();
    await vi.advanceTimersByTimeAsync(AGRUPAR_EVENTOS_MS * 2);
    expect(refrescar).not.toHaveBeenCalled();
  });

  it("al volver a la pestana visible consulta al instante; oculta no", async () => {
    const refrescar = vi.fn(async () => {});
    iniciarEnVivo({ refrescar });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(refrescar).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });
});

describe("suscribirCambiosPanel: adaptador de Supabase Realtime", () => {
  function clienteFalso(
    sesion: { access_token: string } | null = { access_token: "jwt" },
  ) {
    const handlers: { filtro: Record<string, unknown>; fn: () => void }[] = [];
    let estadoCb: (estado: string) => void = () => {};
    const llamadas: string[] = [];
    const canal = {
      on: vi.fn(
        (_t: string, filtro: Record<string, unknown>, fn: () => void) => {
          handlers.push({ filtro, fn });
          return canal;
        },
      ),
      subscribe: vi.fn((cb: (estado: string) => void) => {
        llamadas.push("subscribe");
        estadoCb = cb;
        return canal;
      }),
    };
    const cliente = {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: sesion } })),
      },
      realtime: {
        setAuth: vi.fn(async () => {
          llamadas.push("setAuth");
        }),
      },
      channel: vi.fn<(nombre: string) => typeof canal>(() => canal),
      removeChannel: vi.fn(async () => "ok"),
    };
    return {
      cliente: cliente as unknown as ClienteRealtime,
      mocks: cliente,
      canal,
      handlers,
      llamadas,
      estado: (e: string) => estadoCb(e),
    };
  }

  it("escucha cambios de novedad, escaneo, fichaje y ronda_ejecucion (solo esas)", async () => {
    const f = clienteFalso();
    suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(TABLAS_PANEL).toEqual([
      "novedad",
      "escaneo",
      "fichaje",
      "ronda_ejecucion",
    ]);
    expect(f.handlers.map((h) => h.filtro)).toEqual(
      TABLAS_PANEL.map((tabla) => ({
        event: "*",
        schema: "public",
        table: tabla,
      })),
    );
  });

  it("autentica el socket con el token de la sesion ANTES de suscribir (si no, la RLS no deja pasar nada)", async () => {
    const f = clienteFalso({ access_token: "mi-jwt" });
    suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(f.mocks.realtime.setAuth).toHaveBeenCalledWith("mi-jwt");
    expect(f.llamadas).toEqual(["setAuth", "subscribe"]);
  });

  it("sin sesion no suscribe y queda en sondeo", async () => {
    const f = clienteFalso(null);
    const estados: boolean[] = [];
    suscribirCambiosPanel(f.cliente)(
      () => {},
      (c) => estados.push(c),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(f.canal.subscribe).not.toHaveBeenCalled();
    expect(estados).toEqual([false]);
  });

  it("cada evento avisa; SUBSCRIBED = conectado, cualquier otro estado = no conectado", async () => {
    const f = clienteFalso();
    const alCambio = vi.fn();
    const estados: boolean[] = [];
    suscribirCambiosPanel(f.cliente)(alCambio, (c) => estados.push(c));
    await vi.advanceTimersByTimeAsync(0);
    f.handlers[0].fn();
    f.handlers[3].fn();
    expect(alCambio).toHaveBeenCalledTimes(2);
    f.estado("SUBSCRIBED");
    f.estado("CHANNEL_ERROR");
    f.estado("TIMED_OUT");
    f.estado("CLOSED");
    expect(estados).toEqual([true, false, false, false]);
  });

  it("al cerrar quita el canal; si se cierra antes de autenticar no suscribe", async () => {
    const f = clienteFalso();
    const cerrar = suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    await vi.advanceTimersByTimeAsync(0);
    cerrar();
    expect(f.mocks.removeChannel).toHaveBeenCalledTimes(1);

    const g = clienteFalso();
    const cerrarTemprano = suscribirCambiosPanel(g.cliente)(
      () => {},
      () => {},
    );
    cerrarTemprano();
    await vi.advanceTimersByTimeAsync(0);
    expect(g.canal.subscribe).not.toHaveBeenCalled();
    expect(g.mocks.realtime.setAuth).not.toHaveBeenCalled();
  });

  it("si se cierra mientras autentica el socket, no suscribe", async () => {
    const f = clienteFalso();
    let terminarAuth: () => void = () => {};
    f.mocks.realtime.setAuth.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          terminarAuth = r;
        }),
    );
    const cerrar = suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    await vi.advanceTimersByTimeAsync(0);
    cerrar();
    terminarAuth();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.canal.subscribe).not.toHaveBeenCalled();
    expect(f.mocks.channel).not.toHaveBeenCalled();
  });

  it("cada suscripcion usa un canal de nombre propio", async () => {
    const f = clienteFalso();
    suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    suscribirCambiosPanel(f.cliente)(
      () => {},
      () => {},
    );
    await vi.advanceTimersByTimeAsync(0);
    const nombres = f.mocks.channel.mock.calls.map((c) => String(c[0]));
    expect(nombres).toHaveLength(2);
    expect(new Set(nombres).size).toBe(2);
    expect(nombres.every((n) => n.startsWith("panel-"))).toBe(true);
  });

  it("un fallo al autenticar se informa como no conectado (no revienta)", async () => {
    const f = clienteFalso();
    f.mocks.auth.getSession.mockRejectedValueOnce(new Error("x"));
    const estados: boolean[] = [];
    suscribirCambiosPanel(f.cliente)(
      () => {},
      (c) => estados.push(c),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(estados).toEqual([false]);
  });
});
