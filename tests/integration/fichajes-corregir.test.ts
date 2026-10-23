import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { corregirFichaje } from "@/features/fichaje/application/corregir";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  USUARIOS,
} from "./helpers";
import {
  clienteDe,
  crearUsuarioTemporal,
  purgarTemporales,
} from "./usuarios-helpers";

// Slice 13b: caso de uso «corregir un fichaje» desde el panel (dialogo con motivo obligatorio).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000013d1";
const G1 = USUARIOS.guardia_x.id;
const servicio = clienteServicio();
let supervisorX: SupabaseClient;
let adminX: SupabaseClient;
let guardiaX: SupabaseClient;
let supervisorY: SupabaseClient;

const AHORA = new Date();
const haceH = (h: number) => new Date(Date.now() - h * 3_600_000);

async function fichaje(tipo: "ingreso" | "egreso", en: Date) {
  const id = randomUUID();
  const { error } = await servicio.from("fichaje").insert({
    id,
    empresa_id: EMPRESA_X,
    guardia_id: G1,
    objetivo_id: OBJ,
    tipo,
    dispositivo_en: en.toISOString(),
    lat: -34.6,
    lng: -58.4,
    precision_m: 5,
    registrado_por: G1,
  });
  expect(error).toBeNull();
  return id;
}

async function filas() {
  const r = await servicio.from("fichaje").select("*").eq("objetivo_id", OBJ);
  return r.data ?? [];
}

/** Fecha y hora LOCALES (AR) de un instante, como las envia el formulario. */
function local(d: Date) {
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(d)
    .split(" ");
  return { fecha: p[0], hora: p[1] };
}

const solicitud = (
  fichajeId: string,
  extra: Partial<Parameters<typeof corregirFichaje>[1]> = {},
) => ({
  fichajeId,
  correccionId: randomUUID(),
  tipo: "ingreso",
  ...local(haceH(6)),
  motivo: "Se olvido de fichar a horario",
  ...extra,
});

function limpiar() {
  sqlAdmin(`delete from public.fichaje where objetivo_id = '${OBJ}';`);
}

beforeAll(async () => {
  limpiar();
  await servicio.from("objetivo").delete().eq("id", OBJ);
  const { error } = await servicio.from("objetivo").insert({
    id: OBJ,
    empresa_id: EMPRESA_X,
    nombre: "Obj Corregir 13b",
    lat: null,
    lng: null,
    radio_m: 100,
    activo: true,
  });
  expect(error).toBeNull();
  [supervisorX, adminX, guardiaX, supervisorY] = await Promise.all([
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("admin_x"),
    clientePorUsuario("guardia_x"),
    clientePorUsuario("supervisor_y"),
  ]);
});

beforeEach(() => limpiar());

afterAll(async () => {
  limpiar();
  await servicio.from("objetivo").delete().eq("id", OBJ);
  purgarTemporales();
});

describe("corregirFichaje", () => {
  it("el supervisor corrige la hora: se crea la version nueva con motivo y el original no cambia", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const s = solicitud(original, { motivo: "  El celular no tenia senal  " });
    const r = await corregirFichaje(supervisorX, s, AHORA);
    expect(r).toEqual({ ok: true, id: s.correccionId });
    const todas = await filas();
    expect(todas).toHaveLength(2);
    const nueva = todas.find((f) => f.id === s.correccionId)!;
    expect(nueva).toMatchObject({
      corrige_a: original,
      tipo: "ingreso",
      motivo_correccion: "El celular no tenia senal",
      registrado_por: USUARIOS.supervisor_x.id,
      guardia_id: G1,
    });
    // La hora local (AR) se interpreto en la zona de la empresa.
    expect(
      Math.abs(Date.parse(nueva.dispositivo_en) - haceH(6).getTime()),
    ).toBeLessThan(60_000);
    expect(todas.find((f) => f.id === original)!.motivo_correccion).toBeNull();
  });

  it("el admin tambien puede corregir, y se puede cambiar el tipo", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const r = await corregirFichaje(
      adminX,
      solicitud(original, { tipo: "egreso" }),
      AHORA,
    );
    expect(r.ok).toBe(true);
    const nueva = (await filas()).find((f) => f.corrige_a === original)!;
    expect(nueva.tipo).toBe("egreso");
    expect(nueva.registrado_por).toBe(USUARIOS.admin_x.id);
  });

  it("el guardia no puede corregir (ni siquiera ve el fichaje por el panel)", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const r = await corregirFichaje(guardiaX, solicitud(original), AHORA);
    expect(r.ok).toBe(false);
    expect(await filas()).toHaveLength(1);
  });

  it("un supervisor de otra empresa no puede corregir fichajes ajenos", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const r = await corregirFichaje(supervisorY, solicitud(original), AHORA);
    expect(r.ok).toBe(false);
    expect(await filas()).toHaveLength(1);
  });

  it("un supervisor desactivado con token vivo no puede corregir", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const sup = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(sup);
    await servicio.from("perfil").update({ activo: false }).eq("id", sup.id);
    const r = await corregirFichaje(cliente, solicitud(original), AHORA);
    expect(r.ok).toBe(false);
    expect(await filas()).toHaveLength(1);
  });

  it("fichaje inexistente o id invalido: no encontrado", async () => {
    expect(
      (await corregirFichaje(supervisorX, solicitud(randomUUID()), AHORA)).ok,
    ).toBe(false);
    expect(
      (await corregirFichaje(supervisorX, solicitud("no-uuid"), AHORA)).ok,
    ).toBe(false);
    expect(
      (
        await corregirFichaje(
          supervisorX,
          solicitud(randomUUID(), { correccionId: "x" }),
          AHORA,
        )
      ).ok,
    ).toBe(false);
  });

  it("el motivo es obligatorio", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const r = await corregirFichaje(
      supervisorX,
      solicitud(original, { motivo: "  " }),
      AHORA,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores?.motivo).toBeDefined();
    expect(await filas()).toHaveLength(1);
  });

  it("una hora futura se rechaza", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const futuro = local(new Date(Date.now() + 3 * 3_600_000));
    const r = await corregirFichaje(
      supervisorX,
      solicitud(original, futuro),
      AHORA,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores?.fecha).toMatch(/posterior/);
  });

  it("sin cambios (mismo tipo y minuto) no crea una correccion", async () => {
    const en = haceH(8);
    const original = await fichaje("ingreso", en);
    const r = await corregirFichaje(
      supervisorX,
      solicitud(original, local(en)),
      AHORA,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores?.general).toMatch(/cambios/);
    expect(await filas()).toHaveLength(1);
  });

  it("la hora se interpreta en la zona de la empresa (no en la del servidor)", async () => {
    const original = await fichaje("ingreso", haceH(8));
    await servicio
      .from("empresa")
      .update({ tz: "Asia/Kolkata" })
      .eq("id", EMPRESA_X);
    try {
      const s = solicitud(original, { fecha: "2026-10-01", hora: "10:00" });
      const r = await corregirFichaje(supervisorX, s, AHORA);
      expect(r.ok).toBe(true);
      const nueva = (await filas()).find((f) => f.id === s.correccionId)!;
      // 10:00 en Kolkata (+05:30) = 04:30 UTC.
      expect(new Date(nueva.dispositivo_en).toISOString()).toBe(
        "2026-10-01T04:30:00.000Z",
      );
    } finally {
      await servicio
        .from("empresa")
        .update({ tz: "America/Argentina/Buenos_Aires" })
        .eq("id", EMPRESA_X);
    }
  });

  it("un fichaje ya corregido no se corrige de nuevo: hay que corregir la version vigente", async () => {
    const original = await fichaje("ingreso", haceH(8));
    expect(
      (await corregirFichaje(supervisorX, solicitud(original), AHORA)).ok,
    ).toBe(true);
    const otra = await corregirFichaje(
      adminX,
      solicitud(original, local(haceH(5))),
      AHORA,
    );
    expect(otra.ok).toBe(false);
    if (!otra.ok) expect(otra.mensaje).toMatch(/ya fue corregido/);
    expect(await filas()).toHaveLength(2);
  });

  it("reintentar con el mismo id de correccion es idempotente", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const s = solicitud(original);
    expect((await corregirFichaje(supervisorX, s, AHORA)).ok).toBe(true);
    expect((await corregirFichaje(supervisorX, s, AHORA)).ok).toBe(true);
    expect(await filas()).toHaveLength(2);
  });

  it("se puede corregir la version vigente de una cadena", async () => {
    const original = await fichaje("ingreso", haceH(8));
    const primera = solicitud(original);
    await corregirFichaje(supervisorX, primera, AHORA);
    const segunda = solicitud(primera.correccionId, local(haceH(5)));
    const r = await corregirFichaje(supervisorX, segunda, AHORA);
    expect(r.ok).toBe(true);
    expect(await filas()).toHaveLength(3);
  });
});
