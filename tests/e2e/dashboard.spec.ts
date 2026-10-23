import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import {
  clienteServicio,
  clientePorUsuario,
  EMPRESA_X,
  sqlAdmin,
  USUARIOS,
} from "../integration/helpers";

// Dashboard del supervisor (R7.2): una novedad critica registrada por un guardia aparece en el
// panel abierto SIN recargar la pagina, por Realtime y, si el socket no anda, por el sondeo de
// respaldo de 30 s. Requiere `next build` + `next start`: E2E_PORT=3200 npx playwright test dashboard

const OBJ = "bbbbbbbb-0000-0000-0000-0000000009d1";
const TIPO = "eeeeeeee-0000-0000-0000-0000000009d2";
const servicio = clienteServicio();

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
  await servicio
    .from("objetivo")
    .insert({ id: OBJ, empresa_id: EMPRESA_X, nombre: "E2E Panel Norte" });
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
  });
  await servicio.from("tipo_novedad").insert({
    id: TIPO,
    empresa_id: EMPRESA_X,
    nombre: "E2E Intrusión",
    gravedad: "critica",
    requiere_foto: false,
  });
  // El guardia necesita un turno abierto para registrar la novedad por la RPC real.
  await servicio.from("fichaje").insert({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    tipo: "ingreso",
    dispositivo_en: new Date().toISOString(),
    lat: 0,
    lng: 0,
    precision_m: 5,
    registrado_por: USUARIOS.guardia_x.id,
  });
});

test.afterAll(() => limpiar());

async function iniciarSesionSupervisor(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("supervisor.x@test.local");
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/panel/);
}

async function registrarCritica(texto: string) {
  const guardia = await clientePorUsuario("guardia_x");
  const r = await guardia.rpc("registrar_novedad", {
    p_id: randomUUID(),
    p_objetivo_id: OBJ,
    p_tipo_novedad_id: TIPO,
    p_texto: texto,
    p_adjuntos_declarados: 0,
    p_dispositivo_en: new Date().toISOString(),
  });
  expect(r.error).toBeNull();
}

test("una novedad critica aparece en el panel sin recargar (Realtime)", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await iniciarSesionSupervisor(page);
  await page.goto(`/panel?objetivo=${OBJ}`);
  const novedades = page.getByRole("region", { name: /novedades recientes/i });
  await expect(page.getByText("Sin novedades registradas")).toBeVisible();
  await expect(page.getByText("En vivo")).toBeVisible({ timeout: 20_000 });
  // Tras SUBSCRIBED el servidor tarda un instante en empezar a entregar cambios.
  await page.waitForTimeout(2_000);

  let cargas = 0;
  page.on("load", () => (cargas += 1));

  await registrarCritica("Intrusión en el portón sur (E2E en vivo)");

  const fila = novedades.getByRole("listitem").filter({
    hasText: "Intrusión en el portón sur (E2E en vivo)",
  });
  await expect(fila).toBeVisible({ timeout: 25_000 });
  await expect(fila).toHaveAttribute("data-critica", "true");
  await expect(fila.getByText("Atención inmediata")).toBeVisible();
  // Aparecio sin ninguna recarga de pagina y el indicador de criticas lo cuenta.
  expect(cargas).toBe(0);
  await expect(
    page
      .getByRole("list", { name: "Indicadores" })
      .getByRole("listitem")
      .filter({ hasText: "Novedades críticas" }),
  ).toContainText("1");
});

test("con Realtime caido el sondeo de respaldo la muestra en <= 30 s", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // El socket de Realtime nunca conecta: solo queda el sondeo.
  await page.routeWebSocket(/realtime/, (ws) => ws.close());
  await iniciarSesionSupervisor(page);
  await page.goto(`/panel?objetivo=${OBJ}`);
  await expect(page.getByText(/se actualiza cada 30 s/i)).toBeVisible();

  let cargas = 0;
  page.on("load", () => (cargas += 1));
  const inicio = Date.now();
  await registrarCritica("Alarma de perímetro (E2E sondeo)");

  await expect(page.getByText("Alarma de perímetro (E2E sondeo)")).toBeVisible({
    timeout: 40_000,
  });
  expect(Date.now() - inicio).toBeLessThanOrEqual(36_000);
  expect(cargas).toBe(0);
});

test("el filtro por objetivo deja solo los datos de ese objetivo", async ({
  page,
}) => {
  await iniciarSesionSupervisor(page);
  await page.goto("/panel");
  await page.getByLabel("Objetivo").selectOption(OBJ);
  await expect(page).toHaveURL(new RegExp(`objetivo=${OBJ}`));
  await expect(
    page.getByRole("region", { name: /guardias en turno/i }),
  ).toContainText("Guardia");
  // Solo el objetivo de la prueba aparece como objetivo de los guardias en turno.
  await expect(
    page
      .getByRole("region", { name: /guardias en turno/i })
      .getByRole("listitem"),
  ).toHaveCount(1);
});
