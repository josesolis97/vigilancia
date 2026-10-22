import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EscanerQr, type FabricaEscaner } from "./escaner-qr";

function fabricaFalsa(opciones: { falla?: Error } = {}) {
  const estado = {
    start: vi.fn(async () => {
      if (opciones.falla) throw opciones.falla;
    }),
    stop: vi.fn(),
    destroy: vi.fn(),
    decodificar: (() => {}) as (t: string) => void,
  };
  const fabrica: FabricaEscaner = (_video, onDecode) => {
    estado.decodificar = onDecode;
    return {
      start: estado.start,
      stop: estado.stop,
      destroy: estado.destroy,
    };
  };
  return { fabrica, estado };
}

describe("EscanerQr", () => {
  it("arranca la camara y entrega el texto leido una sola vez", async () => {
    const { fabrica, estado } = fabricaFalsa();
    const onLeido = vi.fn();
    render(<EscanerQr fabrica={fabrica} onLeido={onLeido} onError={vi.fn()} />);
    await waitFor(() => expect(estado.start).toHaveBeenCalledOnce());
    estado.decodificar("https://x/q/abc");
    estado.decodificar("https://x/q/abc");
    expect(onLeido).toHaveBeenCalledTimes(1);
    expect(onLeido).toHaveBeenCalledWith("https://x/q/abc");
  });

  it("al leer detiene la camara", async () => {
    const { fabrica, estado } = fabricaFalsa();
    render(<EscanerQr fabrica={fabrica} onLeido={vi.fn()} onError={vi.fn()} />);
    await waitFor(() => expect(estado.start).toHaveBeenCalled());
    estado.decodificar("algo");
    expect(estado.stop).toHaveBeenCalled();
  });

  it("al desmontar destruye el escaner (libera la camara)", async () => {
    const { fabrica, estado } = fabricaFalsa();
    const { unmount } = render(
      <EscanerQr fabrica={fabrica} onLeido={vi.fn()} onError={vi.fn()} />,
    );
    await waitFor(() => expect(estado.start).toHaveBeenCalled());
    unmount();
    expect(estado.destroy).toHaveBeenCalled();
  });

  it.each([
    ["NotAllowedError", /permiso de la cámara/i, "permiso_denegado"],
    ["NotFoundError", /no se encontró una cámara/i, "sin_camara"],
    ["Otro", /no se pudo iniciar la cámara/i, "error"],
  ])("error %s muestra un mensaje claro", async (nombre, texto, codigo) => {
    const err = Object.assign(new Error("x"), { name: nombre });
    const { fabrica } = fabricaFalsa({ falla: err });
    const onError = vi.fn();
    render(<EscanerQr fabrica={fabrica} onLeido={vi.fn()} onError={onError} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(texto);
    expect(onError).toHaveBeenCalledWith(codigo);
  });

  it("el video es inline y silenciado (requisito de iOS)", () => {
    const { fabrica } = fabricaFalsa();
    const { container } = render(
      <EscanerQr fabrica={fabrica} onLeido={vi.fn()} onError={vi.fn()} />,
    );
    const video = container.querySelector("video")!;
    expect(video).toHaveAttribute("playsinline");
    expect(video.muted).toBe(true);
  });
});
