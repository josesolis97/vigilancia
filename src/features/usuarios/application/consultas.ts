import { esRolUsuario, type RolUsuario } from "@/features/auth/domain/acceso";
import { crearClienteServidor } from "@/shared/supabase/servidor";

export type UsuarioFila = {
  id: string;
  email: string;
  nombre: string;
  rol: RolUsuario;
  activo: boolean;
  debeCambiarClave: boolean;
  objetivos: { id: string; nombre: string }[];
};

export type ObjetivoOpcion = { id: string; nombre: string };

/** Usuarios de la empresa del admin (RPC listar_usuarios: rechaza a cualquiera que no sea admin). */
export async function listarUsuarios(): Promise<UsuarioFila[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("listar_usuarios");
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).flatMap((f) =>
    esRolUsuario(f.rol)
      ? [
          {
            id: f.id as string,
            email: f.email as string,
            nombre: f.nombre as string,
            rol: f.rol,
            activo: f.activo as boolean,
            debeCambiarClave: f.debe_cambiar_clave as boolean,
            objetivos: (f.objetivos ?? []) as UsuarioFila["objetivos"],
          },
        ]
      : [],
  );
}

/** Objetivos activos (para asignar a guardias). RLS: el admin ve los de su empresa. */
export async function listarObjetivosParaAsignar(): Promise<ObjetivoOpcion[]> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("objetivo")
    .select("id, nombre")
    .eq("activo", true)
    .order("nombre");
  return (data ?? []) as ObjetivoOpcion[];
}
