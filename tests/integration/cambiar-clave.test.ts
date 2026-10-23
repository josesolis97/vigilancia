import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

import { cambiarClavePropia } from "@/features/usuarios/application/cambiar-clave";

import { API_ANON_KEY, API_URL, clienteServicio, EMPRESA_X } from "./helpers";
import {
  clienteDe,
  crearUsuarioTemporal,
  purgarTemporales,
  type UsuarioTemporal,
} from "./usuarios-helpers";

// Slice 13a: cambio de clave propio (/cambiar-clave). Verifica la clave actual, aplica reglas de
// fortaleza, limpia la marca debe_cambiar_clave solo tras cambiar de verdad y refresca el token.

const servicio = clienteServicio();
const NUEVA = "Nueva-Clave-9753";

afterAll(() => purgarTemporales());

async function verificarClave(email: string, clave: string) {
  const c = createClient(API_URL, API_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: clave });
  return error === null;
}

async function cambiar(
  u: UsuarioTemporal,
  datos: { actual: string; nueva: string; confirmacion: string },
) {
  const sesion = await clienteDe(u);
  const r = await cambiarClavePropia(
    { sesion, servicio, verificarClave },
    datos,
  );
  return { r, sesion };
}

async function marca(id: string) {
  const { data } = await servicio
    .from("perfil")
    .select("debe_cambiar_clave")
    .eq("id", id)
    .single();
  return data?.debe_cambiar_clave;
}

describe("cambiarClavePropia", () => {
  it("cambia la clave, limpia la marca y deja un token sin la marca", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const { r, sesion } = await cambiar(u, {
      actual: u.password,
      nueva: NUEVA,
      confirmacion: NUEVA,
    });
    expect(r).toMatchObject({ ok: true, rol: "guardia" });
    expect(await verificarClave(u.email, NUEVA)).toBe(true);
    expect(await verificarClave(u.email, u.password)).toBe(false);
    expect(await marca(u.id)).toBe(false);
    const { data } = await sesion.auth.getClaims();
    expect(data?.claims.debe_cambiar_clave).toBe(false);
  });

  it.each(["guardia", "supervisor", "admin"] as const)(
    "un %s sin marca tambien puede cambiarla",
    async (rol) => {
      const u = await crearUsuarioTemporal({ empresaId: EMPRESA_X, rol });
      const { r } = await cambiar(u, {
        actual: u.password,
        nueva: NUEVA,
        confirmacion: NUEVA,
      });
      expect(r.ok).toBe(true);
      expect(await verificarClave(u.email, NUEVA)).toBe(true);
    },
  );

  it("una clave actual incorrecta no cambia nada ni limpia la marca", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const { r } = await cambiar(u, {
      actual: "otra-clave-Cualquiera1",
      nueva: NUEVA,
      confirmacion: NUEVA,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores?.actual).toBeDefined();
    expect(await verificarClave(u.email, u.password)).toBe(true);
    expect(await verificarClave(u.email, NUEVA)).toBe(false);
    expect(await marca(u.id)).toBe(true);
  });

  it("una clave nueva debil, distinta confirmacion o igual a la actual se rechazan", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
      debeCambiarClave: true,
    });
    const debil = await cambiar(u, {
      actual: u.password,
      nueva: "corta",
      confirmacion: "corta",
    });
    expect(!debil.r.ok && debil.r.errores?.nueva).toBeTruthy();
    const distinta = await cambiar(u, {
      actual: u.password,
      nueva: NUEVA,
      confirmacion: "Otra-Distinta-1",
    });
    expect(!distinta.r.ok && distinta.r.errores?.confirmacion).toBeTruthy();
    const igual = await cambiar(u, {
      actual: NUEVA,
      nueva: NUEVA,
      confirmacion: NUEVA,
    });
    expect(igual.r.ok).toBe(false); // ademas la actual es incorrecta
    expect(await verificarClave(u.email, u.password)).toBe(true);
    expect(await marca(u.id)).toBe(true);
  });

  it("sin sesion es rechazado", async () => {
    const anonimo = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const r = await cambiarClavePropia(
      { sesion: anonimo, servicio, verificarClave },
      { actual: "x", nueva: NUEVA, confirmacion: NUEVA },
    );
    expect(r.ok).toBe(false);
  });

  it("solo cambia la clave de quien tiene la sesion (otro usuario no se toca)", async () => {
    const a = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const b = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    await cambiar(a, { actual: a.password, nueva: NUEVA, confirmacion: NUEVA });
    expect(await verificarClave(b.email, b.password)).toBe(true);
    expect(await marca(b.id)).toBe(true);
    expect(await marca(a.id)).toBe(false);
  });
});
