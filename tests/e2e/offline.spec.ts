import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import {
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  sqlConsulta,
  USUARIOS,
} from "../integration/helpers";

// Slice 8 (8.9, R6.x, R4.7): el guardia ficha online, se queda sin senal y trabaja offline
// (escaneo del QR, novedad con foto); al volver la red todo se sincroniza en orden y el
// escaneo hecho DENTRO de la ventana, pero enviado despues del cierre, es valido (por la hora
// del dispositivo), marca la ronda como sincronizada tarde y NO levanta reloj_sospechoso.
//
// Requiere `next build` + `next start` (el service worker solo existe en el build) y Supabase
// local sembrado: E2E_PORT=3200 npx playwright test offline

const OBJ = "bbbbbbbb-0000-0000-0000-0000000009f1";
const PLAN = "cccccccc-0000-0000-0000-0000000009f2";
const PUNTO = "dddddddd-0000-0000-0000-0000000009f3";
const TIPO = "eeeeeeee-0000-0000-0000-0000000009f4";
const TOKEN = "TokOfflineE2E0123456789";
const servicio = clienteServicio();

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

function limpiar() {
  sqlAdmin(`
    delete from public.novedad_adjunto where novedad_id in (select id from public.novedad where objetivo_id = '${OBJ}');
    delete from public.novedad where objetivo_id = '${OBJ}';
    delete from public.escaneo where qr_token_leido = '${TOKEN}';
    delete from public.ronda_ejecucion where objetivo_id = '${OBJ}';
    delete from public.fichaje where objetivo_id = '${OBJ}';
    delete from public.plan_ronda_punto where objetivo_id = '${OBJ}';
    delete from public.plan_ronda where objetivo_id = '${OBJ}';
    delete from public.punto_control where objetivo_id = '${OBJ}';
    delete from public.asignacion_objetivo where objetivo_id = '${OBJ}';
    delete from public.tipo_novedad where id = '${TIPO}';
    delete from public.objetivo where id = '${OBJ}';
  `);
}

async function leerCache(page: Page, clave: string) {
  return page.evaluate(
    (k) =>
      new Promise((resolve, reject) => {
        const abrir = indexedDB.open("vigilancia-offline");
        abrir.onerror = () => reject(abrir.error);
        abrir.onsuccess = () => {
          const db = abrir.result;
          const get = db.transaction("cache").objectStore("cache").get(k);
          get.onsuccess = () => {
            resolve(get.result?.valor ?? null);
            db.close();
          };
          get.onerror = () => reject(get.error);
        };
      }),
    // El cache es por usuario: u:<id del usuario>:<clave>.
    `u:${USUARIOS.guardia_x.id}:${clave}`,
  ) as Promise<{
    turno: unknown;
    rondasPorObjetivo: Record<string, unknown>;
  } | null>;
}

test.use({
  geolocation: { latitude: 0, longitude: 0, accuracy: 10 },
  permissions: ["geolocation"],
});

test.beforeAll(async () => {
  limpiar();
  await servicio
    .from("objetivo")
    .insert({ id: OBJ, empresa_id: EMPRESA_X, nombre: "E2E Offline" });
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
  });
  await servicio.from("tipo_novedad").insert({
    id: TIPO,
    empresa_id: EMPRESA_X,
    nombre: "E2E Hallazgo",
    gravedad: "media",
    requiere_foto: true,
  });
  await servicio.from("punto_control").insert({
    id: PUNTO,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    nombre: "E2E Porton",
    lat: 0,
    lng: 0,
    radio_m: 30,
    orden_sugerido: 1,
    qr_token: TOKEN,
  });
  await servicio.from("plan_ronda").insert({
    id: PLAN,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    nombre: "E2E Plan",
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 10,
    tolerancia_min: 5,
  });
  await servicio.from("plan_ronda_punto").insert({
    plan_ronda_id: PLAN,
    punto_control_id: PUNTO,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
    orden: 1,
  });
  const inicio = new Date(Date.now() - 60_000).toISOString();
  const r = await servicio.rpc("insertar_ejecuciones", {
    p_plan_id: PLAN,
    p_inicios: [inicio],
  });
  expect(r.error).toBeNull();
  // Cualquier otro horario generado para este objetivo no interesa.
  sqlAdmin(
    `delete from public.ronda_ejecucion where plan_ronda_id = '${PLAN}' and programada_inicio <> '${inicio}';`,
  );
});

test.afterAll(() => limpiar());

test("ronda offline: escaneo del QR + novedad con foto, y sincronizacion tardia valida (R6, R4.7)", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);

  // 1. Login y primer uso CON conexion: se descarga el cache y se instala el service worker.
  await page.goto("/login");
  await page.getByLabel("Email").fill("guardia.x@test.local");
  await page.getByLabel("Contraseña", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/guardia$/);

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), {
      timeout: 15_000,
    })
    .toBe(true);

  // 2. Ingreso online en el objetivo de la prueba.
  await page.getByLabel("Objetivo").selectOption(OBJ);
  await page.getByRole("button", { name: /fichar ingreso/i }).click();
  await expect(page.getByText("Ingreso registrado.")).toBeVisible();
  // El refresco del servidor tras confirmarse el ingreso NO reinicia la pantalla (el estado
  // del container, p. ej. este mensaje, sobrevive).
  await page.waitForTimeout(3_000);
  await expect(page.getByText("Ingreso registrado.")).toBeVisible();

  // El cache del inicio refleja el turno abierto y las rondas del objetivo.
  await expect
    .poll(async () => (await leerCache(page, "inicio"))?.turno ?? null, {
      timeout: 20_000,
    })
    .not.toBeNull();
  // (.first(): la generacion on-demand puede sumar otra ejecucion del plan segun la hora.)
  await expect(page.getByText("E2E Plan").first()).toBeVisible();

  // 3. Sin senal: el service worker entrega el shell y la app sigue funcionando.
  await context.setOffline(true);
  await page.goto("/guardia");
  await expect(page.getByRole("status").first()).toContainText(/sin conexión/i);
  await expect(page.getByText(/en turno/i)).toBeVisible();
  await expect(page.getByText("E2E Plan").first()).toBeVisible();

  // La ventana de la ronda se cierra en ~45 s: el escaneo se hace DENTRO, el envio FUERA.
  sqlAdmin(
    `update public.ronda_ejecucion set ventana_fin = now() + interval '45 seconds' where plan_ronda_id = '${PLAN}' and programada_inicio < now();`,
  );

  // 4. Escaneo offline desde el enlace del QR (lo abre la camara nativa del telefono).
  await page.goto(`/q/${TOKEN}`);
  await expect(page.getByText("Escaneo guardado")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("E2E Porton")).toBeVisible();

  // 5. Novedad con foto, offline.
  await page.goto("/guardia/novedades/nueva");
  await page.getByLabel(/tipo de novedad/i).selectOption(TIPO);
  await page
    .getByLabel(/qué pasó/i)
    .fill("Cerradura forzada (registrada sin senal)");
  await page.getByLabel(/agregar fotos/i).setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(page.getByRole("img", { name: /foto 1/i })).toBeVisible();
  await page.getByRole("button", { name: /registrar novedad/i }).click();
  await expect(page.getByText("Novedad guardada")).toBeVisible();

  // 6. Lo pendiente se ve y persiste a un cierre/reapertura de la app: escaneo + novedad + foto.
  await page.goto("/guardia");
  await expect(page.getByRole("status").first()).toContainText(
    /3 pendientes de enviar/i,
  );
  expect(
    sqlConsulta(
      `select count(*) from public.escaneo where qr_token_leido = '${TOKEN}'`,
    ),
  ).toBe("0");

  // 7. Se cierra la ventana de la ronda (sigue sin senal) y vuelve la conexion.
  await expect
    .poll(
      () =>
        sqlConsulta(
          `select ventana_fin < now() from public.ronda_ejecucion where plan_ronda_id = '${PLAN}' and programada_inicio < now()`,
        ),
      { timeout: 90_000, intervals: [2_000] },
    )
    .toBe("t");
  await context.setOffline(false);

  // 8. La cola se vacia sola (evento online) y queda todo en el servidor.
  await expect(page.getByText(/pendientes de enviar/i)).toHaveCount(0, {
    timeout: 60_000,
  });

  const escaneo = sqlConsulta(
    `select valido::text || ',' || reloj_sospechoso::text || ',' || coalesce(motivos::text,'') from public.escaneo where qr_token_leido = '${TOKEN}'`,
  );
  expect(escaneo).toBe("true,false,{}");
  const ronda = sqlConsulta(
    `select estado::text || ',' || sincronizada_tarde::text from public.ronda_ejecucion where plan_ronda_id = '${PLAN}' and programada_inicio < now()`,
  );
  expect(ronda).toBe("completa,true");
  expect(
    sqlConsulta(
      `select count(*) from public.novedad n join public.novedad_adjunto a on a.novedad_id = n.id where n.objetivo_id = '${OBJ}'`,
    ),
  ).toBe("1");
  expect(
    sqlConsulta(
      `select count(*) from storage.objects where bucket_id = 'novedades' and name like '%/' || (select id::text from public.novedad where objetivo_id = '${OBJ}') || '/%'`,
    ),
  ).toBe("1");
  // Los ids fueron generados en el cliente (UUID v4).
  expect(
    sqlConsulta(
      `select id::text from public.novedad where objetivo_id = '${OBJ}'`,
    ),
  ).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/);
  void randomUUID;
});
