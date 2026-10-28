import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
} from "./helpers";

// Slice 5d: marca configurable por empresa. Tabla empresa_marca + bucket "marca".
// Todos los miembros leen su marca; solo el admin de la empresa escribe.

const servicio = clienteServicio();

// PNG 1x1 valido.
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

const RUTAS = [
  `${EMPRESA_X}/logo.png`,
  `${EMPRESA_X}/otro.png`,
  `${EMPRESA_Y}/logo.png`,
  "suelto.png",
];

async function limpiar() {
  await servicio
    .from("empresa_marca")
    .delete()
    .in("empresa_id", [EMPRESA_X, EMPRESA_Y]);
  await servicio.storage.from("marca").remove(RUTAS);
}

beforeAll(limpiar);
afterAll(limpiar);

describe("empresa_marca: lectura", () => {
  beforeEach(async () => {
    await limpiar();
    const { error } = await servicio.from("empresa_marca").insert([
      {
        empresa_id: EMPRESA_X,
        nombre_visible: "Marca X",
        color_primario: "#0066cc",
      },
      {
        empresa_id: EMPRESA_Y,
        nombre_visible: "Marca Y",
        color_primario: "#b91c1c",
      },
    ]);
    expect(error).toBeNull();
  });

  it.each(["guardia_x", "supervisor_x", "admin_x"] as const)(
    "%s lee la marca de SU empresa",
    async (clave) => {
      const cliente = await clientePorUsuario(clave);
      const { data, error } = await cliente.from("empresa_marca").select("*");
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0].nombre_visible).toBe("Marca X");
    },
  );

  it("nadie ve la marca de otra empresa (ni por id)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { data } = await admin
      .from("empresa_marca")
      .select("*")
      .eq("empresa_id", EMPRESA_Y);
    expect(data).toEqual([]);
  });

  it("sin sesion no se lee nada", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data } = await anon.from("empresa_marca").select("*");
    expect(data ?? []).toEqual([]);
  });
});

describe("empresa_marca: escritura", () => {
  beforeEach(limpiar);

  it("admin crea la marca de su empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin.from("empresa_marca").insert({
      empresa_id: EMPRESA_X,
      nombre_visible: "Cas Seguridad",
      color_primario: "#1e3a5f",
      color_acento: "#d97706",
    });
    expect(error).toBeNull();
  });

  it("admin actualiza (upsert) la marca de su empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    await admin.from("empresa_marca").insert({ empresa_id: EMPRESA_X });
    const { data, error } = await admin
      .from("empresa_marca")
      .update({ color_primario: "#0066cc" })
      .eq("empresa_id", EMPRESA_X)
      .select();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it.each(["guardia_x", "supervisor_x"] as const)(
    "%s NO puede crear la marca (42501)",
    async (clave) => {
      const cliente = await clientePorUsuario(clave);
      const { error } = await cliente
        .from("empresa_marca")
        .insert({ empresa_id: EMPRESA_X, nombre_visible: "Intruso" });
      expect(error?.code).toBe("42501");
    },
  );

  it.each(["guardia_x", "supervisor_x"] as const)(
    "%s NO puede modificar la marca existente",
    async (clave) => {
      await servicio
        .from("empresa_marca")
        .insert({ empresa_id: EMPRESA_X, nombre_visible: "Original" });
      const cliente = await clientePorUsuario(clave);
      await cliente
        .from("empresa_marca")
        .update({ nombre_visible: "Hackeada" })
        .eq("empresa_id", EMPRESA_X);
      const { data } = await servicio
        .from("empresa_marca")
        .select("nombre_visible")
        .eq("empresa_id", EMPRESA_X)
        .single();
      expect(data?.nombre_visible).toBe("Original");
    },
  );

  it("admin NO puede crear la marca de OTRA empresa (42501)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_Y, nombre_visible: "Invasor" });
    expect(error?.code).toBe("42501");
  });

  it("admin NO puede modificar la marca de otra empresa", async () => {
    await servicio
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_Y, nombre_visible: "Marca Y" });
    const admin = await clientePorUsuario("admin_x");
    await admin
      .from("empresa_marca")
      .update({ nombre_visible: "Tomada" })
      .eq("empresa_id", EMPRESA_Y);
    const { data } = await servicio
      .from("empresa_marca")
      .select("nombre_visible")
      .eq("empresa_id", EMPRESA_Y)
      .single();
    expect(data?.nombre_visible).toBe("Marca Y");
  });

  it("admin NO puede mover su marca a otra empresa (WITH CHECK del UPDATE)", async () => {
    const admin = await clientePorUsuario("admin_x");
    await admin.from("empresa_marca").insert({ empresa_id: EMPRESA_X });
    const { error } = await admin
      .from("empresa_marca")
      .update({ empresa_id: EMPRESA_Y })
      .eq("empresa_id", EMPRESA_X);
    expect(error).not.toBeNull();
  });

  it("nadie puede borrar la marca (no hay politica DELETE)", async () => {
    await servicio.from("empresa_marca").insert({ empresa_id: EMPRESA_X });
    const admin = await clientePorUsuario("admin_x");
    await admin.from("empresa_marca").delete().eq("empresa_id", EMPRESA_X);
    const { data } = await servicio
      .from("empresa_marca")
      .select("empresa_id")
      .eq("empresa_id", EMPRESA_X);
    expect(data).toHaveLength(1);
  });
});

describe("empresa_marca: restricciones de datos", () => {
  beforeEach(limpiar);

  it.each([
    ["red"],
    ["#fff"],
    ["#12345"],
    ["#GGGGGG"],
    ["#000000;}body{display:none"],
    ["url(javascript:alert(1))"],
  ])("rechaza color_primario invalido %s (23514)", async (color) => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, color_primario: color });
    expect(error?.code).toBe("23514");
  });

  it("rechaza color_acento invalido (23514)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, color_acento: "naranja" });
    expect(error?.code).toBe("23514");
  });

  it("acepta #RRGGBB en mayuscula y minuscula", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin.from("empresa_marca").insert({
      empresa_id: EMPRESA_X,
      color_primario: "#1E3a5F",
      color_acento: "#D97706",
    });
    expect(error).toBeNull();
  });

  it("logo_path debe estar bajo el prefijo de la propia empresa (23514)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const ajeno = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, logo_path: `${EMPRESA_Y}/logo.png` });
    expect(ajeno.error?.code).toBe("23514");
    const traversal = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, logo_path: `${EMPRESA_X}/../x.png` });
    expect(traversal.error?.code).toBe("23514");
  });

  it("logo_path propio es aceptado", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, logo_path: `${EMPRESA_X}/logo.png` });
    expect(error).toBeNull();
  });

  it("nombre_visible vacio o demasiado largo es rechazado (23514)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const vacio = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, nombre_visible: "   " });
    expect(vacio.error?.code).toBe("23514");
    const largo = await admin
      .from("empresa_marca")
      .insert({ empresa_id: EMPRESA_X, nombre_visible: "x".repeat(81) });
    expect(largo.error?.code).toBe("23514");
  });
});

describe("Storage: bucket marca", () => {
  beforeEach(limpiar);

  const subir = (
    cliente: Awaited<ReturnType<typeof clientePorUsuario>>,
    ruta: string,
    opciones: { contentType: string; cuerpo?: Uint8Array } = {
      contentType: "image/png",
    },
  ) =>
    cliente.storage.from("marca").upload(ruta, opciones.cuerpo ?? PNG, {
      contentType: opciones.contentType,
    });

  it("admin sube el logo bajo el prefijo de su empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await subir(admin, `${EMPRESA_X}/logo.png`);
    expect(error).toBeNull();
  });

  it("admin NO puede subir al prefijo de otra empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await subir(admin, `${EMPRESA_Y}/logo.png`);
    expect(error).not.toBeNull();
  });

  it("admin NO puede subir fuera de una carpeta de empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await subir(admin, "suelto.png");
    expect(error).not.toBeNull();
  });

  it.each(["guardia_x", "supervisor_x"] as const)(
    "%s NO puede subir logos ni a su propia empresa",
    async (clave) => {
      const cliente = await clientePorUsuario(clave);
      const { error } = await subir(cliente, `${EMPRESA_X}/logo.png`);
      expect(error).not.toBeNull();
    },
  );

  it("rechaza tipos que no son imagen raster (html/svg)", async () => {
    const admin = await clientePorUsuario("admin_x");
    const html = await subir(admin, `${EMPRESA_X}/otro.png`, {
      contentType: "text/html",
      cuerpo: new TextEncoder().encode("<script>alert(1)</script>"),
    });
    expect(html.error).not.toBeNull();
    const svg = await subir(admin, `${EMPRESA_X}/otro.png`, {
      contentType: "image/svg+xml",
      cuerpo: new TextEncoder().encode(
        "<svg xmlns='http://www.w3.org/2000/svg'/>",
      ),
    });
    expect(svg.error).not.toBeNull();
  });

  it("rechaza archivos de mas de 512 KB", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await subir(admin, `${EMPRESA_X}/otro.png`, {
      contentType: "image/png",
      cuerpo: new Uint8Array(600 * 1024),
    });
    expect(error).not.toBeNull();
  });

  it("la lectura publica por URL funciona sin sesion (logo no sensible)", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const r = await fetch(
      `${API_URL}/storage/v1/object/public/marca/${EMPRESA_X}/logo.png`,
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("image/png");
  });

  it("miembros listan su carpeta; otra empresa no ve nada", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const guardia = await clientePorUsuario("guardia_x");
    const propio = await guardia.storage.from("marca").list(EMPRESA_X);
    expect(propio.data?.map((o) => o.name)).toContain("logo.png");
    const ajeno = await (
      await clientePorUsuario("guardia_y")
    ).storage
      .from("marca")
      .list(EMPRESA_X);
    expect(ajeno.data ?? []).toEqual([]);
  });

  it("guardia NO puede borrar el logo; admin de otra empresa tampoco", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    await (
      await clientePorUsuario("guardia_x")
    ).storage
      .from("marca")
      .remove([`${EMPRESA_X}/logo.png`]);
    await (
      await clientePorUsuario("admin_y")
    ).storage
      .from("marca")
      .remove([`${EMPRESA_X}/logo.png`]);
    const { data } = await servicio.storage.from("marca").list(EMPRESA_X);
    expect(data?.map((o) => o.name)).toContain("logo.png");
  });

  it("admin puede reemplazar (upsert) y borrar su logo", async () => {
    const admin = await clientePorUsuario("admin_x");
    await subir(admin, `${EMPRESA_X}/logo.png`);
    const reemplazo = await admin.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, {
        contentType: "image/png",
        upsert: true,
      });
    expect(reemplazo.error).toBeNull();
    await admin.storage.from("marca").remove([`${EMPRESA_X}/logo.png`]);
    const { data } = await servicio.storage.from("marca").list(EMPRESA_X);
    expect(data?.map((o) => o.name) ?? []).not.toContain("logo.png");
  });

  it("guardia NO puede reemplazar el logo con update directo (politica UPDATE)", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia.storage
      .from("marca")
      .update(`${EMPRESA_X}/logo.png`, new Uint8Array([1, 2, 3]), {
        contentType: "image/png",
      });
    expect(error).not.toBeNull();
    const descargado = await servicio.storage
      .from("marca")
      .download(`${EMPRESA_X}/logo.png`);
    expect(descargado.data?.size).toBe(PNG.length);
  });

  it("admin NO puede pisar el logo de OTRA empresa con update directo", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_Y}/logo.png`, PNG, { contentType: "image/png" });
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin.storage
      .from("marca")
      .update(`${EMPRESA_Y}/logo.png`, new Uint8Array([1, 2, 3]), {
        contentType: "image/png",
      });
    expect(error).not.toBeNull();
    const descargado = await servicio.storage
      .from("marca")
      .download(`${EMPRESA_Y}/logo.png`);
    expect(descargado.data?.size).toBe(PNG.length);
  });

  it("admin NO puede mover su logo al prefijo de otra empresa (WITH CHECK del UPDATE)", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin.storage
      .from("marca")
      .move(`${EMPRESA_X}/logo.png`, `${EMPRESA_Y}/logo.png`);
    expect(error).not.toBeNull();
    const { data } = await servicio.storage.from("marca").list(EMPRESA_Y);
    expect(data?.map((o) => o.name) ?? []).not.toContain("logo.png");
  });

  it("guardia NO puede mover el logo (politica UPDATE)", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia.storage
      .from("marca")
      .move(`${EMPRESA_X}/logo.png`, `${EMPRESA_X}/otro.png`);
    expect(error).not.toBeNull();
    const { data } = await servicio.storage.from("marca").list(EMPRESA_X);
    expect(data?.map((o) => o.name)).toContain("logo.png");
  });

  it("guardia NO puede reemplazar (upsert) el logo existente", async () => {
    await servicio.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, { contentType: "image/png" });
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia.storage
      .from("marca")
      .upload(`${EMPRESA_X}/logo.png`, PNG, {
        contentType: "image/png",
        upsert: true,
      });
    expect(error).not.toBeNull();
  });
});
