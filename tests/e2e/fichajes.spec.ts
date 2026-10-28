import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import {
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  USUARIOS,
} from "../integration/helpers";

// Requiere Supabase local sembrado y un build de produccion (E2E_PORT=3200).
// Panel de fichajes: lista de turnos, filtros, correccion con motivo y cadena de correcciones.

const OBJ = "bbbbbbbb-0000-0000-0000-0000000013e1";
const OBJ_OTRO = "bbbbbbbb-0000-0000-0000-0000000013e2";
const servicio = clienteServicio();

/** Instante UTC de «hace N dias a las HH:MM de Buenos Aires» (UTC-3 todo el anio). */
function hace(dias: number, horaAr: string) {
  const [h, m] = horaAr.split(":").map(Number);
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - dias);
  d.setUTCHours(h + 3, m, 0, 0);
  return d.toISOString();
}

async function fichaje(
  tipo: "ingreso" | "egreso",
  en: string,
  extra: Record<string, unknown> = {},
) {
  const { error } = await servicio.from("fichaje").insert({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    tipo,
    dispositivo_en: en,
    lat: -34.6037,
    lng: -58.3816,
    precision_m: 9,
    registrado_por: USUARIOS.guardia_x.id,
    ...extra,
  });
  expect(error).toBeNull();
}

function limpiar() {
  sqlAdmin(
    `delete from public.fichaje where objetivo_id in ('${OBJ}','${OBJ_OTRO}');`,
  );
}

test.beforeAll(async () => {
  limpiar();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", [OBJ, OBJ_OTRO]);
  await servicio.from("objetivo").delete().in("id", [OBJ, OBJ_OTRO]);
  const { error } = await servicio.from("objetivo").insert([
    {
      id: OBJ,
      empresa_id: EMPRESA_X,
      nombre: "Planta E2E Fichajes",
      lat: -34.6037,
      lng: -58.3816,
      radio_m: 100,
      activo: true,
    },
    {
      id: OBJ_OTRO,
      empresa_id: EMPRESA_X,
      nombre: "Deposito E2E Fichajes",
      lat: null,
      lng: null,
      radio_m: 100,
      activo: true,
    },
  ]);
  expect(error).toBeNull();
  await fichaje("ingreso", hace(2, "08:00"));
  await fichaje("egreso", hace(2, "16:30"));
  await fichaje("ingreso", hace(1, "22:00"), { fuera_de_zona: true });
  await fichaje("egreso", hace(0, "06:00"));
  await fichaje("ingreso", hace(0, "07:00"), { objetivo_id: OBJ_OTRO });
});

test.afterAll(async () => {
  limpiar();
  await servicio.from("objetivo").delete().in("id", [OBJ, OBJ_OTRO]);
});

async function ingresar(page: Page, email: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("el supervisor ve los turnos, filtra por objetivo y el turno abierto queda resaltado", async ({
  page,
}) => {
  await ingresar(page, "supervisor.x@test.local");
  await expect(page).toHaveURL(/\/panel$/);
  await page.getByRole("link", { name: "Fichajes" }).click();
  await expect(page).toHaveURL(/\/panel\/fichajes$/);
  await expect(page.getByRole("heading", { name: "Fichajes" })).toBeVisible();

  const filas = page.getByRole("row", { name: /Planta E2E Fichajes/ });
  await expect(filas).toHaveCount(2);
  await expect(page.getByText("8 h 30 min")).toBeVisible();
  await expect(page.getByText("Fuera de zona").first()).toBeVisible();
  // Distancia y precision, sin coordenadas.
  await expect(page.getByText(/a 0 m del objetivo/).first()).toBeVisible();
  await expect(page.getByText(/Precisión ±9 m/).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("-34.60");

  const abierto = page.getByRole("row", { name: /Deposito E2E Fichajes/ });
  await expect(abierto).toHaveAttribute("data-estado", "abierto");
  await expect(abierto.getByText("En turno")).toBeVisible();

  await page.waitForLoadState("networkidle");
  await page
    .getByRole("combobox", { name: "Objetivo" })
    .selectOption({ label: "Deposito E2E Fichajes" });
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/objetivo=/);
  await expect(
    page.getByRole("row", { name: /Planta E2E Fichajes/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("row", { name: /Deposito E2E Fichajes/ }),
  ).toHaveCount(1);
});

test("el filtro de fechas acota los turnos", async ({ page }) => {
  await ingresar(page, "supervisor.x@test.local");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto("/panel/fichajes");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("combobox", { name: "Objetivo" })
    .selectOption({ label: "Planta E2E Fichajes" });
  const hoy = new Date().toISOString().slice(0, 10);
  await page.locator("input[name=desde]").fill(hoy);
  await page.locator("input[name=hasta]").fill(hoy);
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(
    page.getByText(/no hay fichajes en este período/i),
  ).toBeVisible();
});

test("correccion con motivo obligatorio: se ve el valor corregido, el original y el historial", async ({
  page,
}) => {
  await ingresar(page, "admin.x@test.local");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto("/panel/fichajes");
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("combobox", { name: "Objetivo" })
    .selectOption({ label: "Planta E2E Fichajes" });
  await page.getByRole("button", { name: "Filtrar" }).click();

  const fila = page.getByRole("row", { name: /Planta E2E Fichajes/ }).last();
  await fila.getByRole("button", { name: /corregir ingreso/i }).click();
  const dialogo = page.getByRole("dialog", { name: /corregir ingreso/i });
  await expect(dialogo).toBeVisible();
  await dialogo.getByLabel(/^Hora/).fill("08:20");
  // Sin motivo no se guarda.
  await dialogo.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialogo.getByText(/contanos el motivo/i)).toBeVisible();
  await dialogo
    .getByLabel(/motivo de la corrección/i)
    .fill("El celular no tenía señal al llegar");
  await dialogo.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialogo).toBeHidden();

  const corregida = page
    .getByRole("row", { name: /Planta E2E Fichajes/ })
    .filter({ hasText: "Corregido" });
  await expect(corregida).toHaveCount(1);
  await expect(corregida.getByText(/08:20/)).toBeVisible();
  await expect(corregida.getByText(/Original:.*08:00/)).toBeVisible();
  await expect(corregida.getByText("8 h 10 min")).toBeVisible();

  await corregida.getByRole("button", { name: /ver historial/i }).click();
  const historial = corregida.getByRole("list", { name: /historial/i });
  await expect(historial.getByText(/El celular no tenía señal/)).toBeVisible();
  await expect(historial.getByText("Vigente")).toBeVisible();
  await expect(historial.getByText("Original", { exact: true })).toBeVisible();

  // La version vigente se puede volver a corregir; el original ya no.
  await corregida.getByRole("button", { name: /corregir ingreso/i }).click();
  await expect(
    page.getByRole("dialog", { name: /corregir ingreso/i }),
  ).toBeVisible();
  await expect(page.getByLabel(/^Hora/)).toHaveValue("08:20");
});

test("el guardia no accede al panel de fichajes", async ({ page }) => {
  await ingresar(page, "guardia.x@test.local");
  await expect(page).toHaveURL(/\/guardia$/);
  const r = await page.goto("/panel/fichajes");
  expect(r?.status()).toBe(403);
});
