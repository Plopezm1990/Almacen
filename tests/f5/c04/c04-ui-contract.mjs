import fs from 'node:fs';
import assert from 'node:assert/strict';

const sources = [
  'source-recovery/fuente-recuperado.js',
  'fuente.js',
].map((path) => ({ path, text: fs.readFileSync(path, 'utf8') }));

for (const { path, text } of sources) {
  for (const fn of [
    'iniciarCierreSesionCajaA10',
    'confirmarCierreProvisionalA10',
    'finalizarCierreSesionCajaA10',
    'reabrirCierreProvisionalA10',
  ]) {
    assert.match(text, new RegExp(`listarEstacionesA10\\.${fn}\\s*=\\s*${fn}`), `${path}: falta exponer ${fn}`);
  }
  for (const rpc of [
    'abc_iniciar_cierre_sesion_caja',
    'abc_confirmar_cierre_provisional',
    'abc_finalizar_cierre_sesion_caja',
    'abc_reabrir_cierre_provisional',
  ]) {
    assert.match(text, new RegExp(rpc), `${path}: falta conectar ${rpc}`);
  }
  assert.doesNotMatch(text, /rpc\("abc_cerrar_sesion_caja"/, `${path}: la UI conserva el cierre directo antiguo`);
  assert.match(text, /f5\.ui\.cash\.close\.(start|provisional|finalize|reopen)/, `${path}: falta idempotencia C04 desde UI`);
  assert.match(text, /CIERRE_PROVISIONAL/);
  assert.match(text, /Reabrir cierre provisional/);
  assert.match(text, /motivo_reapertura_requerido/);
  assert.match(text, /abc_confirmar_cierre_provisional_v2/, `${path}: falta enviar el conteo por denominaciones al contrato v2`);
  assert.match(text, /p_modo_conteo/);
  assert.match(text, /p_denominaciones/);
  assert.match(text, /abc_obtener_conteo_cierre/, `${path}: falta recuperar el conteo persistido del cierre`);
  assert.match(text, /registrarDiferenciaCajaA10/, `${path}: el arqueo debe exponer el registro de diferencias`);
  assert.match(text, /decidirDiferenciaCajaA10/, `${path}: el arqueo debe exponer la decisión de diferencias`);
  assert.match(text, /data-arqueo-diferencia/, `${path}: falta el panel visible de diferencia`);
  assert.match(text, /Motivo de reapertura/, `${path}: falta pedir el motivo real de reapertura`);
  assert.match(text, /Guarda primero el arqueo confirmado/, `${path}: el cierre no debe aceptar un borrador en edición`);
  assert.match(text, /rechazoDeterminista/, `${path}: falta liberar el pendiente tras un rechazo de validación`);
}

console.log('ABC_F5_C04_UI_CONTRACT=PASS');
