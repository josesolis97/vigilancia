import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { detectarFormatoLogo, obtenerLogoPdf } from "./logo";

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 2]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

describe("detectarFormatoLogo (react-pdf solo dibuja PNG y JPEG)", () => {
  it("reconoce PNG y JPEG por su firma", () => {
    expect(detectarFormatoLogo(PNG)).toBe("png");
    expect(detectarFormatoLogo(JPG)).toBe("jpg");
  });

  it("WebP, vacio y basura: no soportados", () => {
    expect(detectarFormatoLogo(WEBP)).toBeNull();
    expect(detectarFormatoLogo(new Uint8Array())).toBeNull();
    expect(
      detectarFormatoLogo(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])),
    ).toBeNull();
  });

  it("firma incompleta de PNG o JPEG: no", () => {
    expect(detectarFormatoLogo(PNG.slice(0, 7))).toBeNull();
    expect(detectarFormatoLogo(JPG.slice(0, 2))).toBeNull();
    expect(detectarFormatoLogo(Uint8Array.from([0xff, 0xd8, 0x00]))).toBeNull();
    // PNG con un byte cambiado en la firma
    const roto = PNG.slice();
    roto[7] = 0x0b;
    expect(detectarFormatoLogo(roto)).toBeNull();
  });
});

function clienteFalso(opciones: {
  logoPath?: unknown;
  archivo?: Uint8Array | null;
  errorDescarga?: boolean;
  lanza?: boolean;
}) {
  const descargar = vi.fn(async (ruta: string) => {
    void ruta;
    if (opciones.lanza) throw new Error("red caida");
    if (opciones.errorDescarga || !opciones.archivo) {
      return { data: null, error: { message: "no existe" } };
    }
    return {
      data: new Blob([opciones.archivo as BlobPart]),
      error: null,
    };
  });
  const bucket = vi.fn(() => ({ download: descargar }));
  const cliente = {
    from: vi.fn(() => ({
      select: () => ({
        maybeSingle: async () => ({
          data:
            opciones.logoPath === undefined
              ? null
              : { logo_path: opciones.logoPath },
          error: null,
        }),
      }),
    })),
    storage: { from: bucket },
  } as unknown as SupabaseClient;
  return { cliente, descargar, bucket };
}

describe("obtenerLogoPdf", () => {
  it("devuelve el logo PNG del bucket de marca con la sesion del usuario", async () => {
    const { cliente, descargar, bucket } = clienteFalso({
      logoPath: "emp-1/logo.png",
      archivo: PNG,
    });
    const logo = await obtenerLogoPdf(cliente);
    expect(logo).toEqual({ data: PNG, formato: "png" });
    expect(bucket).toHaveBeenCalledWith("marca");
    expect(descargar).toHaveBeenCalledWith("emp-1/logo.png");
  });

  it("JPEG", async () => {
    const { cliente } = clienteFalso({ logoPath: "e/l.jpg", archivo: JPG });
    expect((await obtenerLogoPdf(cliente))?.formato).toBe("jpg");
  });

  it("sin marca o sin logo_path: null y no descarga nada", async () => {
    for (const logoPath of [undefined, null, ""]) {
      const { cliente, descargar } = clienteFalso({ logoPath, archivo: PNG });
      expect(await obtenerLogoPdf(cliente)).toBeNull();
      expect(descargar).not.toHaveBeenCalled();
    }
  });

  it("WebP: se omite (el reporte sigue, con el nombre de la empresa)", async () => {
    const { cliente } = clienteFalso({ logoPath: "e/l.webp", archivo: WEBP });
    expect(await obtenerLogoPdf(cliente)).toBeNull();
  });

  it("error de descarga o excepcion: null, nunca rompe el reporte", async () => {
    expect(
      await obtenerLogoPdf(
        clienteFalso({ logoPath: "e/l.png", errorDescarga: true }).cliente,
      ),
    ).toBeNull();
    expect(
      await obtenerLogoPdf(
        clienteFalso({ logoPath: "e/l.png", lanza: true }).cliente,
      ),
    ).toBeNull();
  });
});
