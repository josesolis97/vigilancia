import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  USUARIOS,
} from "./helpers";

// Slice 3 (3.3): token QR de 128 bits, unico, regenerable solo por admin, desactivado rechaza (R2.3, R2.5).

const OBJ_X = "bbbbbbbb-0000-0000-0000-0000000000a1";
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000000a2";
const P1 = "cccccccc-0000-0000-0000-0000000000a1";
const P2 = "cccccccc-0000-0000-0000-0000000000a2";
const PY = "cccccccc-0000-0000-0000-0000000000a3";

const servicio = clienteServicio();

async function limpiar() {
  await servicio.from("punto_control").delete().in("id", [P1, P2, PY]);
  await servicio.from("asignacion_objetivo").delete().eq("objetivo_id", OBJ_X);
  await servicio.from("objetivo").delete().in("id", [OBJ_X, OBJ_Y]);
}

async function token(id: string): Promise<string> {
  const r = await servicio
    .from("punto_control")
    .select("qr_token")
    .eq("id", id)
    .single();
  return r.data!.qr_token as string;
}

beforeAll(async () => {
  await limpiar();
  await servicio.from("objetivo").insert([
    { id: OBJ_X, empresa_id: EMPRESA_X, nombre: "Obj tok X" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "Obj tok Y" },
  ]);
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ_X,
    empresa_id: EMPRESA_X,
  });
  const r = await servicio.from("punto_control").insert([
    {
      id: P1,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ_X,
      nombre: "P1",
      lat: 1,
      lng: 1,
    },
    {
      id: P2,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ_X,
      nombre: "P2",
      lat: 1,
      lng: 1,
    },
    {
      id: PY,
      empresa_id: EMPRESA_Y,
      objetivo_id: OBJ_Y,
      nombre: "PY",
      lat: 1,
      lng: 1,
    },
  ]);
  expect(r.error).toBeNull();
});

afterAll(limpiar);

describe("token por defecto (R2.3)", () => {
  it("es base64url de 128 bits (22 chars) y distinto por punto", async () => {
    const t1 = await token(P1);
    const t2 = await token(P2);
    expect(t1).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(t2).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(t1).not.toBe(t2);
  });

  it("UNIQUE: no se puede repetir un token", async () => {
    const r = await servicio.from("punto_control").insert({
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ_X,
      nombre: "dup",
      lat: 0,
      lng: 0,
      qr_token: await token(P1),
    });
    expect(r.error).not.toBeNull();
  });

  it("el admin no puede editar el token directamente (inmutable)", async () => {
    const c = await clientePorUsuario("admin_x");
    const r = await c
      .from("punto_control")
      .update({ qr_token: "manual-token-0000000" })
      .eq("id", P1)
      .select();
    expect(r.error).not.toBeNull();
  });
});

describe("regenerar_token (R2.3)", () => {
  it("admin regenera: el viejo deja de resolver y el nuevo si", async () => {
    const c = await clientePorUsuario("admin_x");
    const viejo = await token(P1);
    const r = await c.rpc("regenerar_token", { p_punto_id: P1 });
    expect(r.error).toBeNull();
    const nuevo = r.data as string;
    expect(nuevo).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(nuevo).not.toBe(viejo);
    expect(await token(P1)).toBe(nuevo);

    const resViejo = await c.rpc("punto_activo_por_token", { p_token: viejo });
    const resNuevo = await c.rpc("punto_activo_por_token", { p_token: nuevo });
    expect(resViejo.data ?? []).toHaveLength(0);
    expect(resNuevo.data).toHaveLength(1);
    expect(resNuevo.data[0].id).toBe(P1);
  });

  it("guardia y supervisor no pueden regenerar", async () => {
    for (const clave of ["guardia_x", "supervisor_x"] as const) {
      const antes = await token(P2);
      const c = await clientePorUsuario(clave);
      const r = await c.rpc("regenerar_token", { p_punto_id: P2 });
      expect(r.error).not.toBeNull();
      expect(await token(P2)).toBe(antes);
    }
  });

  it("admin de otra empresa no puede regenerar", async () => {
    const antes = await token(P2);
    const c = await clientePorUsuario("admin_y");
    const r = await c.rpc("regenerar_token", { p_punto_id: P2 });
    expect(r.error).not.toBeNull();
    expect(await token(P2)).toBe(antes);
  });
});

describe("desactivacion (R2.5)", () => {
  it("punto desactivado no resuelve por token y su historial sigue visible", async () => {
    const admin = await clientePorUsuario("admin_x");
    const t = await token(P2);
    const ok = await admin.rpc("punto_activo_por_token", { p_token: t });
    expect(ok.data).toHaveLength(1);

    const off = await admin
      .from("punto_control")
      .update({ activo: false })
      .eq("id", P2)
      .select();
    expect(off.data).toHaveLength(1);

    const res = await admin.rpc("punto_activo_por_token", { p_token: t });
    expect(res.data ?? []).toHaveLength(0);

    const hist = await admin
      .from("punto_control")
      .select("id, activo")
      .eq("id", P2);
    expect(hist.data).toEqual([{ id: P2, activo: false }]);
  });

  it("objetivo desactivado hace que sus puntos no resuelvan", async () => {
    const admin = await clientePorUsuario("admin_x");
    const t = await token(P1);
    await admin.from("objetivo").update({ activo: false }).eq("id", OBJ_X);
    const res = await admin.rpc("punto_activo_por_token", { p_token: t });
    expect(res.data ?? []).toHaveLength(0);
    await admin.from("objetivo").update({ activo: true }).eq("id", OBJ_X);
  });

  it("un token de otra empresa no resuelve (RLS)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const res = await admin.rpc("punto_activo_por_token", {
      p_token: await token(PY),
    });
    expect(res.data ?? []).toHaveLength(0);
  });
});
