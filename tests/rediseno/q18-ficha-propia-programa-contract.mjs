/**
 * Q18 (prueba en QA de las fases 1 a 5): un empleado con cuenta propia no puede fichar.
 *
 *   node tests/rediseno/q18-ficha-propia-programa-contract.mjs
 *
 * En el programa, la lista «empleados» de quien no es Propietario solo llegaba con el permiso
 * PM13_PERSONAL_CONSULTAR. Sin ese permiso la lista llegaba vacía, así que la pantalla Registro
 * horario no encontraba la ficha propia aunque el servidor la diera en el contexto.
 *
 * Ahora, sin permiso de Personal, la lista trae solo la ficha propia (contexto.empleado), y nada
 * más. Con permiso, todo sigue igual. Sin ficha propia, la lista sigue vacía.
 *
 * La prueba EJECUTA el bloque real «if (key === "empleados") { … }» de fuente.js y de
 * edge-auth-patch.js, con un contexto y un permiso falsos. El espejo source-recovery/fuente-recuperado.js
 * no contiene esta capa de datos (empieza en la parte de pantallas), así que no hay nada que copiar.
 */
import fs from 'node:fs';
import vm from 'node:vm';

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

function bloqueEmpleados(texto) {
  const ini = texto.indexOf('if (key === "empleados") {');
  if (ini < 0) return null;
  let i = texto.indexOf('{', ini), prof = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') prof++;
    else if (texto[i] === '}') { prof--; if (prof === 0) break; }
  }
  return texto.slice(ini, i + 1);
}

const ficha = { id: 'EMP_1', nombre: 'Caja Prueba', puesto: 'Caja', rol: 'Cajero/a', activo: true, localId: 'L1' };
const otra = { id: 'EMP_2', nombre: 'Sala Prueba', puesto: 'Sala', rol: 'Camarero/a', activo: true, localId: 'L1' };

check('el espejo no contiene la capa de datos (nada que copiar)',
  !fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8').includes('if (key === "empleados") {'));

for (const archivo of ['fuente.js', 'edge-auth-patch.js']) {
  const texto = fs.readFileSync(archivo, 'utf8');
  const bloque = bloqueEmpleados(texto);
  check(`${archivo}: tiene el bloque de la lista «empleados»`, !!bloque);
  if (!bloque) continue;
  const ctx = vm.createContext({ permiso: false, pedidos: [] });
  const leer = vm.runInContext(`(async function (key, contexto) {
    async function permisoConsultaPM13(c, clave) { pedidos.push(clave); return permiso; }
    function respuestaStorage(k, valor) { return { key: k, value: JSON.stringify(valor), shared: false }; }
    ${bloque}
    return "SIGUE";
  })`, ctx);
  const lista = async (contexto, permiso) => {
    ctx.permiso = permiso;
    const r = await leer('empleados', contexto);
    return r && r.value ? JSON.parse(r.value) : r;
  };

  const sinPermiso = await lista({ rol: 'Cajero/a', empleado: ficha, empleadosFichaje: [ficha] }, false);
  check(`${archivo}: sin permiso de Personal, la lista trae la ficha propia`,
    Array.isArray(sinPermiso) && sinPermiso.length === 1 && sinPermiso[0].id === 'EMP_1' && sinPermiso[0].nombre === 'Caja Prueba', JSON.stringify(sinPermiso));
  check(`${archivo}: se sigue preguntando por el permiso de Personal`, ctx.pedidos.includes('PM13_PERSONAL_CONSULTAR'));

  const soloPropia = await lista({ rol: 'Encargado', empleado: ficha, empleadosFichaje: [ficha, otra] }, false);
  check(`${archivo}: sin permiso, nunca trae las fichas de otras personas`,
    Array.isArray(soloPropia) && soloPropia.length === 1 && soloPropia[0].id === 'EMP_1', JSON.stringify(soloPropia));

  const sinFicha = await lista({ rol: 'Cajero/a', empleado: null, empleadosFichaje: [otra] }, false);
  check(`${archivo}: sin permiso y sin ficha propia, la lista sigue vacía`, Array.isArray(sinFicha) && sinFicha.length === 0, JSON.stringify(sinFicha));

  const sinId = await lista({ rol: 'Cajero/a', empleado: { nombre: 'Sin id' }, empleadosFichaje: [] }, false);
  check(`${archivo}: una ficha sin id no cuenta`, Array.isArray(sinId) && sinId.length === 0, JSON.stringify(sinId));

  const conPermiso = await lista({ rol: 'Encargado', empleado: ficha, empleadosFichaje: [ficha, otra] }, true);
  check(`${archivo}: con permiso de Personal, la lista es la del contexto (como antes)`,
    Array.isArray(conPermiso) && conPermiso.map((e) => e.id).join(',') === 'EMP_1,EMP_2', JSON.stringify(conPermiso));

  // Guardar «empleados» sigue siendo de solo lectura para quien no es Propietario.
  check(`${archivo}: guardar «empleados» sigue siendo solo lectura para los cargos`,
    /resumenSoloLectura\s*=\s*key\s*===\s*["']empleados["']|key\s*===\s*["']empleados["']\s*\|\|/.test(texto));
}

console.log(`\n${fallos} fallo(s).`);
process.exit(fallos ? 1 : 0);
