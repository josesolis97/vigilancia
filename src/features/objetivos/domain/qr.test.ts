import { describe, expect, it } from "vitest";

import { generarQrSvg, urlDeQr } from "./qr";

const TOKEN = "AbC_def-1234567890XYZw";

describe("urlDeQr (R2.4)", () => {
  it("codifica https://{host}/q/{token} y solo el token", () => {
    expect(urlDeQr("https://app.example.com", TOKEN)).toBe(
      `https://app.example.com/q/${TOKEN}`,
    );
  });

  it("normaliza barra final del host", () => {
    expect(urlDeQr("https://app.example.com/", TOKEN)).toBe(
      `https://app.example.com/q/${TOKEN}`,
    );
  });

  it("rechaza tokens con caracteres fuera de base64url", () => {
    expect(() => urlDeQr("https://a.com", "../admin?x=1")).toThrow();
    expect(() => urlDeQr("https://a.com", "")).toThrow();
  });

  it("rechaza hosts que no son http(s)", () => {
    expect(() => urlDeQr("javascript:alert(1)", TOKEN)).toThrow();
  });
});

describe("generarQrSvg", () => {
  it("devuelve un SVG imprimible", async () => {
    const svg = await generarQrSvg("https://app.example.com", TOKEN);
    expect(svg).toContain("<svg");
    expect(svg).not.toContain(TOKEN); // el SVG es dibujo, no texto
  });
});
