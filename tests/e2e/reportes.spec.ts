import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { textoDelPdf } from "../unit/pdf-texto";
import {
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  USUARIOS,
} from "../integration/helpers";

// Reporte PDF (R8.x): descarga desde el panel, validacion del rango, autorizacion por rol y por
// empresa, y rango sin actividad. Requiere `next build` + `next start`:
//   E2E_PORT=3200 npx playwright test reportes

const OBJ = "bbbbbbbb-0000-0000-0000-0000000010e1";
const TIPO = "eeeeeeee-0000-0000-0000-0000000010e1";
const servicio = clienteServicio();
const TEXTO_NOVEDAD = "Puerta de servicio sin cerrar (E2E reporte)";

function limpiar() {
  sqlAdmin(`
    delete from public.novedad where objetivo_id = '${OBJ}';
    delete from public.fichaje where objetivo_id = '${OBJ}';
    delete from public.asignacion_objetivo where objetivo_id = '${OBJ}';
    delete from public.tipo_novedad where id = '${TIPO}';
    delete from public.objetivo where id = '${OBJ}';
  `);
}

test.beforeAll(async () => {
  limpiar();
  const hace = (min: number) =>
    new Date(Date.now() - min * 60_000).toISOString();
  await servicio
    .from("objetivo")
    .insert({ id: OBJ, empresa_id: EMPRESA_X, nombre: "E2E Reporte Norte" });
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
  });
  await servicio.from("tipo_novedad").insert({
    id: TIPO,
    empresa_id: EMPRESA_X,
    nombre: "E2E Aviso",
    gravedad: "media",
    requiere_foto: false,
  });
  const fichaje = (tipo: "ingreso" | "egreso", minutos: number) => ({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    tipo,
    dispositivo_en: hace(minutos),
    servidor_en: hace(minutos),
    lat: 0,
    lng: 0,
    precision_m: 5,
    registrado_por: USUARIOS.guardia_x.id,
  });
  // Turno cerrado (no deja al guardia en turno para los otros specs).
  const f = await servicio
    .from("fichaje")
    .insert([fichaje("ingreso", 180), fichaje("egreso", 60)]);
  expect(f.error).toBeNull();
  const n = await servicio.from("novedad").insert({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    guardia_id: USUARIOS.guardia_x.id,
    tipo_novedad_id: TIPO,
    gravedad: "media",
    texto: TEXTO_NOVEDAD,
    punto_control_id: null,
    ronda_ejecucion_id: null,
    corrige_a: null,
    adjuntos_declarados: 0,
    dispositivo_en: hace(120),
    servidor_en: hace(120),
    lat: null,
    lng: null,
    precision_m: null,
    registrado_por: USUARIOS.guardia_x.id,
  });
  expect(n.error).toBeNull();
});

test.afterAll(() => limpiar());

async function iniciarSesion(page: Page, email: string, destino: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(destino);
}

// Con Cache Components la ruta anterior queda oculta en el DOM (Activity): los selectores por
// rol solo ven lo visible, getByLabel veria tambien el filtro de objetivo del panel.

/** Espera al formulario ya hidratado (si se llena antes, React pisa los valores). */
async function esperarFormulario(page: Page) {
  await expect(
    page.getByRole("button", { name: "Descargar PDF" }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
}

const urlReporte = (objetivo: string, desde: string, hasta: string) =>
  `/api/reportes/${objetivo}?desde=${desde}&hasta=${hasta}`;

test("el supervisor genera y descarga el PDF desde el panel", async ({
  page,
}, info) => {
  await iniciarSesion(page, "supervisor.x@test.local", /\/panel/);
  await page.getByRole("link", { name: "Reportes" }).click();
  await expect(page).toHaveURL(/\/panel\/reportes/);
  await expect(
    page.getByRole("heading", { name: "Reportes", level: 1 }),
  ).toBeVisible();
  await esperarFormulario(page);

  await page.getByRole("combobox", { name: "Objetivo" }).selectOption(OBJ);
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar PDF" }).click(),
  ]);
  expect(descarga.suggestedFilename()).toMatch(
    /^reporte-e2e-reporte-norte-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  const ruta = info.outputPath("reporte.pdf");
  await descarga.saveAs(ruta);
  const bytes = new Uint8Array(await readFile(ruta));
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");

  const texto = await textoDelPdf(bytes);
  expect(texto).toContain("E2E Reporte Norte");
  expect(texto).toContain("Reporte de actividad");
  expect(texto).toContain(TEXTO_NOVEDAD);
  expect(texto).toContain("2 h"); // turno de 2 h (ingreso hace 3 h, egreso hace 1 h)
  expect(texto).not.toContain("Sin actividad en el período");
});

test("rango de mas de 31 dias: error en pantalla y no se pide el PDF", async ({
  page,
}) => {
  const pedidos: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/reportes/")) pedidos.push(r.url());
  });
  await iniciarSesion(page, "supervisor.x@test.local", /\/panel/);
  await page.goto("/panel/reportes");
  await esperarFormulario(page);
  await page.getByLabel("Desde").fill("2026-01-01");
  await page.getByLabel("Hasta").fill("2026-03-01");
  await page.getByRole("button", { name: "Descargar PDF" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "31 días" }),
  ).toBeVisible();
  expect(pedidos).toEqual([]);
});

test("un rango sin actividad igual produce un PDF valido con 'sin actividad'", async ({
  page,
}, info) => {
  await iniciarSesion(page, "supervisor.x@test.local", /\/panel/);
  await page.goto("/panel/reportes");
  await esperarFormulario(page);
  await page.getByRole("combobox", { name: "Objetivo" }).selectOption(OBJ);
  await page.getByLabel("Desde").fill("2020-01-01");
  await page.getByLabel("Hasta").fill("2020-01-07");
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar PDF" }).click(),
  ]);
  const ruta = info.outputPath("sin-actividad.pdf");
  await descarga.saveAs(ruta);
  const texto = await textoDelPdf(new Uint8Array(await readFile(ruta)));
  expect(texto).toContain("Sin actividad en el período");
  expect(texto).toContain("Sin actividad: no hay fichajes en el período.");
  expect(texto).toContain("E2E Reporte Norte");
});

test("un guardia no puede pedir el reporte (403), aunque conozca la URL", async ({
  page,
}) => {
  await iniciarSesion(page, "guardia.x@test.local", /\/guardia/);
  const r = await page.request.get(urlReporte(OBJ, "2026-10-01", "2026-10-07"));
  expect(r.status()).toBe(403);
  expect(r.headers()["content-type"]).not.toContain("pdf");
});

test("el supervisor de otra empresa recibe 404 para un objetivo ajeno", async ({
  page,
}) => {
  await iniciarSesion(page, "supervisor.y@test.local", /\/panel/);
  const r = await page.request.get(urlReporte(OBJ, "2026-10-01", "2026-10-07"));
  expect(r.status()).toBe(404);
  expect(r.headers()["content-type"]).not.toContain("pdf");
});

test("sin sesion: 401", async ({ request }) => {
  const r = await request.get(urlReporte(OBJ, "2026-10-01", "2026-10-07"));
  expect(r.status()).toBe(401);
});

test("rango invalido pedido directo a la API: 400 con el motivo", async ({
  page,
}) => {
  await iniciarSesion(page, "supervisor.x@test.local", /\/panel/);
  const larga = await page.request.get(
    urlReporte(OBJ, "2026-01-01", "2026-03-01"),
  );
  expect(larga.status()).toBe(400);
  expect((await larga.json()).error).toBe("rango_excede_maximo");
  const invertida = await page.request.get(
    urlReporte(OBJ, "2026-10-07", "2026-10-01"),
  );
  expect(invertida.status()).toBe(400);
  expect((await invertida.json()).error).toBe("desde_posterior_a_hasta");
});
