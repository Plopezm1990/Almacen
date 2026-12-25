/**
 * INV-02 e INV-12 (auditoría de Inventario, 22/12/2026): decimales y stock mínimo desde la ficha.
 *
 *   node tests/inventario/inv02-decimales-producto-ui-runtime.mjs
 *
 * Ejecuta las funciones reales del programa (fuente.js y su copia legible) con un servidor falso
 * y comprueba en el texto que la ficha las usa:
 *   1. kg, g, L, ml… admiten decimales por defecto; «unidad», «botella» o vacío no.
 *   2. Con conexión se llama a inv02_configurar_cantidades_producto con empresa, local, producto,
 *      decimales y mínimo; la respuesta trae la precisión y el mínimo del servidor.
 *   3. Errores del servidor con texto para el usuario (stock con decimales, permiso, producto
 *      aún sin guardar, función no disponible, fallo de red).
 *   4. Sin conexión (modo local) no llama al servidor.
 *   5. La ficha: casilla «¿Se cuenta con decimales?» en alta y edición; el alta envía la
 *      precisión; la edición llama al servidor antes de guardar si cambian decimales o mínimo y,
 *      si falla, no cierra ni guarda; la carga desde el servidor trae decimales y precisión.
 *   6. fuente.js y la copia legible tienen el mismo código.
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fuenteConMotorINV31 } from '../helpers/motor-stock-inv31.mjs'; // INV-31: el motor de stock vive en su propio archivo

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const fuente = fuenteConMotorINV31(readFileSync(path.join(raiz, 'fuente.js'), 'utf8'));
const copia = fuenteConMotorINV31(readFileSync(path.join(raiz, 'source-recovery/fuente-recuperado.js'), 'utf8'));

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

function trozo(src, inicio, fin) {
  const a = src.indexOf(inicio);
  if (a < 0) return null;
  const b = src.indexOf(fin, a);
  return b < 0 ? null : src.slice(a, b);
}
const INI = '// INV-02 (22/12/2026): decimales y stock m';
const FIN = '// FIN INV-02 cantidades';
const codigo = trozo(fuente, INI, FIN);
const codigoCopia = trozo(copia, INI, FIN);
check('0. las funciones INV-02 existen en el programa', !!codigo);
if (!codigo) { console.log(`\n${fallos} FALLO(S)`); process.exit(1); }

const llamadas = [];
let respuesta = null;
const ventana = {
  __nubeActiva: true,
  getSupabaseClient: async () => ({
    rpc: async (nombre, args) => { llamadas.push({ nombre, args }); if (respuesta instanceof Error) throw respuesta; return respuesta; }
  })
};
// INV-29: las acciones de servidor usan la regla común sin conexión.
function extraerINV29(src, firma) {
  const i = src.indexOf(firma);
  if (i < 0) return '';
  const p = src.indexOf('{', src.indexOf(')', i));
  let n = 0;
  for (let j = p; j < src.length; j++) {
    if (src[j] === '{') n++;
    else if (src[j] === '}' && --n === 0) return src.slice(i, j + 1);
  }
  return '';
}
const reglaSinConexionINV29 = (src) => ['function esErrorTransitorioPM08(', 'function esSinConexionINV29(', 'function avisoSinConexionINV29('].map((f) => extraerINV29(src, f)).join('\n');
const mod = new Function('window', `${reglaSinConexionINV29(fuente)}\n${codigo}; return { unidadAdmiteDecimalesINV02, configurarCantidadesProductoINV02 };`)(ventana);

// 1
const si = ['kg', 'KG', 'Kg.', 'g', 'gr', 'gramos', 'kilo', 'l', 'L', 'litro', 'litros', 'ml', 'cl'];
const no = ['unidad', 'ud', 'botella', 'caja', '', null, undefined];
check('1a. kg, g, litros… admiten decimales', si.every((u) => mod.unidadAdmiteDecimalesINV02(u) === true), si.filter((u) => !mod.unidadAdmiteDecimalesINV02(u)).join(','));
check('1b. unidad, botella, caja o vacío no', no.every((u) => mod.unidadAdmiteDecimalesINV02(u) === false));

// 2
respuesta = { data: { ok: true, fraccionable: true, precision_cantidad: 3, minimo: 2.5 }, error: null };
let r = await mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: true, minimo: '2.5' });
check('2a. llama a la función del servidor una vez', llamadas.length === 1 && llamadas[0].nombre === 'inv02_configurar_cantidades_producto');
check('2b. con empresa, local, producto, decimales y mínimo numérico', JSON.stringify(llamadas[0]?.args) === JSON.stringify({ p_empresa_id: 'E1', p_local_id: 'L1', p_producto_id: 'P1', p_fraccionable: true, p_minimo: 2.5 }), JSON.stringify(llamadas[0]?.args));
check('2c. devuelve lo que confirma el servidor', r.ok === true && r.fraccionable === true && r.precisionCantidad === 3 && r.stockMinimo === 2.5, JSON.stringify(r));
llamadas.length = 0;
await mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: false, minimo: '' });
check('2d. mínimo vacío se envía como null (se conserva)', llamadas[0]?.args.p_minimo === null && llamadas[0]?.args.p_fraccionable === false, JSON.stringify(llamadas[0]?.args));

// 3
const casos = [
  ['stock_con_decimales', /entera/],
  ['no_autorizado', /Propietario|Encargado/],
  ['producto_no_encontrado', /servidor/],
  ['Could not find the function public.inv02_configurar_cantidades_producto PGRST202', /todav[ií]a no est[aá] disponible/]
];
for (const [mensaje, esperado] of casos) {
  respuesta = { data: null, error: { message: mensaje } };
  r = await mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: true });
  check(`3. error «${mensaje.slice(0, 22)}» con texto claro`, r.ok === false && esperado.test(r.error) && !/inv02|PGRST|_/.test(r.error), r.error);
}
respuesta = new Error('red caída');
r = await mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: true });
check('3e. fallo de red: error sin cerrar', r.ok === false && /conexi[oó]n/.test(r.error), r.error);

// 4
llamadas.length = 0;
ventana.__nubeActiva = false;
r = await mod.configurarCantidadesProductoINV02('E1', 'L1', 'P1', { fraccionable: true });
check('4. sin conexión no llama al servidor (modo local)', llamadas.length === 0 && r.ok === true && r.local === true, JSON.stringify(r));

// 5 — la ficha
const ini = fuente.indexOf('function Productos({');
const vista = fuente.slice(ini, fuente.indexOf('\nfunction ', ini + 30));
const casillas = vista.match(/¿Se cuenta con decimales\?|\\xBFSe cuenta con decimales\?/g) || [];
check('5a. casilla «¿Se cuenta con decimales?» en alta y en edición', casillas.length >= 2, String(casillas.length));
check('5b. el alta envía la precisión según la casilla', /addProducto\(\{\s*\.\.\.form,\s*precisionCantidad: form\.fraccionable === true \? 3 : 0/.test(vista));
check('5c. al escribir la unidad se propone la casilla (si no se tocó)', /fraccionable: fraccTocadoINV02 \? form\.fraccionable === true : unidadAdmiteDecimalesINV02\(u22\)/.test(vista));
const submitEdit = trozo(vista, 'async function submitEdit()', 'function convertirFichasAfectadas');
check('5d. la edición es asíncrona y llama al servidor si cambian decimales o mínimo', !!submitEdit && /await configurarCantidadesProducto\(/.test(submitEdit) && /cambiaDecimales \|\| cambiaMinimo/.test(submitEdit));
check('5e. si el servidor falla: muestra el error y no guarda', !!submitEdit && /if \(!servidor\.ok\) \{\s*setEditError\(servidor\.error\);\s*return;/.test(submitEdit) && submitEdit.indexOf('if (!servidor.ok)') < submitEdit.indexOf('updateProducto('));
check('5f. el botón no se pulsa dos veces mientras guarda', /disabled: editGuardandoINV02/.test(vista));
check('5g. la ficha recibe configurarCantidadesProducto desde la app', /configurarCantidadesProducto: \(productoId, datos\) => configurarCantidadesProductoINV02\(empresaDelLocalActivo\?\.id \|\| null, localActivoId, productoId, datos\)/.test(fuente));
check('5h. la carga desde el servidor trae decimales y precisión', /fraccionable: st2\.fraccionable === true, precisionCantidad: Number\(st2\.precision_cantidad\) \|\| 0/.test(fuente));

// 6
const partes = [INI, '5g', '5h'];
const paridad = codigo === codigoCopia
  && copia.includes('configurarCantidadesProducto: (productoId, datos) => configurarCantidadesProductoINV02(')
  && copia.includes('fraccionable: st2.fraccionable === true, precisionCantidad: Number(st2.precision_cantidad) || 0')
  && trozo(copia, 'async function submitEdit()', 'function convertirFichasAfectadas') === submitEdit;
check('6. fuente.js y la copia legible coinciden', paridad, partes.length ? '' : '');

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
