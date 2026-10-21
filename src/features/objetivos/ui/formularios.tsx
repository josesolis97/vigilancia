"use client";

import { useActionState } from "react";

import {
  crearObjetivo,
  crearPunto,
  type EstadoFormulario,
} from "../application/acciones";

const inicial: EstadoFormulario = { errores: {}, mensaje: null };

function Campo({
  nombre,
  etiqueta,
  errores,
  ...resto
}: {
  nombre: string;
  etiqueta: string;
  errores: Record<string, string>;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label>
      {etiqueta}
      <input name={nombre} {...resto} />
      {errores[nombre] && <small role="alert">{errores[nombre]}</small>}
    </label>
  );
}

export function FormularioObjetivo() {
  const [estado, accion, pendiente] = useActionState(crearObjetivo, inicial);
  return (
    <form action={accion}>
      <Campo
        nombre="nombre"
        etiqueta="Nombre"
        errores={estado.errores}
        required
      />
      <Campo nombre="direccion" etiqueta="Direccion" errores={estado.errores} />
      <Campo
        nombre="lat"
        etiqueta="Latitud (opcional)"
        errores={estado.errores}
        inputMode="decimal"
      />
      <Campo
        nombre="lng"
        etiqueta="Longitud (opcional)"
        errores={estado.errores}
        inputMode="decimal"
      />
      {estado.mensaje && <p role="alert">{estado.mensaje}</p>}
      <button type="submit" disabled={pendiente}>
        Crear objetivo
      </button>
    </form>
  );
}

export function FormularioPunto({ objetivoId }: { objetivoId: string }) {
  const [estado, accion, pendiente] = useActionState(
    crearPunto.bind(null, objetivoId),
    inicial,
  );
  return (
    <form action={accion}>
      <Campo
        nombre="nombre"
        etiqueta="Nombre del punto"
        errores={estado.errores}
        required
      />
      <Campo
        nombre="lat"
        etiqueta="Latitud"
        errores={estado.errores}
        inputMode="decimal"
        required
      />
      <Campo
        nombre="lng"
        etiqueta="Longitud"
        errores={estado.errores}
        inputMode="decimal"
        required
      />
      <Campo
        nombre="radio_m"
        etiqueta="Radio (m, default 30)"
        errores={estado.errores}
        inputMode="numeric"
      />
      <Campo
        nombre="orden_sugerido"
        etiqueta="Orden sugerido"
        errores={estado.errores}
        inputMode="numeric"
      />
      {estado.mensaje && <p role="alert">{estado.mensaje}</p>}
      <button type="submit" disabled={pendiente}>
        Agregar punto
      </button>
    </form>
  );
}
