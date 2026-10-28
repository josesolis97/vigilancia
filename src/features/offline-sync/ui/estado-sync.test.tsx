import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { resumenCola, type ItemCola } from "../domain/cola";
import type { ColaCliente, EstadoCola } from "../application/cola-cliente";
import { ContextoCola, ESTADO_VACIO, type ValorCola } from "./contexto-cola";
import { EstadoSync } from "./estado-sync";

const base = {
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  proximoIntento: null,
  errorMotivo: null,
  intentos: 0,
};
const escaneo = (id: string, extra: Partial<ItemCola> = {}) =>
  ({
    ...base,
    id,
    creadoSeq: 1,
    estado: "pendiente",
    tipo: "escaneo",
    payload: {
      qrToken: "tok-1",
      rondaEjecucionId: null,
      lat: 0,
      lng: 0,
      precisionM: 1,
    },
    ...extra,
  }) as ItemCola;

function montar(opts: {
  items?: ItemCola[];
  online?: boolean;
  sincronizando?: boolean;
  cola?: Partial<ColaCliente>;
  puntos?: { qrToken: string; nombre: string }[];
}) {
  const items = opts.items ?? [];
  const estado: EstadoCola = {
    ...ESTADO_VACIO,
    items,
    resumen: resumenCola(items),
    online: opts.online ?? true,
    sincronizando: opts.sincronizando ?? false,
  };
  const cola = {
    sincronizar: vi.fn(async () => ({
      omitido: false,
      enviados: 0,
      errores: 0,
      esperaHasta: null,
    })),
    reintentar: vi.fn(async () => {}),
    descartar: vi.fn(async () => {}),
    ...opts.cola,
  } as unknown as ColaCliente;
  const valor: ValorCola = {
    cola,
    estado,
    cargada: true,
    sesion: null,
    inicio: opts.puntos
      ? ({ puntos: opts.puntos } as unknown as ValorCola["inicio"])
      : null,
  };
  render(
    <ContextoCola.Provider value={valor}>
      <EstadoSync />
    </ContextoCola.Provider>,
  );
  return cola;
}

describe("EstadoSync (R6.6)", () => {
  it("online y sin nada pendiente no muestra nada", () => {
    montar({});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("offline muestra el aviso de sin conexion", () => {
    montar({ online: false });
    expect(screen.getByRole("status")).toHaveTextContent(/sin conexi/i);
  });

  it("muestra la cantidad de pendientes y permite sincronizar a mano", async () => {
    const cola = montar({ items: [escaneo("a"), escaneo("b")] });
    expect(screen.getByRole("status")).toHaveTextContent("2 pendientes");
    await userEvent.click(screen.getByRole("button", { name: /sincronizar/i }));
    expect(cola.sincronizar).toHaveBeenCalledTimes(1);
  });

  it("offline el boton Sincronizar esta deshabilitado", () => {
    montar({ items: [escaneo("a")], online: false });
    expect(screen.getByRole("button", { name: /sincronizar/i })).toBeDisabled();
  });

  it("mientras sincroniza lo indica y deshabilita el boton", () => {
    montar({ items: [escaneo("a")], sincronizando: true });
    expect(screen.getByRole("status")).toHaveTextContent(/sincronizando/i);
    expect(screen.getByRole("button", { name: /sincronizar/i })).toBeDisabled();
  });

  it("sincronizando con la cola vacia igual lo informa", () => {
    montar({ sincronizando: true });
    expect(screen.getByRole("status")).toHaveTextContent(/sincronizando/i);
  });

  it("los errores se listan con su motivo y se pueden reintentar o descartar", async () => {
    const roto = escaneo("e1", {
      estado: "error",
      errorMotivo: "sin_turno_abierto",
    });
    const cola = montar({ items: [roto] });
    expect(screen.getByRole("status")).toHaveTextContent("1 con error");
    await userEvent.click(screen.getByRole("button", { name: /detalle/i }));
    expect(screen.getByText(/no había un turno abierto/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /reintentar/i }));
    expect(cola.reintentar).toHaveBeenCalledWith("e1");
    await userEvent.click(screen.getByRole("button", { name: /descartar/i }));
    expect(cola.descartar).toHaveBeenCalledWith("e1");
  });

  it("el detalle nombra el punto escaneado cuando el cache lo conoce", async () => {
    montar({
      items: [escaneo("a")],
      puntos: [{ qrToken: "tok-1", nombre: "Porton norte" }],
    });
    await userEvent.click(screen.getByRole("button", { name: /detalle/i }));
    expect(screen.getByText("Escaneo de Porton norte")).toBeInTheDocument();
  });

  it("los pendientes no ofrecen descartar (la cola no se descarta sin ack)", async () => {
    montar({ items: [escaneo("a")] });
    await userEvent.click(screen.getByRole("button", { name: /detalle/i }));
    expect(
      screen.queryByRole("button", { name: /descartar/i }),
    ).not.toBeInTheDocument();
  });
});

describe("EstadoSync: confirmacion de que todo se sincronizo", () => {
  function conEstado(items: ItemCola[], online = true) {
    const estado: EstadoCola = {
      ...ESTADO_VACIO,
      items,
      resumen: resumenCola(items),
      online,
    };
    return (
      <ContextoCola.Provider
        value={{
          cola: { sincronizar: vi.fn() } as unknown as ColaCliente,
          estado,
          cargada: true,
          sesion: null,
          inicio: null,
        }}
      >
        <EstadoSync />
      </ContextoCola.Provider>
    );
  }

  it("al vaciarse la cola muestra 'Todo sincronizado' un momento y despues se oculta", async () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(conEstado([escaneo("a")]));
      expect(screen.getByRole("status")).toHaveTextContent("1 pendiente");
      rerender(conEstado([]));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Todo sincronizado");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4100);
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si nunca hubo nada pendiente no anuncia nada", async () => {
    vi.useFakeTimers();
    try {
      render(conEstado([]));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin conexion no dice 'Todo sincronizado' aunque la cola se haya vaciado", async () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(conEstado([escaneo("a")], false));
      rerender(conEstado([], false));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(screen.getByRole("status")).not.toHaveTextContent(
        "Todo sincronizado",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
