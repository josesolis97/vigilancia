import { describe, expect, it } from "vitest";

import { CLAVES, clientePorUsuario, USUARIOS } from "./helpers";

describe("seed + Custom Access Token Hook (R1.2)", () => {
  it.each(CLAVES)("el JWT de %s trae empresa_id y rol", async (clave) => {
    const cliente = await clientePorUsuario(clave);
    const { data, error } = await cliente.auth.getClaims();
    expect(error).toBeNull();
    expect(data?.claims.empresa_id).toBe(USUARIOS[clave].empresaId);
    expect(data?.claims.rol).toBe(USUARIOS[clave].rol);
  });
});
