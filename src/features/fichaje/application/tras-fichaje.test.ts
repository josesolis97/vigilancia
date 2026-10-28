import { describe, expect, it, vi } from "vitest";

import { generarRondasTrasIngreso } from "./tras-fichaje";

describe("generarRondasTrasIngreso", () => {
  it("tras un ingreso genera las rondas del objetivo", async () => {
    const generar = vi.fn(async () => undefined);
    await generarRondasTrasIngreso("ingreso", "obj-1", generar);
    expect(generar).toHaveBeenCalledWith("obj-1");
  });

  it("un egreso no genera nada", async () => {
    const generar = vi.fn(async () => undefined);
    await generarRondasTrasIngreso("egreso", "obj-1", generar);
    expect(generar).not.toHaveBeenCalled();
  });

  it("un fallo de generacion nunca rompe el fichaje: se informa y se sigue", async () => {
    const informar = vi.fn();
    const generar = async () => {
      throw new Error("sin service key");
    };
    await expect(
      generarRondasTrasIngreso("ingreso", "obj-1", generar, informar),
    ).resolves.toBeUndefined();
    expect(informar).toHaveBeenCalledOnce();
  });
});
