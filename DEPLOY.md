# ATHLETE OS: versión móvil independiente

La publicación está pendiente. Tailscale sigue dependiendo del Mac.

## Render gratuito + Supabase

1. Publicar solo el código en un repositorio privado. Nunca incluir data/, bases de datos, capturas, copias de seguridad ni archivos .env.
2. Conectar Render únicamente a ese repositorio y crear un Blueprint desde render.yaml: plan Free, sin disco de pago.
3. Configurar DATABASE_URL como secreto en Render usando la conexión de Supabase Session pooler (IPv4). REQUIRE_DATABASE_URL=1 evita arrancar accidentalmente con una base temporal. No guardar esta dirección en GitHub ni enviarla por chat.
4. Render proporciona HTTPS y RENDER_EXTERNAL_URL. La aplicación utiliza ese origen automáticamente. Mantener TRUST_PROXY=1 y el registro por invitación.
5. Migrar las cuentas y actividades existentes con migrate_to_cloud.py: primero comprobación sin --apply, después copia a un destino vacío. El origen permanece intacto. No se migran sesiones ni secretos de Strava; se conserva el acceso con la contraseña existente.
6. Comprobar los totales, inicio de sesión, separación de cuentas y persistencia tras reiniciar antes de usar la nube como versión principal.
7. Configurar el dominio nuevo en Strava y autorizar la conexión desde el perfil.
8. Abrir la dirección HTTPS en Safari del iPhone y elegir Compartir → Añadir a pantalla de inicio. Una vez publicada, no depende del Mac.

Render gratuito se duerme tras 15 minutos sin uso; la primera apertura puede tardar alrededor de un minuto. Supabase gratuito tiene límites y puede pausarse tras inactividad prolongada. Conservar copias de seguridad. No contratar servicios de pago sin autorización.

El correo de bienvenida no está configurado. No se enviará hasta disponer de un servicio compatible.

## Comprobaciones locales

PORT=8876 python3 server.py
python3 -m unittest discover -s tests -v

Las pruebas deben usar bases temporales y DATABASE_URL vacío. La integración real con PostgreSQL se comprobará antes de dar por terminada la publicación.
