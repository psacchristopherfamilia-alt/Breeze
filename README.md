# Breeze

Plataforma de reservas multi-salón para **barberías, salones y estética/spa** en **Turks and Caicos**.
Zona horaria `America/Grand_Turk` · USD · Inglés y español.

## Partes
1. **App del cliente** (mobile-first): buscar salones por nombre, tipo y zona; elegir servicios y profesional; reservar en huecos reales; cancelar o reprogramar. Admite invitados (turistas) sin cuenta.
2. **Panel del salón**: profesionales con color único, servicios, duraciones, buffers, precios, horarios, días libres, citas por teléfono, agenda filtrada por profesional/color. Multi-sucursal.
3. **Breeze Live** (`/live/[salonId]`): pantalla de kiosco en tiempo real con la agenda del día y alertas de citas nuevas con el color del profesional.

## Stack
Next.js (App Router) · TypeScript · Tailwind CSS · Supabase (Auth, Postgres, Realtime, Edge Functions, pg_cron).

## Estado
**En producción** con Supabase: módulos 1–7 terminados (base de datos, acceso, reservas, panel del salón, Breeze Live, recordatorios por correo y cobro manual), además de reseñas, fotos, términos y privacidad. Plan en [`docs/PLAN.md`](docs/PLAN.md).

Sin las variables de Supabase la app arranca en **modo prototipo** con datos falsos, útil para demostraciones.

### Ver el prototipo
```bash
pnpm install
pnpm dev            # abre http://localhost:3000
```

| Ruta | Qué es |
|---|---|
| `/` | Índice del prototipo |
| `/explore` | App del cliente: búsqueda por nombre, tipo y zona |
| `/s/coral-salon` | Reserva: servicios → profesional → día y hora → datos → confirmación |
| `/me` | Mis citas: cancelar / reprogramar (respeta la ventana de cancelación) |
| `/dashboard` | Panel del salón: agenda por columnas y colores, filtro, citas por teléfono |
| `/dashboard/professionals` | Profesionales con color único |
| `/live/coral-salon` | Breeze Live (kiosco) |

Demo en tiempo real: abre `/live/coral-salon` en una pestaña y reserva en Coral Salon desde otra; la alerta aparece al instante.
Los datos son falsos y se guardan en el navegador (`localStorage` + `BroadcastChannel`).

## Comandos
```bash
pnpm install          # instalar dependencias
pnpm dev              # servidor de desarrollo (http://localhost:3000)
pnpm typecheck        # comprobación de tipos
pnpm test             # tests unitarios (Vitest)
pnpm test:db          # doble reserva + RLS + integridad contra Postgres real (necesita supabase start)
pnpm exec supabase start     # Supabase local (Docker)
pnpm exec supabase db reset  # aplicar migraciones
pnpm db:types                # regenerar src/types/database.ts (sin Docker)
```

## Configuración
Copia `.env.example` a `.env.local` y rellena los valores. **Nunca** subas secretos al repositorio.

- **Sin** `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` → **modo prototipo**: datos falsos y sin login.
- **Con** ellas → login real; `/dashboard`, `/me`, `/pro` y `/onboarding` exigen sesión (`src/proxy.ts`).

### Acceso (módulo 2)
| Ruta | Qué es |
|---|---|
| `/login` | Entrar (correo + contraseña) |
| `/signup` | Cuenta de cliente (nombre, correo, móvil, contraseña) |
| `/signup/salon` | Alta de negocio: dueño + organización + 1.ª sucursal + 14 días de prueba |
| `/check-email` | Aviso de confirmación de correo |
| `/auth/callback` | Enlace del correo; termina el alta del salón si quedó pendiente |
| `/invite/[token]` | Aceptar invitación de profesional/admin |

### Reservas (módulo 3)
| Ruta | Qué es |
|---|---|
| `/explore` | Salones publicados (Supabase) o de demo (prototipo) |
| `/s/[slug]` | Reservar: huecos reales calculados con horario + citas + buffer |
| `/s/[slug]?reschedule=<id>` / `?rt=<token>` | Reprogramar (con sesión / invitado) |
| `/me` | Mis citas: cancelar o reprogramar dentro de la ventana del salón |
| `/b/[token]` | Enlace privado del invitado para ver, cancelar o reprogramar |

### Panel del salón (módulo 4)
| Ruta | Quién | Qué es |
|---|---|---|
| `/dashboard` | dueño, admin, profesional | Agenda del día por columnas y colores; citas por teléfono; completada / no-show / cancelar. El profesional solo ve su columna. |
| `/dashboard/professionals` | dueño, admin | Alta/edición con color único, horario semanal, servicios, días libres e invitación con enlace |
| `/dashboard/services` | dueño, admin | Servicios con duración, tiempo de preparación y precio (EN/ES) |
| `/dashboard/settings` | dueño, admin | Publicar/ocultar, datos, políticas (cancelación, antelación, bloqueo por ausencias) y cierres |

La sucursal activa se guarda en una cookie (`breeze-salon`) y se cambia desde el menú lateral.

### Breeze Live (módulo 5)
1. En la TV o tablet del salón abre `/live/<slug-del-salón>` (p. ej. `/live/coral-salon`). Muestra un **código de 6 dígitos**.
2. En el panel: **Ajustes → Pantallas Breeze Live**, escribe el código → la pantalla muestra la agenda del día.
3. Las citas nuevas aparecen al instante (Supabase Realtime, canal privado `live:<salon_id>`) con el color del profesional. Sonido opcional (botón del altavoz).
4. Desde el mismo panel se puede **desconectar** una pantalla; deja de recibir datos al momento.

La pantalla solo recibe "Nombre I.", servicio y hora: el recorte lo hace la base de datos.

### Recordatorios (módulo 6)
- Cada reserva encola sola: **confirmación**, **recordatorios** (24 h y 2 h antes, configurable en Ajustes) y avisos de **cambio de hora** o **cancelación**. Un mensaje por reserva, firmado **"— Breeze"**, en el idioma del cliente.
- Canal: hoy **solo correo** (el cliente sin correo no recibe recordatorios y la reserva lo avisa). WhatsApp y SMS están preparados (WhatsApp → SMS → correo) y se activan cuando haya claves de Twilio y plantillas aprobadas. Hasta 3 intentos con espera.
- Proveedores (`.env.local`): `NOTIFICATIONS_PROVIDER=console` (se imprime en el log) o `live` (Resend para correo; Twilio para SMS/WhatsApp, solo los que tengan claves).
- Worker: `GET/POST /api/cron/notifications` con `Authorization: Bearer <CRON_SECRET>`, cada minuto (vacía la cola por lotes, máx. 8 mensajes por segundo). Programarlo con `supabase/snippets/schedule-notifications.sql` (pg_cron + pg_net) o con el cron del hosting.
- WhatsApp en producción: Meta exige **plantillas aprobadas** para mensajes iniciados por el negocio; hay que registrarlas en Twilio antes de activarlo.

**Datos de demo** (`supabase/seed.sql`, se cargan con `supabase db reset`): 3 salones, 8 profesionales; dueño `owner@breeze.demo` / `breeze-demo-2026`.

### Cobro (módulo 7)
Stripe no opera en Turks and Caicos: el cobro es manual (transferencia o efectivo).
- Cada negocio nuevo tiene **14 días de prueba**. Los planes y precios viven en la tabla `plans` (se cambian sin desplegar).
- El dueño ve su plan, importe, vencimiento y datos para pagar en **Panel → Plan**.
- En **`/admin`** (rol `platform_admin`) generas la factura, registras el pago (método y referencia), extiendes o suspendes.
- Sin pago: a los 7 días del vencimiento pasa a `past_due` (aviso) y a los 14 a `suspended` (se apaga la reserva en línea y Breeze Live; nunca se borran datos).

## Reglas no negociables
- Sin doble reserva: exclusion constraint con rangos de tiempo en Postgres.
- Disponibilidad = duración del servicio + horario del profesional + citas existentes. UTC en BD, `America/Grand_Turk` en pantalla.
- Pantallas públicas: solo nombre + inicial del apellido. Nunca teléfono ni correo.
- El color de un profesional siempre va con su nombre o iniciales.
- Aislamiento entre salones con Row Level Security.
- Recordatorios automáticos firmados como Breeze (correo; SMS/WhatsApp preparados).
