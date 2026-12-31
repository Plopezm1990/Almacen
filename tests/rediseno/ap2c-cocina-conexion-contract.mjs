#!/usr/bin/env node
// Entrega 2C de la auditoría de apariencia: Cocina y conexión
// (AP-05, AP-06, AP-26, AP-27, AP-28, AP-53 y AP-54).
// docs/auditoria-apariencia/12_BACKLOG_PRIORIZADO.md y 17_ENTREGA_2C.md.
// La medida de verdad es Chromium. Esta prueba ejecuta de verdad las reglas puras
// (mesa, minutos, estados, hora, conexión), la lectura de la mesa con un servidor falso,
// y vigila en el código que cada arreglo sigue en su sitio.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const fuente = leer('fuente.js');
const espejo = leer('source-recovery/fuente-recuperado.js');
const css = leer('la-apariencia.css');

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${ok || !detalle ? '' : ' :: ' + detalle}`);
  if (!ok) fallos += 1;
};
const ambos = (nombre, prueba) => {
  check(`${nombre} (fuente.js)`, prueba(fuente));
  check(`${nombre} (espejo)`, prueba(espejo));
};
const entre = (texto, desde, hasta) => {
  const i = texto.indexOf(desde);
  if (i < 0) return '';
  const j = texto.indexOf(hasta, i + desde.length);
  return j < 0 ? '' : texto.slice(i, j);
};
const cuenta = (texto, trozo) => texto.split(trozo).length - 1;
const reglas = (t) => entre(t, '\nfunction etiquetaMesaAP05(', '\nasync function mesasDeComandasAP05(');
const lecturaMesas = (t) => entre(t, '\nasync function mesasDeComandasAP05(', '\nfunction CocinaA10(');
const cocina = (t) => entre(t, '\nfunction CocinaA10(', '\nfunction Traspasos(');
const listar = (t) => entre(t, '  async function listarComandasA10(', '  async function listarPedidosTurnoRediseno(');
const tarjeta = (t) => entre(cocina(t), '  function renderComanda(comanda) {', '\n  const responsableActivoC01');

// ------------------------------------------------------------------ A. Reglas puras
let R = null;
try {
  const texto = reglas(fuente);
  if (texto) {
    R = new Function(`${texto}\nreturn { etiquetaMesaAP05, umbralesCocinaAP05, esperaComandaAP05, estadoComandaAP27, marcaComandaAP27, horaCortaAP54, datosViejosAP54, textoConexionAP28 };`)();
  }
} catch (error) {
  check('A0. las reglas de la 2C se pueden ejecutar', false, String(error?.message || error));
}
check('A0. hay un bloque de reglas puras antes de la Cocina (etiquetaMesaAP05 … textoConexionAP28)', !!R);
if (R) {
  check('A1. mesa «4» se lee «Mesa 4»; «Terraza 2» se queda; solo código «M7» es «Mesa M7»; sin mesa es «Sin mesa»',
    R.etiquetaMesaAP05({ nombre: '4' }) === 'Mesa 4' && R.etiquetaMesaAP05({ nombre: 'Terraza 2' }) === 'Terraza 2'
    && R.etiquetaMesaAP05({ nombre: '', codigo: 'M7' }) === 'Mesa M7' && R.etiquetaMesaAP05(null) === 'Sin mesa',
    [R.etiquetaMesaAP05({ nombre: '4' }), R.etiquetaMesaAP05({ nombre: 'Terraza 2' }), R.etiquetaMesaAP05({ nombre: '', codigo: 'M7' }), R.etiquetaMesaAP05(null)].join(' | '));
  const d = R.umbralesCocinaAP05(undefined);
  const t = R.umbralesCocinaAP05({ ambar: '7', rojo: '12' });
  const mal = R.umbralesCocinaAP05({ ambar: 20, rojo: 12 });
  const raro = R.umbralesCocinaAP05({ ambar: 'x', rojo: -3 });
  check('A2. avisos de tiempo: 10 y 15 min por defecto; se aceptan otros; si el rojo no va después del ámbar, vuelven los de por defecto',
    d.ambar === 10 && d.rojo === 15 && t.ambar === 7 && t.rojo === 12 && mal.ambar === 10 && mal.rojo === 15 && raro.ambar === 10 && raro.rojo === 15,
    JSON.stringify({ d, t, mal, raro }));
  const ahora = Date.UTC(2026, 11, 26, 12, 0, 0);
  const hace = (min) => new Date(ahora - min * 60000).toISOString();
  const e6 = R.esperaComandaAP05(hace(6), ahora);
  const e10 = R.esperaComandaAP05(hace(10), ahora);
  const e15 = R.esperaComandaAP05(hace(15.2), ahora);
  const e0 = R.esperaComandaAP05(hace(0.4), ahora);
  const eMal = R.esperaComandaAP05('no es fecha', ahora);
  const eOtro = R.esperaComandaAP05(hace(6), ahora, { ambar: 5, rojo: 8 });
  check('A3. espera: 6 min «hace 6 min» normal; 10 ámbar; 15 rojo; menos de 1 «hace menos de 1 min»; fecha mala sin texto; umbrales propios',
    e6.texto === 'hace 6 min' && e6.nivel === 'normal' && e6.minutos === 6
    && e10.nivel === 'ambar' && e15.nivel === 'rojo' && e15.texto === 'hace 15 min'
    && e0.texto === 'hace menos de 1 min' && e0.nivel === 'normal'
    && eMal.texto === '' && eMal.minutos === null && eMal.nivel === 'normal'
    && eOtro.nivel === 'ambar',
    JSON.stringify({ e6, e10, e15, e0, eMal, eOtro }));
  check('A4. estados para la cocina: «Nueva», «En marcha» y «Sin estación» (ninguno en mayúsculas de sistema)',
    R.estadoComandaAP27('PENDIENTE') === 'Nueva' && R.estadoComandaAP27('RECIBIDA') === 'En marcha' && R.estadoComandaAP27('BLOQUEADA') === 'Sin estación',
    [R.estadoComandaAP27('PENDIENTE'), R.estadoComandaAP27('RECIBIDA'), R.estadoComandaAP27('BLOQUEADA')].join(' | '));
  check('A5. «ALTA» y «NUEVA» no se enseñan; un cambio dice «Cambio»; una anulación dice «ANULADO»',
    R.marcaComandaAP27('ALTA') === '' && R.marcaComandaAP27('NUEVA') === '' && R.marcaComandaAP27('CAMBIO') === 'Cambio' && R.marcaComandaAP27('CANCELACION') === 'ANULADO');
  const h = new Date(2026, 11, 26, 13, 19, 40).getTime();
  check('A6. hora corta «13:19» y datos viejos a partir de 2 minutos (no antes, ni sin hora)',
    R.horaCortaAP54(h) === '13:19' && R.horaCortaAP54(new Date(2026, 0, 1, 7, 5).getTime()) === '07:05' && R.horaCortaAP54(null) === ''
    && R.datosViejosAP54(h, h + 119999) === false && R.datosViejosAP54(h, h + 120001) === true && R.datosViejosAP54(null, h) === false);
  check('A7. textos de la conexión: «Sin conexión. Puedes mirar, pero no se guarda.» y «Conexión recuperada.»',
    R.textoConexionAP28('sin') === 'Sin conexión. Puedes mirar, pero no se guarda.' && R.textoConexionAP28('vuelta') === 'Conexión recuperada.' && R.textoConexionAP28('bien') === '');
}
ambos('A8. las mismas reglas en los dos archivos', (t) => reglas(t) === reglas(fuente) && reglas(t).length > 0);

// ------------------------------------------------------------------ B. AP-05: la mesa se lee con permisos que ya existen
function servidorFalso(tablas, registro) {
  return {
    from(tabla) {
      const filtros = [];
      let orden = null;
      const q = {
        select(campos) { registro.push(tabla + ':' + campos); return q; },
        eq(c, v) { filtros.push((f) => String(f[c]) === String(v)); return q; },
        in(c, vs) { filtros.push((f) => vs.map(String).includes(String(f[c]))); return q; },
        order(c, o) { orden = { c, asc: o?.ascending !== false }; return q; },
        then(ok, ko) {
          if (tablas.__error === tabla) return Promise.resolve({ data: null, error: { message: 'caido' } }).then(ok, ko);
          let filas = (tablas[tabla] || []).filter((f) => filtros.every((p) => p(f)));
          if (orden) filas = [...filas].sort((a, b) => (a[orden.c] < b[orden.c] ? -1 : 1) * (orden.asc ? 1 : -1));
          return Promise.resolve({ data: filas, error: null }).then(ok, ko);
        }
      };
      return q;
    }
  };
}
let mesasDeComandas = null;
try {
  const texto = lecturaMesas(fuente);
  if (texto) mesasDeComandas = new Function(`${texto}\nreturn mesasDeComandasAP05;`)();
} catch (error) {
  check('B0. mesasDeComandasAP05 se puede ejecutar', false, String(error?.message || error));
}
check('B0. hay una lectura de la mesa de cada comanda (mesasDeComandasAP05)', typeof mesasDeComandas === 'function');
if (typeof mesasDeComandas === 'function') {
  const tablas = {
    pedidos_tpv: [
      { id: 'p1', cuenta_id: 'c1', empresa_id: 'E', local_id: 'L' },
      { id: 'p2', cuenta_id: 'c2', empresa_id: 'E', local_id: 'L' },
      { id: 'p3', cuenta_id: 'c3', empresa_id: 'E', local_id: 'L' },
      { id: 'pX', cuenta_id: 'c1', empresa_id: 'OTRA', local_id: 'L' }
    ],
    cuenta_mesa_asignaciones: [
      { cuenta_id: 'c1', mesa_id: 'm-vieja', desde: '2026-12-26T10:00:00Z', empresa_id: 'E', local_id: 'L' },
      { cuenta_id: 'c1', mesa_id: 'm4', desde: '2026-12-26T11:00:00Z', empresa_id: 'E', local_id: 'L' },
      { cuenta_id: 'c2', mesa_id: 'm9', desde: '2026-12-26T11:30:00Z', empresa_id: 'E', local_id: 'L' }
    ],
    tpv_mesas: [
      { id: 'm4', nombre: '4', codigo: 'M4', empresa_id: 'E', local_id: 'L' },
      { id: 'm9', nombre: 'Terraza 2', codigo: 'T2', empresa_id: 'E', local_id: 'L' },
      { id: 'm-vieja', nombre: '1', codigo: 'M1', empresa_id: 'E', local_id: 'L' }
    ]
  };
  const registro = [];
  const comandas = [{ id: 'k1', pedido_id: 'p1' }, { id: 'k2', pedido_id: 'p2' }, { id: 'k3', pedido_id: 'p3' }, { id: 'k4', pedido_id: 'p1' }];
  const r = await mesasDeComandas(servidorFalso(tablas, registro), 'E', 'L', comandas);
  check('B1. cada pedido trae su mesa: la última asignada a la cuenta («4», no la «1» de antes) y «Terraza 2»; sin mesa no sale',
    r?.p1?.nombre === '4' && r?.p2?.nombre === 'Terraza 2' && !('p3' in (r || {})), JSON.stringify(r));
  check('B2. solo lee tres tablas que la cocina ya puede leer (pedidos_tpv, cuenta_mesa_asignaciones, tpv_mesas), una vez cada una',
    registro.length === 3 && registro[0].startsWith('pedidos_tpv:') && registro[1].startsWith('cuenta_mesa_asignaciones:') && registro[2].startsWith('tpv_mesas:'), registro.join(' | '));
  const vacio = [];
  const r0 = await mesasDeComandas(servidorFalso(tablas, vacio), 'E', 'L', []);
  check('B3. sin comandas no pregunta nada al servidor', vacio.length === 0 && JSON.stringify(r0) === '{}');
  const rCaido = await mesasDeComandas(servidorFalso({ ...tablas, __error: 'cuenta_mesa_asignaciones' }, []), 'E', 'L', comandas);
  check('B4. si una lectura falla, la comanda sale igual, sin mesa (no rompe la cocina)', JSON.stringify(rCaido) === '{}', JSON.stringify(rCaido));
}
ambos('B5. listarComandasA10 añade la mesa en la lista y en el filtro por pedido', (t) => {
  const l = listar(t);
  return cuenta(l, 'mesasDeComandasAP05(') >= 1 && /mesa:\s*mesas\[/.test(l) && /return \{ ok: true, comandas: await conMesa\(/.test(l);
});
ambos('B6. la misma lectura de mesa en los dos archivos', (t) => lecturaMesas(t) === lecturaMesas(fuente) && lecturaMesas(t).length > 0);

// ------------------------------------------------------------------ C. AP-05, AP-06, AP-26 y AP-27: la tarjeta de la comanda
ambos('C1. cabecera con mesa y minutos: etiquetaMesaAP05(comanda.mesa) y esperaComandaAP05', (t) => {
  const c = tarjeta(t);
  return c.includes('etiquetaMesaAP05(comanda.mesa)') && c.includes('esperaComandaAP05(comanda.created_at, ahora, umbrales)') && c.includes('"data-espera": espera.nivel');
});
ambos('C2. el código del pedido y la hora exacta van dentro de «Detalle», no en la cabecera', (t) => {
  const c = tarjeta(t);
  const detalle = entre(c, 'h3("details", { className: "la-cocina-detalle"', '\n');
  return !c.includes('"Pedido ", String(comanda.pedido_id || "").slice(-12), " · ", comanda.created_at') && detalle.includes('"Detalle"') && detalle.includes('comanda.pedido_id');
});
ambos('C3. el plato es «2 × Bocadillo de jamón» (cantidad delante) con la clase de 20 px', (t) => {
  const c = tarjeta(t);
  return c.includes('className: "la-cocina-plato"') && c.includes('String(linea.cantidad), " × ", nombreProducto(linea.producto_id)') && !c.includes('nombreProducto(linea.producto_id), " · ", String(linea.cantidad)');
});
ambos('C4. la nota va aparte, con la clase de 18 px sobre fondo ámbar', (t) => tarjeta(t).includes('className: "la-cocina-nota"'));
ambos('C5. botón «Letra grande» que se recuerda en el equipo', (t) => {
  const c = cocina(t);
  return c.includes('"Letra grande"') && c.includes('ariaPressed: letraGrande') && c.includes('la_suite_cocina_letra_v1') && c.includes('"la-cocina-letra-grande"');
});
ambos('C6. un solo «Reimprimir» por comanda, dentro de «⋯», y ninguno por línea', (t) => {
  const c = tarjeta(t);
  const lineas = entre(c, 'lineas.map((linea) => {', '\n      }),');
  const mas = entre(c, 'h3("details", { className: "la-cocina-mas"', '\n');
  return cuenta(c, 'reimprimirComandaA10(comanda.id)') === 1 && !lineas.includes('Reimprimir') && lineas.length > 0 && mas.includes('Reimprimir') && mas.includes('"aria-label": "Más acciones de la comanda"');
});
ambos('C7. «Recibida» ancho y de 56 px (clase la-cocina-recibida)', (t) => /h3\(Btn, \{ claseExtra: "la-cocina-recibida", "data-dcocina-recibida": comanda\.id, disabled/.test(tarjeta(t)));
ambos('C8. fuera la frase «La cocina enruta comandas…» y los estados en mayúsculas de sistema', (t) => {
  const c = cocina(t);
  return !c.includes('La cocina enruta comandas') && !c.includes('No mueve stock, no cobra ni emite fiscalidad')
    && !c.includes('String(comanda.estado || "PENDIENTE")') && !c.includes('String(linea.accion || "ALTA")') && !c.includes('String(comanda.tipo || "COMANDA")')
    && c.includes('estadoComandaAP27(comanda.estado)') && c.includes('marcaComandaAP27(linea.accion)') && c.includes('marcaComandaAP27(comanda.tipo)');
});
ambos('C9. los avisos de tiempo se cambian en la gestión y se guardan en el equipo', (t) => {
  const c = cocina(t);
  return c.includes('la_suite_cocina_tiempos_v1') && c.includes('"Ámbar a partir de (min)"') && c.includes('"Rojo a partir de (min)"') && c.includes('umbralesCocinaAP05(');
});

// ------------------------------------------------------------------ D. AP-53: platos sin estación
ambos('D1. sin la frase larga; el encargado ve «Elegir estación» y el resto «Avisa al encargado: hay platos sin estación.»', (t) => {
  const c = cocina(t);
  return !c.includes('Hay comandas sin ruta de preparación') && !c.includes('Sin ruta de preparación: esta comanda está bloqueada')
    && c.includes('"Avisa al encargado: hay platos sin estación."') && c.includes('"Elegir estación"') && c.includes('puedeElegirEstacion')
    // En modo local no hay cargo (miPerfil vacío): como en «Anular venta», el dueño del equipo puede elegir.
    && /puedeElegirEstacion = !\(typeof window !== "undefined" && window\.__nubeActiva === true\) \|\| \["Propietario", "Encargado"\]\.includes\(String\(rolPerfil/.test(c);
});
// La regla del servidor sigue igual: asignar la estación no reenvía la comanda bloqueada.
// El encargado lo lee en la tarjeta donde asigna (lo vigila también a10-route-recovery-regression.mjs).
ambos('D3. la tarjeta de asignar avisa de que no se reenvía la comanda bloqueada', (t) => {
  const tarjeta = entre(t, 'id: "la-cocina-asignar"', 'h3(Field, { label: "Producto" }');
  return tarjeta.includes('"Vale para las comandas nuevas. Esta asignación no reenvía automáticamente la comanda existente."');
});
ambos('D2. «Elegir estación» abre la gestión y lleva a «Asignar producto a estación»', (t) => {
  const c = cocina(t);
  return c.includes('function elegirEstacion()') && c.includes('setMostrarGestionCocina(true)') && c.includes('id: "la-cocina-asignar"');
});

// ------------------------------------------------------------------ E. AP-54: datos al día
ambos('E1. Cocina: «Actualizado a las …», lectura sola cada 30 s y aviso a los 2 minutos sin datos', (t) => {
  const c = cocina(t);
  return c.includes('"Actualizado a las ", horaCortaAP54(horaComandas)') && c.includes('refrescarComandas({ silencioso: true })')
    && /setInterval\([^]{0,400}3e4\)/.test(c) && c.includes('datosViejosAP54(horaComandas, ahora)')
    && c.includes('"Hace más de 2 minutos que no llegan datos. Pulsa «Actualizar»."') && c.includes('document.visibilityState');
});
ambos('E2. Inicio y Caja dicen a qué hora llegaron los datos del servidor', (t) => {
  return t.includes('\nfunction LineaActualizadoA54(') && cuenta(t, 'createElement(LineaActualizadoA54, { hora: horaDatosA54') === 2
    && /tab === "caja" && \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(import_react4\.default\.Fragment, null, \/\* @__PURE__ \*\/ import_react4\.default\.createElement\(LineaActualizadoA54/.test(t);
});
ambos('E3. la hora se pone al terminar de cargar y tras leer stock y caja del servidor', (t) => {
  return /setReady\(true\);\n\s*setHoraDatosA54\(Date\.now\(\)\);/.test(t)
    && /await sincronizarCajaPm08\([^\n]*\);\n\s*if \(esContextoVigente\(\)\) setHoraDatosA54\(Date\.now\(\)\);/.test(t);
});

// ------------------------------------------------------------------ F. AP-28: sin conexión
ambos('F1. una franja de conexión para toda la aplicación (TPV y Cocina incluidos)', (t) => {
  const comp = entre(t, '\nfunction FranjaConexionAP28(', '\nfunction ');
  return comp.includes('addEventListener("offline"') && comp.includes('addEventListener("online"') && comp.includes('textoConexionAP28(')
    && comp.includes('role: "status"') && comp.includes('"aria-live": "polite"') && comp.includes('className: "la-franja-conexion"')
    && comp.includes('window.__nubeActiva === true') && /4e3/.test(comp)
    && cuenta(t, 'createElement(FranjaConexionAP28, null)') === 1;
});
check('F2. la franja se queda fija arriba y no la pisa el estilo general de los avisos',
  /\.la-franja-conexion\.la-franja-conexion\s*\{[^}]*position:\s*fixed[^}]*top:\s*0/.test(css)
  && /\.la-franja-conexion\[data-estado="sin"\]/.test(css) && /\.la-franja-conexion\[data-estado="vuelta"\]/.test(css));
// Medido en Chromium a 390 px: el texto ocupa dos líneas (62 px). El hueco de arriba debe medir lo que mide
// la franja, y reservarse también mientras se ve «Conexión recuperada.», para no tapar la cabecera.
ambos('F4. el hueco de arriba mide lo que la franja y dura mientras se ve', (t) => {
  const comp = entre(t, '\nfunction FranjaConexionAP28(', '\nfunction ');
  return /if \(estado !== "bien"\) \{[^}]*setAttribute\("data-la-sin-conexion", "1"\)/.test(comp)
    && comp.includes('"--la-franja-alto"') && comp.includes('offsetHeight') && comp.includes('ref: franjaRef');
});
check('F5. el CSS usa la altura medida de la franja',
  /html\[data-la-sin-conexion="1"\] body\s*\{[^}]*padding-top:\s*var\(--la-franja-alto,\s*44px\)/.test(css));
// AP-5B: los tamaños salen de la escala del documento 10 (t-3 16, t-4 20, t-5 28).
check('F3. tamaños de la cocina: plato 20 px, nota 16 px, más grandes con «Letra grande» (28 y 20), «Recibida» de 56 px',
  /#root \.la-cocina-plato\s*\{[^}]*font-size:\s*var\(--t-4\) !important/.test(css)
  && /#root \.la-cocina-nota\s*\{[^}]*font-size:\s*var\(--t-3\) !important/.test(css)
  && /#root \.la-cocina-letra-grande \.la-cocina-plato\s*\{[^}]*font-size:\s*var\(--t-5\) !important/.test(css)
  && /#root \.la-cocina-letra-grande \.la-cocina-nota\s*\{[^}]*font-size:\s*var\(--t-4\) !important/.test(css)
  && /#root button\.la-cocina-recibida\s*\{[^}]*min-height:\s*56px !important[^}]*width:\s*100% !important/.test(css));

console.log(fallos ? `\n${fallos} comprobaciones fallan` : '\nTodo en verde');
process.exit(fallos ? 1 : 0);
