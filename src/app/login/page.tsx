import { MapPinCheck, ShieldCheck, Smartphone } from "lucide-react";
import type { Metadata } from "next";

import { FormularioLogin } from "@/features/auth/ui/formulario-login";
import { NOMBRE_APP } from "@/shared/app-info";
import { Logo } from "@/shared/ui/logo";

export const metadata: Metadata = { title: "Ingresar" };

const BENEFICIOS = [
  { icono: MapPinCheck, texto: "Fichajes con verificación de ubicación" },
  { icono: ShieldCheck, texto: "Registros inmutables y auditables" },
  { icono: Smartphone, texto: "App móvil pensada para el guardia en campo" },
];

export default function PaginaLogin() {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.1fr_1fr]">
      <aside className="bg-primary text-primary-foreground relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
        <div className="relative flex items-center gap-3 text-lg font-semibold">
          <ShieldCheck className="size-7" aria-hidden="true" />
          {NOMBRE_APP}
        </div>
        <div className="relative max-w-md space-y-8">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
            Control operativo de tu personal de vigilancia, en un solo lugar.
          </h2>
          <ul className="space-y-4">
            {BENEFICIOS.map(({ icono: Icono, texto }) => (
              <li key={texto} className="flex items-center gap-3 text-sm">
                <span className="bg-primary-foreground/10 grid size-9 shrink-0 place-items-center rounded-lg">
                  <Icono className="size-4.5" aria-hidden="true" />
                </span>
                {texto}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs opacity-70">
          Plataforma de control operativo
        </p>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-8">
          <Logo nombre={NOMBRE_APP} className="lg:hidden" />
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Ingresar</h1>
            <p className="text-muted-foreground text-sm">
              Accedé con tu cuenta para continuar.
            </p>
          </div>
          <FormularioLogin />
        </div>
      </main>
    </div>
  );
}
