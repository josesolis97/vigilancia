import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  UbicacionError,
  type UbicacionConGate,
} from "@/features/fichaje/application/ubicacion-port";

import type {
  RegistrarNovedad,
  ResultadoRegistro,
} from "../application/registrar";
import { ImagenInvalidaError } from "../infrastructure/comprimir-imagen";
import type { SubidorAdjuntos } from "../infrastructure/subidor-adjuntos";
import { FormularioNovedad } from "./formulario-novedad";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...r
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...r}>
      {children}
    </a>
  ),
}));

const tipos = [
  {
    id: "t1",
    nombre: "Ronda sin novedad",
    gravedad: "info" as const,
    requiere_foto: false,
    activo: true,
  },
  {
    id: "t2",
    nombre: "Robo",
    gravedad: "critica" as const,
    requiere_foto: true,
    activo: true,
  },
  {
    id: "t3",
    nombre: "Tipo viejo",
    gravedad: "media" as const,
    requiere_foto: false,
    activo: false,
  },
];

const okRegistro: ResultadoRegistro = {
  ok: true,
  novedadId: "nov",
  empresaId: "emp",
};

function montar(props: Partial<Parameters<typeof FormularioNovedad>[0]> = {}) {
  const registrar = vi.fn<RegistrarNovedad>(async () => okRegistro);
  const subir = vi.fn<SubidorAdjuntos["subir"]>(async () => ({ ok: true }));
  const enTurno = vi.fn(async () => ({
    lat: -34.6,
    lng: -58.4,
    precisionM: 9,
  }));
  const ubicacion: Pick<UbicacionConGate, "enTurno"> = { enTurno };
  const comprimir = vi.fn(
    async (f: Blob) =>
      new Blob([`c-${(f as File).name}`], { type: "image/jpeg" }),
  );
  render(
    <FormularioNovedad
      objetivoId="obj-1"
      objetivoNombre="Planta Norte"
      tipos={tipos}
      registrar={registrar}
      subidor={{ subir }}
      ubicacion={ubicacion}
      comprimir={comprimir}
      {...props}
    />,
  );
  return { registrar, subir, enTurno, comprimir };
}

const archivo = (n: string, tipo = "image/jpeg") =>
  new File(["x"], n, { type: tipo });

async function elegir(tipo: string, texto = "Se abrió el portón") {
  await userEvent.selectOptions(
    screen.getByLabelText(/tipo de novedad/i),
    tipo,
  );
  if (texto) await userEvent.type(screen.getByLabelText(/qué pasó/i), texto);
}
const enviar = () =>
  userEvent.click(screen.getByRole("button", { name: /registrar novedad/i }));

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("FormularioNovedad: selector y campos", () => {
  it("muestra el objetivo y ofrece solo los tipos activos", () => {
    montar();
    expect(screen.getByText("Planta Norte")).toBeInTheDocument();
    const opciones = within(screen.getByLabelText(/tipo de novedad/i))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(opciones).toContain("Ronda sin novedad");
    expect(opciones).toContain("Robo");
    expect(opciones).not.toContain("Tipo viejo");
  });

  it("un tipo que requiere foto lo indica al elegirlo", async () => {
    montar();
    expect(screen.queryByText(/foto obligatoria/i)).toBeNull();
    await userEvent.selectOptions(
      screen.getByLabelText(/tipo de novedad/i),
      "t2",
    );
    expect(screen.getByText(/foto obligatoria/i)).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText(/tipo de novedad/i),
      "t1",
    );
    expect(screen.queryByText(/foto obligatoria/i)).toBeNull();
  });
});

describe("FormularioNovedad: validacion previa", () => {
  it("sin tipo ni texto muestra errores y no envia", async () => {
    const { registrar, enTurno } = montar();
    await enviar();
    expect(
      await screen.findByText("Elegí el tipo de novedad."),
    ).toBeInTheDocument();
    expect(screen.getByText("Contá qué pasó.")).toBeInTheDocument();
    expect(registrar).not.toHaveBeenCalled();
    expect(enTurno).not.toHaveBeenCalled();
  });

  it("tipo con foto obligatoria sin foto: error y no envia, lo escrito se conserva", async () => {
    const { registrar } = montar();
    await elegir("t2", "Forzaron la reja");
    await enviar();
    expect(
      await screen.findByText("Este tipo de novedad exige al menos una foto."),
    ).toBeInTheDocument();
    expect(registrar).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/qué pasó/i)).toHaveValue("Forzaron la reja");
  });
});

describe("FormularioNovedad: fotos", () => {
  it("al agregar la foto que faltaba desaparece el error de foto obligatoria", async () => {
    montar();
    await elegir("t2", "Forzaron la reja");
    await enviar();
    expect(
      await screen.findByText("Este tipo de novedad exige al menos una foto."),
    ).toBeInTheDocument();
    await userEvent.upload(
      screen.getByLabelText(/agregar fotos/i),
      archivo("a.jpg"),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Este tipo de novedad exige al menos una foto."),
      ).toBeNull(),
    );
  });

  it("comprime cada foto elegida y muestra su miniatura con opcion de quitarla", async () => {
    const { comprimir } = montar();
    await userEvent.upload(screen.getByLabelText(/agregar fotos/i), [
      archivo("a.jpg"),
      archivo("b.jpg"),
    ]);
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto \d/i })).toHaveLength(2),
    );
    expect(comprimir).toHaveBeenCalledTimes(2);
    await userEvent.click(
      screen.getByRole("button", { name: /quitar foto 1/i }),
    );
    expect(screen.getAllByRole("img", { name: /foto \d/i })).toHaveLength(1);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it("un archivo que no es imagen valida se informa y no se agrega", async () => {
    montar({
      comprimir: vi.fn(async () => {
        throw new ImagenInvalidaError("Solo se aceptan fotos JPG, PNG o WebP.");
      }),
    });
    await userEvent.upload(
      screen.getByLabelText(/agregar fotos/i),
      new File(["x"], "x.pdf", { type: "application/pdf" }),
      { applyAccept: false },
    );
    expect(
      await screen.findByText("Solo se aceptan fotos JPG, PNG o WebP."),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("img", { name: /foto \d/i })).toHaveLength(0);
  });

  it("no admite mas de 10 fotos", async () => {
    montar();
    const doce = Array.from({ length: 12 }, (_, i) => archivo(`f${i}.jpg`));
    await userEvent.upload(screen.getByLabelText(/agregar fotos/i), doce);
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto \d/i })).toHaveLength(10),
    );
    expect(screen.getByText(/hasta 10 fotos/i)).toBeInTheDocument();
  });
});

describe("FormularioNovedad: envio", () => {
  it("registra con la ubicacion puntual, declara las fotos y las sube", async () => {
    const { registrar, subir, enTurno } = montar();
    await elegir("t2", "Forzaron la reja");
    await userEvent.upload(
      screen.getByLabelText(/agregar fotos/i),
      archivo("a.jpg"),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto \d/i })).toHaveLength(1),
    );
    await enviar();
    expect(await screen.findByText("Novedad registrada")).toBeInTheDocument();
    expect(enTurno).toHaveBeenCalledTimes(1);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        objetivoId: "obj-1",
        tipoId: "t2",
        texto: "Forzaron la reja",
        adjuntosDeclarados: 1,
        posicion: { lat: -34.6, lng: -58.4, precisionM: 9 },
      }),
    );
    expect(subir).toHaveBeenCalledTimes(1);
    expect(subir).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: "emp", novedadId: "nov" }),
    );
    expect(screen.getByRole("link", { name: /ver el libro/i })).toHaveAttribute(
      "href",
      "/guardia/novedades",
    );
  });

  it("sin permiso de ubicacion igual registra (ubicacion opcional)", async () => {
    const enTurno = vi.fn(async () => {
      throw new UbicacionError("permiso_denegado");
    });
    const { registrar } = montar({ ubicacion: { enTurno } });
    await elegir("t1");
    await enviar();
    await screen.findByText("Novedad registrada");
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ posicion: null }),
    );
  });

  it("sin turno (gate) registra sin ubicacion y deja que el servidor decida", async () => {
    const enTurno = vi.fn(async () => {
      throw new SinTurnoError();
    });
    const registrar = vi.fn<RegistrarNovedad>(async () => ({
      ok: false,
      motivo: "sin_turno_abierto",
    }));
    montar({ ubicacion: { enTurno }, registrar });
    await elegir("t1");
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /turno abierto/i,
    );
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ posicion: null }),
    );
  });

  it("un rechazo del servidor se explica y el formulario conserva lo escrito", async () => {
    const registrar = vi.fn<RegistrarNovedad>(async () => ({
      ok: false,
      motivo: "tipo_inactivo",
    }));
    montar({ registrar });
    await elegir("t1", "Texto largo");
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /ya no está disponible/i,
    );
    expect(screen.getByLabelText(/qué pasó/i)).toHaveValue("Texto largo");
  });

  it("reintentar tras un error reutiliza el mismo UUID (idempotente)", async () => {
    const registrar = vi
      .fn<RegistrarNovedad>()
      .mockResolvedValueOnce({ ok: false, motivo: "error" })
      .mockResolvedValueOnce(okRegistro);
    montar({ registrar });
    await elegir("t1");
    await enviar();
    await screen.findByRole("alert");
    await enviar();
    await screen.findByText("Novedad registrada");
    expect(registrar).toHaveBeenCalledTimes(2);
    expect(registrar.mock.calls[0][0].id).toBe(registrar.mock.calls[1][0].id);
  });

  it("deshabilita el boton mientras se envia (sin doble envio)", async () => {
    let terminar: (r: ResultadoRegistro) => void = () => {};
    const registrar = vi.fn<RegistrarNovedad>(
      () => new Promise((r) => (terminar = r)),
    );
    montar({ registrar });
    await elegir("t1");
    await enviar();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /registrando/i }),
      ).toBeDisabled(),
    );
    terminar(okRegistro);
    await screen.findByText("Novedad registrada");
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it("si una foto no sube, avisa cuantas faltan y permite reintentar con el mismo adjunto", async () => {
    const subir = vi
      .fn<SubidorAdjuntos["subir"]>()
      .mockResolvedValueOnce({ ok: false, motivo: "reintentable" })
      .mockResolvedValueOnce({ ok: true });
    montar({ subidor: { subir } });
    await elegir("t2", "Forzaron la reja");
    await userEvent.upload(
      screen.getByLabelText(/agregar fotos/i),
      archivo("a.jpg"),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto \d/i })).toHaveLength(1),
    );
    await enviar();
    expect(await screen.findByText(/falta subir 1 foto/i)).toBeInTheDocument();
    expect(screen.getByText("Novedad registrada")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /reintentar subir/i }),
    );
    await waitFor(() => expect(screen.queryByText(/falta subir/i)).toBeNull());
    expect(subir).toHaveBeenCalledTimes(2);
    expect(subir.mock.calls[0][0].adjuntoId).toBe(
      subir.mock.calls[1][0].adjuntoId,
    );
  });

  it("envia la hora del dispositivo en ISO (para la cola offline futura)", async () => {
    const { registrar } = montar();
    const antes = Date.now();
    await elegir("t1");
    await enviar();
    await screen.findByText("Novedad registrada");
    const t = new Date(registrar.mock.calls[0][0].dispositivoEn).getTime();
    expect(t).toBeGreaterThanOrEqual(antes - 1000);
    expect(t).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it("un segundo submit mientras se envia se ignora", async () => {
    let terminar: (r: ResultadoRegistro) => void = () => {};
    const registrar = vi.fn<RegistrarNovedad>(
      () => new Promise((r) => (terminar = r)),
    );
    montar({ registrar });
    await elegir("t1");
    const form = screen
      .getByRole("button", { name: /registrar novedad/i })
      .closest("form")!;
    fireEvent.submit(form);
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    fireEvent.submit(form);
    fireEvent.submit(form);
    await new Promise((r) => setTimeout(r, 50));
    expect(registrar).toHaveBeenCalledTimes(1);
    terminar(okRegistro);
    await screen.findByText("Novedad registrada");
  });

  it("faltan varias fotos: lo dice en plural", async () => {
    const subir = vi.fn<SubidorAdjuntos["subir"]>(async () => ({
      ok: false,
      motivo: "reintentable",
    }));
    montar({ subidor: { subir } });
    await elegir("t1");
    await userEvent.upload(screen.getByLabelText(/agregar fotos/i), [
      archivo("a.jpg"),
      archivo("b.jpg"),
    ]);
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto [0-9]/i })).toHaveLength(
        2,
      ),
    );
    await enviar();
    expect(await screen.findByText(/falta subir 2 fotos/i)).toBeInTheDocument();
  });

  it("'Registrar otra' descarta las fotos del envio anterior", async () => {
    montar();
    await elegir("t1");
    await userEvent.upload(
      screen.getByLabelText(/agregar fotos/i),
      archivo("a.jpg"),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /foto [0-9]/i })).toHaveLength(
        1,
      ),
    );
    await enviar();
    await screen.findByText("Novedad registrada");
    await userEvent.click(
      screen.getByRole("button", { name: /registrar otra/i }),
    );
    expect(screen.queryAllByRole("img", { name: /foto [0-9]/i })).toHaveLength(
      0,
    );
    expect(screen.getByText("(0/10)", { exact: false })).toBeInTheDocument();
  });

  it("'Registrar otra' limpia el formulario y genera un UUID nuevo", async () => {
    const { registrar } = montar();
    await elegir("t1", "Primera");
    await enviar();
    await screen.findByText("Novedad registrada");
    await userEvent.click(
      screen.getByRole("button", { name: /registrar otra/i }),
    );
    expect(screen.getByLabelText(/qué pasó/i)).toHaveValue("");
    await elegir("t1", "Segunda");
    await enviar();
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(2));
    expect(registrar.mock.calls[0][0].id).not.toBe(
      registrar.mock.calls[1][0].id,
    );
  });
});
