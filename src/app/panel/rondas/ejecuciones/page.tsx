import { redirect } from "next/navigation";

// No hay listado propio de ejecuciones: viven en "Rondas de hoy".
export default function PaginaEjecuciones() {
  redirect("/panel/rondas");
}
