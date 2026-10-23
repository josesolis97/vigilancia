import { describe, expect, it, vi } from "vitest";

import type { RolUsuario } from "@/features/auth/domain/acceso";

import type { DatosReporte, ModeloReporte } from "../domain/reporte";
import { manejarReporte, type DepsReporte } from "./manejar-reporte";

const OBJETIVO = "bbbbbbbb-0000-0000-0000-0000000010a1";
const AHORA = new Date("2026-10-23T18:00:00Z");

const datos: DatosReporte = {
  empresa: { nombre: "Seguridad Norte", tz: "America/Argentina/Buenos_Aires" },
  marca: { nombreVisible: null, colorPrimario: null },
  objetivo: { id: OBJETIVO, nombre: "Planta Sur Ñandú", direccion: null },
  desde: "2026-10-01",
  hasta: "2026-10-07",
  limites: {
    inicio: "2026-10-01T03:00:00.000Z",
    fin: "2026-10-08T03:00:00.000Z",
  },
  fichajes: [],
  rondas: [],
  escaneos: [],
  novedades: [],
  guardias: {},
  puntos: {},
};

const PDF = new TextEncoder().encode("%PDF-1.7 fake");

function deps(
  rol: RolUsuario | null,
  extra: Partial<DepsReporte> = {},
): DepsReporte & {
  cargar: ReturnType<typeof vi.fn>;
  renderizar: ReturnType<typeof vi.fn>;
} {
  return {
    rol: async () => rol,
    cargar: vi.fn(async () => datos),
    renderizar: vi.fn(async () => PDF),
    ahora: () => AHORA,
    ...extra,
  } as never;
}

const pedir = (
  d: DepsReporte,
  query = "desde=2026-10-01&hasta=2026-10-07",
  objetivoId = OBJETIVO,
) =>
  manejarReporte(
    new Request(`http://localhost/api/reportes/${objetivoId}?${query}`),
    objetivoId,
    d,
  );

describe("autorizacion (R8.3, R8.5)", () => {
  it("sin sesion: 401 y no consulta nada", async () => {
    const d = deps(null);
    const r = await pedir(d);
    expect(r.status).toBe(401);
    expect(d.cargar).not.toHaveBeenCalled();
    expect(d.renderizar).not.toHaveBeenCalled();
  });

  it("guardia: 403 y no consulta nada", async () => {
    const d = deps("guardia");
    const r = await pedir(d);
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("prohibido");
    expect(d.cargar).not.toHaveBeenCalled();
    expect(d.renderizar).not.toHaveBeenCalled();
  });

  it("guardia: 403 aunque el pedido sea invalido (no sondea validaciones)", async () => {
    const d = deps("guardia");
    expect((await pedir(d, "desde=mal&hasta=peor", "no-es-uuid")).status).toBe(
      403,
    );
  });

  it.each(["supervisor", "admin"] as const)("%s: permitido", async (rol) => {
    const r = await pedir(deps(rol));
    expect(r.status).toBe(200);
  });

  it("objetivo de otra empresa (la consulta con RLS no lo ve): 404 y no genera PDF", async () => {
    const d = deps("supervisor", { cargar: vi.fn(async () => null) });
    const r = await pedir(d);
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe("no_encontrado");
    expect(d.renderizar).not.toHaveBeenCalled();
  });

  it("la consulta recibe exactamente el objetivo y el rango pedidos", async () => {
    const d = deps("admin");
    await pedir(d, "desde=2026-09-01&hasta=2026-09-30");
    expect(d.cargar).toHaveBeenCalledWith({
      objetivoId: OBJETIVO,
      desde: "2026-09-01",
      hasta: "2026-09-30",
    });
  });

  it("un uuid con basura delante o detras no es un objetivo", async () => {
    for (const id of [
      `x${OBJETIVO}`,
      `${OBJETIVO}/extra`,
      `${OBJETIVO}
`,
    ]) {
      const d = deps("supervisor");
      const r = await pedir(d, "desde=2026-10-01&hasta=2026-10-07", id);
      expect(r.status).toBe(404);
      expect(d.cargar).not.toHaveBeenCalled();
    }
  });

  it("los errores tampoco se cachean", async () => {
    for (const d of [
      deps(null),
      deps("guardia"),
      deps("supervisor", { cargar: vi.fn(async () => null) }),
    ]) {
      expect((await pedir(d)).headers.get("cache-control")).toBe("no-store");
    }
    const mala = await pedir(deps("supervisor"), "desde=x&hasta=y");
    expect(mala.headers.get("cache-control")).toBe("no-store");
  });

  it("un id que no es uuid: 404 sin consultar", async () => {
    const d = deps("supervisor");
    const r = await pedir(d, "desde=2026-10-01&hasta=2026-10-07", "../etc");
    expect(r.status).toBe(404);
    expect(d.cargar).not.toHaveBeenCalled();
  });
});

describe("validacion del rango (R8.3)", () => {
  it("hasta anterior a desde: 400 con el codigo", async () => {
    const d = deps("supervisor");
    const r = await pedir(d, "desde=2026-10-07&hasta=2026-10-01");
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("desde_posterior_a_hasta");
    expect(d.cargar).not.toHaveBeenCalled();
  });

  it("60 dias: 400 con el mensaje del maximo", async () => {
    const d = deps("supervisor");
    const r = await pedir(d, "desde=2026-09-01&hasta=2026-10-30");
    expect(r.status).toBe(400);
    const cuerpo = await r.json();
    expect(cuerpo.error).toBe("rango_excede_maximo");
    expect(cuerpo.mensaje).toContain("31");
    expect(d.cargar).not.toHaveBeenCalled();
  });

  it("exactamente 31 dias: permitido", async () => {
    const r = await pedir(
      deps("supervisor"),
      "desde=2026-10-01&hasta=2026-10-31",
    );
    expect(r.status).toBe(200);
  });

  it("parametros ausentes o mal formados: 400", async () => {
    for (const q of [
      "",
      "desde=2026-10-01",
      "hasta=2026-10-01",
      "desde=1/1&hasta=2/1",
    ]) {
      const d = deps("supervisor");
      const r = await pedir(d, q);
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("formato_invalido");
      expect(d.cargar).not.toHaveBeenCalled();
    }
  });

  it("fecha inexistente: 400", async () => {
    const r = await pedir(
      deps("supervisor"),
      "desde=2026-02-30&hasta=2026-03-01",
    );
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("fecha_invalida");
  });
});

describe("respuesta", () => {
  it("devuelve el PDF como descarga, sin cache", async () => {
    const r = await pedir(deps("supervisor"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-disposition")).toBe(
      'attachment; filename="reporte-planta-sur-nandu-2026-10-01_2026-10-07.pdf"',
    );
    expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual(
      Array.from(PDF),
    );
  });

  it("renderiza el modelo armado con la hora de generacion", async () => {
    const d = deps("supervisor");
    await pedir(d);
    const modelo = d.renderizar.mock.calls[0][0] as ModeloReporte;
    expect(modelo.encabezado.generadoEn).toBe(AHORA.toISOString());
    expect(modelo.encabezado.objetivo).toBe("Planta Sur Ñandú");
    expect(modelo.sinActividad).toBe(true);
  });

  it("un fallo al consultar o dibujar: 500 sin filtrar el detalle", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const extra of [
      {
        cargar: vi.fn(async () => Promise.reject(new Error("secreto interno"))),
      },
      {
        renderizar: vi.fn(async () =>
          Promise.reject(new Error("secreto interno")),
        ),
      },
    ]) {
      const r = await pedir(deps("supervisor", extra));
      expect(r.status).toBe(500);
      const cuerpo = await r.json();
      expect(cuerpo.error).toBe("error_de_reporte");
      expect(JSON.stringify(cuerpo)).not.toContain("secreto");
    }
    error.mockRestore();
  });
});
