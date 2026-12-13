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

contrato('fuente.js', fuente);
contrato('source-recovery/fuente-recuperado.js', espejo);
console.log('QA_A2_TARJETA_SIMULADA_CONTRACT=PASS');
