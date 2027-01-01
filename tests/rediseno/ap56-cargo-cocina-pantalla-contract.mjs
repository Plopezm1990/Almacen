// AP-56: el cargo técnico «Cocina» en el programa y en las funciones de servidor (edge).
//
// Comprueba, ejecutando el código real (no solo buscando texto):
//   - qué pantallas ve Cocina en el menú y en la barra del móvil (fuente.js y su espejo);
//   - que Cocina se puede asignar a alguien nuevo y que no es un cargo «configurable»;
//   - qué datos del equipo lee y guarda (edge-auth-patch.js y su copia dentro de fuente.js),
//     y que coinciden con los que permite el servidor (migración AP-56);
//   - doble factor, alta de cuenta y avisos de stock y lotes.
// La migración tiene su propia prueba: tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs
import fs from 'node:fs';
import vm from 'node:vm';

const leer = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const edge = leer('edge-auth-patch.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
  if (!ok) fallos++;
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Extrae «var NOMBRE = ...;» (de un nivel) y lo evalúa.
function bloque(texto, inicio, fin) {
  const a = texto.indexOf(inicio);
  if (a < 0) return null;
  const b = texto.indexOf(fin, a + inicio.length);
  return b < 0 ? null : texto.slice(a, b + fin.length);
}

const PANTALLAS_COCINA = ['dashboard', 'cocina', 'produccion', 'recepcion', 'conteo', 'mermas', 'fichaje'];
const BARRA_COCINA = ['dashboard', 'cocina', 'produccion', 'fichaje'];

for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
  const codigo = [
    bloque(texto, 'var ITEMS_EMPLEADO = [', '];'),
    bloque(texto, 'var ROLES_EMPLEADO = {', '\n};'),
    bloque(texto, 'var NOMBRES_ROLES = ', ';'),
    bloque(texto, 'var ROLES_RETIRADOS = [', '];'),
    bloque(texto, 'var NOMBRES_ROLES_ALTA = ', ';'),
    bloque(texto, 'var TAB_PRIORITIES_MOVIL = {', '\n};'),
    bloque(texto, 'var CONFIG_ROLES_MATRIZ = [', '];'),
  ];
  if (codigo.some((c) => c == null)) {
    check(`${nombre}: se encuentran las listas de cargos`, false, codigo.map((c) => (c ? 'sí' : 'no')).join(','));
    continue;
  }
  const ctx = {};
  vm.runInNewContext(codigo.join('\n') + '\n;this.r = { ROLES_EMPLEADO, NOMBRES_ROLES_ALTA, ROLES_RETIRADOS, TAB_PRIORITIES_MOVIL, CONFIG_ROLES_MATRIZ };', ctx);
  const r = ctx.r;
  check(`1. ${nombre}: Cocina ve Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Registro horario`,
    igual(r.ROLES_EMPLEADO.Cocina, PANTALLAS_COCINA), JSON.stringify(r.ROLES_EMPLEADO.Cocina));
  check(`2. ${nombre}: Cocina no ve TPV, Caja, Devoluciones ni Aceite`,
    !['venta', 'caja', 'devoluciones', 'aceite', 'pedidos', 'productos', 'proveedores'].some((x) => (r.ROLES_EMPLEADO.Cocina || []).includes(x)));
  check(`3. ${nombre}: barra del móvil de Cocina = Inicio, Cocina, Producción, Registro horario`,
    igual(r.TAB_PRIORITIES_MOVIL.Cocina, BARRA_COCINA), JSON.stringify(r.TAB_PRIORITIES_MOVIL.Cocina));
  check(`4. ${nombre}: Cocina se puede asignar a alguien nuevo (no está retirado)`,
    r.NOMBRES_ROLES_ALTA.includes('Cocina') && !r.ROLES_RETIRADOS.includes('Cocina'));
  check(`5. ${nombre}: Cocina no sale en «Permisos por cargo» (sus permisos son fijos)`,
    !r.CONFIG_ROLES_MATRIZ.includes('Cocina'));
  check(`6. ${nombre}: los demás cargos no cambian`,
    igual(r.ROLES_EMPLEADO['Cajero/a'], ['dashboard', 'venta', 'cocina', 'fichaje', 'caja', 'devoluciones'])
      && igual(r.ROLES_EMPLEADO['Camarero/a'], ['dashboard', 'venta', 'cocina', 'fichaje'])
      && igual(r.TAB_PRIORITIES_MOVIL['Cajero/a'], ['dashboard', 'venta', 'caja', 'fichaje']));

  check(`7. ${nombre}: doble factor: Cocina está en la lista de cargos`,
    /const CARGOS_MFA = \[[^\]]*"Cocina"/.test(texto));
  check(`8. ${nombre}: doble factor: política vacía para Cocina`,
    texto.includes('"Cocina": crearPoliticaVacia("Cocina")'));
  check(`9b. ${nombre}: el aviso de cargos retirados propone Cocina`,
    texto.includes('reasígnalo a Encargado, Cajero/a, Camarero/a o Cocina desde Personal.'));
  check(`9. ${nombre}: «Crear cuenta de acceso» ofrece el cargo Cocina`,
    /createElement\("option", \{ value: "Cocina" \}, "Cocina"\)/.test(texto));
}

// Datos del equipo: barrera del navegador (edge-auth-patch.js y su copia en fuente.js).
const CLAVES_SERVIDOR = (() => {
  const mig = leer('supabase/migrations/20261231100000_ap56_cargo_cocina.sql');
  const m = mig.match(/when p_key = any \(array\[([^\[\]]*)\]\)\\n\s*and p_rol = \\'Cocina\\'/);
  return m ? m[1].split(',').map((s) => s.replace(/\\'/g, '').trim()).sort() : null;
})();
check('10. la migración dice qué datos del equipo guarda Cocina', Array.isArray(CLAVES_SERVIDOR), String(CLAVES_SERVIDOR));

const copiaEnFuente = fuente.slice(fuente.indexOf('// ../edge-auth-patch.js'));
for (const [nombre, texto] of [['edge-auth-patch.js', edge], ['copia en fuente.js', copiaEnFuente]]) {
  const inicio = texto.indexOf('  var CLAVES_COMUNES = [');
  const fin = texto.indexOf('  async function clienteSupabase()');
  if (inicio < 0 || fin < 0) { check(`${nombre}: se encuentra la barrera`, false); continue; }
  const ctx = {};
  vm.runInNewContext(texto.slice(inicio, fin) + '\n;this.r = { puedeLeer, puedeEscribir, CLAVES_COCINA: typeof CLAVES_COCINA === "undefined" ? null : CLAVES_COCINA };', ctx);
  const { puedeLeer, puedeEscribir, CLAVES_COCINA } = ctx.r;
  check(`11. ${nombre}: CLAVES_COCINA es igual a lo que permite el servidor`,
    Array.isArray(CLAVES_COCINA) && igual([...CLAVES_COCINA].sort(), CLAVES_SERVIDOR), JSON.stringify(CLAVES_COCINA));
  const si = ['pedidos', 'conteos', 'albaranes', 'catalogoProv', 'ordenesProduccion', 'productos', 'movimientos', 'fichajes', 'locales'];
  const no = ['arqueos', 'movimientosCaja', 'devoluciones', 'freidoras', 'registrosAceite', 'traspasos', 'turnos', 'registrosAppcc'];
  check(`12. ${nombre}: Cocina lee lo suyo`, si.every((k) => puedeLeer('Cocina', k)), si.filter((k) => !puedeLeer('Cocina', k)).join(','));
  check(`13. ${nombre}: Cocina no lee caja, aceite, traspasos ni turnos`, no.every((k) => !puedeLeer('Cocina', k)), no.filter((k) => puedeLeer('Cocina', k)).join(','));
  const escribe = si.filter((k) => k !== 'locales');
  check(`14. ${nombre}: Cocina guarda lo suyo`, escribe.every((k) => puedeEscribir('Cocina', k)), escribe.filter((k) => !puedeEscribir('Cocina', k)).join(','));
  check(`15. ${nombre}: Cocina no guarda caja, aceite, traspasos, locales ni proveedores`,
    [...no, 'locales', 'proveedores', 'fichasCosto'].every((k) => !puedeEscribir('Cocina', k)));
  check(`16. ${nombre}: los demás cargos no cambian`,
    puedeEscribir('Churrero/a', 'freidoras') && puedeEscribir('Cajero/a', 'arqueos') && !puedeLeer('Camarero/a', 'pedidos'));
  // Proveedores y fichas de producción llegan del contexto del servidor, solo para leer.
  check(`17. ${nombre}: Cocina lee proveedores del contexto`,
    texto.includes('key === "proveedores" && (rol === "Cajero/a" || rol === "Churrero/a" || rol === "Cocina")'));
  check(`18. ${nombre}: Cocina lee las fichas de producción del contexto`,
    texto.includes('key === "fichasCosto" && (rol === "Churrero/a" || rol === "Cocina")'));
}
const sinLecturaVieja = (t) => !/key === "proveedores" && \(rol === "Cajero\/a" \|\| rol === "Churrero\/a"\)/.test(t) && !/key === "fichasCosto" && rol === "Churrero\/a"/.test(t);
check('19. ya no queda ninguna lectura de proveedores o fichas sin Cocina', sinLecturaVieja(edge) && sinLecturaVieja(copiaEnFuente));

// Funciones de servidor (edge).
for (const f of ['crear-cuenta-empleado', 'qa-crear-empleado']) {
  const t = leer(`supabase/functions/${f}/index.ts`);
  const m = t.match(/const ROLES_VALIDOS = new Set\(\[([\s\S]*?)\]\);/);
  const roles = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
  check(`20. ${f}: acepta el cargo Cocina`, roles.includes('Cocina'), roles.join(', '));
  check(`21. ${f}: no acepta el Propietario`, !roles.includes('Propietario'));
}
{
  const t = leer('supabase/functions/enviar-notificacion/index.ts');
  for (const aviso of ['Stock bajo', 'Lote caducado', 'Lote a punto de caducar']) {
    const m = t.match(new RegExp(`"${aviso}": \\[([^\\]]*)\\]`));
    check(`22. aviso «${aviso}» llega a Cocina`, !!m && m[1].includes('"Cocina"'), m ? m[1] : 'no encontrado');
  }
  for (const aviso of ['Caja descuadrada', 'Prefiltro completado', 'Error en el programa']) {
    const m = t.match(new RegExp(`"${aviso}": \\[([^\\]]*)\\]`));
    check(`23. aviso «${aviso}» no llega a Cocina`, !!m && !m[1].includes('"Cocina"'));
  }
}

// La versión que pide el navegador cambia para que no use la barrera vieja guardada.
check('24. index.html pide la barrera nueva', /edge-auth-patch\.js\?v=(ap56-|qaf-|q18-|q19-|q22-|q23-|q24-)/.test(leer('index.html')));

console.log(fallos ? `\n${fallos} fallo(s).` : '\nTodo en verde.');
process.exit(fallos ? 1 : 0);
