#!/bin/sh
# "servidor" arranca la API; "usuario <correo>" crea un usuario o cambia su contraseña.
set -e
PERMISOS="--allow-net --allow-env --allow-sys --allow-read=/app,/deno-dir"
case "$1" in
  servidor) exec deno run $PERMISOS /app/server/main.ts ;;
  usuario)  shift; exec deno run $PERMISOS /app/server/usuario.ts "$@" ;;
  *)        exec "$@" ;;
esac
