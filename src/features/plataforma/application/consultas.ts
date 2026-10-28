import { crearClienteServidor } from "@/shared/supabase/servidor";

export type EmpresaFila = {
  id: string;
  nombre: string;
  activa: boolean;
  creadaEn: string;
  admins: number;
  supervisores: number;
  guardias: number;
  objetivos: number;
};

/** Todas las empresas (RPC listar_empresas: rechaza a quien no sea operador). */
export async function listarEmpresas(): Promise<EmpresaFila[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("listar_empresas");
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map((f) => ({
    id: f.id as string,
    nombre: f.nombre as string,
    activa: f.activa as boolean,
    creadaEn: f.creada_en as string,
    admins: Number(f.admins),
    supervisores: Number(f.supervisores),
    guardias: Number(f.guardias),
    objetivos: Number(f.objetivos),
  }));
}
