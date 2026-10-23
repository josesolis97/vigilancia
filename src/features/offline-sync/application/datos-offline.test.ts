// @vitest-environment node
import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import { abrirAlmacen } from "../infrastructure/almacen-idb";
import {
  guardarInicio,
  guardarSesion,
  type InicioOffline,
  type SesionOffline,
} from "./cache-offline";
import { cargarDatosOffline } from "./datos-offline";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const b64url = (t: string) => Buffer.from(t, "utf8").toString("base64url");
const cookieDe = (sub: string) => {
  const jwt = `${b64url("{}")}.${b64url(JSON.stringify({ sub }))}.f`;
  const sesion = JSON.stringify({ access_token: jwt, user: { id: sub } });
  return `sb-127-auth-token=base64-${b64url(sesion)}`;
};

const inicioDe = (objetivo: string): InicioOffline => ({
  generadoEn: "2026-01-10T10:00:00.000Z",
  objetivos: [{ id: "o1", nombre: objetivo }],
  turno: null,
  precisionMaxM: 50,
  rondasPorObjetivo: {},
  tiposNovedad: [],
  puntos: [],
});
const sesionDe = (userId: string, nombre: string): SesionOffline => ({
  nombre,
  empresaNombre: "Acme",
  empresaId: "e1",
  userId,
  logoUrl: null,
});

let n = 0;
async function sembrar() {
  const nombre = `datos-offline-${++n}`;
  for (const [id, objetivo, quien] of [
    [A, "Planta de A", "Ana"],
    [B, "Planta de B", "Beto"],
  ] as const) {
    const a = await abrirAlmacen({ nombre, usuarioId: id });
    await guardarInicio(a, inicioDe(objetivo));
    await guardarSesion(a, sesionDe(id, quien));
    a.cerrar();
  }
  return nombre;
}

describe("cargarDatosOffline: el shell offline muestra solo lo del usuario con sesion", () => {
  it("con la sesion de B lee el cache de B y nunca el de A", async () => {
    const nombre = await sembrar();
    const r = await cargarDatosOffline(cookieDe(B), { nombre });
    expect(r.usuarioId).toBe(B);
    expect(r.sesion?.nombre).toBe("Beto");
    expect(r.inicio?.objetivos[0].nombre).toBe("Planta de B");
    expect(JSON.stringify(r)).not.toContain("Planta de A");
    expect(JSON.stringify(r)).not.toContain("Ana");
  });

  it("con la sesion de A lee el cache de A", async () => {
    const nombre = await sembrar();
    const r = await cargarDatosOffline(cookieDe(A), { nombre });
    expect(r.inicio?.objetivos[0].nombre).toBe("Planta de A");
  });

  it("un usuario sin cache propio no ve el de otro (aunque sea el ultimo que uso el dispositivo)", async () => {
    const nombre = await sembrar();
    const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const r = await cargarDatosOffline(cookieDe(C), { nombre });
    expect(r).toEqual({ usuarioId: C, inicio: null, sesion: null });
  });

  it("sin sesion en las cookies no se lee nada de nadie", async () => {
    const nombre = await sembrar();
    const r = await cargarDatosOffline("otra=1", { nombre });
    expect(r).toEqual({ usuarioId: null, inicio: null, sesion: null });
  });
});
