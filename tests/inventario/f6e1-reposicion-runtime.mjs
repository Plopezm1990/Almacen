// Fase 6, entrega 1 (INV-26): reposición que resta lo ya pedido y explica la cuenta.
//
// El problema: «Pide ya» quitaba de la lista cualquier producto con un pedido sin recibir, aunque ese pedido fuera
// pequeño o estuviera a medio recibir; no restaba lo reservado para encargos; la cantidad que pasaba al pedido no era
// de cajas enteras y no se explicaba la cuenta.
//
// E  fuente.js y su copia legible: las piezas son idénticas, y las tres pantallas («Pide ya» en Pedidos, la tarjeta
//    del panel y los informes) usan la misma cuenta.
// R  las reglas REALES con una fecha fija (lunes 04/01/2027):
//    - pendiente = pedido − recibido de cada línea de los pedidos sin recibir; nunca negativo;
//    - reservado = encargos sin entregar que se entregan antes de la entrega más los días de seguridad;
//    - sale si lo que hay más lo pedido no llega al día siguiente de la entrega o queda bajo el mínimo;
//    - cantidad = cobertura − (stock − reservado) − pendiente, subida a cajas enteras;
//    - si lo pedido ya cubre, va a «Ya pedido, cubre» con el porqué;
//    - lo elaborado, el utillaje, lo que no tiene proveedor con plazo o consumo no se pide;
//    - cada sugerencia explica la cuenta en palabras.
// S  simulación de 4 semanas con recepciones parciales: nunca se queda sin stock y no pide dos veces lo mismo.
//
//   node tests/inventario/f6e1-reposicion-runtime.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const leer = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\r\n/g, '\n');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function extraer(texto, nombre) {
  let i = texto.indexOf('\nfunction ' + nombre + '(');
  if (i >= 0) { const j = texto.indexOf('\n}\n', i); return texto.slice(i + 1, j + 3); }
  i = texto.indexOf('\nvar ' + nombre + ' = ');
  if (i < 0) return null;
  const re = /\n(?![\s}\])])/g; re.lastIndex = i + 1; const m = re.exec(texto);
  return texto.slice(i + 1, m ? m.index + 1 : texto.length);
}

const PIEZAS = ['DIAS_SEGURIDAD_F6E1', 'numeroF6E1', 'diasHastaProximaEntregaF6E1', 'pendientePorProductoF6E1', 'reservadoPorProductoF6E1',
  'explicacionReposicionF6E1', 'reposicionF6E1'];
const faltan = PIEZAS.filter((n) => !extraer(fuente, n) || extraer(fuente, n) !== extraer(espejo, n));
check('E1 las piezas de la reposición existen y la copia legible es idéntica', faltan.length === 0, faltan.join(', '));

for (const [nombre, t] of [['fuente.js', fuente], ['copia legible', espejo]]) {
  const llamada = (t.match(/const reposicionPedidoF6E1 = \(0, import_react4\.useMemo\)\(\(\) => reposicionF6E1\(\{[^}]*\}\)/) || [''])[0];
  check(`E2 [${nombre}] «Pide ya» sale de reposicionF6E1 con pedidos y encargos`,
    llamada.includes('pedidos: pedidosPendientes') && llamada.includes('encargos') && t.includes('const sugerenciasPedido = reposicionPedidoF6E1.pedir;'), llamada);
  check(`E3 [${nombre}] ya no se quita un producto solo por estar en un pedido`, !t.includes('!productosEnPedidoPendiente.has(p22.id)'));
  const m = t.match(/\n    Pedidos,\n    \{([\s\S]*?)\n    \}/);
  check(`E4 [${nombre}] Pedidos recibe también lo que ya está pedido y cubre`, !!m && m[1].includes('cubiertosPedido: cubiertosPedidoDelLocalActivo'), m ? m[1].slice(-300) : 'sin llamada');
  const pedidos = extraer(t, 'Pedidos') || '';
  check(`E5 [${nombre}] «Pide ya» enseña la explicación de cada sugerencia`, pedidos.includes('p22.explicacion') && pedidos.includes('data-reposicion-explicacion'));
  check(`E6 [${nombre}] «Pide ya» enseña «Ya pedido, cubre»`, pedidos.includes('cubiertosPedido = []') && pedidos.includes('Ya pedido, cubre') && pedidos.includes('data-reposicion-cubiertos'));
}
check('E7 index.html pide una versión nueva de fuente.js', /fuente\.js\?v=(f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)"/.test(leer('index.html')), (leer('index.html').match(/fuente\.js\?v=[^"]*/) || [''])[0]);

// ---------------------------------------------------------------------------------------------------------------
// Reglas reales
const apoyo = [
  extraer(fuente, 'TIPOS_NO_MERCANCIA'),
  extraer(fuente, 'esNoMercancia'),
  extraer(fuente, 'udsPorCaja'),
  extraer(fuente, 'unidadAP3A'),
  ...PIEZAS.map((n) => extraer(fuente, n) || ''),
].join('\n');
let api = null;
try {
  api = new Function(apoyo + '\nreturn { reposicionF6E1, pendientePorProductoF6E1, reservadoPorProductoF6E1, diasHastaProximaEntregaF6E1, DIAS_SEGURIDAD_F6E1 };')();
} catch (e) {
  check('R0 las piezas se pueden cargar', false, e.message);
}

if (api) {
  const HOY = new Date(2027, 0, 4, 9, 0, 0); // lunes
  const prov = { p1: { id: 'p1', nombre: 'Harinas Norte', leadTime: 3, diasReparto: [] }, p0: { id: 'p0', nombre: 'Sin plazo', leadTime: 0 } };
  const P = (id, extra = {}) => ({ id, nombre: 'Producto ' + id, unidad: 'kg', stock: 0, proveedorId: 'p1', costo: 1, tipo: 'materia_prima', ...extra });
  const productos = [
    P('A', { stock: 4, udsPorCaja: 6 }),
    P('B', { stock: 4 }),
    P('C', { stock: 2 }),
    P('D', { stock: 6, unidad: 'ud' }),
    P('E', { stock: 3, stockMinimo: 8 }),
    P('F1', { stock: 0, tipo: 'elaborado' }),
    P('F2', { stock: 0, proveedorId: '' }),
    P('F3', { stock: 0 }),
    P('F4', { stock: 0, proveedorId: 'p0' }),
    P('F5', { stock: 0, tipo: 'utillaje' }),
    P('G', { stock: 1 }),
    P('H', { stock: 1 }),
  ];
  const rotacion = [['A', 2], ['B', 2], ['C', 2], ['D', 1], ['E', 0.5], ['F1', 2], ['F2', 2], ['F3', null], ['F4', 2], ['F5', 2], ['G', 2], ['H', 2]]
    .map(([id, c]) => ({ id, consumoDiario: c }));
  const pedidos = [
    { id: 'pe1', estado: 'Parcial', items: [{ productoId: 'B', cantidad: 12, cantidadRecibida: 4 }] },
    { id: 'pe2', estado: 'Pendiente', items: [{ productoId: 'C', cantidad: 2 }] },
    { id: 'pe3', estado: 'Recibido', items: [{ productoId: 'G', cantidad: 50, cantidadRecibida: 50 }] },
    { id: 'pe4', estado: 'Parcial', items: [{ productoId: 'H', cantidad: 5, cantidadRecibida: 9 }] },
  ];
  const encargos = [
    { id: 'en1', estado: 'Pendiente', fechaEntrega: '2027-01-06', lineas: [{ productoId: 'D', cantidad: 3 }] },
    { id: 'en2', estado: 'Entregado', fechaEntrega: '2027-01-05', lineas: [{ productoId: 'D', cantidad: 5 }] },
    { id: 'en3', estado: 'Pendiente', fechaEntrega: '2027-02-10', lineas: [{ productoId: 'D', cantidad: 5 }] },
    { id: 'en4', estado: 'Cancelado', fechaEntrega: '2027-01-05', lineas: [{ productoId: 'D', cantidad: 5 }] },
  ];
  const r = api.reposicionF6E1({ productos, rotacion, proveedorPorId: prov, pedidos, encargos, hoy: HOY });
  const de = (id) => r.pedir.find((x) => x.id === id);
  const ids = r.pedir.map((x) => x.id);

  const pend = api.pendientePorProductoF6E1(pedidos);
  check('R1 pendiente = pedido − recibido, solo de los pedidos sin recibir, nunca negativo',
    pend.get('B') === 8 && pend.get('C') === 2 && !pend.get('G') && !pend.get('H'), [...pend.entries()]);
  const res = api.reservadoPorProductoF6E1(encargos, '2027-01-14');
  check('R2 reservado = encargos sin entregar que se entregan antes del límite', res.get('D') === 3, [...res.entries()]);
  check('R3 días hasta la entrega: el plazo del proveedor; con días de reparto, el primero que toca',
    api.diasHastaProximaEntregaF6E1(3, [], HOY) === 3 && api.diasHastaProximaEntregaF6E1(3, [5], HOY) === 4 && api.DIAS_SEGURIDAD_F6E1 === 7);

  const a = de('A');
  check('R4 A: sin pedidos, cobertura 2×(3+7)=20, tiene 4 → faltan 16 → 3 cajas de 6 = 18',
    !!a && a.necesidad === 16 && a.cantidadSugerida === 18 && a.cajasSugeridas === 3 && a.pendiente === 0, a);
  check('R5 B: el pedido a medio recibir (faltan 8) ya cubre → no sale en «Pide ya» y sale en «Ya pedido, cubre»',
    !ids.includes('B') && r.cubiertos.some((x) => x.id === 'B' && x.pendiente === 8), r.cubiertos);
  const c = de('C');
  check('R6 C: un pedido pequeño NO esconde el producto: faltan 20 − 2 − 2 = 16',
    !!c && c.pendiente === 2 && c.necesidad === 16 && c.cantidadSugerida === 16 && c.cajasSugeridas === null, c);
  const d = de('D');
  check('R7 D: resta lo reservado para encargos que se entregan a tiempo (3), no los entregados, cancelados ni lejanos',
    !!d && d.reservado === 3 && d.necesidad === 7 && d.cantidadSugerida === 7, d);
  const e = de('E');
  check('R8 E: bajo el mínimo (8) aunque gaste poco: la cobertura no baja del mínimo → faltan 5',
    !!e && e.necesidad === 5 && e.cantidadSugerida === 5, e);
  check('R9 no se pide lo elaborado, lo que no tiene proveedor, consumo o plazo, ni el utillaje',
    ['F1', 'F2', 'F3', 'F4', 'F5'].every((x) => !ids.includes(x)), ids);
  check('R10 un pedido ya recibido o recibido de más no cuenta como pendiente (G y H se piden)',
    de('G')?.pendiente === 0 && de('H')?.pendiente === 0, [de('G'), de('H')]);
  const orden = r.pedir.map((x) => x.margen);
  check('R11 ordenado por lo que antes se acaba', orden.every((v, i) => i === 0 || orden[i - 1] <= v), orden);
  check('R12 cada sugerencia conserva lo que usan las pantallas',
    ['id', 'nombre', 'proveedorId', 'proveedorNombre', 'diasHastaEntrega', 'cantidadSugerida', 'cajasSugeridas', 'dias', 'costo', 'consumoDiario', 'margen', 'leadTime', 'explicacion', 'unidad']
      .every((k) => k in a), Object.keys(a));
  check('R13 A explica la cuenta: consumo, cobertura, stock, lo que falta y las cajas',
    a.explicacion === 'Gastas 2 kg al día. Hasta la entrega (3 días) y 7 días más: 20 kg. Tienes 4 kg. Faltan 16 kg: 3 cajas de 6 kg (18 kg).', a.explicacion);
  check('R14 C explica lo ya pedido',
    c.explicacion === 'Gastas 2 kg al día. Hasta la entrega (3 días) y 7 días más: 20 kg. Tienes 2 kg. Ya pedidos: 2 kg. Faltan 16 kg.', c.explicacion);
  check('R15 D explica lo reservado',
    d.explicacion === 'Gastas 1 ud al día. Hasta la entrega (3 días) y 7 días más: 10 ud. Tienes 6 ud (3 para encargos). Faltan 7 ud.', d.explicacion);
  check('R16 E explica el mínimo',
    e.explicacion === 'Gastas 0,5 kg al día. Hasta la entrega (3 días) y 7 días más: 5 kg; el mínimo es 8 kg. Tienes 3 kg. Faltan 5 kg.', e.explicacion);
  const b = r.cubiertos.find((x) => x.id === 'B');
  check('R17 B explica por qué no hace falta pedir',
    !!b && b.explicacion === 'Gastas 2 kg al día. Hasta la entrega (3 días) y 7 días más: 20 kg. Tienes 4 kg. Ya pedidos: 8 kg. Llega para el día siguiente a la entrega.', b?.explicacion);
  check('R18 sin datos no falla', Array.isArray(api.reposicionF6E1().pedir) && Array.isArray(api.reposicionF6E1({}).cubiertos));
  check('R19 proveedorPorId vale como función o como objeto',
    api.reposicionF6E1({ productos, rotacion, proveedorPorId: (id) => prov[id], pedidos, encargos, hoy: HOY }).pedir.length === r.pedir.length);
  check('R20 stock negativo cuenta como cero', api.reposicionF6E1({ productos: [P('N', { stock: -5 })], rotacion: [{ id: 'N', consumoDiario: 1 }], proveedorPorId: prov, hoy: HOY }).pedir[0]?.necesidad === 10);

  // -------------------------------------------------------------------------------------------------------------
  // Simulación de 4 semanas
  const consumo = 5, caja = 12;
  let stock = 40, roturas = 0, pedidosHechos = 0, comprado = 0, consumido = 0, pedidosSimultaneos = 0;
  const abiertos = [];
  for (let dia = 0; dia < 28; dia++) {
    const hoy = new Date(2027, 0, 4 + dia, 9);
    // llegadas: la mitad el día previsto y el resto al día siguiente
    abiertos.forEach((pe) => {
      if (pe.llega === dia) { const mitad = Math.floor(pe.items[0].cantidad / 2); pe.items[0].cantidadRecibida = mitad; stock += mitad; pe.estado = 'Parcial'; }
      if (pe.llega + 1 === dia) { const resto = pe.items[0].cantidad - pe.items[0].cantidadRecibida; pe.items[0].cantidadRecibida += resto; stock += resto; pe.estado = 'Recibido'; }
    });
    const rr = api.reposicionF6E1({
      productos: [{ id: 'S', nombre: 'Simulado', unidad: 'ud', stock, proveedorId: 'p1', udsPorCaja: caja, tipo: 'materia_prima' }],
      rotacion: [{ id: 'S', consumoDiario: consumo }], proveedorPorId: prov, pedidos: abiertos.filter((p) => p.estado !== 'Recibido'), hoy,
    });
    const s = rr.pedir[0];
    if (s) {
      if (abiertos.some((p) => p.estado !== 'Recibido')) pedidosSimultaneos++;
      abiertos.push({ id: 'sim' + dia, estado: 'Pendiente', llega: dia + 3, items: [{ productoId: 'S', cantidad: s.cantidadSugerida, cantidadRecibida: 0 }] });
      pedidosHechos++; comprado += s.cantidadSugerida;
      if (s.cantidadSugerida % caja !== 0) roturas += 1000;
    }
    if (stock < consumo) roturas++;
    const sale = Math.min(stock, consumo); stock -= sale; consumido += sale;
  }
  check('S1 en 4 semanas con recepciones parciales nunca se queda sin stock', roturas === 0, { roturas });
  check('S2 pide en cajas enteras y no pide dos veces lo mismo (lo comprado no pasa de lo consumido más una cobertura)',
    comprado <= consumido + consumo * (3 + 7) + caja && pedidosHechos >= 2, { comprado, consumido, pedidosHechos });
  check('S3 con un pedido a medio recibir no hace un pedido nuevo que sobre', pedidosSimultaneos <= 1, { pedidosSimultaneos });
}

console.log(fallos ? `\n${fallos} comprobación(es) fallan` : '\nTodo correcto');
process.exit(fallos ? 1 : 0);
