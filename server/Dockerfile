# Orion Invest · ORION NOVA CLOUD
# Se construye desde la raíz del repo (docker-compose.yml ya lo hace con context: ..)
FROM denoland/deno:2.1.4

WORKDIR /app
COPY supabase/functions/invest ./supabase/functions/invest
COPY server ./server
# Descarga las dependencias al construir la imagen (no en cada arranque)
RUN deno cache server/main.ts server/usuario.ts && chmod +x server/entrada.sh && chown -R deno:deno /deno-dir

USER deno
EXPOSE 8080
ENTRYPOINT ["/app/server/entrada.sh"]
CMD ["servidor"]
