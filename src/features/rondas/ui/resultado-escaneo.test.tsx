import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ResultadoEscaneo } from "../application/escanear";
import { ResultadoEscaneoVista } from "./resultado-escaneo";

type Ok = Extract<ResultadoEscaneo, { ok: true }>;
const ok = (extra: Partial<Ok> = {}): Ok => ({
  ok: true,
  valido: true,
  motivos: [],
  distanciaM: 8.4,
  relojSospechoso: false,
  rondaEjecucionId: "r1",
  puntoControlId: "p1",
  puntoNombre: "Portón",
  radioM: 30,
  ...extra,
});

const acciones = { onSiguiente: vi.fn(), onReintentar: vi.fn() };

describe("ResultadoEscaneoVista", () => {
  it("valido: titulo, nombre del punto y distancia", () => {
    render(<ResultadoEscaneoVista resultado={ok()} {...acciones} />);
    expect(screen.getByText("Punto registrado")).toBeInTheDocument();
    expect(screen.getByText("Portón")).toBeInTheDocument();
    expect(screen.getByText(/8 m/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("invalido: lista cada motivo con su explicacion en espanol", () => {
    render(
      <ResultadoEscaneoVista
        resultado={ok({
          valido: false,
          motivos: ["fuera_de_radio", "precision_baja"],
          distanciaM: 47.6,
        })}
        precisionM={80}
        precisionMaxM={50}
        {...acciones}
      />,
    );
    expect(screen.getByText("Escaneo no válido")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Estás a 48 m del punto; tenés que estar a menos de 30 m.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/poco precisa \(80 m, máximo 50 m\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/queda registrado.*no cuenta/i),
    ).toBeInTheDocument();
  });

  it("avisa cuando el reloj del telefono parece desfasado", () => {
    render(
      <ResultadoEscaneoVista
        resultado={ok({ relojSospechoso: true })}
        {...acciones}
      />,
    );
    expect(screen.getByText(/reloj del teléfono/i)).toBeInTheDocument();
  });

  it("el boton principal pasa al siguiente punto si fue valido", async () => {
    const onSiguiente = vi.fn();
    render(
      <ResultadoEscaneoVista
        resultado={ok()}
        onSiguiente={onSiguiente}
        onReintentar={vi.fn()}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: /escanear otro punto/i }),
    );
    expect(onSiguiente).toHaveBeenCalledOnce();
  });

  it("si fue invalido ofrece reintentar", async () => {
    const onReintentar = vi.fn();
    render(
      <ResultadoEscaneoVista
        resultado={ok({ valido: false, motivos: ["duplicado_punto"] })}
        onSiguiente={vi.fn()}
        onReintentar={onReintentar}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /reintentar/i }));
    expect(onReintentar).toHaveBeenCalledOnce();
  });

  it("sin punto conocido no inventa nombre", () => {
    render(
      <ResultadoEscaneoVista
        resultado={ok({
          valido: false,
          motivos: ["token_desconocido"],
          puntoNombre: null,
          distanciaM: null,
        })}
        {...acciones}
      />,
    );
    expect(screen.getByText(/código QR no es válido/i)).toBeInTheDocument();
    expect(screen.queryByText(/ m$/)).not.toBeInTheDocument();
  });

  it("los botones son tactiles (altura h-12 o h-16)", () => {
    render(<ResultadoEscaneoVista resultado={ok()} {...acciones} />);
    expect(
      screen.getByRole("button", { name: /escanear otro punto/i }).className,
    ).toMatch(/h-(12|16)/);
  });
});
