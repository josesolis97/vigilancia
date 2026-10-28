import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { clienteServicio } from "../integration/helpers";

// Requiere Supabase local sembrado y un build de produccion (E2E_PORT=3200).
// Flujo completo de la gestion de usuarios: el admin crea un guardia, el guardia ingresa con la
// clave temporal, es obligado a cambiarla y llega a /guardia. Despues el admin lo desactiva.

const creados: string[] = [];

test.afterEach(async () => {
  const servicio = clienteServicio();
  while (creados.length) {
    const email = creados.pop()!;
    const { data } = await servicio.auth.admin.listUsers({ perPage: 1000 });
    const u = data.users.find((x) => x.email === email);
    if (u) {
      await servicio.from("perfil").delete().eq("id", u.id);
      await servicio.auth.admin.deleteUser(u.id);
    }
  }
});

async function ingresar(page: Page, email: string, clave: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(clave);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

async function adminCreaGuardia(page: Page, email: string): Promise<string> {
  await ingresar(page, "admin.x@test.local", "password123");
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto("/panel/usuarios");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Email").fill(email);
  await dialogo.getByLabel("Nombre y apellido").fill("Guardia E2E Usuarios");
  await dialogo.getByRole("button", { name: "Crear usuario" }).click();
  const clave = page.getByTestId("clave-temporal");
  await expect(clave).toBeVisible();
  const texto = (await clave.textContent())!.trim();
  expect(texto).toHaveLength(16);
  await page.getByRole("button", { name: /listo, ya la copié/i }).click();
  await expect(page.getByTestId("clave-temporal")).toHaveCount(0);
  // La clave no queda visible en la lista (se muestra una sola vez).
  await expect(page.getByText(texto)).toHaveCount(0);
  return texto;
}

test("el admin crea un guardia; ingresa con la clave temporal, la cambia y llega a /guardia", async ({
  browser,
}) => {
  const email = `e2e.${randomUUID()}@test.local`;
  creados.push(email);

  const admin = await (await browser.newContext()).newPage();
  const temporal = await adminCreaGuardia(admin, email);
  await expect(
    admin.getByRole("row", { name: new RegExp(email) }),
  ).toContainText(/clave temporal/i);

  const guardia = await (await browser.newContext()).newPage();
  await ingresar(guardia, email, temporal);
  await expect(guardia).toHaveURL(/\/cambiar-clave$/);
  await expect(guardia.getByText(/clave temporal/i).first()).toBeVisible();

  // Mientras no la cambie, no puede entrar a la app.
  await guardia.goto("/guardia");
  await expect(guardia).toHaveURL(/\/cambiar-clave$/);

  await guardia.waitForLoadState("networkidle");
  await guardia.getByLabel("Contraseña actual").fill(temporal);
  await guardia
    .getByLabel("Contraseña nueva", { exact: true })
    .fill("Nueva-Clave-9753");
  await guardia.getByLabel("Repetir contraseña nueva").fill("Nueva-Clave-9753");
  await guardia.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(guardia).toHaveURL(/\/guardia$/);

  // Ya no es forzado: puede volver a navegar y reingresar con la clave nueva.
  await guardia.goto("/guardia");
  await expect(guardia).toHaveURL(/\/guardia$/);
  const otra = await (await browser.newContext()).newPage();
  await ingresar(otra, email, "Nueva-Clave-9753");
  await expect(otra).toHaveURL(/\/guardia$/);

  // La clave temporal ya no sirve.
  const vieja = await (await browser.newContext()).newPage();
  await ingresar(vieja, email, temporal);
  await expect(vieja.locator("p[role=alert]")).toHaveText(
    "Credenciales invalidas.",
  );
});

test("clave actual incorrecta: muestra el error y conserva lo tipeado", async ({
  browser,
}) => {
  const email = `e2e.${randomUUID()}@test.local`;
  creados.push(email);
  const admin = await (await browser.newContext()).newPage();
  const temporal = await adminCreaGuardia(admin, email);

  const guardia = await (await browser.newContext()).newPage();
  await ingresar(guardia, email, temporal);
  await expect(guardia).toHaveURL(/\/cambiar-clave$/);
  await guardia.waitForLoadState("networkidle");
  await guardia.getByLabel("Contraseña actual").fill("incorrecta-Total1");
  await guardia
    .getByLabel("Contraseña nueva", { exact: true })
    .fill("Nueva-Clave-9753");
  await guardia.getByLabel("Repetir contraseña nueva").fill("Nueva-Clave-9753");
  await guardia.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(
    guardia.getByText("La contraseña actual no es correcta."),
  ).toBeVisible();
  await expect(
    guardia.getByLabel("Contraseña nueva", { exact: true }),
  ).toHaveValue("Nueva-Clave-9753");
  await expect(guardia).toHaveURL(/\/cambiar-clave$/);
});

test("el admin desactiva al guardia: ya no puede ingresar; al reactivarlo, si", async ({
  browser,
}) => {
  const email = `e2e.${randomUUID()}@test.local`;
  creados.push(email);
  const admin = await (await browser.newContext()).newPage();
  const temporal = await adminCreaGuardia(admin, email);

  const fila = admin.getByRole("row", { name: new RegExp(email) });
  await fila.getByRole("button", { name: "Desactivar" }).click();
  await admin.getByRole("button", { name: "Desactivar" }).last().click();
  await expect(fila).toContainText("Inactivo");

  const guardia = await (await browser.newContext()).newPage();
  await ingresar(guardia, email, temporal);
  await expect(guardia.locator("p[role=alert]")).toHaveText(
    "Credenciales invalidas.",
  );

  await fila.getByRole("button", { name: "Reactivar" }).click();
  await admin.getByRole("button", { name: "Reactivar" }).last().click();
  await expect(fila).toContainText("Activo");
  const de_nuevo = await (await browser.newContext()).newPage();
  await ingresar(de_nuevo, email, temporal);
  await expect(de_nuevo).toHaveURL(/\/cambiar-clave$/);
});

test("el supervisor no ve Usuarios y /panel/usuarios le es denegado", async ({
  page,
}) => {
  await ingresar(page, "supervisor.x@test.local", "password123");
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole("link", { name: "Usuarios" })).toHaveCount(0);
  const r = await page.goto("/panel/usuarios");
  expect(r?.status()).toBe(403);
});
