import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
} from "./helpers";

// Slice 7a (7.1-7.2): tipo_novedad configurable por el admin (R5.1, R5.2).
// Todos los roles de la empresa lo leen (el guardia necesita el selector); solo el admin
// escribe; gravedad es un enum; nombre unico por empresa; baja logica.

const servicio = clienteServicio();
const PREFIJO = "TN-";

let guardiaX: SupabaseClient;
let supervisorX: SupabaseClient;
let adminX: SupabaseClient;
let adminY: SupabaseClient;
let guardiaY: SupabaseClient;

async function limpiar() {
  // ilike con comodin inicial: borra tambien nombres con espacios al principio.
  await servicio.from("tipo_novedad").delete().ilike("nombre", `%${PREFIJO}%`);
}

async function sembrar(
  empresa: string,
  nombre: string,
  extra: Record<string, unknown> = {},
) {
  const id = randomUUID();
  const { error } = await servicio.from("tipo_novedad").insert({
    id,
    empresa_id: empresa,
    nombre: `${PREFIJO}${nombre}`,
    gravedad: "media",
    ...extra,
  });
  expect(error).toBeNull();
  return id;
}

beforeAll(async () => {
  await limpiar();
  [guardiaX, supervisorX, adminX, adminY, guardiaY] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("admin_x"),
    clientePorUsuario("admin_y"),
    clientePorUsuario("guardia_y"),
  ]);
});
beforeEach(limpiar);
afterAll(limpiar);

describe("tipo_novedad: alta (solo admin)", () => {
  it.each(["info", "media", "alta", "critica"] as const)(
    "admin crea un tipo con gravedad %s",
    async (gravedad) => {
      const { data, error } = await adminX
        .from("tipo_novedad")
        .insert({
          empresa_id: EMPRESA_X,
          nombre: `${PREFIJO}${gravedad}`,
          gravedad,
          requiere_foto: gravedad === "critica",
        })
        .select()
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({
        gravedad,
        requiere_foto: gravedad === "critica",
        activo: true,
      });
    },
  );

  it("por defecto no requiere foto y queda activo", async () => {
    const { data } = await adminX
      .from("tipo_novedad")
      .insert({
        empresa_id: EMPRESA_X,
        nombre: `${PREFIJO}defecto`,
        gravedad: "info",
      })
      .select()
      .single();
    expect(data).toMatchObject({ requiere_foto: false, activo: true });
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
  ] as const)("%s NO puede crear tipos (42501)", async (_rol, cliente) => {
    const { error } = await cliente()
      .from("tipo_novedad")
      .insert({
        empresa_id: EMPRESA_X,
        nombre: `${PREFIJO}intruso`,
        gravedad: "info",
      });
    expect(error?.code).toBe("42501");
  });

  it("admin NO puede crear un tipo en OTRA empresa (WITH CHECK)", async () => {
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_Y,
      nombre: `${PREFIJO}invasor`,
      gravedad: "info",
    });
    expect(error?.code).toBe("42501");
  });

  it("gravedad fuera del enum es rechazada (22P02)", async () => {
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: `${PREFIJO}grav`,
      gravedad: "gravisima",
    });
    expect(error?.code).toBe("22P02");
  });

  it("nombre vacio o solo espacios es rechazado (23514)", async () => {
    const { error } = await adminX
      .from("tipo_novedad")
      .insert({ empresa_id: EMPRESA_X, nombre: "   ", gravedad: "info" });
    expect(error?.code).toBe("23514");
  });

  it("el limite del nombre es 80 caracteres: 80 entra, 81 no", async () => {
    const ok = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: PREFIJO + "x".repeat(77),
      gravedad: "info",
    });
    expect(ok.error).toBeNull();
    const largo = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: PREFIJO + "y".repeat(78),
      gravedad: "info",
    });
    expect(largo.error?.code).toBe("23514");
  });

  it("nombre demasiado largo es rechazado (23514)", async () => {
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: PREFIJO + "x".repeat(80),
      gravedad: "info",
    });
    expect(error?.code).toBe("23514");
  });
});

describe("tipo_novedad: nombre unico por empresa", () => {
  it("rechaza el mismo nombre en la misma empresa (23505)", async () => {
    await sembrar(EMPRESA_X, "Robo");
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: `${PREFIJO}Robo`,
      gravedad: "alta",
    });
    expect(error?.code).toBe("23505");
  });

  it("ignora mayusculas y espacios en los bordes (23505)", async () => {
    await sembrar(EMPRESA_X, "Incendio");
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: `  ${PREFIJO}INCENDIO `,
      gravedad: "alta",
    });
    expect(error?.code).toBe("23505");
  });

  it("el mismo nombre en otra empresa es valido", async () => {
    await sembrar(EMPRESA_X, "Compartido");
    const { error } = await adminY.from("tipo_novedad").insert({
      empresa_id: EMPRESA_Y,
      nombre: `${PREFIJO}Compartido`,
      gravedad: "info",
    });
    expect(error).toBeNull();
  });

  it("un tipo inactivo sigue reservando su nombre", async () => {
    await sembrar(EMPRESA_X, "Viejo", { activo: false });
    const { error } = await adminX.from("tipo_novedad").insert({
      empresa_id: EMPRESA_X,
      nombre: `${PREFIJO}Viejo`,
      gravedad: "info",
    });
    expect(error?.code).toBe("23505");
  });
});

describe("tipo_novedad: lectura", () => {
  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)(
    "%s lee los tipos de SU empresa (activos e inactivos) y nada de otra",
    async (_rol, cliente) => {
      await sembrar(EMPRESA_X, "Activo");
      await sembrar(EMPRESA_X, "Inactivo", { activo: false });
      await sembrar(EMPRESA_Y, "Ajeno");
      const { data } = await cliente()
        .from("tipo_novedad")
        .select("nombre, activo")
        .like("nombre", `${PREFIJO}%`);
      expect(data?.map((t) => t.nombre).sort()).toEqual([
        `${PREFIJO}Activo`,
        `${PREFIJO}Inactivo`,
      ]);
    },
  );

  it("guardia de otra empresa no ve los tipos", async () => {
    await sembrar(EMPRESA_X, "Privado");
    const { data } = await guardiaY
      .from("tipo_novedad")
      .select("id")
      .like("nombre", `${PREFIJO}%`);
    expect(data).toEqual([]);
  });
});

describe("tipo_novedad: edicion y baja logica", () => {
  it("admin edita nombre, gravedad, requiere_foto y desactiva", async () => {
    const id = await sembrar(EMPRESA_X, "Editable");
    const { data, error } = await adminX
      .from("tipo_novedad")
      .update({
        nombre: `${PREFIJO}Editado`,
        gravedad: "critica",
        requiere_foto: true,
        activo: false,
      })
      .eq("id", id)
      .select()
      .single();
    expect(error).toBeNull();
    expect(data).toMatchObject({
      nombre: `${PREFIJO}Editado`,
      gravedad: "critica",
      requiere_foto: true,
      activo: false,
    });
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
  ] as const)("%s NO puede modificar un tipo", async (_rol, cliente) => {
    const id = await sembrar(EMPRESA_X, "Intocable");
    await cliente()
      .from("tipo_novedad")
      .update({ gravedad: "critica", activo: false })
      .eq("id", id);
    const { data } = await servicio
      .from("tipo_novedad")
      .select("gravedad, activo")
      .eq("id", id)
      .single();
    expect(data).toEqual({ gravedad: "media", activo: true });
  });

  it("admin NO puede modificar un tipo de OTRA empresa", async () => {
    const id = await sembrar(EMPRESA_Y, "DeY");
    await adminX
      .from("tipo_novedad")
      .update({ gravedad: "critica" })
      .eq("id", id);
    const { data } = await servicio
      .from("tipo_novedad")
      .select("gravedad")
      .eq("id", id)
      .single();
    expect(data?.gravedad).toBe("media");
  });

  it("admin NO puede mover un tipo a otra empresa (WITH CHECK)", async () => {
    const id = await sembrar(EMPRESA_X, "Movible");
    const { error } = await adminX
      .from("tipo_novedad")
      .update({ empresa_id: EMPRESA_Y })
      .eq("id", id);
    expect(error).not.toBeNull();
  });

  it("gravedad invalida en UPDATE es rechazada", async () => {
    const id = await sembrar(EMPRESA_X, "Grav2");
    const { error } = await adminX
      .from("tipo_novedad")
      .update({ gravedad: "extrema" })
      .eq("id", id);
    expect(error?.code).toBe("22P02");
  });
});

describe("tipo_novedad: DELETE fisico", () => {
  it("admin puede borrar un tipo SIN novedades", async () => {
    const id = await sembrar(EMPRESA_X, "Borrable");
    await adminX.from("tipo_novedad").delete().eq("id", id);
    const { data } = await servicio
      .from("tipo_novedad")
      .select("id")
      .eq("id", id);
    expect(data).toEqual([]);
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
  ] as const)("%s NO puede borrar un tipo", async (_rol, cliente) => {
    const id = await sembrar(EMPRESA_X, "NoBorrable");
    await cliente().from("tipo_novedad").delete().eq("id", id);
    const { data } = await servicio
      .from("tipo_novedad")
      .select("id")
      .eq("id", id);
    expect(data).toHaveLength(1);
  });

  it("admin NO puede borrar un tipo de OTRA empresa", async () => {
    const id = await sembrar(EMPRESA_Y, "AjenoNoBorrable");
    await adminX.from("tipo_novedad").delete().eq("id", id);
    const { data } = await servicio
      .from("tipo_novedad")
      .select("id")
      .eq("id", id);
    expect(data).toHaveLength(1);
  });
});
