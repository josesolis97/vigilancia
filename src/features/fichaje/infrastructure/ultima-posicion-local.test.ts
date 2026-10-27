import { beforeEach, describe, expect, it } from "vitest";

import { ultimaPosicionLocal } from "./ultima-posicion-local";

const P = {
  lat: -34.6,
  lng: -58.4,
  precisionM: 9,
  en: "2026-10-27T12:00:00.000Z",
};

beforeEach(() => localStorage.clear());

describe("ultimaPosicionLocal", () => {
  it("sin nada guardado devuelve null", () => {
    expect(ultimaPosicionLocal.leer()).toBeNull();
  });

  it("guarda y lee la ultima posicion", () => {
    ultimaPosicionLocal.guardar(P);
    expect(ultimaPosicionLocal.leer()).toEqual(P);
  });

  it("ignora datos corruptos o incompletos", () => {
    localStorage.setItem("vigilancia:ultima-posicion", "{no es json");
    expect(ultimaPosicionLocal.leer()).toBeNull();
    localStorage.setItem(
      "vigilancia:ultima-posicion",
      JSON.stringify({ lat: 1, lng: 2, en: "ayer" }),
    );
    expect(ultimaPosicionLocal.leer()).toBeNull();
  });
});
