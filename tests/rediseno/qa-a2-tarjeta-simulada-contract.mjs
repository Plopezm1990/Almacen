// QA-A2: el simulador de tarjeta usa su RPC específica sólo en el local QA-A2.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const fuente = fs.readFileSync('fuente.js', 'utf8');
const espejo = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
const instalarA2 = fs.readFileSync('supabase/qa-only/qa-a2-card/instalar.sql', 'utf8');
// Códigos que la RPC A2 lanza de verdad y que la pantalla debe traducir (13/12/2026: antes
// sólo se buscaban los códigos abc_qa_simulador_* de A1 y en A2 salía un mensaje genérico).
const CODIGOS_A2 = ['qa_a2_propietario_requerido', 'qa_a2_usuario_no_habilitado', 'qa_a2_entorno_no_autorizado',
  'qa_a2_ambito_invalido', 'qa_a2_local_inactivo', 'qa_a2_estado_incompatible', 'qa_a2_importe_distinto'];
for (const codigo of CODIGOS_A2) assert.ok(instalarA2.includes(`'${codigo}'`), `la RPC A2 lanza ${codigo}`);

function contrato(nombre, src) {
  const ini = src.indexOf('async function resolverTarjetaSimuladaQa(');
  const fin = src.indexOf('async function cerrarCuentaPagadaF4(', ini);
  assert.ok(ini >= 0 && fin > ini, `${nombre}: existe la función y su fin`);
  const cuerpo = src.slice(ini, fin);
  const a2 = cuerpo.indexOf('const esQaA2 = empresaId === "QA-EMP-A" && localActivoId === "QA-A2";');
  const a1 = cuerpo.indexOf('abc_qa_confirmar_pago_simulado');
  assert.ok(a2 >= 0 && a1 > a2, `${nombre}: la rama A2 precede a la ruta A1`);
  assert.match(cuerpo.slice(a2, a1), /abc_qa_a2_resolver_tarjeta/);
  assert.match(cuerpo.slice(a2, a1), /p_importe: importeNumero/);
  assert.match(cuerpo.slice(a2, a1), /p_resultado: aprobar \? "CONFIRMADO" : "RECHAZADO"/);
  assert.match(cuerpo.slice(a2, a1), /p_motivo: aprobar \? null :/, `${nombre}: aprobación no envía motivo`);
  for (const codigo of CODIGOS_A2) assert.ok(cuerpo.slice(a2, a1).includes(`msg.includes("${codigo}")`), `${nombre}: traduce ${codigo}`);
  assert.equal((cuerpo.match(/abc_qa_a2_resolver_tarjeta/g) || []).length, 1, `${nombre}: una sola llamada A2`);
  assert.equal((cuerpo.match(/abc_qa_confirmar_pago_simulado/g) || []).length, 1, `${nombre}: A1 permanece`);
  assert.equal((cuerpo.match(/abc_qa_rechazar_pago_simulado/g) || []).length, 1, `${nombre}: A1 permanece`);
  assert.match(src, /const tarjetaSimuladaQaA2 = configEmpresa\?\.id === "QA-EMP-A" && local\?\.id === "QA-A2";/);
  assert.match(src, /tarjetaSimuladaQaA2 \? \["TARJETA"\] : \["TARJETA", "BIZUM"\]/);
}

// H-27b (13/12/2026): el reembolso con tarjeta de QA-A2 se resuelve desde la pantalla de reembolsos con su propia RPC.
const instalarReembolso = fs.readFileSync('supabase/qa-only/qa-a2-card/reembolso-instalar.sql', 'utf8');
const CODIGOS_REEMBOLSO = ['qa_a2_propietario_requerido', 'qa_a2_usuario_no_habilitado', 'qa_a2_entorno_no_autorizado',
  'qa_a2_ambito_invalido', 'qa_a2_local_inactivo', 'qa_a2_cobro_no_simulado', 'qa_a2_estado_incompatible',
  'qa_a2_importe_distinto', 'qa_a2_efecto_no_seguro'];
for (const codigo of CODIGOS_REEMBOLSO) assert.ok(instalarReembolso.includes(`'${codigo}'`), `la RPC de reembolso lanza ${codigo}`);
assert.match(instalarReembolso, /public\.abc_resolver_reembolso\(/, 'usa el resolvedor canónico');
assert.match(instalarReembolso, /i\.provider_code=v_provider/, 'solo reembolsa cobros del simulador A2');
assert.match(instalarReembolso, /from public, anon, service_role/, 'ni anon ni service_role');
assert.doesNotMatch(fs.readdirSync('supabase/migrations').join('\n'), /qa_a2|qa-a2/, 'nunca es una migración');
function contratoReembolso(nombre, src) {
  const ini = src.indexOf('function ReembolsosEconomicosB08(');
  const fin = src.indexOf('\nfunction Devoluciones(', ini);
  assert.ok(ini >= 0 && fin > ini, `${nombre}: existe la pantalla de reembolsos`);
  const c = src.slice(ini, fin);
  assert.match(c, /const reembolsoSimuladoQaA2 = empresaId === "QA-EMP-A" && localId === "QA-A2" && String\(rolPerfil \|\| ""\) === "Propietario"/, `${nombre}: solo QA-A2 y Propietario`);
  assert.match(c, /window\.__modoPruebasQA === true/, `${nombre}: solo con el interruptor de QA`);
  assert.match(c, /deploy-preview-\\d\+--/, `${nombre}: solo en la vista previa`);
  assert.equal(c.split('supabase.rpc("abc_qa_a2_resolver_reembolso"').length - 1, 1, `${nombre}: una sola llamada`);
  assert.match(c, /p_importe: importeNumero/);
  assert.match(c, /p_resultado: aprobar \? "CONFIRMADO" : "RECHAZADO"/);
  assert.match(c, /p_motivo: aprobar \? null :/);
  assert.match(c, /if \(procesando \|\| !reembolsoSimuladoQaA2\) return;/, `${nombre}: la función se niega fuera de QA-A2`);
  for (const codigo of CODIGOS_REEMBOLSO) assert.ok(c.includes(`msg.includes("${codigo}")`), `${nombre}: traduce ${codigo}`);
  // Los botones solo salen para un reembolso de tarjeta aprobado y pendiente.
  const cond = '!pendienteAprobacion && !esEfectivo && reembolsoSimuladoQaA2 && String(row.estado) === "PENDIENTE" && String(pago?.medio || "") === "TARJETA"';
  // 21/12/2026: los dos botones van plegados dentro de un único bloque que lleva la condición (el datáfono va primero).
  assert.equal(c.split(cond + ' && h3("details"').length - 1, 1, `${nombre}: aprobar y rechazar bajo la misma condición`);
  const bloque = c.slice(c.indexOf(cond), c.indexOf('"Confirmar efectivo"'));
  assert.equal((c.match(/resolverReembolsoSimuladoQaA2\(row, (true|false)\)/g) || []).length, 2, `${nombre}: solo dos botones llaman al simulador`);
  assert.equal(bloque.split('resolverReembolsoSimuladoQaA2(row, ').length - 1, 2, `${nombre}: y los dos están dentro del bloque`);
  assert.ok(c.includes('"Aprobar reembolso simulado (QA)"') && c.includes('"Rechazar reembolso simulado (QA)"'), `${nombre}: textos de los botones`);
}
contratoReembolso('fuente.js', fuente);
contratoReembolso('source-recovery/fuente-recuperado.js', espejo);

contrato('fuente.js', fuente);
contrato('source-recovery/fuente-recuperado.js', espejo);
console.log('QA_A2_TARJETA_SIMULADA_CONTRACT=PASS');
