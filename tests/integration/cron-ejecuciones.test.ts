import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  sqlAdmin,
  sqlConsulta,
} from "./helpers";

// Slice 5 (5.6): pg_cron + pg_net disparan la generacion de rondas; URL y secreto vienen de Vault.

const SECRETOS = "('cron_ejecuciones_url', 'cron_secret')";

afterAll(() => {
  sqlAdmin(`delete from vault.secrets where name in ${SECRETOS};`);
});

describe("job de pg_cron", () => {
  it("existe un unico job cada 15 min que llama al disparador", () => {
    const filas = sqlConsulta(
      "select schedule || '|' || command from cron.job where jobname = 'generar-ejecuciones'",
    );
    expect(filas.split("\n").filter(Boolean)).toEqual([
      "*/15 * * * *|select public.disparar_generacion_ejecuciones()",
    ]);
  });

  it("reprogramar con el mismo nombre no duplica el job (idempotente)", () => {
    sqlAdmin(
      "select cron.schedule('generar-ejecuciones', '*/15 * * * *', 'select public.disparar_generacion_ejecuciones()');",
    );
    const n = sqlConsulta(
      "select count(*) from cron.job where jobname = 'generar-ejecuciones'",
    );
    expect(n).toBe("1");
  });
});

describe("disparar_generacion_ejecuciones()", () => {
  it("sin secretos en Vault no hace nada (devuelve null)", () => {
    sqlAdmin(`delete from vault.secrets where name in ${SECRETOS};`);
    expect(sqlConsulta("select public.disparar_generacion_ejecuciones()")).toBe(
      "",
    );
  });

  it("con URL y secreto en Vault encola una peticion http (id de pg_net)", () => {
    sqlAdmin(`
      delete from vault.secrets where name in ${SECRETOS};
      select vault.create_secret('http://127.0.0.1:9/api/cron/ejecuciones', 'cron_ejecuciones_url');
      select vault.create_secret('secreto-de-prueba', 'cron_secret');
    `);
    const id = sqlConsulta("select public.disparar_generacion_ejecuciones()");
    expect(Number(id)).toBeGreaterThan(0);
  });

  it("la peticion encolada es un POST a la URL de Vault con Authorization Bearer del secreto", () => {
    // Transaccion que se revierte: se inspecciona la cola antes de que el worker la consuma.
    const salida = sqlConsulta(`
      begin;
      delete from vault.secrets where name in ${SECRETOS};
      select vault.create_secret('http://127.0.0.1:9/api/cron/ejecuciones', 'cron_ejecuciones_url') is not null;
      select vault.create_secret('secreto-de-prueba', 'cron_secret') is not null;
      select public.disparar_generacion_ejecuciones() is not null;
      select method || '|' || url || '|' || (headers->>'Authorization') || '|' || (headers->>'Content-Type')
        from net.http_request_queue order by id desc limit 1;
      rollback;
    `);
    expect(salida.split("\n").at(-1)).toBe(
      "POST|http://127.0.0.1:9/api/cron/ejecuciones|Bearer secreto-de-prueba|application/json",
    );
  });

  it("solo el sistema puede ejecutarla: ni authenticated ni anon", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const anon = createClient(API_URL, API_ANON_KEY);
    for (const cliente of [guardia, anon, clienteServicio()]) {
      const r = await cliente.rpc("disparar_generacion_ejecuciones");
      expect(r.error).not.toBeNull();
    }
  });
});
