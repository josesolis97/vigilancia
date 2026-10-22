import { describe, expect, it } from "vitest";

import { extraerToken } from "./token-qr";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";

describe("extraerToken", () => {
  it.each([
    ["URL completa del QR impreso", `https://app.example.com/q/${TOKEN}`],
    ["URL con barra final", `https://app.example.com/q/${TOKEN}/`],
    ["URL con query", `https://app.example.com/q/${TOKEN}?utm=x`],
    ["URL en localhost con puerto", `http://localhost:3200/q/${TOKEN}`],
    ["token pelado", TOKEN],
    ["con espacios alrededor", `  ${TOKEN}\n`],
  ])("%s -> token", (_n, texto) => {
    expect(extraerToken(texto)).toBe(TOKEN);
  });

  it("acepta guion y guion bajo del alfabeto base64url", () => {
    expect(extraerToken("a-b_c-d_e-f_g-h_i-j_k")).toBe("a-b_c-d_e-f_g-h_i-j_k");
  });

  it.each([
    ["vacio", ""],
    ["solo espacios", "   "],
    ["texto libre", "hola mundo esto no es un QR de punto"],
    ["URL de otra ruta", `https://app.example.com/panel/${TOKEN}`],
    ["URL sin token", "https://app.example.com/q/"],
    ["token demasiado corto", "abc123"],
    ["caracteres invalidos", "AbCdEfGhIjKlMnOpQr$%&/"],
    ["token demasiado largo", "a".repeat(129)],
    ["esquema ftp con ruta valida", `ftp://app.example.com/q/${TOKEN}`],
    ["token corto dentro de la URL", "https://app.example.com/q/abc"],
    ["ruta que no empieza en /q/", `https://app.example.com/x/q/${TOKEN}`],
    ["esquema no http", `javascript:alert(1)//q/${TOKEN}`],
  ])("%s -> null", (_n, texto) => {
    expect(extraerToken(texto)).toBeNull();
  });
});
