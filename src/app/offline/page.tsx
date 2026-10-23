import type { Metadata } from "next";

import { ShellOffline } from "@/features/offline-sync/ui/shell-offline";

export const metadata: Metadata = { title: "Sin conexión" };

// Documento estatico que precachea el service worker: se entrega cuando /guardia o /q no
// se pueden pedir al servidor. Todo el contenido sale de IndexedDB.
export default function PaginaOffline() {
  return <ShellOffline />;
}
