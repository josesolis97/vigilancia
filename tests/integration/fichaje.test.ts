import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// Slice 4 (4.5-4.7): fichaje inmutable, RPC idempotente, turno unico, flags sin bloqueo (R3.1-R3.6).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000000f1"; // X, con coordenadas, radio 100
const OBJ2 = "bbbbbbbb-0000-0000-0000-0000000000f2"; // X, asignado, sin coordenadas
const OBJ_NO_ASIG = "bbbbbbbb-0000-0000-0000-0000000000f3"; // X, no asignado
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000000f4"; // Y, asignado a guardia_y
const OBJETIVOS = [OBJ, OBJ2, OBJ_NO_ASIG, OBJ_Y];

const AQUI = { p_lat: -34.6037, p_lng: -58.3816 };
const A_500M = { p_lat: -34.5992034, p_lng: -58.3816 };
const A_50M = { p_lat: -34.60325, p_lng: -58.3816 };

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let adminX: SupabaseClient;

function args(tipo: "ingreso" | "egreso", extra: Record<string, unknown> = {}) {
  return {
    p_id: randomUUID(),
    p_objetivo_id: OBJ,
    p_tipo: tipo,
    ...AQUI,
    p_precision_m: 10,
    p_dispositivo_en: new Date().toISOString(),
    ...extra,
  };
}

const fichar = (c: SupabaseClient, a: ReturnType<typeof args>) =>
  c.rpc("registrar_fichaje", a);

async function filasDe(guardiaId: string) {
  const r = await servicio
    .from("fichaje")
    .select("*")
    .eq("guardia_id", guardiaId);
  return r.data ?? [];
}

function limpiar() {
  const ids = OBJETIVOS.map((o) => `'${o}'`).join(",");
  sqlAdmin(`delete from public.fichaje where objetivo_id in (${ids});`);
}

beforeAll(async () => {
  limpiar();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
  await servicio.from("objetivo").insert([
    {
      id: OBJ,
      empresa_id: EMPRESA_X,
      nombre: "F1",
      lat: AQUI.p_lat,
      lng: AQUI.p_lng,
    },
    { id: OBJ2, empresa_id: EMPRESA_X, nombre: "F2" },
    { id: OBJ_NO_ASIG, empresa_id: EMPRESA_X, nombre: "F3" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "FY" },
  ]);
  await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ2,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
    },
    // Supervisor y admin asignados: asi solo la regla de rol les impide fichar.
    {
      guardia_id: USUARIOS.supervisor_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.admin_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
  ]);
  [guardiaX, guardiaY, supervisorX, supervisorY, adminX] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("guardia_y"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("supervisor_y"),
    clientePorUsuario("admin_x"),
  ]);
});

beforeEach(() => limpiar());

afterAll(async () => {
  limpiar();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
});

describe("registrar_fichaje: casos felices y flags (R3.1, R3.3, R3.4)", () => {
  it("ingreso en zona deja al guardia en turno", async () => {
    const a = args("ingreso");
    const r = await fichar(guardiaX, a);
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({
      id: a.p_id,
      guardia_id: USUARIOS.guardia_x.id,
      empresa_id: EMPRESA_X,
      tipo: "ingreso",
      fuera_de_zona: false,
      precision_baja: false,
    });
    expect(r.data.servidor_en).toBeTruthy();
    const turno = await guardiaX.from("turno_abierto").select("*");
    expect(turno.data).toHaveLength(1);
    expect(turno.data![0]).toMatchObject({
      objetivo_id: OBJ,
      fichaje_id: a.p_id,
    });
  });

  it("egreso cierra el turno", async () => {
    await fichar(guardiaX, args("ingreso"));
    const r = await fichar(guardiaX, args("egreso"));
    expect(r.error).toBeNull();
    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);
  });

  it("a 500 m del objetivo se guarda con fuera_de_zona=true", async () => {
    const r = await fichar(guardiaX, args("ingreso", A_500M));
    expect(r.error).toBeNull();
    expect(r.data.fuera_de_zona).toBe(true);
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("a 50 m (dentro del radio de 100 m) no marca fuera_de_zona", async () => {
    const r = await fichar(guardiaX, args("ingreso", A_50M));
    expect(r.data.fuera_de_zona).toBe(false);
  });

  it("objetivo sin coordenadas nunca marca fuera_de_zona", async () => {
    const r = await fichar(
      guardiaX,
      args("ingreso", { p_objetivo_id: OBJ2, ...A_500M }),
    );
    expect(r.error).toBeNull();
    expect(r.data.fuera_de_zona).toBe(false);
  });

  it.each([
    [120, true],
    [51, true],
    [50, false],
    [10, false],
  ])(
    "precision %i m -> precision_baja=%s y se guarda igual",
    async (p, baja) => {
      const r = await fichar(guardiaX, args("ingreso", { p_precision_m: p }));
      expect(r.error).toBeNull();
      expect(r.data.precision_baja).toBe(baja);
    },
  );
});

describe("registrar_fichaje: reglas de turno (R3.2)", () => {
  it("ingreso con turno abierto se rechaza y no crea fila", async () => {
    await fichar(guardiaX, args("ingreso"));
    const r = await fichar(guardiaX, args("ingreso"));
    expect(r.error?.message).toContain("turno_ya_abierto");
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("egreso sin turno se rechaza", async () => {
    const r = await fichar(guardiaX, args("egreso"));
    expect(r.error?.message).toContain("sin_turno_abierto");
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(0);
  });

  it("egreso en otro objetivo se rechaza", async () => {
    await fichar(guardiaX, args("ingreso"));
    const r = await fichar(guardiaX, args("egreso", { p_objetivo_id: OBJ2 }));
    expect(r.error?.message).toContain("objetivo_distinto");
  });

  it("dos ingresos concurrentes: solo uno gana (lock)", async () => {
    const [a, b] = await Promise.all([
      fichar(guardiaX, args("ingreso")),
      fichar(guardiaX, args("ingreso")),
    ]);
    expect([a.error, b.error].filter((e) => e === null)).toHaveLength(1);
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });
});

describe("registrar_fichaje: idempotencia por UUID de cliente (R6.4)", () => {
  it("el mismo UUID dos veces = 1 fila y la 2da respuesta es ok e igual", async () => {
    const a = args("ingreso");
    const r1 = await fichar(guardiaX, a);
    const r2 = await fichar(guardiaX, a);
    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
    expect(r2.data).toEqual(r1.data);
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("reenviar un egreso ya registrado tambien es ok", async () => {
    await fichar(guardiaX, args("ingreso"));
    const e = args("egreso");
    await fichar(guardiaX, e);
    expect((await fichar(guardiaX, e)).error).toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(2);
  });

  it("otro guardia no puede reclamar un UUID ajeno", async () => {
    const a = args("ingreso");
    await fichar(guardiaX, a);
    const r = await fichar(guardiaY, { ...a, p_objetivo_id: OBJ_Y });
    expect(r.error).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_y.id)).toHaveLength(0);
  });
});

describe("registrar_fichaje: quien y donde puede fichar", () => {
  it("objetivo de la empresa no asignado al guardia se rechaza", async () => {
    const r = await fichar(
      guardiaX,
      args("ingreso", { p_objetivo_id: OBJ_NO_ASIG }),
    );
    expect(r.error).not.toBeNull();
  });

  it("objetivo de otra empresa se rechaza", async () => {
    const r = await fichar(guardiaX, args("ingreso", { p_objetivo_id: OBJ_Y }));
    expect(r.error).not.toBeNull();
  });

  it("objetivo desactivado se rechaza (R2.5)", async () => {
    await servicio.from("objetivo").update({ activo: false }).eq("id", OBJ2);
    const r = await fichar(guardiaX, args("ingreso", { p_objetivo_id: OBJ2 }));
    await servicio.from("objetivo").update({ activo: true }).eq("id", OBJ2);
    expect(r.error).not.toBeNull();
  });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ])("%s no ficha (solo guardia)", async (_n, c) => {
    const r = await fichar(c(), args("ingreso"));
    expect(r.error).not.toBeNull();
  });

  it("sin ubicacion valida no se crea fichaje", async () => {
    for (const mala of [
      { p_lat: null },
      { p_lat: 91 },
      { p_lng: 181 },
      { p_precision_m: null },
      { p_precision_m: -1 },
    ]) {
      const r = await fichar(guardiaX, args("ingreso", mala));
      expect(r.error).not.toBeNull();
    }
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(0);
  });
});

describe("fichaje: RLS e inmutabilidad (R3.6, R1.4)", () => {
  it("INSERT directo denegado a guardia, supervisor y admin", async () => {
    for (const [c, uid] of [
      [guardiaX, USUARIOS.guardia_x.id],
      [supervisorX, USUARIOS.guardia_x.id],
      [adminX, USUARIOS.guardia_x.id],
    ] as const) {
      const r = await c.from("fichaje").insert({
        id: randomUUID(),
        empresa_id: EMPRESA_X,
        guardia_id: uid,
        objetivo_id: OBJ,
        tipo: "ingreso",
        dispositivo_en: new Date().toISOString(),
        lat: 0,
        lng: 0,
        precision_m: 1,
        registrado_por: uid,
      });
      expect(r.error).not.toBeNull();
    }
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(0);
  });

  it("UPDATE y DELETE directos no afectan filas para ningun rol", async () => {
    const a = args("ingreso");
    await fichar(guardiaX, a);
    for (const c of [guardiaX, supervisorX, adminX]) {
      const u = await c
        .from("fichaje")
        .update({ tipo: "egreso" })
        .eq("id", a.p_id)
        .select();
      expect(u.data ?? []).toHaveLength(0);
      const d = await c.from("fichaje").delete().eq("id", a.p_id).select();
      expect(d.data ?? []).toHaveLength(0);
    }
    const fila = (await filasDe(USUARIOS.guardia_x.id))[0];
    expect(fila.tipo).toBe("ingreso");
  });

  it("el trigger bloquea UPDATE y DELETE incluso a service_role", async () => {
    const a = args("ingreso");
    await fichar(guardiaX, a);
    const u = await servicio
      .from("fichaje")
      .update({ lat: 1 })
      .eq("id", a.p_id);
    expect(u.error?.message).toContain("inmutable");
    const d = await servicio.from("fichaje").delete().eq("id", a.p_id);
    expect(d.error?.message).toContain("inmutable");
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("SELECT: propio y supervisor/admin de la empresa; nunca otra empresa ni otro guardia", async () => {
    await fichar(guardiaX, args("ingreso"));
    await servicio.from("fichaje").insert({
      id: randomUUID(),
      empresa_id: EMPRESA_X,
      guardia_id: USUARIOS.supervisor_x.id,
      objetivo_id: OBJ,
      tipo: "ingreso",
      dispositivo_en: new Date().toISOString(),
      lat: 0,
      lng: 0,
      precision_m: 1,
      registrado_por: USUARIOS.supervisor_x.id,
    });
    const g = await guardiaX.from("fichaje").select("guardia_id");
    expect(g.data!.map((f) => f.guardia_id)).toEqual([USUARIOS.guardia_x.id]);
    expect((await supervisorX.from("fichaje").select("id")).data).toHaveLength(
      2,
    );
    expect((await adminX.from("fichaje").select("id")).data).toHaveLength(2);
    expect(
      (await guardiaY.from("fichaje").select("id")).data ?? [],
    ).toHaveLength(0);
    expect(
      (await supervisorY.from("fichaje").select("id")).data ?? [],
    ).toHaveLength(0);
    expect(
      (await supervisorY.from("turno_abierto").select("*")).data ?? [],
    ).toHaveLength(0);
  });
});

describe("corregir_fichaje: correccion de supervisor via corrige_a (R3.6)", () => {
  async function conIngreso() {
    const a = args("ingreso");
    await fichar(guardiaX, a);
    return a.p_id;
  }

  it("supervisor agrega un egreso corrector; el original no cambia y el turno se cierra", async () => {
    const original = await conIngreso();
    const id = randomUUID();
    const r = await supervisorX.rpc("corregir_fichaje", {
      p_id: id,
      p_corrige_a: original,
      p_tipo: "egreso",
      p_dispositivo_en: new Date().toISOString(),
      p_motivo: "Correccion de prueba",
    });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({
      id,
      corrige_a: original,
      tipo: "egreso",
      guardia_id: USUARIOS.guardia_x.id,
      registrado_por: USUARIOS.supervisor_x.id,
    });
    const filas = await filasDe(USUARIOS.guardia_x.id);
    expect(filas).toHaveLength(2);
    expect(filas.find((f) => f.id === original)?.tipo).toBe("ingreso");
    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);
  });

  it("es idempotente por UUID", async () => {
    const original = await conIngreso();
    const p = {
      p_id: randomUUID(),
      p_corrige_a: original,
      p_tipo: "egreso",
      p_dispositivo_en: new Date().toISOString(),
      p_motivo: "Correccion de prueba",
    };
    await supervisorX.rpc("corregir_fichaje", p);
    expect((await supervisorX.rpc("corregir_fichaje", p)).error).toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(2);
  });

  it("guardia, supervisor de otra empresa y fichaje inexistente son rechazados", async () => {
    const original = await conIngreso();
    const p = (corrige: string) => ({
      p_id: randomUUID(),
      p_corrige_a: corrige,
      p_tipo: "egreso",
      p_dispositivo_en: new Date().toISOString(),
      p_motivo: "Correccion de prueba",
    });
    expect(
      (await guardiaX.rpc("corregir_fichaje", p(original))).error,
    ).not.toBeNull();
    expect(
      (await supervisorY.rpc("corregir_fichaje", p(original))).error,
    ).not.toBeNull();
    expect(
      (await supervisorX.rpc("corregir_fichaje", p(randomUUID()))).error,
    ).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });
});
