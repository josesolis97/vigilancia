import { KeyRound, LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/shared/ui/button";
import { Logo } from "@/shared/ui/logo";
import { ThemeToggle } from "@/shared/ui/theme-toggle";

type Props = {
  nombre: string;
  empresaNombre: string;
  logoUrl?: string | null;
  cerrarSesion: () => Promise<void>;
  /** Barra de estado de sincronizacion, bajo la cabecera. */
  estadoSync?: ReactNode;
  children: ReactNode;
};

/** Chrome minimo para uso a pie: barra compacta + contenido a pantalla completa. */
export function GuardiaShell({
  nombre,
  empresaNombre,
  logoUrl,
  cerrarSesion,
  estadoSync,
  children,
}: Props) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-md flex-col">
      <header className="bg-background/95 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-4 backdrop-blur">
        <Logo
          nombre={empresaNombre}
          logoUrl={logoUrl}
          compacto
          className="flex-1"
        />
        <span
          className="text-muted-foreground max-w-28 truncate text-sm"
          title={nombre}
        >
          {nombre}
        </span>
        <ThemeToggle className="size-12" />
        <Button asChild variant="ghost" size="icon" className="size-12">
          <Link href="/cambiar-clave" aria-label="Cambiar contraseña">
            <KeyRound className="size-5" />
          </Link>
        </Button>
        <form action={cerrarSesion}>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-12"
            aria-label="Cerrar sesión"
          >
            <LogOut className="size-5" />
          </Button>
        </form>
      </header>
      <main id="contenido" className="flex flex-1 flex-col px-4 pt-5 pb-6">
        {estadoSync}
        {children}
      </main>
    </div>
  );
}
