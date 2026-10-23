#!/usr/bin/env bash
# Sube el codigo de un ref de git al servidor y levanta la app con docker compose.
# Se corre DESDE TU PC (Git Bash o WSL), dentro del repo. Idempotente: se puede repetir.
#
# Uso:
#   deploy/subir.sh                  # despliega HEAD
#   deploy/subir.sh v1.0.0           # despliega un tag/rama/commit
#   deploy/subir.sh --solo-codigo    # solo sube y descomprime el codigo (para el primer deploy:
#                                    # configurar-servidor.sh necesita las migraciones)
#
# Variables opcionales: SERVIDOR (default root@194.163.139.124), CLAVE (default ~/.ssh/id_ed25519_vigilancia)
set -euo pipefail

SERVIDOR="${SERVIDOR:-root@194.163.139.124}"
CLAVE="${CLAVE:-$HOME/.ssh/id_ed25519_vigilancia}"
DOMINIO="app.castecnologia.com.ar"
REF="HEAD"
SOLO_CODIGO=0

for arg in "$@"; do
  case "$arg" in
    --solo-codigo) SOLO_CODIGO=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    -*) echo "Opcion desconocida: $arg" >&2; exit 2 ;;
    *) REF="$arg" ;;
  esac
done

[ -f "$CLAVE" ] || { echo "No existe la clave SSH: $CLAVE" >&2; exit 1; }
git rev-parse --git-dir >/dev/null 2>&1 || { echo "Corre este script dentro del repo." >&2; exit 1; }
SHA="$(git rev-parse --short=10 "$REF^{commit}")"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "AVISO: hay cambios sin commitear; se despliega el commit $SHA, NO el working tree."
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
ARCHIVO="$TMP/src-$SHA.tar.gz"
echo "==> git archive de $REF ($SHA)"
git archive --format=tar.gz -o "$ARCHIVO" "$REF"

SSH_OPTS=(-i "$CLAVE" -o IdentitiesOnly=yes)
echo "==> Subiendo a $SERVIDOR:/opt/vigilancia/incoming/"
ssh "${SSH_OPTS[@]}" "$SERVIDOR" 'mkdir -p /opt/vigilancia/incoming'
scp "${SSH_OPTS[@]}" "$ARCHIVO" "$SERVIDOR:/opt/vigilancia/incoming/src-$SHA.tar.gz"

echo "==> Ejecutando el despliegue en el servidor"
ssh "${SSH_OPTS[@]}" "$SERVIDOR" bash -s -- "$SHA" "$SOLO_CODIGO" "$DOMINIO" <<'REMOTO'
set -euo pipefail
SHA="$1"; SOLO="$2"; DOMINIO="$3"
BASE=/opt/vigilancia
SUPA_ENV=/root/supabase-projec/supabase-project/.env

# Reemplazo atomico de /opt/vigilancia/src (queda src.previo como respaldo del codigo).
rm -rf "$BASE/src.nuevo"
mkdir -p "$BASE/src.nuevo"
tar -xzf "$BASE/incoming/src-$SHA.tar.gz" -C "$BASE/src.nuevo"
rm -rf "$BASE/src.previo"
[ -d "$BASE/src" ] && mv "$BASE/src" "$BASE/src.previo"
mv "$BASE/src.nuevo" "$BASE/src"
# Conserva solo los 3 ultimos archivos subidos.
ls -1t "$BASE"/incoming/src-*.tar.gz 2>/dev/null | tail -n +4 | xargs -r rm -f
echo "Codigo $SHA descomprimido en $BASE/src"

if [ "$SOLO" = "1" ]; then
  echo "--solo-codigo: listo. Siguiente: bash $BASE/src/deploy/configurar-servidor.sh --dry-run"
  exit 0
fi

[ -f "$BASE/app.secrets" ] || { echo "ERROR: falta $BASE/app.secrets. Corre antes deploy/configurar-servidor.sh" >&2; exit 1; }

# Lee UNA clave del .env de Supabase (nunca se hace `source`: tiene valores con espacios).
leer() {
  grep -E "^$1=" "$SUPA_ENV" | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//"
}
export NEXT_PUBLIC_SUPABASE_ANON_KEY NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_APP_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY="$(leer ANON_KEY)"
NEXT_PUBLIC_SUPABASE_URL="$(leer SUPABASE_PUBLIC_URL)"
NEXT_PUBLIC_APP_URL="https://$DOMINIO"
[ -n "$NEXT_PUBLIC_SUPABASE_ANON_KEY" ] || { echo "ERROR: ANON_KEY vacia en $SUPA_ENV" >&2; exit 1; }
[ -n "$NEXT_PUBLIC_SUPABASE_URL" ] || { echo "ERROR: SUPABASE_PUBLIC_URL vacia en $SUPA_ENV" >&2; exit 1; }
echo "Build args: URL=$NEXT_PUBLIC_SUPABASE_URL APP=$NEXT_PUBLIC_APP_URL (anon key leida, no se imprime)"

# Guarda la imagen actual como `previo` para poder volver atras.
if docker image inspect vigilancia-app:latest >/dev/null 2>&1; then
  docker tag vigilancia-app:latest vigilancia-app:previo
fi

docker compose -f "$BASE/src/deploy/docker-compose.yml" up -d --build
docker tag vigilancia-app:latest "vigilancia-app:$SHA"
docker image prune -f >/dev/null

echo "==> Esperando el healthcheck"
for i in $(seq 1 30); do
  estado="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}sin-healthcheck{{end}}' vigilancia-app 2>/dev/null || echo ausente)"
  [ "$estado" = "healthy" ] && break
  sleep 2
done
echo "Healthcheck: $estado"

echo "==> docker ps"
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'

echo "==> HTTP de https://$DOMINIO/login (puede tardar unos segundos la primera vez por el certificado)"
codigo=000
for i in $(seq 1 10); do
  codigo="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$DOMINIO/login" || true)"
  [ "$codigo" = "200" ] && break
  sleep 3
done
echo "HTTP $codigo"
[ "$codigo" = "200" ] || { echo "AVISO: no respondio 200. Mira: docker logs --tail 50 vigilancia-app y docker logs --tail 50 traefik" >&2; exit 1; }
REMOTO
