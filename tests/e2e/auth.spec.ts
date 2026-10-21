import { expect, test, type Page } from "@playwright/test";

// Requiere Supabase local sembrado (`npm run db:reset`) y .env.local con las claves.

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("sin sesion /guardia y /panel redirigen a login (R1.1)", async ({
  page,
}) => {
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/guardia");
  await expect(page).toHaveURL(/\/login$/);
});

test("guardia entra a /guardia y es denegado en /panel (R1.5)", async ({
  page,
}) => {
  await login(page, "guardia.x@test.local");
  await expect(page).toHaveURL(/\/guardia$/);
  const respuesta = await page.goto("/panel");
  expect(respuesta?.status()).toBe(403);
});

test("supervisor entra a /panel", async ({ page }) => {
  await login(page, "supervisor.x@test.local");
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible();
});

test("credenciales invalidas muestran error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("guardia.x@test.local");
  await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText(
    "Credenciales invalidas.",
  );
});
