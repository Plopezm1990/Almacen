-- ABC F5 C04. Una sesión con conteo provisional queda congelada.
-- QA candidate: un movimiento posterior, aunque compense el importe, exige
-- reabrir el cierre y repetir el arqueo. No aplicar a producción en este PR.

do $$
begin
  if to_regclass('public.caja_sesiones') is null
     or to_regclass('public.caja_operaciones') is null then
    raise exception 'ABC_F5_C04_POST_COUNT_PREFLIGHT_FALLO';
  end if;
end $$;

create or replace function private.abc_c04_guard_movimiento_post_conteo()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if new.session_id is not null and exists (
    select 1
      from public.caja_sesiones s
     where s.empresa_id=new.empresa_id
       and s.local_id=new.local_id
       and s.id=new.session_id
       and s.estado='CIERRE_PROVISIONAL'
  ) then
    raise exception 'cierre_conteo_desactualizado';
  end if;
  return new;
end $$;

drop trigger if exists abc_f5_c04_guard_movimiento_post_conteo on public.caja_operaciones;
create trigger abc_f5_c04_guard_movimiento_post_conteo
before insert on public.caja_operaciones
for each row execute function private.abc_c04_guard_movimiento_post_conteo();

revoke all on function private.abc_c04_guard_movimiento_post_conteo() from public,anon,authenticated,service_role;

comment on function private.abc_c04_guard_movimiento_post_conteo()
  is 'F5 C04: bloquea movimientos posteriores al conteo provisional para evitar cierres compensados con un arqueo obsoleto.';
