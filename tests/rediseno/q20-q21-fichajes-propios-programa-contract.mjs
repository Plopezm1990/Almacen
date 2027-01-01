/**
 * Q20 y Q21 (prueba de fichar en QA-A2 tras Q18).
 *
 *   node tests/rediseno/q20-q21-fichajes-propios-programa-contract.mjs
 *
 * Q20 · El empleado no veía sus propios fichajes. La lista «fichajes» de quien no es Propietario
 * solo llegaba con el permiso PM13_FICHAJE_CONSULTAR. Sin ese permiso llegaba vacía: al recargar,
 * la entrada desaparecía de la pantalla y no se podía fichar la salida. Ver lo propio no debe pedir
 * el permiso de consultar los fichajes del local (igual que la ficha propia en Q18). El servidor ya
 * deja leer los fichajes propios (política pm13_fichajes_select_scope).
 * Ahora:
 *   - cualquier cargo, con o sin permiso, recibe al menos sus propios fichajes;
 *   - solo el Encargado con permiso recibe los del local (como antes);
 *   - los demás cargos nunca reciben los de otras personas.
 *
 * Q21 · La pantalla enseñaba códigos del servidor en crudo («FICHAJE_YA_ABIERTO»). Ahora fichar()
 * pasa el código por mensajeFichajePM13, que da una frase clara. Lo desconocido o técnico se cambia
 * por un mensaje general; nunca sale un código.
 *
 * La prueba EJECUTA el código real de fuente.js y edge-auth-patch.js (capa de datos) y de fuente.js y
 * su espejo source-recovery/fuente-recuperado.js (pantalla).
 */
import fs from 'node:fs';
import vm from 'node:vm';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

// ---------------------------------------------------------------------------------------------
// Q20: la capa de datos (fuente.js y edge-auth-patch.js).
// ---------------------------------------------------------------------------------------------
function bloqueFichajes(texto) {
  const ini = texto.indexOf('if (key === "fichajes"');
  const fin = texto.indexOf('if (!puedeLeer(rol, key))', ini);
  if (ini < 0 || fin < 0) return null;
  return texto.slice(ini, fin);
}

check('el espejo no contiene la capa de datos (nada que copiar)',
  !fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8').includes('if (key === "fichajes"'));

for (const archivo of ['fuente.js', 'edge-auth-patch.js']) {
  const texto = fs.readFileSync(archivo, 'utf8');
  const bloque = bloqueFichajes(texto);
  check(`${archivo}: tiene el bloque de la lista «fichajes»`, !!bloque);
  if (!bloque) continue;
  const ctx = vm.createContext({ permiso: false });
  const leer = vm.runInContext(`(async function (key, contexto, rol) {
    var shared = false;
    async function permisoConsultaPM13(c, clave) { return clave === "PM13_FICHAJE_CONSULTAR" && permiso; }
    function respuestaStorage(k, valor) { return { key: k, value: JSON.stringify(valor), shared: false }; }
    async function fichajesDelPropioEmpleado(k, c, s) { return "PROPIOS"; }
    ${bloque}
    return "TODOS_DEL_LOCAL";
  })`, ctx);
  const caso = async (rol, permiso) => {
    ctx.permiso = permiso;
    const r = await leer('fichajes', { rol, empleado: { id: 'EMP_1' } }, rol);
    return typeof r === 'string' ? r : JSON.parse(r.value);
  };
  for (const rol of ['Cajero/a', 'Camarero/a', 'Cocina', 'Churrero/a']) {
    const sin = await caso(rol, false);
    check(`${archivo}: ${rol} sin permiso de consultar fichajes ve sus propios fichajes`, sin === 'PROPIOS', JSON.stringify(sin));
    const con = await caso(rol, true);
    check(`${archivo}: ${rol} con permiso sigue viendo solo los suyos`, con === 'PROPIOS', JSON.stringify(con));
  }
  const encSin = await caso('Encargado', false);
  check(`${archivo}: Encargado sin permiso ve sus propios fichajes (no una lista vacía)`, encSin === 'PROPIOS', JSON.stringify(encSin));
  const encCon = await caso('Encargado', true);
  check(`${archivo}: Encargado con permiso ve los del local (como antes)`, encCon === 'TODOS_DEL_LOCAL', JSON.stringify(encCon));
  check(`${archivo}: los fichajes propios se siguen filtrando por empleadoId`,
    /function fichajesDelPropioEmpleado[\s\S]{0,700}(f3|f)\.empleadoId === empleado\.id/.test(texto));
}

// ---------------------------------------------------------------------------------------------
// Q21: mensajes claros al fichar (fuente.js y espejo).
// ---------------------------------------------------------------------------------------------
function funcion(texto, nombre) {
  const ini = texto.indexOf(`function ${nombre}(`);
  if (ini < 0) return null;
  let i = texto.indexOf('{', ini), prof = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') prof++;
    else if (texto[i] === '}') { prof--; if (prof === 0) break; }
  }
  return texto.slice(ini, i + 1);
}

for (const archivo of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const texto = fs.readFileSync(archivo, 'utf8');
  const def = funcion(texto, 'mensajeFichajePM13');
  check(`${archivo}: existe mensajeFichajePM13`, !!def);
  const f = funcion(texto, 'fichar');
  check(`${archivo}: fichar() pasa el error del servidor por mensajeFichajePM13`,
    !!f && /error:\s*(avisoMismoMinutoQ33 && [^?]+\? avisoMismoMinutoQ33 : )?mensajeFichajePM13\(remoto\.error\)/.test(f) && !/error:\s*remoto\.error\s*\|\|/.test(f), f ? '' : 'sin fichar()');
  if (!def) continue;
  const m = vm.runInNewContext(`(${def})`);
  const casos = [
    ['FICHAJE_YA_ABIERTO', /Ya tienes una entrada abierta/],
    ['FICHAJE_SIN_ENTRADA_ABIERTA', /No tienes una entrada abierta/],
    ['fichaje_actor_no_autorizado', /No puedes fichar por otra persona/],
    ['fichaje_empleado_no_activo_o_fuera_de_local', /no está activa en este local/],
    ['fichaje_sesion_no_autorizada', /sesión/],
    ['fichaje_local_concreto_requerido', /local/],
    ['network down', /conexión/],
    ['TypeError: Failed to fetch', /conexión/],
  ];
  for (const [codigo, esperado] of casos) {
    const t = m(codigo);
    check(`${archivo}: ${codigo} → frase clara`, typeof t === 'string' && esperado.test(t) && !t.includes(codigo), t);
  }
  for (const raro of ['OTRO_CODIGO_RARO', 'fichaje_operation_id_conflicto', 'duplicate key value violates unique constraint', '', null, undefined]) {
    const t = m(raro);
    check(`${archivo}: «${raro}» no enseña códigos ni textos técnicos`,
      typeof t === 'string' && t.length > 10 && !/[A-Z]{3,}_[A-Z]|fichaje_|duplicate|constraint/.test(t), t);
  }
}

console.log(`\n${fallos} fallo(s).`);
process.exit(fallos ? 1 : 0);
