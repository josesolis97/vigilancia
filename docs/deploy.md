# Deploy a produccion

App: `https://app.castecnologia.com.ar` (Traefik + Cloudflare Full strict).
Servidor: `194.163.139.124`. Supabase self-hosted en `/root/supabase-projec/supabase-project` (el "projec" es real).

Hay 4 scripts en `deploy/`:

| Script | Donde se corre | Para que |
| --- | --- | --- |
| `subir.sh` | tu PC (Git Bash o WSL) | sube el codigo, construye la imagen y levanta la app |
| `configurar-servidor.sh` | el servidor, como root | secretos, migraciones, Vault y jobs de cron (una vez, repetible) |
| `verificar.sh` | el servidor | chequeos de salud de solo lectura |
| `docker-compose.yml` | lo usa `subir.sh` | servicio `vigilancia-app` detras de Traefik |

## Requisitos previos

- Clave SSH `~/.ssh/id_ed25519_vigilancia` autorizada en el servidor (usuario root).
- Todo commiteado: `subir.sh` despliega un commit (`git archive`), no tu working tree.
- DNS de `app.castecnologia.com.ar` apuntando al servidor via Cloudflare (ya esta).
- Cloudflare en Full (strict). Traefik pide el certificado con el desafio HTTP: el puerto 80 tiene que llegar a Traefik.

## Primer deploy (en este orden)

El orden importa: `configurar-servidor.sh` necesita las migraciones, que viajan con el codigo, y la app
necesita el archivo de secretos que crea `configurar-servidor.sh`.

1. **Subir solo el codigo** (desde tu PC, en la raiz del repo):
   ```bash
   deploy/subir.sh --solo-codigo
   ```
2. **Dry-run de la configuracion** (en el servidor). No cambia nada: muestra que migraciones faltan, que se adoptaria y que secretos se crearian.
   ```bash
   ssh -i ~/.ssh/id_ed25519_vigilancia root@194.163.139.124
   bash /opt/vigilancia/src/deploy/configurar-servidor.sh --dry-run
   ```
   Lee el resultado entero. Si dice **ESTADO AMBIGUO**, el script se detuvo a proposito: no sigas, resolve esa migracion a mano (o pasame el reporte).
3. **Aplicar** (mismo servidor), solo si el dry-run te cierra:
   ```bash
   bash /opt/vigilancia/src/deploy/configurar-servidor.sh
   ```
   Hace un `pg_dump` en `/root/backups-vigilancia/` antes de tocar la base, aplica solo las migraciones faltantes (cada una en su transaccion), guarda los secretos del cron en Vault y verifica jobs, `pg_net`, realtime y Storage.
4. **Construir y levantar** (desde tu PC):
   ```bash
   deploy/subir.sh
   ```
   Al final imprime `docker ps` y el HTTP de `/login` (esperado 200).
5. **Verificar** (en el servidor):
   ```bash
   bash /opt/vigilancia/src/deploy/verificar.sh
   ```
   Los jobs de cron tardan hasta 15 min en tener su primera corrida: antes de eso la ultima corrida sale como aviso, no como error.

## Actualizar mas adelante

```bash
git commit ...                 # lo que quieras desplegar tiene que estar commiteado
deploy/subir.sh                # o: deploy/subir.sh <tag|rama|commit>
```

Si el cambio trae migraciones nuevas: despues de `deploy/subir.sh --solo-codigo`, corre `configurar-servidor.sh --dry-run` y luego sin `--dry-run` (aplica solo las nuevas), y recien ahi `deploy/subir.sh`.
Si agregas una migracion, agrega tambien su caso en la funcion `sondas()` de `configurar-servidor.sh` (sin eso se confia solo en `schema_migrations`).

## Rollback

**App** (imagen anterior, `subir.sh` deja el tag `previo` y un tag por commit):
```bash
docker tag vigilancia-app:previo vigilancia-app:latest      # o vigilancia-app:<sha>
docker compose -f /opt/vigilancia/src/deploy/docker-compose.yml up -d --no-build
```

**Base de datos** (backup tomado por `configurar-servidor.sh` antes de cambiar nada):
```bash
ls -lh /root/backups-vigilancia/
# Restaurar solo el schema public (lo que tocan nuestras migraciones):
docker exec -i supabase-db pg_restore -U postgres -d postgres -n public --clean --if-exists --no-owner \
  < /root/backups-vigilancia/pre-deploy-YYYYMMDD-HHMMSS.dump
```
Ojo: las politicas de `storage.objects`, los jobs de `cron` y la publicacion realtime viven fuera de `public`; un restore parcial no los revierte. Parar la app antes (`docker stop vigilancia-app`) y pensarlo dos veces: es destructivo.

## Operador de la plataforma (multi-empresa)

El operador (dueno del SaaS) da de alta y suspende empresas cliente desde
`/panel/plataforma`. No se carga por migracion: se registra una vez por entorno, con un
usuario que ya tenga perfil en alguna empresa (la suya):

```bash
docker exec -i supabase-db psql -U postgres -c \
  "insert into public.operador_plataforma (usuario_id)
   select id from auth.users where email = 'EMAIL_DEL_OPERADOR'
   on conflict do nothing;"
```

El menu "Plataforma" aparece al volver a iniciar sesion (el claim sale del token). Para
quitar el rol: `delete from public.operador_plataforma where usuario_id = ...`.
Una empresa suspendida pierde el acceso al instante y no genera rondas; sus datos quedan.

## Donde viven los secretos

| Secreto | Donde |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` | `/opt/vigilancia/app.secrets` (chmod 600, solo en el servidor, solo en runtime) |
| Claves de Supabase (`ANON_KEY`, `SERVICE_ROLE_KEY`, `POSTGRES_PASSWORD`...) | `/root/supabase-projec/supabase-project/.env` (nunca `source`: tiene valores con espacios) |
| `cron_ejecuciones_url`, `cron_secret` | Vault de Postgres (los carga `configurar-servidor.sh`; `cron_secret` = `CRON_SECRET`) |
| `NEXT_PUBLIC_*` (URL y anon key) | se incrustan en la imagen en build; son publicos por diseno |

Los secretos nunca van al repo ni a la imagen. Si rotas `CRON_SECRET`, edita `app.secrets`, corre `configurar-servidor.sh` (actualiza Vault) y reinicia: `docker compose -f /opt/vigilancia/src/deploy/docker-compose.yml up -d --force-recreate`.

## Hardening

Estado al 2026-11-05:

- **Cloudflare obligatorio**: solo las IPs de Cloudflare pueden abrir conexiones a 80/443 por `eth0` (IPv4 e IPv6), asi que no se puede saltear Cloudflare entrando directo a la IP del servidor. Como Docker no pasa por UFW, el filtro va en la cadena `DOCKER-USER` (salta a `CLOUDFLARE-ORIGEN`). Lo aplica `/usr/local/sbin/firewall-cloudflare.sh` desde `firewall-cloudflare.service` (corre cada vez que arranca Docker), y `firewall-cloudflare.timer` lo vuelve a aplicar los domingos con los rangos de `https://www.cloudflare.com/ips-v4` y `ips-v6`. La ultima lista buena se guarda en `/etc/firewall-cloudflare/`. Para quitarlo: `firewall-cloudflare.sh --quitar`. Let's Encrypt usa el desafio HTTP, que llega a traves de Cloudflare, asi que no se ve afectado.
- **Studio**: no se publica en internet. `supabase-studio` tiene `traefik.enable=false` y escucha solo en `127.0.0.1:3000`. Se entra por Tailscale en `https://vmi3651989.tail34f0a4.ts.net:8443` (`tailscale serve`). `supabase.admcas.com.ar` ya no enruta a nada (404).
- **Panel de Traefik**: no se publica en internet (`panel.maxsitios.com` da 404). Entrypoint `panel` en `127.0.0.1:8081`, con usuario y contrasena, y se entra por Tailscale en `https://vmi3651989.tail34f0a4.ts.net:8444`. Config en `/opt/traefik/docker-compose.yml`.
- **API publica**: `api.admcas.com.ar`, y Traefik solo deja pasar `/auth/v1`, `/rest/v1`, `/storage/v1`, `/functions/v1`, `/realtime/v1`, `/graphql/v1` y `/.well-known/`.
- **Tailscale**: activo (IP del servidor `100.75.116.22`). Por ahi tambien se llega a Postgres y a la web de Traccar.
- **SSH**: solo con clave (`PasswordAuthentication no`, root solo con clave), en el puerto 8022. fail2ban vigila el 8022 (3 intentos en 10 min, baneo de 1 dia que se va duplicando).
- **UFW**: activo. Permite 80/443 (Traefik), 8022/tcp (SSH), 41641/udp (Tailscale) y todo lo que entra por `tailscale0`. Ojo: los puertos que publica Docker no pasan por UFW. Hoy son solo Traefik (80/443, filtrado por Cloudflare) y los puertos GPS de Traccar (5004-5232), que tienen que quedar abiertos para los equipos.
- **Actualizaciones de seguridad**: `unattended-upgrades` activo.
- **Backups**: `backup-vigilancia.timer` corre todos los dias a las 03:30 aprox. Arma un `.tar.zst` cifrado con gpg (base, roles, Storage, configuracion y secretos, y codigo) y lo sube a Google Drive (`gdrive:backups-vigilancia`, 30 dias). En el servidor quedan 7 dias en `/root/backups-vigilancia/diario`. Script: `/usr/local/sbin/backup-vigilancia.sh`. La clave de cifrado esta en `/root/.config/backup-vigilancia/clave`: sin una copia fuera del servidor, los backups de Drive no se pueden abrir.
- **SMTP**: `mail.castecnologia.com.ar:465`, remitente `no-reply@castecnologia.com.ar`. El mail de recuperacion de clave usa la plantilla `public/email/recuperar-clave.html` (variables `MAILER_TEMPLATES_RECOVERY` y `MAILER_SUBJECTS_RECOVERY`, agregadas a mano al `docker-compose.yml` de Supabase: revisarlas si se actualiza Supabase).

### Pendientes (TODO)

- **Copia de la clave de los backups** fuera del servidor (gestor de contrasenas).
- **Traccar fuera del backup**: `traccar-db` no entra en `backup-vigilancia.sh`. Sumarla cuando Traccar pase a produccion.
- **Revisar las claves SSH de root** (`/root/.ssh/authorized_keys`, hay 4) y sacar las que ya no se usen.
- **`gps.maxsitios.com` sin cabeceras de seguridad** (HSTS, X-Frame-Options, nosniff).
- **DNS**: borrar el registro `panel.maxsitios.com` en Cloudflare (ya no apunta a nada).

### Regla para los tests

- **La suite de tests NUNCA debe correr contra produccion.** Los tests de integracion y e2e crean y borran datos y usuarios; apuntan a la Supabase local (`supabase start`).
