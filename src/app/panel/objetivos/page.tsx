import { Suspense } from "react";

import { listarObjetivos } from "@/features/objetivos/application/consultas";
import { FormularioObjetivo } from "@/features/objetivos/ui/formularios";
import { ListaObjetivos } from "@/features/objetivos/ui/lista-objetivos";
import { crearClienteServidor } from "@/shared/supabase/servidor";

async function Contenido() {
  const supabase = await crearClienteServidor();
  const [objetivos, { data }] = await Promise.all([
    listarObjetivos(),
    supabase.auth.getClaims(),
  ]);
  const esAdmin = data?.claims?.rol === "admin";
  return (
    <>
      <ListaObjetivos objetivos={objetivos} />
      {esAdmin && (
        <>
          <h2>Nuevo objetivo</h2>
          <FormularioObjetivo />
        </>
      )}
    </>
  );
}

export default function PaginaObjetivos() {
  return (
    <main>
      <h1>Objetivos</h1>
      <Suspense fallback={<p>Cargando...</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}
