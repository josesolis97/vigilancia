type ApiStorage = {
  persisted(): Promise<boolean>;
  persist(): Promise<boolean>;
};

export type ResultadoPersistencia = "concedida" | "denegada" | "no_soportada";

/** Pide al navegador que no desaloje la cola de IndexedDB (R6.7). Nunca lanza. */
export async function solicitarPersistencia(
  storage: ApiStorage | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator as unknown as { storage?: ApiStorage }).storage,
): Promise<ResultadoPersistencia> {
  if (!storage?.persist || !storage.persisted) return "no_soportada";
  try {
    if (await storage.persisted()) return "concedida";
    return (await storage.persist()) ? "concedida" : "denegada";
  } catch {
    return "denegada";
  }
}

type ApiSw = { register(url: string, o: { scope: string }): Promise<unknown> };

/** Registra el service worker del shell offline. Devuelve si quedo registrado. */
export async function registrarServiceWorker(
  sw: ApiSw | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator as unknown as { serviceWorker?: ApiSw }).serviceWorker,
): Promise<boolean> {
  if (!sw) return false;
  try {
    await sw.register("/sw.js", { scope: "/" });
    return true;
  } catch {
    return false;
  }
}
