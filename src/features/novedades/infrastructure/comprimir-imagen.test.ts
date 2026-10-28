import { describe, expect, it, vi } from "vitest";

import {
  comprimirImagen,
  ImagenInvalidaError,
  type MotorImagen,
} from "./comprimir-imagen";

function motorFalso(ancho: number, alto: number, salida: Blob | null) {
  const cerrar = vi.fn();
  const dibujar = vi.fn();
  const aBlob = vi.fn(async () => salida);
  const crearLienzo = vi.fn(() => ({ dibujar, aBlob }));
  const decodificar = vi.fn(async () => ({ ancho, alto, cerrar }));
  const motor: MotorImagen = { decodificar, crearLienzo };
  return { motor, cerrar, dibujar, aBlob, crearLienzo, decodificar };
}

const jpg = (bytes = 10) =>
  new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
const foto = (tipo = "image/jpeg") =>
  new Blob([new Uint8Array(5)], { type: tipo });

describe("comprimirImagen", () => {
  it("reduce una foto grande a 1600 px de lado mayor y re-codifica a JPEG 0.7", async () => {
    const f = motorFalso(4000, 3000, jpg());
    const out = await comprimirImagen(foto(), f.motor);
    expect(f.crearLienzo).toHaveBeenCalledWith(1600, 1200);
    expect(f.dibujar).toHaveBeenCalledWith(
      expect.objectContaining({ ancho: 4000 }),
      1600,
      1200,
    );
    expect(f.aBlob).toHaveBeenCalledWith("image/jpeg", 0.7);
    expect(out.type).toBe("image/jpeg");
  });

  it("no agranda una foto chica", async () => {
    const f = motorFalso(800, 600, jpg());
    await comprimirImagen(foto("image/png"), f.motor);
    expect(f.crearLienzo).toHaveBeenCalledWith(800, 600);
  });

  it("libera la imagen decodificada", async () => {
    const f = motorFalso(100, 100, jpg());
    await comprimirImagen(foto(), f.motor);
    expect(f.cerrar).toHaveBeenCalledTimes(1);
  });

  it("libera la imagen aunque falle la codificacion", async () => {
    const f = motorFalso(100, 100, null);
    await expect(comprimirImagen(foto(), f.motor)).rejects.toBeInstanceOf(
      ImagenInvalidaError,
    );
    expect(f.cerrar).toHaveBeenCalledTimes(1);
  });

  it.each(["application/pdf", "image/gif", "image/svg+xml", ""])(
    "rechaza %j antes de decodificar",
    async (tipo) => {
      const f = motorFalso(100, 100, jpg());
      await expect(comprimirImagen(foto(tipo), f.motor)).rejects.toBeInstanceOf(
        ImagenInvalidaError,
      );
      expect(f.decodificar).not.toHaveBeenCalled();
    },
  );

  it("rechaza si el resultado supera los 10 MB", async () => {
    const f = motorFalso(100, 100, jpg(10 * 1024 * 1024 + 1));
    await expect(comprimirImagen(foto(), f.motor)).rejects.toBeInstanceOf(
      ImagenInvalidaError,
    );
  });

  it("acepta un resultado de exactamente 10 MB", async () => {
    const f = motorFalso(100, 100, jpg(10 * 1024 * 1024));
    await expect(comprimirImagen(foto(), f.motor)).resolves.toBeInstanceOf(
      Blob,
    );
  });

  it("si no se puede decodificar, informa imagen invalida", async () => {
    const f = motorFalso(1, 1, jpg());
    f.decodificar.mockRejectedValueOnce(new Error("boom"));
    await expect(comprimirImagen(foto(), f.motor)).rejects.toBeInstanceOf(
      ImagenInvalidaError,
    );
  });
});
