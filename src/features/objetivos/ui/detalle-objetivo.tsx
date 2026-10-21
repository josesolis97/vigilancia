import Link from "next/link";

import {
  asignarGuardia,
  cambiarActivo,
  quitarGuardia,
  regenerarToken,
} from "../application/acciones";
import type { Guardia, Objetivo, Punto } from "../application/consultas";
import { FormularioPunto } from "./formularios";

type Props = {
  objetivo: Objetivo;
  puntos: Punto[];
  asignados: Guardia[];
  disponibles: Guardia[];
  esAdmin: boolean;
};

export function DetalleObjetivo({
  objetivo,
  puntos,
  asignados,
  disponibles,
  esAdmin,
}: Props) {
  const o = objetivo.id;
  return (
    <section>
      <h1>
        {objetivo.nombre} {!objetivo.activo && <small>(inactivo)</small>}
      </h1>
      {esAdmin && (
        <form
          action={cambiarActivo.bind(null, "objetivo", o, !objetivo.activo, o)}
        >
          <button type="submit">
            {objetivo.activo ? "Desactivar objetivo" : "Reactivar objetivo"}
          </button>
        </form>
      )}

      <h2>Guardias asignados</h2>
      {asignados.length === 0 ? (
        <p>Sin guardias asignados.</p>
      ) : (
        <ul>
          {asignados.map((g) => (
            <li key={g.id}>
              {g.nombre}
              {esAdmin && (
                <form action={quitarGuardia.bind(null, g.id, o)}>
                  <button type="submit">Quitar</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {esAdmin && disponibles.length > 0 && (
        <form action={asignarGuardia.bind(null, o)}>
          <select name="guardia_id" aria-label="Guardia a asignar">
            {disponibles.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          </select>
          <button type="submit">Asignar</button>
        </form>
      )}

      <h2>Puntos de control</h2>
      {puntos.length === 0 ? (
        <p>Sin puntos de control.</p>
      ) : (
        <>
          <Link href={`/panel/objetivos/${o}/qr`}>Imprimir QR</Link>
          <ul>
            {puntos.map((p) => (
              <li key={p.id}>
                {p.nombre} ({p.lat}, {p.lng}) radio {p.radio_m} m
                {!p.activo && <strong> (inactivo)</strong>}
                {esAdmin && (
                  <>
                    <form
                      action={cambiarActivo.bind(
                        null,
                        "punto_control",
                        p.id,
                        !p.activo,
                        o,
                      )}
                    >
                      <button type="submit">
                        {p.activo ? "Desactivar" : "Reactivar"}
                      </button>
                    </form>
                    <form action={regenerarToken.bind(null, p.id, o)}>
                      <button type="submit">Regenerar QR</button>
                    </form>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {esAdmin && <FormularioPunto objetivoId={o} />}
    </section>
  );
}
