"use client";

import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/ui/breadcrumb";
import { Logo } from "@/shared/ui/logo";
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet";
import { ThemeToggle } from "@/shared/ui/theme-toggle";

import { MenuUsuario, ETIQUETA_ROL } from "./menu-usuario";
import {
  ITEMS_PANEL,
  esRutaActiva,
  itemsVisibles,
  migasDe,
  type RolPanel,
} from "./navegacion";

type Props = {
  sesion: {
    nombre: string;
    rol: keyof typeof ETIQUETA_ROL;
    empresaNombre: string;
    logoUrl?: string | null;
    plataforma?: boolean;
  };
  cerrarSesion: () => Promise<void>;
  children: ReactNode;
};

function Navegacion({
  rol,
  plataforma = false,
  pathname,
  colapsado = false,
  alNavegar,
}: {
  rol: RolPanel;
  plataforma?: boolean;
  pathname: string;
  colapsado?: boolean;
  alNavegar?: () => void;
}) {
  return (
    <nav
      aria-label="Navegación principal"
      className="flex-1 overflow-y-auto p-3"
    >
      <ul className="space-y-1">
        {itemsVisibles(ITEMS_PANEL, rol, plataforma).map((item) => {
          const Icono = item.icono;
          const base =
            "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium";
          const texto = cn("truncate", colapsado && "sr-only");
          if (!item.habilitado) {
            return (
              <li key={item.href}>
                <div
                  aria-disabled="true"
                  title={
                    colapsado ? `${item.etiqueta} (próximamente)` : undefined
                  }
                  className={cn(
                    base,
                    "text-muted-foreground/70 cursor-not-allowed",
                  )}
                >
                  <Icono className="size-4.5 shrink-0" aria-hidden="true" />
                  <span className={texto}>{item.etiqueta}</span>
                  <span className="sr-only">Próximamente</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "bg-muted text-muted-foreground ml-auto rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase",
                      colapsado && "hidden",
                    )}
                  >
                    Pronto
                  </span>
                </div>
              </li>
            );
          }
          const activo = esRutaActiva(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={activo ? "page" : undefined}
                title={colapsado ? item.etiqueta : undefined}
                onClick={alNavegar}
                className={cn(
                  base,
                  "transition-colors",
                  activo
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <Icono className="size-4.5 shrink-0" aria-hidden="true" />
                <span className={texto}>{item.etiqueta}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function PanelShell({ sesion, cerrarSesion, children }: Props) {
  const pathname = usePathname();
  const [colapsado, setColapsado] = useState(false);
  const [movilAbierto, setMovilAbierto] = useState(false);
  const rol: RolPanel = sesion.rol === "admin" ? "admin" : "supervisor";
  const migas = migasDe(pathname);

  return (
    <div className="flex min-h-svh">
      <a
        href="#contenido"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Saltar al contenido
      </a>

      <aside
        className={cn(
          "bg-sidebar border-sidebar-border sticky top-0 hidden h-svh shrink-0 flex-col border-r transition-[width] duration-200 md:flex print:hidden",
          colapsado ? "w-[4.5rem]" : "w-64",
        )}
      >
        <div className="border-sidebar-border flex h-14 items-center border-b px-4">
          <Logo
            nombre={sesion.empresaNombre}
            logoUrl={sesion.logoUrl}
            className={cn(colapsado && "[&>span:last-child]:sr-only")}
          />
        </div>
        <Navegacion
          rol={rol}
          plataforma={sesion.plataforma}
          pathname={pathname}
          colapsado={colapsado}
        />
        <div className="border-sidebar-border border-t p-3">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground w-full justify-start"
            onClick={() => setColapsado((c) => !c)}
            aria-label={colapsado ? "Expandir menú" : "Contraer menú"}
            aria-expanded={!colapsado}
          >
            {colapsado ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <>
                <PanelLeftClose className="size-4" /> Contraer
              </>
            )}
          </Button>
        </div>
      </aside>

      <Sheet open={movilAbierto} onOpenChange={setMovilAbierto}>
        <SheetContent side="left" className="bg-sidebar w-72 gap-0 p-0">
          <SheetTitle className="sr-only">Menú</SheetTitle>
          <div className="border-sidebar-border flex h-14 items-center border-b px-4">
            <Logo nombre={sesion.empresaNombre} logoUrl={sesion.logoUrl} />
          </div>
          <Navegacion
            rol={rol}
            plataforma={sesion.plataforma}
            pathname={pathname}
            alNavegar={() => setMovilAbierto(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/85 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 backdrop-blur sm:px-5 print:hidden">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Abrir menú"
            onClick={() => setMovilAbierto(true)}
          >
            <Menu className="size-5" />
          </Button>
          <Breadcrumb className="min-w-0 flex-1">
            <BreadcrumbList className="flex-nowrap">
              {migas.map((m, i) => (
                <Fragment key={m.href}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem className="min-w-0">
                    {i === migas.length - 1 ? (
                      <BreadcrumbPage className="truncate font-medium">
                        {m.etiqueta}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <Link href={m.href}>{m.etiqueta}</Link>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
          <ThemeToggle />
          <MenuUsuario
            nombre={sesion.nombre}
            rol={sesion.rol}
            empresaNombre={sesion.empresaNombre}
            cerrarSesion={cerrarSesion}
          />
        </header>
        <main
          id="contenido"
          className="flex-1 px-4 py-6 sm:px-6 lg:px-8 print:p-0"
        >
          <div className="mx-auto w-full max-w-6xl space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
