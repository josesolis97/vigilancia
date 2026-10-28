import { describe, expect, it } from "vitest";

import {
  CLAVES,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  USUARIOS,
  type ClaveUsuario,
} from "./helpers";

// Matriz rol x empresa x tabla (NF2). Tablas existentes en este slice: empresa, perfil.

describe.each(CLAVES)("RLS como %s", (clave: ClaveUsuario) => {
  const u = USUARIOS[clave];

  it("empresa: ve solo la propia", async () => {
    const cliente = await clientePorUsuario(clave);
    const { data, error } = await cliente.from("empresa").select("id");
    expect(error).toBeNull();
    expect(data?.map((f) => f.id)).toEqual([u.empresaId]);
  });

  it("perfil: nunca ve filas de otra empresa; guardia solo el propio", async () => {
    const cliente = await clientePorUsuario(clave);
    const { data, error } = await cliente
      .from("perfil")
      .select("id, empresa_id");
    expect(error).toBeNull();
    expect(data!.every((f) => f.empresa_id === u.empresaId)).toBe(true);
    if (u.rol === "guardia") {
      expect(data?.map((f) => f.id)).toEqual([u.id]);
    } else {
      expect(data).toHaveLength(3);
    }
  });

  it("DELETE de perfil no afecta filas (sin politica)", async () => {
    const cliente = await clientePorUsuario(clave);
    const { data } = await cliente
      .from("perfil")
      .delete()
      .eq("id", u.id)
      .select();
    expect(data ?? []).toHaveLength(0);
  });

  it("solo admin puede actualizar la empresa", async () => {
    const cliente = await clientePorUsuario(clave);
    const { data } = await cliente
      .from("empresa")
      .update({ precision_max_m: 50 })
      .eq("id", u.empresaId)
      .select();
    expect(data ?? []).toHaveLength(u.rol === "admin" ? 1 : 0);
  });
});

describe("RLS sin sesion y aislamiento", () => {
  it("el rol anon no ve empresas ni perfiles", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
        "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0",
    );
    const e = await anon.from("empresa").select("id");
    const p = await anon.from("perfil").select("id");
    expect(e.data ?? []).toHaveLength(0);
    expect(p.data ?? []).toHaveLength(0);
  });

  it("los perfiles de empresa X siguen intactos tras los intentos de borrado", async () => {
    const { count } = await clienteServicio()
      .from("perfil")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", EMPRESA_X);
    expect(count).toBe(3);
  });
});
