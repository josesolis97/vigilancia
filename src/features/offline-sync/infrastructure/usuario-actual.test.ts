import { describe, expect, it } from "vitest";

import { nombreCookieSesion, usuarioDeCookies } from "./usuario-actual";

describe("nombreCookieSesion: nombre de la cookie que usa supabase-js", () => {
  it("sb-<primer label del host>-auth-token", () => {
    expect(nombreCookieSesion("http://127.0.0.1:54321")).toBe(
      "sb-127-auth-token",
    );
    expect(nombreCookieSesion("https://abcdef.supabase.co")).toBe(
      "sb-abcdef-auth-token",
    );
  });
  it("una URL invalida o vacia no da nombre (sin filtro)", () => {
    expect(nombreCookieSesion("")).toBeNull();
    expect(nombreCookieSesion("no es url")).toBeNull();
  });
});

const USUARIO = "0a1b2c3d-1111-4222-8333-444455556666";

function b64url(texto: string) {
  return Buffer.from(texto, "utf8").toString("base64url");
}
const jwt = (sub: string) =>
  `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify({ sub }))}.firma`;
const sesion = (sub: string, extra: object = {}) =>
  JSON.stringify({
    access_token: jwt(sub),
    refresh_token: "r",
    user: { id: sub },
    ...extra,
  });
const cookieBase64 = (sub: string) => `base64-${b64url(sesion(sub))}`;

describe("usuarioDeCookies: usuario de la sesion de Supabase (sin red)", () => {
  it("lee el sub del access_token de la cookie sb-*-auth-token (formato base64-)", () => {
    const c = `otra=1; sb-127-auth-token=${cookieBase64(USUARIO)}; x=y`;
    expect(usuarioDeCookies(c)).toBe(USUARIO);
  });

  it("acepta la cookie en JSON plano", () => {
    const c = `sb-proj-auth-token=${encodeURIComponent(sesion(USUARIO))}`;
    expect(usuarioDeCookies(c)).toBe(USUARIO);
  });

  it("reune las cookies en trozos (.0, .1, ...) en orden numerico", () => {
    const valor = cookieBase64(USUARIO);
    const corte = Math.floor(valor.length / 3);
    const trozos = [
      valor.slice(0, corte),
      valor.slice(corte, corte * 2),
      valor.slice(corte * 2),
    ];
    // desordenadas a proposito, y con mas de 10 no se ordena por texto
    const c = [
      `sb-127-auth-token.2=${trozos[2]}`,
      `sb-127-auth-token.0=${trozos[0]}`,
      `sb-127-auth-token.1=${trozos[1]}`,
    ].join("; ");
    expect(usuarioDeCookies(c)).toBe(USUARIO);
  });

  it("ordena los trozos como numeros (.10 va despues de .2)", () => {
    const trozos = cookieBase64(USUARIO).match(/.{1,3}/g) ?? [];
    expect(trozos.length).toBeGreaterThan(11);
    const c = trozos
      .map((t, i) => `sb-127-auth-token.${i}=${t}`)
      .reverse()
      .join("; ");
    expect(usuarioDeCookies(c)).toBe(USUARIO);
  });

  it("con varios proyectos en el mismo host (localhost) usa solo la cookie del proyecto indicado", () => {
    const OTRO = "99999999-9999-4999-8999-999999999999";
    const c = `sb-otro-auth-token=${cookieBase64(OTRO)}; sb-127-auth-token=${cookieBase64(USUARIO)}`;
    expect(usuarioDeCookies(c, "sb-127-auth-token")).toBe(USUARIO);
    expect(usuarioDeCookies(c, "sb-otro-auth-token")).toBe(OTRO);
    expect(usuarioDeCookies(c, "sb-ninguno-auth-token")).toBeNull();
  });

  it("los trozos de otro proyecto no se mezclan con los del proyecto indicado", () => {
    const valor = cookieBase64(USUARIO);
    const mitad = Math.floor(valor.length / 2);
    const c = [
      `sb-otro-auth-token.0=basura`,
      `sb-127-auth-token.0=${valor.slice(0, mitad)}`,
      `sb-127-auth-token.1=${valor.slice(mitad)}`,
    ].join("; ");
    expect(usuarioDeCookies(c, "sb-127-auth-token")).toBe(USUARIO);
  });

  it("sin indicar proyecto, dos cookies de proyectos distintos no se mezclan (gana la primera)", () => {
    const OTRO = "99999999-9999-4999-8999-999999999999";
    const c = `sb-otro-auth-token=${cookieBase64(OTRO)}; sb-127-auth-token=${cookieBase64(USUARIO)}`;
    expect(usuarioDeCookies(c)).toBe(OTRO);
  });

  it("el sub del access_token manda sobre user.id", () => {
    const OTRO = "99999999-9999-4999-8999-999999999999";
    const s = JSON.stringify({
      access_token: jwt(USUARIO),
      user: { id: OTRO },
    });
    expect(usuarioDeCookies(`sb-1-auth-token=${encodeURIComponent(s)}`)).toBe(
      USUARIO,
    );
  });

  it("decodifica base64url real (caracteres - y _ en el payload del token)", () => {
    const payload = JSON.stringify({ sub: USUARIO, nombre: "ÿÿÿ??>>~~" });
    const parte = b64url(payload);
    expect(/[-_]/.test(parte)).toBe(true);
    const token = `${b64url("{}")}.${parte}.f`;
    const s = JSON.stringify({ access_token: token });
    expect(usuarioDeCookies(`sb-1-auth-token=base64-${b64url(s)}`)).toBe(
      USUARIO,
    );
  });

  it("sin cookie de sesion devuelve null", () => {
    expect(usuarioDeCookies("")).toBeNull();
    expect(usuarioDeCookies("a=1; b=2")).toBeNull();
  });

  it("ignora la cookie del code-verifier (no es la sesion)", () => {
    expect(
      usuarioDeCookies(
        `sb-127-auth-token-code-verifier=${cookieBase64(USUARIO)}`,
      ),
    ).toBeNull();
  });

  it("una cookie corrupta devuelve null (no lanza)", () => {
    expect(usuarioDeCookies("sb-127-auth-token=base64-@@@")).toBeNull();
    expect(usuarioDeCookies("sb-127-auth-token=no-es-json")).toBeNull();
    expect(
      usuarioDeCookies(`sb-127-auth-token=${encodeURIComponent("{}")}`),
    ).toBeNull();
  });

  it("un access_token sin sub valido cae a user.id y si tampoco hay, null", () => {
    const sinSub = JSON.stringify({
      access_token: `${b64url("{}")}.${b64url("{}")}.f`,
      user: { id: USUARIO },
    });
    expect(
      usuarioDeCookies(`sb-1-auth-token=${encodeURIComponent(sinSub)}`),
    ).toBe(USUARIO);
    const nada = JSON.stringify({ access_token: "basura" });
    expect(
      usuarioDeCookies(`sb-1-auth-token=${encodeURIComponent(nada)}`),
    ).toBeNull();
  });

  it("un sub vacio no es un usuario", () => {
    expect(
      usuarioDeCookies(`sb-1-auth-token=${encodeURIComponent(sesion(""))}`),
    ).toBeNull();
  });
});
