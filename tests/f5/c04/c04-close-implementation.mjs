import fs from 'node:fs';
import assert from 'node:assert/strict';

const doc = fs.readFileSync('docs/plan-abc/F5_C04_CONTRATO_CIERRE_SESION_2026-10-01.md', 'utf8');
const sql = fs.readFileSync('supabase/migrations/20261001140000_abc_f5_c04_close_reopen.sql', 'utf8');
const faseDSql = fs.readFileSync('supabase/migrations/20261129140000_abc_f5_c04_denominaciones_arqueo.sql', 'utf8');
const terminalesAuxiliaresSql = fs.readFileSync('supabase/migrations/20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql', 'utf8');
const postCountSql = fs.readFileSync('supabase/migrations/20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql', 'utf8');
const phaseSSql = fs.readFileSync('supabase/migrations/20261130180000_abc_f5_s_c04_terminal_authority.sql', 'utf8');

for (const fn of [
  'abc_iniciar_cierre_sesion_caja',
  'abc_confirmar_cierre_provisional',
  'abc_finalizar_cierre_sesion_caja',
  'abc_reabrir_cierre_provisional',
]) {
  assert.match(sql, new RegExp(`create function public\\.${fn}\\(`), `C04 falta ${fn}`);
  assert.match(sql, new RegExp(`grant execute on function public\\.${fn}`), `C04 falta grant ${fn}`);
  assert.match(sql, new RegExp(`revoke all on function public\\.${fn}`), `C04 falta revoke ${fn}`);
}
for (const term of [
  'abc_c04_bloqueos_cierre',
  'abc_c04_guard_final_session',
  'cierre_definitivo_requiere_provisional',
  'cierre_definitivo_bloqueado',
  'PAGOS_PENDIENTES',
  'EFECTOS_PENDIENTES',
  'CAJA_SESION_CIERRE_PROVISIONAL',
  'CAJA_SESION_REABIERTA',
  'operation_id',
]) {
  assert.match(sql, new RegExp(term, 'i'), `C04 falta ${term}`);
}
assert.doesNotMatch(sql, /grant execute on function public\.[^;]+ to service_role/i);
assert.match(doc, /IMPLEMENTADO_Y_VERIFICADO_EN_QA/);
assert.match(doc, /Desplegar en QA la interfaz consolidada/i);
assert.match(doc, /Reabrir una\s+sesión `CERRADA_FINAL` queda fuera/i);
assert.match(terminalesAuxiliaresSql, /create or replace function public\.abc_finalizar_cierre_sesion_caja\(/i);
assert.match(terminalesAuxiliaresSql, /update public\.caja_sesion_terminales set hasta=now\(\)/i);
assert.doesNotMatch(terminalesAuxiliaresSql, /terminal_id=p_terminal_id and hasta is null/i);
assert.match(terminalesAuxiliaresSql, /terminales_liberados/i);
assert.match(terminalesAuxiliaresSql, /get diagnostics v_terminales_liberados = row_count/i);
assert.match(postCountSql, /create or replace function private\.abc_c04_guard_movimiento_post_conteo\(\)/i);
assert.match(postCountSql, /s\.estado='CIERRE_PROVISIONAL'/i);
assert.match(postCountSql, /raise exception 'cierre_conteo_desactualizado'/i);
assert.match(postCountSql, /before insert on public\.caja_operaciones/i);
assert.match(phaseSSql, /create or replace function public\.abc_finalizar_cierre_sesion_caja\(/i);
assert.match(phaseSSql, /create or replace function public\.abc_reabrir_cierre_provisional\(/i);
assert.match(phaseSSql, /terminal_no_vinculado_sesion/i);
assert.match(phaseSSql, /st\.terminal_id=p_terminal_id and st\.hasta is null/i);
assert.match(phaseSSql, /terminales_liberados/i);
assert.match(phaseSSql, /grant execute on function public\.abc_finalizar_cierre_sesion_caja[^;]+to authenticated/i);
assert.match(phaseSSql, /grant execute on function public\.abc_reabrir_cierre_provisional[^;]+to authenticated/i);

for (const term of [
  'abc_confirmar_cierre_provisional_v2',
  'abc_obtener_conteo_cierre',
  "'version',1",
  "'modo',v_modo",
  "'unidades',v_units",
  'denominaciones_no_coinciden_contado',
  'operating_day',
]) assert.match(faseDSql, new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), `Fase D falta ${term}`);

console.log('ABC_F5_C04_CLOSE_IMPLEMENTATION=PASS');
