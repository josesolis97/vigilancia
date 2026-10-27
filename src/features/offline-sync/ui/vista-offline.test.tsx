import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { InicioOffline } from "../application/cache-offline";
import type { ColaCliente } from "../application/cola-cliente";
import { ContextoCola, ESTADO_VACIO, type ValorCola } from "./contexto-cola";
import { VistaOffline } from "./vista-offline";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const INICIO: InicioOffline = {
  generadoEn: "2026-01-10T10:00:00.000Z",
  objetivos: [{ id: "o1", nombre: "Planta Norte" }],
  turno: { objetivoId: "o1", desde: "2026-01-10T08:00:00.000Z" },
  precisionMaxM: 50,
  rondasPorObjetivo: {
    o1: {
      objetivoNombre: "Planta Norte",
      tz: "America/Argentina/Buenos_Aires",
      rondas: [
        {
          id: "r1",
          programadaInicio: new Date(Date.now() - 5 * 60_000).toISOString(),
          ventanaFin: new Date(Date.now() + 30 * 60_000).toISOString(),
          estado: "pendiente",
          sincronizadaTarde: false,
          planNombre: "Perimetral",
          ordenObligatorio: false,
          puntos: [{ id: "p1", nombre: "Portón", orden: 1, escaneado: false }],
        },
      ],
    },
  },
  tiposNovedad: [
    {
      id: "t1",
      nombre: "Sin novedad",
      gravedad: "info",
      requiere_foto: false,
      activo: true,
    },
  ],
  puntos: [
    {
      id: "p1",
      nombre: "Portón",
      qrToken: "AbCdEfGhIjKlMnOpQrStUv",
      objetivoId: "o1",
      radioM: 30,
    },
  ],
};

function montar(pathname: string, inicio: InicioOffline | null) {
  const cola = {
    estado: () => ESTADO_VACIO,
    encolarFichaje: vi.fn(),
    encolarEscaneo: vi.fn(async () => ({ id: "item-1" })),
    enviarYEsperar: vi.fn(async () => ({ tipo: "pendiente" })),
  } as unknown as ColaCliente;
  const valor: ValorCola = {
    cola,
    estado: ESTADO_VACIO,
    cargada: true,
    sesion: {
      nombre: "Ana",
      empresaNombre: "Acme",
      empresaId: "e1",
      userId: "u1",
      logoUrl: null,
    },
    inicio,
  };
  render(
    <ContextoCola.Provider value={valor}>
      <VistaOffline pathname={pathname} inicio={inicio} />
    </ContextoCola.Provider>,
  );
}

describe("VistaOffline (R6.1: la app carga y opera sin red)", () => {
  it("sin datos guardados explica que hay que abrir la app una vez con conexion", () => {
    montar("/guardia", null);
    expect(
      screen.getByText(/todavía no hay datos guardados/i),
    ).toBeInTheDocument();
  });

  it("/guardia muestra el fichaje, el turno local y las rondas del cache", async () => {
    montar("/guardia", INICIO);
    expect(await screen.findByText(/en turno/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /fichar egreso/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Perimetral")).toBeInTheDocument();
  });

  it("una ronda del cache se abre con sus puntos", async () => {
    montar("/guardia/rondas/r1", INICIO);
    expect(await screen.findByText("Perimetral")).toBeInTheDocument();
    expect(screen.getByText("Portón")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /escanear punto/i }),
    ).toBeInTheDocument();
  });

  it("una ronda que no esta en el cache lo dice y ofrece volver", () => {
    montar("/guardia/rondas/otra", INICIO);
    expect(screen.getByText(/esa ronda no está guardada/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /volver al inicio/i }),
    ).toHaveAttribute("href", "/guardia");
  });

  it("registrar una novedad esta disponible con turno, con los tipos del cache", async () => {
    montar("/guardia/novedades/nueva", INICIO);
    expect(
      await screen.findByLabelText(/tipo de novedad/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin novedad")).toBeInTheDocument();
    expect(screen.getByText("Planta Norte")).toBeInTheDocument();
  });

  it("sin turno no se puede registrar una novedad", () => {
    montar("/guardia/novedades/nueva", { ...INICIO, turno: null });
    expect(screen.getByText(/necesitás un turno abierto/i)).toBeInTheDocument();
  });

  it("el libro de novedades necesita conexion", () => {
    montar("/guardia/novedades", INICIO);
    expect(screen.getByText(/necesita conexión/i)).toBeInTheDocument();
  });

  it("un enlace QR (/q/token) abre el escaneo directo", async () => {
    montar("/q/AbCdEfGhIjKlMnOpQrStUv", INICIO);
    expect(
      await screen.findByRole("heading", {
        name: /escaneo de punto de control/i,
        hidden: true,
      }),
    ).toBeInTheDocument();
    // Sin red ni GPS (subsuelo): el escaneo igual queda guardado en el dispositivo.
    expect(await screen.findByText("Escaneo guardado")).toBeInTheDocument();
  });

  it("el escaneo sin turno no toca el GPS: pide fichar el ingreso (R3.5)", async () => {
    montar("/q/AbCdEfGhIjKlMnOpQrStUv", { ...INICIO, turno: null });
    expect(
      await screen.findByText(/necesitás un turno abierto para escanear/i),
    ).toBeInTheDocument();
  });

  it("una ruta desconocida ofrece volver al inicio", () => {
    montar("/guardia/cualquier-cosa", INICIO);
    expect(screen.getByText(/necesita conexión/i)).toBeInTheDocument();
  });
});
