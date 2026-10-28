"use client";

import { useSyncExternalStore } from "react";

import { formatearHora } from "@/shared/tiempo/formato";

function suscribir(avisar: () => void) {
  const id = setInterval(avisar, 10_000);
  return () => clearInterval(id);
}

const minutoActual = () => Math.floor(Date.now() / 60_000);

/** Hora actual (HH:mm) que se actualiza sola; "--:--" hasta hidratar. */
export function RelojActual({ className }: { className?: string }) {
  const minuto = useSyncExternalStore(suscribir, minutoActual, () => 0);
  return (
    <time className={className} aria-label="Hora actual">
      {minuto === 0
        ? "--:--"
        : formatearHora(new Date(minuto * 60_000).toISOString())}
    </time>
  );
}
