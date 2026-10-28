import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { obtenerSesion } from "@/features/auth/application/sesion";
import {
  listarObjetivosParaAsignar,
  listarUsuarios,
} from "@/features/usuarios/application/consultas";
import { DialogoNuevoUsuario } from "@/features/usuarios/ui/dialogo-nuevo-usuario";
import { ListaUsuarios } from "@/features/usuarios/ui/lista-usuarios";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";

export const metadata: Metadata = { title: "Usuarios" };

const DESCRIPCION =
  "Guardias, supervisores y administradores de tu empresa. Las contraseñas temporales se muestran una sola vez.";

async function Contenido() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "admin") {
    return (
      <>
        <PageHeader titulo="Usuarios" />
        <Card>
          <EmptyState
            icono={ShieldAlert}
            titulo="Solo para administradores"
            descripcion="Pedile a un administrador de tu empresa que gestione los usuarios."
          />
        </Card>
      </>
    );
  }
  const [usuarios, objetivos] = await Promise.all([
    listarUsuarios(),
    listarObjetivosParaAsignar(),
  ]);
  return (
    <>
      <PageHeader
        titulo="Usuarios"
        descripcion={DESCRIPCION}
        acciones={<DialogoNuevoUsuario objetivos={objetivos} />}
      />
      <ListaUsuarios
        usuarios={usuarios}
        objetivos={objetivos}
        usuarioActualId={sesion.userId}
      />
    </>
  );
}

function Esqueleto() {
  return (
    <>
      <PageHeader titulo="Usuarios" descripcion={DESCRIPCION} />
      <Skeleton className="h-72 w-full" />
    </>
  );
}

export default function PaginaUsuarios() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
