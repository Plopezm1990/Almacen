-- ABC F5 C04 · Reparación de lectura de arqueos en QA
-- Destino autorizado: Supabase QA. No aplicar a producción sin revisión explícita.
--
-- La política RLS de caja invoca esta función como parte de la evaluación de
-- la fila. SECURITY DEFINER protege el cuerpo, pero PostgreSQL sigue
-- comprobando que el rol autenticado pueda ejecutar la función usada por la
-- política. Sin este grant el arqueo se guarda por RPC, pero el historial no
-- se puede recuperar al recargar la pantalla.

grant execute on function private.abc_puede_leer_caja(text, text)
  to authenticated;

comment on function private.abc_puede_leer_caja(text, text)
  is 'F5 C04 QA: lectura económica limitada a propietario, pantalla de caja técnica o cargo personalizado autorizado; ejecución concedida para evaluación RLS.';
