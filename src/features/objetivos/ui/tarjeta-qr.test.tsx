import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TarjetaQr } from "./tarjeta-qr";

const SVG = '<svg viewBox="0 0 10 10" data-testid="qr"><rect/></svg>';

describe("TarjetaQr", () => {
  it("rotula el QR con punto, objetivo e instruccion de uso", () => {
    render(
      <TarjetaQr objetivo="Planta Norte" punto="Porton principal" svg={SVG} />,
    );
    expect(
      screen.getByRole("heading", { name: "Porton principal" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Planta Norte")).toBeInTheDocument();
    expect(screen.getByText(/escane/i)).toBeInTheDocument();
    expect(screen.getByTestId("qr")).toBeInTheDocument();
  });

  it("el QR queda descrito para lectores de pantalla", () => {
    render(<TarjetaQr objetivo="Deposito" punto="Fondo" svg={SVG} />);
    expect(screen.getByRole("img", { name: /qr.*fondo/i })).toBeInTheDocument();
  });
});
