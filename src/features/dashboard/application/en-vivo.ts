/**
 * Actualizacion casi en tiempo real del panel (R7.2): Supabase Realtime avisa de cada cambio
 * y el panel vuelve a consultar; ademas se sondea cada <= 30 s por si el socket cae, asi el
 * panel nunca queda desactualizado sin recargar a mano. Sin dependencias de React: la logica
 * (agrupar rafagas, no solapar consultas, estado de conexion) se prueba con timers falsos.
 */

/** Tope de la espera entre consultas de respaldo (R7.2: polling <= 30 s). */
export const INTERVALO_SONDEO_MS = 30_000;
/** Los eventos que llegan juntos (p. ej. una novedad con su ronda) valen una sola consulta. */
export const AGRUPAR_EVENTOS_MS = 800;

/** Tablas cuyo cambio mueve el panel; la RLS decide que eventos recibe cada usuario. */
export const TABLAS_PANEL = [
  "novedad",
  "escaneo",
  "fichaje",
  "ronda_ejecucion",
] as const;

export type EstadoEnVivo = "en_vivo" | "sondeo";

/** Se suscribe a los cambios; devuelve como cancelar. `alEstado(true)` = socket conectado. */
export type Suscripcion = (
  alCambio: () => void,
  alEstado: (conectado: boolean) => void,
) => () => void;

export function iniciarEnVivo(o: {
  refrescar: () => Promise<void>;
  suscribir?: Suscripcion;
  intervaloMs?: number;
  alEstado?: (estado: EstadoEnVivo) => void;
  alError?: (error: unknown) => void;
}): () => void {
  const intervalo = Math.min(
    o.intervaloMs ?? INTERVALO_SONDEO_MS,
    INTERVALO_SONDEO_MS,
  );
  let detenido = false;
  let enCurso = false;
  let repetir = false;
  let temporizadorEvento: ReturnType<typeof setTimeout> | null = null;
  let ultimoEstado: EstadoEnVivo | null = null;

  const estado = (e: EstadoEnVivo) => {
    if (e === ultimoEstado) return;
    ultimoEstado = e;
    o.alEstado?.(e);
  };

  async function ejecutar(): Promise<void> {
    if (detenido) return;
    // Una consulta a la vez: si hay una en curso, se repite apenas termine.
    if (enCurso) {
      repetir = true;
      return;
    }
    enCurso = true;
    try {
      await o.refrescar();
    } catch (e) {
      o.alError?.(e);
    } finally {
      enCurso = false;
    }
    if (repetir && !detenido) {
      repetir = false;
      await ejecutar();
    }
  }

  const alCambio = () => {
    if (detenido || temporizadorEvento !== null) return;
    temporizadorEvento = setTimeout(() => {
      temporizadorEvento = null;
      void ejecutar();
    }, AGRUPAR_EVENTOS_MS);
  };

  estado("sondeo");
  let cancelar: (() => void) | undefined;
  try {
    cancelar = o.suscribir?.(alCambio, (conectado) => {
      const antes = ultimoEstado;
      estado(conectado ? "en_vivo" : "sondeo");
      // Lo ocurrido entre cargar la pagina y estar suscripto (o durante una caida) no llego
      // por el socket: al conectar se consulta una vez.
      if (conectado && antes !== "en_vivo") alCambio();
    });
  } catch {
    estado("sondeo");
  }

  const sondeo = setInterval(() => void ejecutar(), intervalo);
  const alVisibilidad = () => {
    if (document.visibilityState === "visible") void ejecutar();
  };
  const hayDocumento = typeof document !== "undefined";
  if (hayDocumento) {
    document.addEventListener("visibilitychange", alVisibilidad);
  }

  return () => {
    detenido = true;
    clearInterval(sondeo);
    if (temporizadorEvento !== null) clearTimeout(temporizadorEvento);
    if (hayDocumento) {
      document.removeEventListener("visibilitychange", alVisibilidad);
    }
    cancelar?.();
  };
}

/** Lo minimo del cliente Supabase que usa la suscripcion (inyectable para tests). */
export type ClienteRealtime = {
  auth: {
    getSession(): Promise<{
      data: { session: { access_token: string } | null };
    }>;
  };
  realtime: { setAuth(token?: string): Promise<unknown> | unknown };
  channel(nombre: string): CanalRealtime;
  removeChannel(canal: CanalRealtime): Promise<unknown> | unknown;
};

type CanalRealtime = {
  on(
    tipo: "postgres_changes",
    filtro: { event: "*"; schema: "public"; table: string },
    fn: () => void,
  ): CanalRealtime;
  subscribe(fn: (estado: string) => void): CanalRealtime;
};

/**
 * Suscripcion a los cambios de las tablas del panel. Primero autentica el socket con el JWT
 * de la sesion: sin el, Realtime evalua la RLS como anonimo y no entrega nada.
 */
export function suscribirCambiosPanel(cliente: ClienteRealtime): Suscripcion {
  return (alCambio, alEstado) => {
    let cerrado = false;
    let canal: CanalRealtime | null = null;
    void (async () => {
      const { data } = await cliente.auth.getSession();
      if (cerrado) return;
      if (!data.session) {
        alEstado(false);
        return;
      }
      await cliente.realtime.setAuth(data.session.access_token);
      if (cerrado) return;
      const c = cliente.channel(`panel-${crypto.randomUUID()}`);
      for (const table of TABLAS_PANEL) {
        c.on("postgres_changes", { event: "*", schema: "public", table }, () =>
          alCambio(),
        );
      }
      canal = c.subscribe((estado) => alEstado(estado === "SUBSCRIBED"));
    })().catch(() => alEstado(false));
    return () => {
      cerrado = true;
      if (canal) void cliente.removeChannel(canal);
    };
  };
}
