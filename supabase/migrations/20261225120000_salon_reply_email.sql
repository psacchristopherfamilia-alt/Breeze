-- Correo del salón para las respuestas de sus clientes.
-- Los correos de Breeze salen de una dirección común; con esta columna, al pulsar «Responder»
-- el mensaje le llega al salón. Vacía = el correo pide llamar al salón y no responder.
-- `anon` no la lee (tiene GRANT por columnas en salons). La edita el dueño o el administrador (RLS de siempre).
alter table public.salons add column if not exists reply_email text;

alter table public.salons drop constraint if exists salons_reply_email_check;
alter table public.salons add constraint salons_reply_email_check
  check (reply_email is null or (char_length(reply_email) <= 254 and reply_email ~ '^[^@[:space:],;<>"]+@[^@[:space:],;<>"]+\.[^@[:space:],;<>"]+$'));

grant update (reply_email) on public.salons to authenticated;
