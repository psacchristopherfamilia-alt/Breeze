# Recordatorios por WhatsApp: cómo encenderlos

Estado: **preparados y apagados**. Mientras `NEXT_PUBLIC_WHATSAPP_REMINDERS` no sea `on`, Breeze solo envía correo y los planes dicen «muy pronto».

## Qué hacen
- Confirmación, recordatorio, cambio de hora y cancelación, en inglés o español, con un botón a la cita.
- Solo a quien marca la casilla al reservar. Si responde **STOP**, no recibe más (de ningún salón).
- Solo en planes con WhatsApp y hasta su cupo del mes: Studio 300, Salon 1.000. Pasado el cupo, siguen por correo.
- Si WhatsApp no llega (por ejemplo, el número no tiene WhatsApp), el mismo mensaje sale por correo.

## Qué hace falta (Christopher)
1. Una cuenta en Meta Business (business.facebook.com) a nombre del negocio. Meta puede pedir verificar la empresa.
2. **Un número nuevo solo para Breeze.** No uses tu WhatsApp personal: al pasarlo a la API puede dejar de funcionar en la app.
3. Una app de Meta con el producto WhatsApp, el número añadido y el nombre visible «Breeze».
4. Un método de pago en Meta. Cobra por mensaje entregado, según el país del número del cliente.

Precio de referencia de Meta desde el 1 de octubre de 2026, consultado en una tabla de terceros el 23 de diciembre de 2026 (confírmalo en Meta antes de encender): unos US$0.0077 a un número de Turks and Caicos (mercado «Other») y US$0.0034 a uno de EE. UU. o Canadá. Un salón Studio que use sus 300 mensajes costaría unos US$2.31 al mes; uno Salon con 1.000, unos US$7.70.

## Pasos para encender (en este orden)
1. **Base de datos:** aplicar `supabase/migrations/20261223120000_whatsapp_reminders.sql`.
2. **Variables en Vercel (Production)**, marcadas como sensibles; nunca en el chat ni en el código:
   `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN` (permanente, de un usuario del sistema), `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (una palabra larga inventada).
3. **Plantillas:** `node scripts/whatsapp-templates.mjs` las muestra; con `--submit` se envían a Meta y con `--status` se ve si están aprobadas. Hacen falta `WHATSAPP_TOKEN` y `WHATSAPP_BUSINESS_ACCOUNT_ID`. Esperar a que las 8 estén `APPROVED` y sigan en `UTILITY` (si Meta las pasa a `MARKETING`, cuestan más).
4. **Textos legales** (`src/lib/legal/content.ts`): donde dice «Twilio (SMS y WhatsApp)», poner Meta para WhatsApp, en los dos idiomas, y subir la versión.
5. **Interruptor:** `NEXT_PUBLIC_WHATSAPP_REMINDERS=on` y volver a publicar.
6. **Webhook en Meta:** dirección `https://breeze.saasifytci.com/api/whatsapp/webhook`, la misma palabra de `WHATSAPP_VERIFY_TOKEN`, suscrito a `messages`. Sin él no hay respaldo por correo ni baja con STOP.
7. **Prueba real:** reservar con tu número, comprobar que llega, tocar el botón, responder STOP y reservar otra vez con un número sin WhatsApp para ver que sale por correo.

Para apagarlos: quitar `NEXT_PUBLIC_WHATSAPP_REMINDERS` y volver a publicar. Todo sigue por correo.

## Límites conocidos
- Nadie lee lo que el cliente responde a ese número (lo dice el pie del mensaje); el texto lleva el teléfono del salón.
- Si WhatsApp no llega y el cliente no dejó correo, el mensaje queda «omitido».
- El cupo cuenta por mes natural, hora de Turks and Caicos, sumando todas las sucursales del negocio.
