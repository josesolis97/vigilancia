import Link from "next/link";

import type { Objetivo } from "../application/consultas";

export function ListaObjetivos({ objetivos }: { objetivos: Objetivo[] }) {
  if (objetivos.length === 0) {
    return <p>No hay objetivos cargados.</p>;
  }
  return (
    <ul>
      {objetivos.map((o) => (
        <li key={o.id}>
          <Link href={`/panel/objetivos/${o.id}`}>{o.nombre}</Link>
          {o.direccion && <span> - {o.direccion}</span>}
          {!o.activo && <strong> (inactivo)</strong>}
        </li>
      ))}
    </ul>
  );
}
