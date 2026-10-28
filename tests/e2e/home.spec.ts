import { expect, test } from "@playwright/test";

test("la home muestra el titulo de la aplicacion", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Vigilancia" }),
  ).toBeVisible();
});
