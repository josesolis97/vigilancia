import { Suspense } from "react";

import { registrarFichaje } from "@/features/fichaje/application/acciones";
import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { FichajeContainer } from "@/features/fichaje/ui/fichaje-container";

async function Contenido() {
  const { objetivos, turno, precisionMaxM } = await obtenerContextoFichaje();
  return (
    <FichajeContainer
      objetivos={objetivos}
      turnoInicial={turno}
      precisionMaxM={precisionMaxM}
      enviar={registrarFichaje}
    />
  );
}

export default function PaginaGuardia() {
  return (
    <main>
      <h1>Guardia</h1>
      <Suspense fallback={<p>Cargando...</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}
