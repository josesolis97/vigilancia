"use client";

import { ChevronDown, KeyRound, LogOut } from "lucide-react";
import Link from "next/link";

import { iniciales } from "@/shared/lib/texto";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export const ETIQUETA_ROL = {
  guardia: "Guardia",
  supervisor: "Supervisor",
  admin: "Administrador",
} as const;

type Props = {
  nombre: string;
  rol: keyof typeof ETIQUETA_ROL;
  empresaNombre: string;
  cerrarSesion: () => Promise<void>;
};

/**
 * Al cerrar sesion se borra lo que la app guardo en localStorage (prefijo `vigilancia:`,
 * p. ej. la ultima posicion del telefono): el proximo usuario del dispositivo no lo hereda.
 */
function borrarDatosLocales() {
  try {
    for (const clave of Object.keys(localStorage)) {
      if (clave.startsWith("vigilancia:")) localStorage.removeItem(clave);
    }
  } catch {
    // Sin almacenamiento disponible no hay nada que borrar.
  }
}

export function MenuUsuario({
  nombre,
  rol,
  empresaNombre,
  cerrarSesion,
}: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-2">
          <Avatar className="size-7">
            <AvatarFallback className="bg-primary text-primary-foreground text-[11px] font-semibold">
              {iniciales(nombre)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-36 truncate text-sm font-medium sm:inline">
            {nombre}
          </span>
          <ChevronDown className="text-muted-foreground size-3.5" />
          <span className="sr-only">Menú de usuario</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="space-y-1.5 font-normal">
          <p className="truncate text-sm font-medium">{nombre}</p>
          <p className="text-muted-foreground truncate text-xs">
            {empresaNombre}
          </p>
          <Badge variant="secondary">{ETIQUETA_ROL[rol]}</Badge>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/cambiar-clave" className="cursor-pointer">
            <KeyRound className="size-4" /> Cambiar contraseña
          </Link>
        </DropdownMenuItem>
        <form action={cerrarSesion} onSubmit={borrarDatosLocales}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full cursor-pointer">
              <LogOut className="size-4" /> Cerrar sesión
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
