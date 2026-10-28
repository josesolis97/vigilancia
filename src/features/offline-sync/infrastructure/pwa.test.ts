// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { registrarServiceWorker, solicitarPersistencia } from "./pwa";

describe("solicitarPersistencia (R6.7: iOS/Android pueden desalojar el storage)", () => {
  it("pide persist() cuando todavia no esta concedida", async () => {
    const persist = vi.fn(async () => true);
    const r = await solicitarPersistencia({
      persisted: async () => false,
      persist,
    });
    expect(persist).toHaveBeenCalledTimes(1);
    expect(r).toBe("concedida");
  });
  it("si ya esta concedida no vuelve a pedirla", async () => {
    const persist = vi.fn(async () => true);
    const r = await solicitarPersistencia({
      persisted: async () => true,
      persist,
    });
    expect(persist).not.toHaveBeenCalled();
    expect(r).toBe("concedida");
  });
  it("si el navegador la niega lo informa sin lanzar", async () => {
    const r = await solicitarPersistencia({
      persisted: async () => false,
      persist: async () => false,
    });
    expect(r).toBe("denegada");
  });
  it("sin API de storage devuelve no_soportada", async () => {
    expect(await solicitarPersistencia(undefined)).toBe("no_soportada");
  });
  it("si la API lanza, no rompe la app", async () => {
    const r = await solicitarPersistencia({
      persisted: async () => {
        throw new Error("x");
      },
      persist: async () => true,
    });
    expect(r).toBe("denegada");
  });
});

describe("registrarServiceWorker", () => {
  it("registra /sw.js con scope /", async () => {
    const register = vi.fn(async () => ({}));
    expect(await registrarServiceWorker({ register })).toBe(true);
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
  });
  it("sin soporte devuelve false", async () => {
    expect(await registrarServiceWorker(undefined)).toBe(false);
  });
  it("si el registro falla devuelve false y no lanza", async () => {
    const register = vi.fn(async () => {
      throw new Error("no https");
    });
    expect(await registrarServiceWorker({ register })).toBe(false);
  });
});
