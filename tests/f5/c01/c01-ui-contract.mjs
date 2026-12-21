import fs from 'node:fs';
import assert from 'node:assert/strict';

const fuente = fs.readFileSync('fuente.js', 'utf8').replace(/\r\n/g, '\n');
const recuperado = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8').replace(/\r\n/g, '\n');
const migracion = fs.readFileSync('supabase/migrations/20261009054351_c01_listar_responsables_caja.sql', 'utf8');

const funciones = [
  'consultarSesionCajaC01',
  'vincularTerminalCajaC01',
  'desvincularTerminalCajaC01',
  'cambiarResponsableCajaC01'
];

function extraerFuncion(texto, nombre) {
  const inicio = texto.indexOf(`  async function ${nombre}(`);
  assert.notEqual(inicio, -1, `falta ${nombre}`);
  const siguiente = texto.indexOf('\n  async function ', inicio + 20);
  assert.notEqual(siguiente, -1, `no se pudo cerrar ${nombre}`);
  return texto.slice(inicio, siguiente);
}

for (const nombre of funciones) {
  const principal = extraerFuncion(fuente, nombre);
  const respaldo = extraerFuncion(recuperado, nombre);
  assert.equal(principal, respaldo, `${nombre} debe ser idéntica en las dos fuentes`);
}

const c01 = funciones.map((nombre) => extraerFuncion(fuente, nombre)).join('\n');

assert.match(c01, /rpc\("abc_listar_responsables_caja"/);
assert.match(c01, /rpcA02ConRecuperacion\(contexto\.supabase, "abc_vincular_terminal_caja"/);
assert.match(c01, /rpcA02ConRecuperacion\(contexto\.supabase, "abc_desvincular_terminal_caja"/);
assert.match(c01, /rpcA02ConRecuperacion\(contexto\.supabase, "abc_cambiar_responsable_caja"/);
assert.match(c01, /p_motivo: motivoLimpio/);
assert.match(c01, /terminal_actual_no_desvinculable/);
assert.match(c01, /p_operating_day: contexto\.operatingDay/);
assert.doesNotMatch(c01, /\.from\("(?:caja_sesiones|caja_sesion_terminales|caja_sesion_responsables|terminales_tpv)"\)[\s\S]*?\.(?:insert|update|delete|upsert)\(/,
  'C01 no debe escribir directamente en tablas de caja');

for (const texto of [fuente, recuperado]) {
  assert.match(texto, /data-c01-sesion/);
  assert.match(texto, /Sesión, responsable y terminales/);
  assert.match(texto, /Motivo del relevo/);
  assert.match(texto, /Motivo para desvincular un terminal auxiliar/);
  assert.match(texto, /Registrar relevo/);
  assert.match(texto, /Vincular terminal/);
  assert.match(texto, /!responsableCajaC01 \|\| !motivoRelevoC01\.trim\(\)/);
  assert.match(texto, /!motivoDesvinculoC01\.trim\(\)/);
}

assert.match(migracion, /create function public\.abc_listar_responsables_caja\(/i);
assert.match(migracion, /auth\.uid\(\) is null/i);
assert.match(migracion, /'ABC_CAJA_OPERAR'/);
assert.doesNotMatch(migracion, /'ABC_CUENTA_REASIGNAR'/);
assert.match(migracion, /private\.abc_terminal_sesion_operativa\(/);
assert.match(migracion, /m\.empresa_id=p_empresa_id/);
assert.match(migracion, /m\.activo=true/);
assert.match(migracion, /m\.local_id=p_local_id/);
assert.match(migracion, /security definer\s+set search_path=''/i);
assert.match(migracion, /revoke all on function public\.abc_listar_responsables_caja\([\s\S]*?from public,anon,authenticated,service_role/i);
assert.match(migracion, /grant execute on function public\.abc_listar_responsables_caja\([\s\S]*?to authenticated/i);

console.log('ABC_F5_C01_UI_CONTRACT=PASS');

// S11: ejecutar lógica real de apertura con transporte simulado, sin QA remoto.
const { default: vm } = await import('node:vm');
const fixtures = {
  cajas: [{ id: 'A', nombre: 'Caja A', activo: true, empresa_id: 'EMP', local_id: 'LOCAL' }, { id: 'B', nombre: 'Caja B', activo: true, empresa_id: 'EMP', local_id: 'LOCAL' }],
  sesiones: [], queryError: null, rpcError: null, calls: [], diaPedidos: 0
};
const client = {
  from(table) {
    let rows = table === 'cajas_fisicas' ? fixtures.cajas : fixtures.sesiones;
    const query = {
      select() { return this; },
      eq(key, value) { rows = rows.filter(row => row[key] === value); return this; },
      in(key, values) { rows = rows.filter(row => values.includes(row[key])); return this; },
      order() { return this; },
      then(resolve, reject) { return Promise.resolve({data: rows, error: fixtures.queryError}).then(resolve, reject); }
    };
    return query;
  },
  async rpc(name, payload) {
    // Día de trabajo (21/12/2026): antes de abrir, la pantalla pide el día al servidor.
    if (name === 'abc_obtener_dia_operativo_local') { fixtures.diaPedidos += 1; return {data: {operating_day: '2026-12-09'}, error: null}; }
    fixtures.calls.push({name, payload}); return {data: {session_id:'new-session'}, error:fixtures.rpcError};
  }
};
const sandbox = {
  empresaDelLocalActivo:{id:'EMP'}, localActivoId:'LOCAL',
  window:{getSupabaseClient:async()=>client},
  contextoTerminalA02:async()=>({userId:'owner',terminalId:'terminal-B'}),
  respuestaErrorA06:error=>({ok:false,error:error.message}),
  uuidA02:()=> 'test-id', todayISO:()=> '2026-12-10'
};
vm.createContext(sandbox);
for (const name of ['listarCajasAperturaC01','abrirSesionCajaA10']) {
  const body = extraerFuncion(fuente,name);
  assert.equal(body,extraerFuncion(recuperado,name));
  vm.runInContext(body,sandbox);
}
const open = args=>sandbox.abrirSesionCajaA10(args);
assert.equal((await open({fondoInicial:0})).error,'caja_contexto_ambiguo');
assert.equal(fixtures.calls.length,0,'varias cajas no deben escoger la primera');
assert.equal((await open({fondoInicial:0,cajaId:'B'})).ok,true);
assert.equal(fixtures.calls[0].payload.p_caja_id,'B');
assert.equal(fixtures.calls[0].payload.p_fondo_inicial,0);
assert.equal(fixtures.calls[0].payload.p_terminal_id,'terminal-B');
assert.equal(fixtures.calls[0].payload.p_operating_day,'2026-12-09','manda el día del servidor, no el reloj del equipo');
assert.ok(fixtures.diaPedidos>=1,'pide el día al servidor antes de abrir');
fixtures.calls=[];
assert.equal((await open({cajaId:'OTRA'})).ok,false);
fixtures.cajas[1].local_id='OTRO-LOCAL';
assert.equal((await open({cajaId:'B'})).ok,false,'rechaza una caja fuera del local');
fixtures.cajas[1].local_id='LOCAL';
fixtures.cajas[1].activo=false;
assert.equal((await open({cajaId:'B'})).ok,false,'rechaza caja desactivada después de mostrar selector');
fixtures.cajas[1].activo=true;
for (const estado of ['PREPARANDO_APERTURA','ABIERTA','EN_CIERRE','CIERRE_PROVISIONAL']) {
  fixtures.sesiones=[{caja_id:'B',estado,empresa_id:'EMP',local_id:'LOCAL'}];
  assert.equal((await open({cajaId:'B'})).error,'caja_seleccionada_ocupada');
}
fixtures.sesiones=[];
fixtures.queryError=new Error('consulta_denegada');
assert.equal((await open({cajaId:'B'})).error,'consulta_denegada');
fixtures.queryError=null;
assert.equal((await open({cajaId:'B',fondoInicial:-1})).error,'fondo_inicial_invalido');
assert.equal(fixtures.calls.length,0,'validaciones fallidas nunca deben invocar apertura');
fixtures.cajas=fixtures.cajas.slice(0,1);
assert.equal((await open({fondoInicial:0})).ok,true,'una única caja disponible conserva compatibilidad');
fixtures.rpcError=new Error('caja_limite_sesiones_alcanzado');
assert.equal((await open({cajaId:'A'})).error,'caja_limite_sesiones_alcanzado','el selector no elude el límite del servidor');
fixtures.cajas=[];
assert.equal((await open({})).error,'caja_fisica_no_disponible');
// Los tres puntos de entrada pasan selección explícita y bloquean apertura sin ella.
assert.equal((fuente.match(/cajaId: seleccionCaja\.cajaId/g)||[]).length,3);
assert.equal((fuente.match(/const seleccionCaja = useCajaAperturaC01\(abrirSesionCajaA10\)/g)||[]).length,3);
assert.match(fuente,/datos\.key === contextoKey && !datos\.cargando/);
assert.match(fuente,/return \(\) => \{ vigente = false; \}/);
console.log('S11_SELECTOR_APERTURA_CASOS_DINAMICOS=PASS');
