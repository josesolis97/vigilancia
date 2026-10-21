"use client";

import { useActionState } from "react";

import { iniciarSesion, type EstadoLogin } from "../application/iniciar-sesion";

const inicial: EstadoLogin = { error: null };

export function FormularioLogin() {
  const [estado, accion, pendiente] = useActionState(iniciarSesion, inicial);
  return (
    <form action={accion}>
      <label>
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>
        Contrasena
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      {estado.error && <p role="alert">{estado.error}</p>}
      <button type="submit" disabled={pendiente}>
        Ingresar
      </button>
    </form>
  );
}
