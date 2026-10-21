import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  USUARIOS,
} from "./helpers";

// Slice 3 (3.1): ABM de objetivo / punto_control / asignacion_objetivo solo admin (R2.1, R2.2, R1.4).

const OBJ_A_X = "bbbbbbbb-0000-0000-0000-00000000000a";
const OBJ_B_X = "bbbbbbbb-0000-0000-0000-00000000000b";
const OBJ_Y = "bbbbbbbb-0000-0000-0000-00000000000c";
const PTO_A_X = "cccccccc-0000-0000-0000-00000000000a";
const PTO_B_X = "cccccccc-0000-0000-0000-00000000000b";
const PTO_Y = "cccccccc-0000-0000-0000-00000000000c";

const servicio = clienteServicio();

async function limpiar() {
  await servicio
    .from("punto_control")
    .delete()
    .in("id", [PTO_A_X, PTO_B_X, PTO_Y]);
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", [OBJ_A_X, OBJ_B_X, OBJ_Y]);
  await servicio.from("objetivo").delete().in("id", [OBJ_A_X, OBJ_B_X, OBJ_Y]);
}

beforeAll(async () => {
  await limpiar();
  const o = await servicio.from("objetivo").insert([
    {
      id: OBJ_A_X,
      empresa_id: EMPRESA_X,
      nombre: "Obj A X",
      lat: -34.6,
      lng: -58.4,
    },
    { id: OBJ_B_X, empresa_id: EMPRESA_X, nombre: "Obj B X" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "Obj Y" },
  ]);
  expect(o.error).toBeNull();
  const a = await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ_A_X,
    empresa_id: EMPRESA_X,
  });
  expect(a.error).toBeNull();
  const p = await servicio.from("punto_control").insert([
    {
      id: PTO_A_X,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ_A_X,
      nombre: "P A X",
      lat: -34.6,
      lng: -58.4,
    },
    {
      id: PTO_B_X,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ_B_X,
      nombre: "P B X",
      lat: -34.7,
      lng: -58.5,
    },
    {
      id: PTO_Y,
      empresa_id: EMPRESA_Y,
      objetivo_id: OBJ_Y,
      nombre: "P Y",
      lat: -31.4,
      lng: -64.2,
    },
  ]);
  expect(p.error).toBeNull();
});

afterAll(limpiar);

describe("lectura por rol (R1.4)", () => {
  it("guardia solo ve objetivos y puntos asignados", async () => {
    const c = await clientePorUsuario("guardia_x");
    const o = await c.from("objetivo").select("id");
    const p = await c.from("punto_control").select("id");
    expect(o.data?.map((f) => f.id)).toEqual([OBJ_A_X]);
    expect(p.data?.map((f) => f.id)).toEqual([PTO_A_X]);
  });

  it("supervisor ve toda su empresa y nada de la otra", async () => {
    const c = await clientePorUsuario("supervisor_x");
    const o = await c.from("objetivo").select("id");
    const p = await c.from("punto_control").select("id");
    expect(o.data?.map((f) => f.id).sort()).toEqual([OBJ_A_X, OBJ_B_X]);
    expect(p.data?.map((f) => f.id).sort()).toEqual([PTO_A_X, PTO_B_X]);
  });

  it("admin de Y no ve datos de X", async () => {
    const c = await clientePorUsuario("admin_y");
    const o = await c.from("objetivo").select("id");
    expect(o.data?.map((f) => f.id)).toEqual([OBJ_Y]);
  });

  it("guardia ve su asignacion pero no la de otros", async () => {
    const c = await clientePorUsuario("guardia_y");
    const a = await c.from("asignacion_objetivo").select("objetivo_id");
    expect(a.data ?? []).toHaveLength(0);
  });
});

describe.each(["guardia_x", "supervisor_x"] as const)(
  "%s no escribe config (R2.1, R2.2)",
  (clave) => {
    it("INSERT de objetivo rechazado", async () => {
      const c = await clientePorUsuario(clave);
      const r = await c
        .from("objetivo")
        .insert({ empresa_id: EMPRESA_X, nombre: "intruso" });
      expect(r.error).not.toBeNull();
    });

    it("INSERT de punto rechazado", async () => {
      const c = await clientePorUsuario(clave);
      const r = await c.from("punto_control").insert({
        empresa_id: EMPRESA_X,
        objetivo_id: OBJ_A_X,
        nombre: "x",
        lat: 0,
        lng: 0,
      });
      expect(r.error).not.toBeNull();
    });

    it("UPDATE de objetivo y punto no afecta filas", async () => {
      const c = await clientePorUsuario(clave);
      const o = await c
        .from("objetivo")
        .update({ nombre: "hack" })
        .eq("id", OBJ_A_X)
        .select();
      const p = await c
        .from("punto_control")
        .update({ nombre: "hack" })
        .eq("id", PTO_A_X)
        .select();
      expect(o.data ?? []).toHaveLength(0);
      expect(p.data ?? []).toHaveLength(0);
    });

    it("INSERT de asignacion rechazado", async () => {
      const c = await clientePorUsuario(clave);
      const r = await c.from("asignacion_objetivo").insert({
        guardia_id: USUARIOS.guardia_x.id,
        objetivo_id: OBJ_B_X,
        empresa_id: EMPRESA_X,
      });
      expect(r.error).not.toBeNull();
    });

    it("DELETE de asignacion no afecta filas", async () => {
      const c = await clientePorUsuario(clave);
      const r = await c
        .from("asignacion_objetivo")
        .delete()
        .eq("objetivo_id", OBJ_A_X)
        .select();
      expect(r.data ?? []).toHaveLength(0);
      const sigue = await servicio
        .from("asignacion_objetivo")
        .select("objetivo_id")
        .eq("objetivo_id", OBJ_A_X);
      expect(sigue.data).toHaveLength(1);
    });
  },
);

describe("admin ABM (R2.1, R2.2)", () => {
  it("crea, edita y desactiva objetivo y punto de su empresa", async () => {
    const c = await clientePorUsuario("admin_x");
    const o = await c
      .from("objetivo")
      .insert({ empresa_id: EMPRESA_X, nombre: "Nuevo", direccion: "Calle 1" })
      .select()
      .single();
    expect(o.error).toBeNull();
    expect(o.data?.radio_m).toBe(100);
    expect(o.data?.activo).toBe(true);
    const id = o.data!.id as string;

    const p = await c
      .from("punto_control")
      .insert({
        empresa_id: EMPRESA_X,
        objetivo_id: id,
        nombre: "P1",
        lat: -34.6,
        lng: -58.4,
      })
      .select()
      .single();
    expect(p.error).toBeNull();
    expect(p.data?.radio_m).toBe(30);

    const u = await c
      .from("punto_control")
      .update({ activo: false })
      .eq("id", p.data!.id)
      .select();
    expect(u.data).toHaveLength(1);
    expect(u.data![0].activo).toBe(false);

    await servicio.from("punto_control").delete().eq("objetivo_id", id);
    await servicio.from("objetivo").delete().eq("id", id);
  });

  it("asigna un guardia de su empresa", async () => {
    const c = await clientePorUsuario("admin_x");
    const r = await c.from("asignacion_objetivo").insert({
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ_B_X,
      empresa_id: EMPRESA_X,
    });
    expect(r.error).toBeNull();
    await servicio
      .from("asignacion_objetivo")
      .delete()
      .eq("objetivo_id", OBJ_B_X);
  });

  it("no asigna un guardia de otra empresa", async () => {
    const c = await clientePorUsuario("admin_x");
    const r = await c.from("asignacion_objetivo").insert({
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_B_X,
      empresa_id: EMPRESA_X,
    });
    expect(r.error).not.toBeNull();
  });

  it("rechaza INSERT con empresa_id ajena (WITH CHECK)", async () => {
    const c = await clientePorUsuario("admin_x");
    const r = await c
      .from("objetivo")
      .insert({ empresa_id: EMPRESA_Y, nombre: "cross" });
    expect(r.error).not.toBeNull();
  });

  it("no edita objetivos de otra empresa", async () => {
    const c = await clientePorUsuario("admin_x");
    const r = await c
      .from("objetivo")
      .update({ nombre: "hack" })
      .eq("id", OBJ_Y)
      .select();
    expect(r.data ?? []).toHaveLength(0);
  });

  it("no existe DELETE: la baja es logica (R2.5)", async () => {
    const c = await clientePorUsuario("admin_x");
    const o = await c.from("objetivo").delete().eq("id", OBJ_A_X).select();
    const p = await c.from("punto_control").delete().eq("id", PTO_A_X).select();
    expect(o.data ?? []).toHaveLength(0);
    expect(p.data ?? []).toHaveLength(0);
  });

  it("rechaza lat/lng/radio fuera de rango (R2.2)", async () => {
    const c = await clientePorUsuario("admin_x");
    const base = { empresa_id: EMPRESA_X, objetivo_id: OBJ_A_X, nombre: "bad" };
    expect(
      (await c.from("punto_control").insert({ ...base, lat: 91, lng: 0 }))
        .error,
    ).not.toBeNull();
    expect(
      (await c.from("punto_control").insert({ ...base, lat: 0, lng: -181 }))
        .error,
    ).not.toBeNull();
    expect(
      (
        await c
          .from("punto_control")
          .insert({ ...base, lat: 0, lng: 0, radio_m: 0 })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await c
          .from("objetivo")
          .insert({ empresa_id: EMPRESA_X, nombre: "bad", lat: -91 })
      ).error,
    ).not.toBeNull();
  });
});
