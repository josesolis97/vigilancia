import { describe, expect, it, vi } from "vitest";

import type { PlanAgenda } from "../domain/agenda";
import {
  generarEjecuciones,
  type PlanGenerable,
  type PuertoEjecuciones,
} from "./generar-ejecuciones";

const AR = "America/Argentina/Buenos_Aires";
const cada2h: PlanAgenda = {
  frecuencia: "cada_n_horas",
  cadaNHoras: 2,
  horaInicio: "08:00",
  horaFin: null,
  ventanaMin: 30,
  toleranciaMin: 5,
};
const AHORA = new Date("2026-10-21T03:00:00Z"); // 00:00 AR

const planGenerable = (id: string, extra: Partial<PlanGenerable> = {}) => ({
  id,
  objetivoId: "obj-1",
  tz: AR,
  plan: cada2h,
  ...extra,
});

function puertoFalso(
  planes: PlanGenerable[],
  insertar: PuertoEjecuciones["insertar"] = async (_id, inicios) =>
    inicios.length,
) {
  const puerto = {
    planesActivos: vi.fn(async () => planes),
    insertar: vi.fn(insertar),
  };
  return puerto;
}

describe("generarEjecuciones", () => {
  it("genera la agenda de [ahora, ahora + horizonte) para cada plan activo", async () => {
    const puerto = puertoFalso([planGenerable("p1")]);
    const r = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 24,
    });
    expect(puerto.insertar).toHaveBeenCalledTimes(1);
    const [planId, inicios] = puerto.insertar.mock.calls[0];
    expect(planId).toBe("p1");
    expect(inicios).toHaveLength(12);
    expect(inicios[0]).toBe("2026-10-21T03:00:00.000Z");
    expect(r).toEqual({ planes: 1, creadas: 12, errores: 0 });
  });

  it("con horizonte 12 h genera solo las ejecuciones de esa franja", async () => {
    const puerto = puertoFalso([planGenerable("p1")]);
    await generarEjecuciones(puerto, { ahora: AHORA, horizonteHoras: 12 });
    const inicios = puerto.insertar.mock.calls[0][1];
    expect(inicios).toHaveLength(6);
    expect(inicios.at(-1)).toBe("2026-10-21T13:00:00.000Z");
  });

  it("acota los planes al objetivo pedido", async () => {
    const puerto = puertoFalso([]);
    await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 12,
      objetivoId: "obj-9",
    });
    expect(puerto.planesActivos).toHaveBeenCalledWith("obj-9");
  });

  it("respeta la zona horaria de cada plan", async () => {
    const fijo: PlanAgenda = {
      frecuencia: "horarios_fijos",
      horarios: ["12:00"],
      ventanaMin: 10,
      toleranciaMin: 0,
    };
    const puerto = puertoFalso([
      planGenerable("ar", { plan: fijo }),
      planGenerable("madrid", { plan: fijo, tz: "Europe/Madrid" }),
    ]);
    await generarEjecuciones(puerto, {
      ahora: new Date("2026-10-21T00:00:00Z"),
      horizonteHoras: 24,
    });
    const porPlan = Object.fromEntries(
      puerto.insertar.mock.calls.map(([id, inicios]) => [id, inicios]),
    );
    expect(porPlan.ar).toEqual(["2026-10-21T15:00:00.000Z"]);
    expect(porPlan.madrid).toEqual(["2026-10-21T10:00:00.000Z"]);
  });

  it("no llama a insertar si la agenda esta vacia", async () => {
    const fijo: PlanAgenda = {
      frecuencia: "horarios_fijos",
      horarios: ["23:00"],
      ventanaMin: 10,
      toleranciaMin: 0,
    };
    const puerto = puertoFalso([planGenerable("p1", { plan: fijo })]);
    const r = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 1,
    });
    expect(puerto.insertar).not.toHaveBeenCalled();
    expect(r).toEqual({ planes: 1, creadas: 0, errores: 0 });
  });

  it("un plan que falla no impide generar los demas", async () => {
    const puerto = puertoFalso(
      [planGenerable("malo"), planGenerable("bueno")],
      async (id, inicios) => {
        if (id === "malo") throw new Error("boom");
        return inicios.length;
      },
    );
    const r = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 24,
    });
    expect(r).toEqual({ planes: 2, creadas: 12, errores: 1 });
  });
});
