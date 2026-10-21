import type { TipoFichaje } from "../domain/turno";

export type FasePanel =
  | { fase: "reposo" }
  | { fase: "leyendo" }
  | { fase: "enviando" }
  | { fase: "precision_baja"; precisionM: number; tipo: TipoFichaje }
  | { fase: "error"; mensaje: string }
  | { fase: "exito"; mensaje: string };

type Props = {
  objetivos: { id: string; nombre: string }[];
  objetivoId: string;
  enTurno: { desde: string } | null;
  estado: FasePanel;
  precisionMaxM: number;
  onObjetivo: (id: string) => void;
  onFichar: (tipo: TipoFichaje) => void;
  onReintentar: (tipo: TipoFichaje) => void;
  onFicharIgual: (tipo: TipoFichaje) => void;
};

export function PanelFichaje(p: Props) {
  if (p.objetivos.length === 0) {
    return <p>No tenes objetivos asignados.</p>;
  }
  const ocupado = p.estado.fase === "leyendo" || p.estado.fase === "enviando";
  const tipo: TipoFichaje = p.enTurno ? "egreso" : "ingreso";
  return (
    <section>
      {p.enTurno ? (
        <p>
          En turno desde {new Date(p.enTurno.desde).toLocaleString("es-AR")}
        </p>
      ) : (
        <p>Fuera de turno</p>
      )}
      <label>
        Objetivo
        <select
          value={p.objetivoId}
          disabled={ocupado || p.enTurno !== null}
          onChange={(e) => p.onObjetivo(e.target.value)}
        >
          {p.objetivos.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={ocupado} onClick={() => p.onFichar(tipo)}>
        {tipo === "ingreso" ? "Fichar ingreso" : "Fichar egreso"}
      </button>
      {p.estado.fase === "leyendo" && <p>Obteniendo ubicacion...</p>}
      {p.estado.fase === "enviando" && <p>Registrando fichaje...</p>}
      {p.estado.fase === "precision_baja" && (
        <div role="alert">
          <p>
            La precision de la ubicacion es baja (
            {Math.round(p.estado.precisionM)} m, maximo {p.precisionMaxM} m).
            Proba moverte a un lugar abierto y reintentar.
          </p>
          <button type="button" onClick={() => p.onReintentar(tipo)}>
            Reintentar
          </button>
          <button type="button" onClick={() => p.onFicharIgual(tipo)}>
            Fichar igual
          </button>
        </div>
      )}
      {p.estado.fase === "error" && <p role="alert">{p.estado.mensaje}</p>}
      {p.estado.fase === "exito" && <p role="status">{p.estado.mensaje}</p>}
    </section>
  );
}
