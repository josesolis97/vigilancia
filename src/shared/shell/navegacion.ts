import {
  Building2,
  ClipboardCheck,
  FileBarChart,
  LayoutDashboard,
  MapPinned,
  Megaphone,
  Settings,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";

export type RolPanel = "supervisor" | "admin";

export type ItemNavegacion = {
  etiqueta: string;
  href: string;
  icono: LucideIcon;
  habilitado: boolean;
  soloAdmin?: boolean;
  /** Solo para el operador de la plataforma (dueno del SaaS). */
  soloPlataforma?: boolean;
};

export const ITEMS_PANEL: ItemNavegacion[] = [
  {
    etiqueta: "Inicio",
    href: "/panel",
    icono: LayoutDashboard,
    habilitado: true,
  },
  {
    etiqueta: "Objetivos",
    href: "/panel/objetivos",
    icono: MapPinned,
    habilitado: true,
  },
  {
    etiqueta: "Fichajes",
    href: "/panel/fichajes",
    icono: Timer,
    habilitado: true,
  },
  {
    etiqueta: "Rondas",
    href: "/panel/rondas",
    icono: ClipboardCheck,
    habilitado: true,
  },
  {
    etiqueta: "Novedades",
    href: "/panel/novedades",
    icono: Megaphone,
    habilitado: true,
  },
  {
    etiqueta: "Reportes",
    href: "/panel/reportes",
    icono: FileBarChart,
    habilitado: true,
  },
  {
    etiqueta: "Usuarios",
    href: "/panel/usuarios",
    icono: Users,
    habilitado: true,
    soloAdmin: true,
  },
  {
    etiqueta: "Configuración",
    href: "/panel/configuracion",
    icono: Settings,
    habilitado: true,
    soloAdmin: true,
  },
  {
    etiqueta: "Plataforma",
    href: "/panel/plataforma",
    icono: Building2,
    habilitado: true,
    soloPlataforma: true,
  },
];

export function itemsVisibles(
  items: ItemNavegacion[],
  rol: RolPanel,
  plataforma = false,
): ItemNavegacion[] {
  return items.filter(
    (i) =>
      (!i.soloAdmin || rol === "admin") && (!i.soloPlataforma || plataforma),
  );
}

/** Inicio solo coincide exacto; el resto de las secciones, tambien en subrutas. */
export function esRutaActiva(pathname: string, href: string): boolean {
  if (href === "/panel") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export type Miga = { etiqueta: string; href: string };

const ETIQUETAS_SEGMENTO: Record<string, string> = {
  objetivos: "Objetivos",
  qr: "Códigos QR",
  configuracion: "Configuración",
  marca: "Marca",
  fichajes: "Fichajes",
  rondas: "Rondas",
  ejecuciones: "Ejecuciones",
  nuevo: "Nuevo plan",
  novedades: "Novedades",
  reportes: "Reportes",
  usuarios: "Usuarios",
  plataforma: "Plataforma",
};

const COLECCIONES = new Set([
  "objetivos",
  "rondas",
  "ejecuciones",
  "novedades",
]);

function etiquetaDe(segmento: string, anterior: string | undefined): string {
  const conocida = ETIQUETAS_SEGMENTO[segmento];
  if (conocida) return conocida;
  // Un segmento desconocido tras una coleccion es el id de un recurso.
  if (anterior && COLECCIONES.has(anterior)) return "Detalle";
  const texto = segmento.replace(/-/g, " ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Migas de pan derivadas de la ruta del panel (la ultima es la pagina actual). */
export function migasDe(pathname: string): Miga[] {
  const segmentos = pathname.split("/").filter(Boolean).slice(1);
  const migas: Miga[] = [{ etiqueta: "Inicio", href: "/panel" }];
  let ruta = "/panel";
  segmentos.forEach((s, i) => {
    ruta += `/${s}`;
    migas.push({ etiqueta: etiquetaDe(s, segmentos[i - 1]), href: ruta });
  });
  return migas;
}
