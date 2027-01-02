// F4-FIX (02/01/2027): arreglos de pantalla de los fallos del ensayo de un día completo en QA (doc 49).
//  F4-H1  Si una venta rápida no se puede cancelar sola (el cargo no tiene permiso), el mensaje dice qué hacer.
//  F4-H2  Tras cancelar un pedido o una línea, el panel de cobro se vuelve a leer y no cuenta las líneas canceladas.
//  F4-H3  «Cobrado en el datáfono» en venta rápida, sin la espera en curso (tras recargar): sale «Venta rápida completada».
//  F4-H4  «Tu cargo no tiene permiso para cancelar un pedido entero» solo sale cuando se va a cancelar (hay motivo).
//  F4-H5  «Iniciar preparación», «Marcar preparada» y «Servir» solo con el permiso efectivo del cargo; si falta, una nota.
//  F4-H6  El encargo con señal guarda el medio que muestra el desplegable («Efectivo» si está vacío).
//  F4-H7  Horas del servidor en hora de Madrid (arqueos y su CSV, movimientos de caja, reembolsos, APPCC, cierre).
//  F4-H8  (visto al probar en QA-A2) Un pedido guardado con una línea cancelada se puede enviar a preparación.
// Los permisos se siguen decidiendo en el servidor: aquí no se amplía ninguno.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync('fuente.js', 'utf8');
const espejo = readFileSync('source-recovery/fuente-recuperado.js', 'utf8');

let fallos = 0;
function caso(nombre, fn) {
  try {
    fn();
    console.log(`[OK]   ${nombre}`);
  } catch (e) {
    fallos++;
    console.log(`[FAIL] ${nombre} — ${String(e?.message || e).split('\n')[0]}`);
  }
}
function trozo(texto, inicio, fin) {
  const a = texto.indexOf(inicio);
  assert.ok(a >= 0, `no se encuentra «${inicio}»`);
  const b = texto.indexOf(fin, a + inicio.length);
  assert.ok(b > a, `no se encuentra «${fin}» después de «${inicio}»`);
  return texto.slice(a, b);
}
// Una función de primer nivel completa, por llaves equilibradas.
function funcion(texto, nombre) {
  const a = texto.indexOf(`function ${nombre}(`);
  assert.ok(a >= 0, `no existe la función ${nombre}`);
  let i = texto.indexOf('{', a);
  let nivel = 0;
  for (; i < texto.length; i++) {
    if (texto[i] === '{') nivel++;
    else if (texto[i] === '}') { nivel--; if (nivel === 0) break; }
  }
  return texto.slice(a, i + 1);
}
function contexto(nombres, extra = {}) {
  const ctx = { console, Intl, Date, Number, String, Object, Array, Math, JSON, ...extra };
  vm.createContext(ctx);
  for (const n of nombres) vm.runInContext(funcion(fuente, n), ctx);
  return ctx;
}

// ------------------------------------------------------------------ F4-H7
caso('F4-H7: horaMadridF4H7 y fechaHoraMadridF4H7 dan la hora de Madrid', () => {
  const c = contexto(['partesMadridF4H7', 'horaMadridF4H7', 'fechaHoraMadridF4H7', 'fechaMadridF4H7']);
  assert.equal(c.horaMadridF4H7('2027-01-02T09:20:00+00:00'), '10:20', 'invierno: UTC+1');
  assert.equal(c.horaMadridF4H7('2027-07-02T09:20:00Z'), '11:20', 'verano: UTC+2');
  assert.equal(c.horaMadridF4H7(''), '');
  assert.equal(c.horaMadridF4H7('no es fecha'), '');
  assert.equal(c.fechaHoraMadridF4H7('2027-01-02T23:30:00Z'), '03/01/2027 00:30');
  assert.equal(c.fechaHoraMadridF4H7(null), '');
  assert.equal(c.fechaMadridF4H7('2027-01-02T23:30:00Z'), '2027-01-03');
});

caso('F4-H7: arqueos, movimientos de caja y APPCC guardan la hora de Madrid', () => {
  const c = contexto(['partesMadridF4H7', 'horaMadridF4H7', 'fechaMadridF4H7', 'normalizarArqueoPM08', 'normalizarMovimientoCajaPM08', 'normalizarLecturaAppccF3', 'fechaCsvQ24', 'numeroCsvQ24', 'filasCsvArqueosQ24'],
    { todayISO: () => '2027-01-02', horaActualPM08: () => '12:00' });
  const arqueo = c.normalizarArqueoPM08({ operation_id: 'a1', created_at: '2027-01-02T09:20:00+00:00', fecha: '2027-01-02' });
  assert.equal(arqueo.hora, '10:20');
  const filas = c.filasCsvArqueosQ24([arqueo]);
  assert.equal(filas[1][1], '10:20', 'el CSV de arqueos lleva la hora de Madrid');
  const mov = c.normalizarMovimientoCajaPM08({ operation_id: 'm1', created_at: '2027-01-02T23:30:00+00:00' });
  assert.equal(mov.hora, '00:30');
  assert.equal(mov.fecha, '2027-01-03', 'sin fecha del servidor, el día es el de Madrid');
  const conFecha = c.normalizarMovimientoCajaPM08({ operation_id: 'm2', created_at: '2027-01-02T23:30:00+00:00', fecha: '2027-01-02' });
  assert.equal(conFecha.fecha, '2027-01-02', 'la fecha que da el servidor se respeta');
  const sinCreado = c.normalizarArqueoPM08({ operation_id: 'a2', hora: '08:05' });
  assert.equal(sinCreado.hora, '08:05', 'sin created_at se conserva la hora guardada');
  const lectura = c.normalizarLecturaAppccF3({ id: 'l1', realizada_en: '2027-01-02T07:05:00Z' });
  assert.equal(lectura.hora, '08:05');
  assert.equal(lectura.fecha, '2027-01-02');
});

caso('F4-H7: ninguna hora del servidor se recorta del texto en UTC', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    assert.doesNotMatch(texto, /creado \? creado\.slice\(11, 16\)/, `${nombre}: hora recortada en caja`);
    assert.doesNotMatch(texto, /texto\.length >= 16 \? texto\.slice\(11, 16\)/, `${nombre}: hora recortada en APPCC`);
    assert.doesNotMatch(texto, /String\(row\.created_at \|\| ""\)\.slice\(0, 16\)\.replace\("T", " "\)/, `${nombre}: fecha recortada en reembolsos`);
    assert.doesNotMatch(texto, /String\(venta\.completed_at \|\| ""\)\.slice\(11, 16\)/, `${nombre}: hora recortada en el cierre`);
    assert.match(texto, /fechaHoraMadridF4H7\(row\.created_at\)} · \$\{row\.medio\}/, `${nombre}: el select «Pago original» usa la hora de Madrid`);
    assert.match(texto, /fechaHoraMadridF4H7\(row\.created_at\)} · motivo:/, `${nombre}: la lista de reembolsos usa la hora de Madrid`);
    assert.match(texto, /cobrada \$\{horaMadridF4H7\(venta\.completed_at\) \|\| "sin hora"\}/, `${nombre}: ventas sin documento con hora de Madrid`);
  }
});

// ------------------------------------------------------------------ F4-H2
caso('F4-H2: tras una acción del pedido (cancelar incluido) se vuelve a leer el cobro', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    const accion = trozo(texto, 'async function ejecutarAccionA05(', 'function renderEditorCategoriasTpv');
    const tras = accion.indexOf('setPedidoOperativoA05(resultado);');
    assert.ok(tras > 0, `${nombre}: no se encuentra el éxito de la acción`);
    assert.match(accion.slice(tras), /await refrescarCobroF4\(\);/, `${nombre}: no se refresca el cobro tras la acción`);
  }
});

// Visto en QA-A2 (02/01/2027): el servidor ya no cuenta la línea cancelada, pero el panel de cobro de un pedido
// sin enviar suma el total de todas las líneas, canceladas incluidas, y seguía pidiendo 3,19 € en vez de 2,20 €.
caso('F4-H2: el total del pedido sin enviar no cuenta las líneas canceladas', () => {
  const c = contexto(['totalPedidoVigenteF4H2']);
  assert.equal(c.totalPedidoVigenteF4H2([{ total: 2.2, estado: 'BORRADOR' }, { total: 0.99, estado: 'CANCELADA' }]), 2.2);
  assert.equal(c.totalPedidoVigenteF4H2([{ total: '2.20', estado: 'confirmada' }, { total: 0.99, estado: 'cancelada' }]), 2.2, 'estado en minúsculas');
  assert.equal(c.totalPedidoVigenteF4H2([{ total: 2.2 }, { total: 'x' }]), 2.2, 'sin estado cuenta; total no numérico es 0');
  assert.equal(c.totalPedidoVigenteF4H2([{ total: 1.5, estado: 'CANCELADA' }]), 0, 'pedido cancelado entero');
  assert.equal(c.totalPedidoVigenteF4H2(null), 0);
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    assert.ok(texto.includes(funcion(fuente, 'totalPedidoVigenteF4H2')), `${nombre}: la función debe ser la misma`);
    const cobro = trozo(texto, 'function renderCobroF4()', 'const totalVisible =');
    assert.match(cobro, /const totalPedido = totalPedidoVigenteF4H2\(pedidoOperativoA05\.lineas\);/, `${nombre}: el panel debe usar el total vigente`);
  }
});

// ------------------------------------------------------------------ F4-H3
caso('F4-H3: «Cobrado en el datáfono» sin espera en curso completa la venta rápida en pantalla', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    const cobro = trozo(texto, 'async function ejecutarCobroF4(', 'const esperaDatafonoRef');
    assert.match(cobro, /return resultado;\s*\}\s*\/\/ Tarjeta con dat/, `${nombre}: ejecutarCobroF4 debe devolver el resultado`);
    const declarar = trozo(texto, 'async function declararDatafonoUI(', 'function renderPanelDatafono(');
    assert.match(declarar, /const cierreF4H3 = await ejecutarCobroF4\("EFECTIVO"/, `${nombre}: el cierre debe guardar el resultado`);
    assert.match(declarar, /modoTPV === "RAPIDA" && cierreF4H3\?\.ok && String\(cierreF4H3\.cuentaEstado \|\| ""\)\.toUpperCase\(\) === "CERRADA"/, `${nombre}: solo en venta rápida y con la cuenta cerrada`);
    assert.match(declarar, /setResultadoVentaRapida\(\{ ok: true, total: Number\(intento\.requested_amount\) \|\| 0, medio: "TARJETA", cambio: 0, cuentaCerrada: true, sinTicketF4H3: true, fiscal: cierreF4H3\.fiscal \|\| null \}\)/, `${nombre}: resultado de venta completada`);
    const estado = trozo(texto, 'function renderVentaRapidaStatus()', 'Modo caja de Órbita en sala');
    assert.match(estado, /resultado\?\.ok && resultado\.sinTicketF4H3 && !ticketUltimaVentaRapida \? h3\("div", \{ className: "text-\[12px\] mt-1", "data-f4h3-ticket-historial": "1"/, `${nombre}: aviso de que el ticket está en el historial`);
    assert.match(estado, /El ticket está en el historial de ventas\./);
  }
});

// ------------------------------------------------------------------ F4-H4
caso('F4-H4: el aviso de permiso para cancelar el pedido solo sale con un motivo escrito', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    const render = trozo(texto, 'const cancelarPedidoPosible = !terminal && !tieneServidas;', 'const puedeEnviarPedido');
    assert.match(render, /const cancelarPedidoSinPermiso = cancelarPedidoPosible && puedeCancelarPedidoF105 === false && motivoOperacionA05\.trim\(\) !== "";/, `${nombre}: el aviso no espera al motivo`);
    assert.match(texto, /"data-cancelar-pedido-sin-permiso": "1"/);
  }
});

// ------------------------------------------------------------------ F4-H5
caso('F4-H5: permisos de línea leídos del servidor, sin listas de cargos', () => {
  const c = contexto(['permisosLineaDesdeCapacidadesF4H5', 'lineaPermitidaF4H5']);
  const respuesta = { capacidades: [
    { capacidad: 'ABC_PREPARACION_INICIAR', roles: [{ rol: 'Cajero/a', efectivo: false }, { rol: 'Propietario', efectivo: true }] },
    { capacidad: 'ABC_PREPARACION_COMPLETAR', roles: [{ rol: 'Cajero/a', efectivo: false }, { rol: 'Propietario', efectivo: true }] },
    { capacidad: 'ABC_PEDIDO_SERVIR', roles: [{ rol: 'Cajero/a', efectivo: true }, { rol: 'Propietario', efectivo: true }] },
  ] };
  const caj = c.permisosLineaDesdeCapacidadesF4H5(respuesta, 'Cajero/a');
  assert.equal(caj.ABC_PREPARACION_INICIAR, false);
  assert.equal(caj.ABC_PREPARACION_COMPLETAR, false);
  assert.equal(caj.ABC_PEDIDO_SERVIR, true);
  const prop = c.permisosLineaDesdeCapacidadesF4H5(respuesta, 'Propietario');
  assert.equal(prop.ABC_PREPARACION_INICIAR, true);
  const otro = c.permisosLineaDesdeCapacidadesF4H5(respuesta, 'Cargo desconocido');
  assert.equal(otro.ABC_PEDIDO_SERVIR, false, 'un cargo sin fila no tiene permiso');
  assert.equal(c.lineaPermitidaF4H5(caj, 'ABC_PREPARACION_INICIAR'), false);
  assert.equal(c.lineaPermitidaF4H5(caj, 'ABC_PEDIDO_SERVIR'), true);
  // Sin respuesta del servidor no se esconde nada: el servidor decide igualmente.
  assert.equal(c.lineaPermitidaF4H5(null, 'ABC_PREPARACION_INICIAR'), true);
});

caso('F4-H5: los botones de línea dependen del permiso efectivo y hay una nota si falta', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    const efecto = trozo(texto, 'const [puedeCancelarPedidoF105, setPuedeCancelarPedidoF105]', 'const [errorVenta, setErrorVenta]');
    assert.match(efecto, /const \[permisosLineaF4H5, setPermisosLineaF4H5\] = \(0, import_react4\.useState\)\(null\);/, `${nombre}: falta el estado de permisos de línea`);
    assert.match(efecto, /setPermisosLineaF4H5\(permisosLineaDesdeCapacidadesF4H5\(d2, rolPerfil\)\)/, `${nombre}: el efecto no lee los permisos de línea`);
    assert.doesNotMatch(efecto, /Cajero\/a|Camarero\/a|Encargado|Propietario/, `${nombre}: no debe haber cargos fijos`);
    const render = trozo(texto, 'function renderPedidoOperativoA05()', 'function renderSelectorModoTPV()');
    assert.match(render, /linea\.estado === "ENVIADA" && lineaPermitidaF4H5\(permisosLineaF4H5, "ABC_PREPARACION_INICIAR"\)/);
    assert.match(render, /linea\.estado === "EN_PREPARACION" && lineaPermitidaF4H5\(permisosLineaF4H5, "ABC_PREPARACION_COMPLETAR"\)/);
    assert.match(render, /linea\.estado === "PREPARADA" && lineaPermitidaF4H5\(permisosLineaF4H5, "ABC_PEDIDO_SERVIR"\)/);
    assert.match(render, /"data-f4h5-nota-lineas": "1"/, `${nombre}: falta la nota de quién marca las líneas`);
    assert.match(render, /Cocina o un cargo con permiso marca estas líneas\. La cuenta se cierra cuando todas están servidas\./);
    assert.doesNotMatch(render, /Cajero\/a|Camarero\/a|Encargado|Propietario/, `${nombre}: no debe haber cargos fijos en el render`);
  }
});

// ------------------------------------------------------------------ F4-H6
caso('F4-H6: el encargo guarda el medio de la señal que muestra el desplegable', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    assert.match(texto, /const datos = \{ \.\.\.form, se(?:ñ|\\u00F1)alMedioPago: String\(form\.se(?:ñ|\\u00F1)alMedioPago \|\| ""\)\.trim\(\) \|\| "Efectivo", lineas: form\.lineas\.map/, `${nombre}: el medio vacío debe ser «Efectivo»`);
  }
});

// ------------------------------------------------------------------ F4-H1
caso('F4-H1: si la venta rápida no se puede cancelar sola, el mensaje dice qué hacer', () => {
  for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
    const liberar = trozo(texto, 'const liberarVentaNoEnviada = async (fallo, mensaje) => {', 'const confirmada = await enviarPedidoA05');
    assert.match(liberar, /: " La venta no se ha cobrado\. Pide a alguien con permiso para cancelar pedidos que cancele esta cuenta en Sala\."/, `${nombre}: falta el mensaje sin permiso`);
  }
});

// ------------------------------------------------------------------ F4-H8
// Visto en QA-A2 (02/01/2027), al probar F4-H2: tras cancelar una línea de un pedido guardado, «Enviar pedido a
// preparación» fallaba con «Una línea cambió de estado y ya no puede confirmarse». enviarPedidoA05 intentaba confirmar
// la línea cancelada. El servidor (abc_enviar_pedido) ya no cuenta las canceladas y solo envía las confirmadas.
// Se ejecuta el código real de enviarPedidoA05 con el servidor simulado.
function funcionAsincrona(texto, nombre) {
  const inicio = texto.indexOf(`async function ${nombre}(`);
  assert.ok(inicio >= 0, `no existe ${nombre}`);
  let i = texto.indexOf('{', texto.indexOf(')', inicio));
  let prof = 0;
  for (; i < texto.length; i++) {
    const ch = texto[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      for (i++; i < texto.length && texto[i] !== ch; i++) if (texto[i] === '\\') i++;
      continue;
    }
    if (ch === '/' && texto[i + 1] === '/') { while (i < texto.length && texto[i] !== '\n') i++; continue; }
    if (ch === '{') prof++;
    else if (ch === '}') { prof--; if (prof === 0) return texto.slice(inicio, i + 1); }
  }
  throw new Error(`llaves sin cerrar en ${nombre}`);
}
async function enviarConLineas(texto, lineas) {
  const llamadas = [];
  const contexto = {
    cuentaId: 'cuenta-1', cuentaVersion: 3, pedidoId: 'pedido-1', pedidoVersion: 4, pedidoEstado: 'ABIERTO', lineas,
    terminalId: 't1', sessionId: 's1', operatingDay: '2027-01-02'
  };
  const stubs = {
    localActivoId: 'QA-A2',
    empresaDelLocalActivo: { id: 'QA-EMP-A' },
    window: { __nubeActiva: true, getSupabaseClient: async () => ({}) },
    leerContextoCuentaA02: () => JSON.parse(JSON.stringify(contexto)),
    guardarContextoCuentaA02: (_e, _l, c) => JSON.parse(JSON.stringify(c)),
    versionServidorA02: (v) => Number(v),
    rpcA02ConRecuperacion: async (_s, nombre, params) => {
      llamadas.push(nombre + (params?.p_linea_id ? ':' + params.p_linea_id : ''));
      if (nombre.startsWith('abc_confirmar_linea')) return { estado: 'CONFIRMADA', linea_version: 2, pedido_version: 5 };
      return { pedido_version: 6, estado: 'ENVIADO', lineas_enviadas: 1 };
    },
    respuestaErrorA06: (e) => ({ ok: false, error: String(e?.message || e) })
  };
  const nombres = Object.keys(stubs);
  const fn = new Function(...nombres, `return (${funcionAsincrona(texto, 'enviarPedidoA05')});`)(...nombres.map((n) => stubs[n]));
  return { r: await fn(), llamadas };
}
for (const [nombre, texto] of [['fuente.js', fuente], ['espejo', espejo]]) {
  try {
    const { r, llamadas } = await enviarConLineas(texto, [
      { lineaId: 'tostada', lineaVersion: 1, estado: 'BORRADOR', total: 2.2 },
      { lineaId: 'agua', lineaVersion: 2, estado: 'CANCELADA', total: 0.99 }
    ]);
    assert.equal(r.ok, true, `${nombre}: el envío falla (${r.error})`);
    assert.deepEqual(llamadas, ['abc_confirmar_linea_pedido:tostada', 'abc_enviar_pedido'], `${nombre}: llamadas ${JSON.stringify(llamadas)}`);
    assert.deepEqual(r.lineas.map((l) => l.estado), ['ENVIADA', 'CANCELADA'], `${nombre}: la cancelada sigue cancelada`);
    const { r: r2 } = await enviarConLineas(texto, [{ lineaId: 'x', lineaVersion: 3, estado: 'ENVIADA', total: 1 }]);
    assert.equal(r2.ok, false, `${nombre}: una línea ya enviada en un pedido abierto sigue sin poder confirmarse`);
    assert.equal(r2.error, 'linea_no_confirmable');
    console.log(`[OK]   F4-H8 (${nombre}): un pedido guardado con una línea cancelada se envía`);
  } catch (e) {
    fallos++;
    console.log(`[FAIL] F4-H8 (${nombre}): ${String(e?.message || e).split('\n')[0]}`);
  }
}

if (fallos) {
  console.log(`\n${fallos} comprobaciones fallan`);
  process.exit(1);
}
console.log('\nOK');
