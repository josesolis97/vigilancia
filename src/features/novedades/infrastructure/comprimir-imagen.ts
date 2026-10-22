import {
  CALIDAD_JPEG,
  esImagenAceptada,
  escalarA,
  MAX_BYTES,
} from "../domain/foto";

export class ImagenInvalidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ImagenInvalidaError";
  }
}

export type Decodificada = { ancho: number; alto: number; cerrar?: () => void };
export type Lienzo = {
  dibujar(origen: Decodificada, ancho: number, alto: number): void;
  aBlob(tipo: string, calidad: number): Promise<Blob | null>;
};
export type MotorImagen = {
  decodificar(archivo: Blob): Promise<Decodificada>;
  crearLienzo(ancho: number, alto: number): Lienzo;
};

/**
 * Reduce la foto a <= 1600 px y la re-codifica como JPEG (0.7). Re-codificar tambien
 * descarta el EXIF (incluida la ubicacion embebida de la camara).
 */
export async function comprimirImagen(
  archivo: Blob,
  motor: MotorImagen = motorNavegador(),
): Promise<Blob> {
  if (!esImagenAceptada(archivo.type)) {
    throw new ImagenInvalidaError("Solo se aceptan fotos JPG, PNG o WebP.");
  }
  let imagen: Decodificada;
  try {
    imagen = await motor.decodificar(archivo);
  } catch {
    throw new ImagenInvalidaError("No se pudo leer la foto.");
  }
  try {
    const { ancho, alto } = escalarA(imagen.ancho, imagen.alto);
    const lienzo = motor.crearLienzo(ancho, alto);
    lienzo.dibujar(imagen, ancho, alto);
    const salida = await lienzo.aBlob("image/jpeg", CALIDAD_JPEG);
    if (!salida) throw new ImagenInvalidaError("No se pudo procesar la foto.");
    if (salida.size > MAX_BYTES) {
      throw new ImagenInvalidaError("La foto sigue pesando más de 10 MB.");
    }
    return salida;
  } finally {
    imagen.cerrar?.();
  }
}

/** Motor real: createImageBitmap (aplica la orientacion EXIF) + <canvas>. */
export function motorNavegador(): MotorImagen {
  return {
    async decodificar(archivo) {
      const bmp = await createImageBitmap(archivo);
      return Object.assign(
        { ancho: bmp.width, alto: bmp.height, cerrar: () => bmp.close() },
        { bmp },
      );
    },
    crearLienzo(ancho, alto) {
      const canvas = document.createElement("canvas");
      canvas.width = ancho;
      canvas.height = alto;
      const ctx = canvas.getContext("2d");
      return {
        dibujar(origen, w, h) {
          const bmp = (origen as unknown as { bmp: ImageBitmap }).bmp;
          ctx?.drawImage(bmp, 0, 0, w, h);
        },
        aBlob: (tipo, calidad) =>
          new Promise((resolver) => canvas.toBlob(resolver, tipo, calidad)),
      };
    },
  };
}
