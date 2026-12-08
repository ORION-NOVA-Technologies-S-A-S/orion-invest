# Orion Invest en ORION NOVA CLOUD (servidor propio)

Con esto, Orion Invest deja de depender de Supabase. Funciona en la máquina virtual Ubuntu de Orion Nova y queda en
**https://api-invest.orionnovatechnologies.com**.

| Pieza | En Supabase (antes) | En ORION NOVA CLOUD (ahora) |
|---|---|---|
| Base de datos | PostgreSQL de Supabase | PostgreSQL 17 en Docker (`orion_invest`, una base solo para esta app) |
| Backend | Edge Function `invest` | El mismo código (`app.ts`) corriendo con Deno en Docker |
| Inicio de sesión | Supabase Auth | Propio: contraseñas con PBKDF2 y sesiones firmadas (`server/auth.ts`) |
| Claves de Alpaca | Secretos de Supabase | Archivo `server/.env` en la máquina (nunca en GitHub) |
| Salida a internet | Supabase | Cloudflare Tunnel |

Supabase queda como **respaldo**: si el servidor propio está apagado, abre la web con `?servidor=supabase`
(y con `?servidor=orion` para volver).

## 1. Instalar (una sola vez, en la máquina virtual)

```bash
git clone https://github.com/ORION-NOVA-Technologies-S-A-S/orion-invest.git
cd orion-invest/server
cp .env.example .env
nano .env          # llena DB_PASSWORD, JWT_SECRET y las claves de Alpaca
docker compose up -d --build
curl http://localhost:8090/salud     # debe responder {"ok":true,...}
```

Para generar `DB_PASSWORD` y `JWT_SECRET`: `openssl rand -hex 24` y `openssl rand -hex 32`.

## 2. Crear tu usuario (o cambiar tu contraseña)

```bash
docker compose run --rm api usuario tu@correo.com --nombre "Carlos"
```

Te pide la contraseña sin mostrarla en pantalla (mínimo 10 caracteres, con letras y números). Si el usuario ya existe,
le cambia la contraseña y cierra sus sesiones abiertas. También puedes cambiarla desde la web, con el botón
**Contraseña** junto a **Salir**.

## 2b. Recuperar contraseña por correo

En la pantalla de inicio está **¿Olvidaste tu contraseña?**: llega un enlace al correo que sirve una vez y vence en
30 minutos. Para que el servidor pueda enviar correos desde el Gmail de la empresa:

1. Entra a myaccount.google.com con `orion.nova.techno@gmail.com` → **Seguridad** → activa la
   **Verificación en 2 pasos**.
2. Busca **Contraseñas de aplicaciones**, crea una llamada `Orion Invest` y copia las 16 letras.
3. En `server/.env` llena `SMTP_PASS=` con esas 16 letras (sin espacios) y revisa `SMTP_USER`.
4. Reinicia: `docker compose up -d`.

## 3. Publicarlo en internet con Cloudflare Tunnel

En Cloudflare → **Zero Trust → Networks → Tunnels**, abre el túnel que ya usa `api-alerta` y agrega un
**Public Hostname**:

| Campo | Valor |
|---|---|
| Subdomain | `api-invest` |
| Domain | `orionnovatechnologies.com` |
| Service | `HTTP` → `localhost:8090` |

Prueba: https://api-invest.orionnovatechnologies.com/salud

## 4. (Opcional) Traer los datos que había en Supabase

Así conservas la lista de seguimiento, el registro de órdenes y lo que NOVA aprendió.

1. En supabase.com, reactiva el proyecto **Carlos060801's Project** (botón **Restore project**).
2. Copia la cadena de conexión: **Connect → Session pooler** (con tu contraseña de la base).
3. Busca tu id de usuario en Supabase (**Authentication → Users**) y crea tu usuario aquí con ese mismo id:

   ```bash
   docker compose run --rm api usuario tu@correo.com --id TU_ID_DE_SUPABASE
   ```

4. Copia los datos (el comando usa PostgreSQL 17 desde Docker; no hay que instalar nada):

   ```bash
   docker run --rm postgres:17 pg_dump "CADENA_DE_SUPABASE" --data-only --schema=invest \
     --exclude-table=invest.allowed_users > datos-supabase.sql
   docker compose exec -T db psql -U orion_invest -d orion_invest < datos-supabase.sql
   rm datos-supabase.sql
   ```

Si no lo haces, la app arranca igual: NOVA vuelve a estudiar el mercado la primera vez que la abras.

## Uso diario

| Para | Comando (en `server/`) |
|---|---|
| Ver si está prendido | `docker compose ps` |
| Ver errores | `docker compose logs -f api` |
| Actualizar después de un cambio en GitHub | `git pull && docker compose up -d --build` |
| Apagar | `docker compose down` (los datos se conservan) |
| Copia de seguridad | `docker compose exec -T db pg_dump -U orion_invest orion_invest > respaldo.sql` |

La máquina virtual tiene que estar prendida para que la app funcione. Docker vuelve a arrancar los servicios solo
cuando la máquina se reinicia (`restart: unless-stopped`).

## Seguridad

- La base no tiene puertos abiertos: solo la API la ve, dentro de la red interna de Docker.
- La API escucha solo en `127.0.0.1`, así que a internet sale únicamente por Cloudflare Tunnel (HTTPS).
- Después de 5 intentos fallidos de contraseña, bloquea los intentos por 15 minutos.
- Si cambias la contraseña, se cierran todas las sesiones anteriores.
- `server/.env` nunca se sube a GitHub (está en `.gitignore`, y `gitleaks` lo vigila en el CI).
