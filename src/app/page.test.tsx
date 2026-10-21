import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NOMBRE_APP } from "@/shared/app-info";

import Home from "./page";

describe("Home", () => {
  it("muestra el nombre de la aplicacion como titulo", () => {
    render(<Home />);
    expect(
      screen.getByRole("heading", { level: 1, name: NOMBRE_APP }),
    ).toBeInTheDocument();
  });

  it("el nombre de la aplicacion es Vigilancia", () => {
    expect(NOMBRE_APP).toBe("Vigilancia");
  });
});
