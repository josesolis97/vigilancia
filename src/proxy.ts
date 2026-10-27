import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  decidirAcceso,
  esRolUsuario,
  RUTA_CAMBIAR_CLAVE,
  rutaInicial,
} from "@/features/auth/domain/acceso";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/shared/supabase/entorno";

// Next 16: `proxy` reemplaza a `middleware`. Protege /guardia y /panel por rol (R1.1, R1.5), fuerza /cambiar-clave si hay clave temporal y redirige `/`.
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) =>
          respuesta.cookies.set(name, value, options),
        );
      },
    },
  });

  // getClaims valida el JWT; el rol viene del Custom Access Token Hook.
  const { data } = await supabase.auth.getClaims();
  const rolClaim = data?.claims?.rol;
  const rol = esRolUsuario(rolClaim) ? rolClaim : null;
  const debeCambiarClave = data?.claims?.debe_cambiar_clave === true;
  const plataforma = data?.claims?.plataforma === true;

  // La raiz no tiene contenido: va a la pantalla inicial del rol o al login.
  // Se copian las cookies por si getClaims acaba de refrescar la sesion.
  if (request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = rol ? rutaInicial(rol, debeCambiarClave) : "/login";
    url.search = "";
    const redireccion = NextResponse.redirect(url);
    respuesta.cookies
      .getAll()
      .forEach((cookie) => redireccion.cookies.set(cookie));
    return redireccion;
  }

  switch (
    decidirAcceso(request.nextUrl.pathname, rol, debeCambiarClave, plataforma)
  ) {
    case "cambiar-clave": {
      const url = request.nextUrl.clone();
      url.pathname = RUTA_CAMBIAR_CLAVE;
      url.search = "";
      return NextResponse.redirect(url);
    }
    case "login": {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    case "denegar":
      return new NextResponse("Acceso denegado", { status: 403 });
    default:
      return respuesta;
  }
}

export const config = {
  matcher: ["/", "/guardia/:path*", "/panel/:path*", "/cambiar-clave"],
};
