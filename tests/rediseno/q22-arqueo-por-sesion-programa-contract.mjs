/**
 * Q22 en el programa: el segundo turno del mismo día puede guardar su arqueo y registrar movimientos.
 *
 *   node tests/rediseno/q22-arqueo-por-sesion-programa-contract.mjs
 *
 * Antes, fuente.js bloqueaba «Guardar arqueo» y también las entradas y salidas de caja si había
 * CUALQUIER arqueo activo ese día en el local, aunque fuera de otra sesión de caja (otro turno).
 * Ahora la regla es la del servidor (migración Q22): un arqueo activo por sesión y día. En modo local
 * (sin sesiones) sigue siendo uno por día, como antes.
 *
 * Ejecuta la función real arqueoActivoQueBloqueaQ22 de fuente.js y del espejo, y mira que saveArqueo,
 * registrarMovimientoCaja y el mensaje del servidor la usen.
 */
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
function extraerFuncion(texto, nombre) {
  const ini = texto.indexOf(`function ${nombre}(`);
  if (ini < 0) return null;
  // El cuerpo empieza en «) {»: un parámetro con valor por defecto «= {}» no debe confundirlo.
  let i = texto.indexOf(') {', ini) + 2, prof = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') prof++;
    else if (texto[i] === '}') { prof--; if (prof === 0) return texto.slice(ini, i + 1); }
  }
  return null;
}
function cuerpo(texto, nombre) { return extraerFuncion(texto, nombre) || ''; }

const L = 'qa-a2', D = '2027-01-01';
const S1 = 'sesion-1', S2 = 'sesion-2';
const lista = [
  { localId: L, fecha: D, estado: 'ACTIVO', sessionId: S1, operationId: 'a1' },
  { localId: L, fecha: D, estado: 'ANULADO', sessionId: S2, operationId: 'a2' },
  { localId: 'otro', fecha: D, estado: 'ACTIVO', sessionId: S2, operationId: 'a3' },
  { localId: L, fecha: '2026-12-31', estado: 'ACTIVO', sessionId: S2, operationId: 'a4' },
];
const listaLocal = [{ localId: L, fecha: D, estado: 'ACTIVO', sessionId: null, operationId: 'l1' }];

for (const fichero of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const texto = await readFile(path.join(raiz, fichero), 'utf8');
  const f = extraerFuncion(texto, 'arqueoActivoQueBloqueaQ22');
  check(`${fichero}: existe arqueoActivoQueBloqueaQ22`, !!f);
  check(`${fichero}: arqueoActivoQueBloqueaQ22 está en el nivel del módulo (addArqueo y registrarMovimientoCaja viven en sitios distintos)`,
    /\nfunction arqueoActivoQueBloqueaQ22\(/.test(texto));
  if (f) {
    const ctx = {};
    vm.runInNewContext(`${f}; this.fn = arqueoActivoQueBloqueaQ22;`, ctx);
    const fn = ctx.fn;
    const id = (r) => (r ? r.operationId : null);
    check(`${fichero}: segundo turno (otra sesión) del mismo día no se bloquea`, id(fn(lista, L, D, S2)) === null, String(id(fn(lista, L, D, S2))));
    check(`${fichero}: la misma sesión el mismo día se bloquea`, id(fn(lista, L, D, S1)) === 'a1', String(id(fn(lista, L, D, S1))));
    check(`${fichero}: la misma sesión otro día no se bloquea`, id(fn(lista, L, '2027-01-02', S1)) === null);
    check(`${fichero}: un arqueo anulado no bloquea`, id(fn([lista[1]], L, D, S2)) === null);
    check(`${fichero}: un arqueo de otro local no bloquea`, id(fn([lista[2]], L, D, S2)) === null);
    check(`${fichero}: sin sesión conocida no bloquea por arqueos de una sesión`, id(fn(lista, L, D, null)) === null);
    check(`${fichero}: modo local (sin sesiones): sigue siendo uno por día`, id(fn(listaLocal, L, D, null)) === 'l1');
    check(`${fichero}: un arqueo antiguo sin sesión no bloquea una sesión concreta`, id(fn(listaLocal, L, D, S1)) === null);
    check(`${fichero}: lista vacía o nula no bloquea`, fn(null, L, D, S1) == null && fn([], L, D, null) == null);
  }

  const guardar = cuerpo(texto, 'addArqueo');
  check(`${fichero}: addArqueo existe`, guardar.length > 0);
  check(`${fichero}: addArqueo ya no bloquea por cualquier arqueo del día`,
    !/\(arqueos \|\| \[\]\)\.some\(\(a22\) => a22\.localId === localActivoId && a22\.fecha === fecha && a22\.estado !== "ANULADO"\)/.test(guardar));
  check(`${fichero}: addArqueo bloquea solo con la misma sesión`,
    /arqueoActivoQueBloqueaQ22\(arqueos, localActivoId, fecha, contextoCaja\?\.sessionId \|\| null\)/.test(guardar));
  check(`${fichero}: addArqueo lo explica con la sesión`, /Esta sesi\\xF3n de caja ya tiene un arqueo activo hoy/.test(guardar));

  const mov = cuerpo(texto, 'registrarMovimientoCaja');
  check(`${fichero}: registrarMovimientoCaja ya no bloquea por cualquier arqueo del día`,
    !/\(arqueos \|\| \[\]\)\.some\(\(a22\) => a22\.localId === localActivoId && a22\.fecha === fecha && a22\.estado !== "ANULADO"\)/.test(mov));
  check(`${fichero}: registrarMovimientoCaja bloquea de entrada solo los arqueos sin sesión (modo local)`,
    /arqueoActivoQueBloqueaQ22\(arqueos, localActivoId, fecha, null\)/.test(mov));
  check(`${fichero}: con sesión, registrarMovimientoCaja bloquea solo si ESA sesión ya tiene arqueo`,
    /arqueoActivoQueBloqueaQ22\(arqueos, localActivoId, contexto\.operatingDay, contexto\.sessionId\)/.test(mov)
    && mov.indexOf('arqueoActivoQueBloqueaQ22(arqueos, localActivoId, contexto.operatingDay') > mov.indexOf('contextoMovimientoCajaC02(')
    && mov.indexOf('arqueoActivoQueBloqueaQ22(arqueos, localActivoId, contexto.operatingDay') < mov.indexOf('"abc_registrar_movimiento_caja"'));

  check(`${fichero}: el aviso del servidor «arqueo_ya_existe» habla de la sesión`,
    /\["arqueo_ya_existe", "Esta sesi\\xF3n de caja ya tiene un arqueo activo hoy\. An\\xFAlalo antes de guardar otro\."\]/.test(texto));
}

console.log(fallos ? `\n${fallos} fallos` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
