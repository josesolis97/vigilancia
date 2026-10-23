import { expect, test, type Page } from "@playwright/test";

import {
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  sqlConsulta,
  USUARIOS,
} from "../integration/helpers";

// Dispositivo compartido: lo que A deja pendiente en IndexedDB no lo ve ni lo envia B, y
// sigue guardado hasta que A vuelve a iniciar sesion y sincroniza (R6.7).
//
// Requiere `next build` + `next start`: E2E_PORT=3200 npx playwright test cola-por-usuario

const OBJ = "bbbbbbbb-0000-0000-0000-0000000009c1";
const TIPO = "eeeeeeee-0000-0000-0000-0000000009c4";
const TEXTO = "Texto privado de A, pendiente de enviar";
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

test.use({
  geolocation: { latitude: 0, longitude: 0, accuracy: 10 },
  permissions: ["geolocation"],
});

test.beforeAll(async () => {
  limpiar();
  await servicio
    .from("objetivo")
    .insert({ id: OBJ, empresa_id: EMPRESA_X, nombre: "E2E Cola por usuario" });
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
  });
  await servicio.from("tipo_novedad").insert({
    id: TIPO,
    empresa_id: EMPRESA_X,
    nombre: "E2E Aviso",
    gravedad: "info",
    requiere_foto: false,
  });
});

test.afterAll(() => limpiar());

async function iniciarSesion(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/guardia$/);
}

async function cerrarSesion(page: Page) {
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Items crudos de la cola en IndexedDB (todos los usuarios): solo para verificar. */
async function itemsEnDisco(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ id: string; duenoId: string; tipo: string }[]>(
        (resolve, reject) => {
          const abrir = indexedDB.open("vigilancia-offline");
          abrir.onerror = () => reject(abrir.error);
          abrir.onsuccess = () => {
            const db = abrir.result;
            const todo = db.transaction("cola").objectStore("cola").getAll();
            todo.onsuccess = () => {
              resolve(todo.result);
              db.close();
            };
            todo.onerror = () => reject(todo.error);
          };
        },
      ),
  );
}

test("lo pendiente de A no lo ve ni lo envia B, y A lo recupera al volver", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const rpcNovedad: string[] = [];
  let bloquearEnvio = true;
  await page.route("**/rest/v1/rpc/registrar_novedad", (route) => {
    rpcNovedad.push(route.request().headers()["authorization"] ?? "");
    return bloquearEnvio ? route.abort("connectionfailed") : route.continue();
  });

  // A: ingreso online y una novedad que no logra enviarse (el envio falla por red).
  await iniciarSesion(page, USUARIOS.guardia_x.email);
  await page.getByLabel("Objetivo").selectOption(OBJ);
  await page.getByRole("button", { name: /fichar ingreso/i }).click();
  await expect(page.getByText("Ingreso registrado.")).toBeVisible();
  await page.goto("/guardia/novedades/nueva");
  await page.getByLabel(/tipo de novedad/i).selectOption(TIPO);
  await page.getByLabel(/qué pasó/i).fill(TEXTO);
  await page.getByRole("button", { name: /registrar novedad/i }).click();
  await expect(page.getByText("Novedad guardada")).toBeVisible();
  await page.goto("/guardia");
  await expect(page.getByRole("status").first()).toContainText(/pendiente/i);
  const deA = await itemsEnDisco(page);
  expect(deA.filter((i) => i.tipo === "novedad")).toHaveLength(1);
  await cerrarSesion(page);

  // B inicia sesion en el mismo dispositivo: no hay nada pendiente, ni errores, ni texto de A.
  rpcNovedad.length = 0;
  await iniciarSesion(page, USUARIOS.guardia_y.email);
  await page.waitForTimeout(3_000);
  await expect(page.getByLabel("Sincronización")).toHaveCount(0);
  await expect(page.getByText(/pendiente|error/i)).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(TEXTO);
  // B no envio nada de A con su sesion.
  expect(rpcNovedad).toHaveLength(0);
  // Pero lo de A sigue guardado en el dispositivo (no se descarta sin ack).
  const enDisco = await itemsEnDisco(page);
  expect(enDisco.filter((i) => i.tipo === "novedad")).toHaveLength(1);
  expect(enDisco[0].duenoId).toBe(USUARIOS.guardia_x.id);
  expect(
    sqlConsulta(
      `select count(*) from public.novedad where objetivo_id = '${OBJ}'`,
    ),
  ).toBe("0");
  await cerrarSesion(page);

  // A vuelve: ve su pendiente y, con red, se envia con SU sesion.
  bloquearEnvio = false;
  await iniciarSesion(page, USUARIOS.guardia_x.email);
  await expect
    .poll(
      () =>
        sqlConsulta(
          `select guardia_id::text || '|' || texto from public.novedad where objetivo_id = '${OBJ}'`,
        ),
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe(`${USUARIOS.guardia_x.id}|${TEXTO}`);
  await expect
    .poll(async () => (await itemsEnDisco(page)).length, { timeout: 30_000 })
    .toBe(0);
});
