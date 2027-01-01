import assert from 'node:assert/strict';
import fs from 'node:fs';

const fuente = fs.readFileSync('fuente.js', 'utf8');
const espejo = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
const migracion = fs.readFileSync('supabase/migrations/20261024070000_t6_propina_efectivo.sql', 'utf8');

for (const [nombre, contenido] of [['fuente', fuente], ['espejo', espejo]]) {
  assert.match(contenido, /"El cambio es propina"/, `${nombre}: falta la casilla de propina`);
  assert.match(contenido, /propinaCambioF4 && cambioVisible > 0/, `${nombre}: la propina debe depender de un cambio positivo`);
  assert.match(contenido, /propinaOperationId: "f4\.b02b03\.propina\." \+ intentoId/, `${nombre}: falta el operation id idempotente`);
  assert.match(contenido, /"abc_registrar_propina_efectivo"/, `${nombre}: falta la RPC de propina`);
  const confirmar = contenido.indexOf('"abc_confirmar_efectivo"');
  const propina = contenido.indexOf('"abc_registrar_propina_efectivo"');
  assert.ok(confirmar > 0 && propina > confirmar, `${nombre}: la propina debe registrarse después del efectivo confirmado`);
  assert.match(contenido, /El cambio sigue pendiente de devolver/, `${nombre}: falta el camino honesto de error`);
  assert.match(contenido, /estadoCerrado\.mensaje = `Cobro confirmado, pero la cuenta sigue abierta:/, `${nombre}: el cierre fallido debe explicar por qué la cuenta sigue abierta`);
  assert.match(contenido, /const errorCobro = resultado\?\.error \|\| "No se pudo iniciar el cobro\.";[\s\S]*await refrescarCobroF4\(\);[\s\S]*setErrorCobroF4\(errorCobro\)/, `${nombre}: la recarga no debe borrar el error del cobro`);
  assert.match(contenido, /function limpiarContextoCuentaA02\(empresaId, localId\)/, `${nombre}: falta limpiar el puntero local de una cuenta de día cerrado`);
  assert.match(contenido, /limpiarContextoCuentaA02\(empresaId, localActivoId\);[\s\S]*cuenta_recuperacion_otro_dia/, `${nombre}: una cuenta de día cerrado no debe quedar activa en el TPV`);
  assert.match(contenido, /String\(resultado\.error\)\.includes\("otro día operativo"\)[\s\S]*setPedidoOperativoA05\(null\)/, `${nombre}: el TPV debe retirar los controles de cobro de una cuenta obsoleta`);
}

assert.match(migracion, /create or replace function public\.abc_registrar_propina_efectivo/);
assert.match(migracion, /security definer/);
assert.match(migracion, /abc_tiene_capacidad\(p_empresa_id,p_local_id,'ABC_COBRO_INICIAR'\)/);
assert.match(migracion, /if v_pago\.medio<>'EFECTIVO' then raise exception 'abc_propina_solo_efectivo'/);
assert.match(migracion, /if v_pago\.estado<>'CONFIRMADO'/);
assert.match(migracion, /if v_importe<>round\(v_pago\.cambio_entregado,8\)/);
assert.match(migracion, /abc_propina_ya_registrada/);
assert.match(migracion, /'ABC_COBRO_NO_VENTA',v_propina_id::text/);
assert.match(migracion, /now\(\),'PROPINA'/);
assert.match(migracion, /grant execute on function public\.abc_registrar_propina_efectivo[\s\S]*to authenticated/);
assert.doesNotMatch(migracion, /tratamiento_fiscal\s*=|documento_requerido\s*=|cuenta_contable\s*=/);

// PM-3 y PM-4 (prueba de pago mixto en QA-A2, 13/12/2026).
// PM-3: el aviso de cuenta abierta tras cobrar decía «Efectivo confirmado» aunque el último cobro fuera con tarjeta.
// PM-4: en cobro, arqueo y cierre de caja algunos importes salían con punto («€1.97»); ahora usan fmt («€1,97»).
// 3A (26/12/2026): el importe va con eurAP3A, en formato español «1,97 €».
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  assert.ok(!t.includes('Efectivo confirmado, pero la cuenta sigue abierta'), `${ruta}: PM-3, sin «Efectivo confirmado» genérico`);
  assert.equal((t.match(/`Cobro confirmado, pero la cuenta sigue abierta:/g) || []).length, 2, `${ruta}: PM-3, los dos avisos dicen «Cobro confirmado»`);
  for (const viejo of [
    'Number(estadoFinal.saldo).toFixed(2)', 'Number(propinaResultado.importe).toFixed(2)', 'Number(intento2.requested_amount || 0).toFixed(2)',
    'Number(fondoInicial || 0).toFixed(2)', 'Number(resultado.counted_amount || contado).toFixed(2)', 'Number(caja.expected_amount || 0).toFixed(2)',
    'Number(venta.importe || 0).toFixed(2)', 'Number(arqueoPrevio.expected_amount).toFixed(2)', 'Number(arqueoPrevio.salidas_efectivo).toFixed(2)', 'fila.valor.toFixed(2)',
  ]) assert.ok(!t.includes(viejo), `${ruta}: PM-4, queda un importe con punto: ${viejo}`);
  for (const nuevo of ['`${eurAP3A(intento2.requested_amount || 0)}`', '"Esperado por el servidor: ", eurAP3A(arqueoPrevio.expected_amount),', '`${eurAP3A(venta.importe || 0)} · cobrada', '"Efectivo esperado ", eurAP3A(caja.expected_amount || 0),'])
    assert.ok(t.includes(nuevo), `${ruta}: PM-4, falta ${nuevo}`);
  const def = t.match(/var fmt = (.*);\n/);
  const fmt = new Function('return ' + def[1])();
  assert.equal(fmt(1.97), '1,97'); assert.equal(fmt(2.98), '2,98'); assert.equal(fmt(undefined), '0,00');
}

// PM-1 y PM-2 (prueba de pago mixto en QA-A2, 13/12/2026).
// PM-2: el cobro hacía 23 lecturas en serie (~7 s). Las lecturas del estado van en paralelo, el terminal no se vuelve a
// comprobar y la pantalla muestra el pago en cuanto el servidor lo confirma.
// PM-1: si se cerraba la pantalla durante la emisión, la venta quedaba sin documento hasta el cierre de caja. Se anota la
// emisión pendiente, el navegador pide confirmación antes de salir y al volver a abrir el TPV se reintenta.
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  const lector = t.slice(t.indexOf('async function leerEstadoCobroF4()'), t.indexOf('async function emitirCheckoutFiscalC07D('));
  assert.match(lector, /await Promise\.all\(\[\s*supabase\.rpc\("abc_estado_cobro_cuenta"[\s\S]*"abc_estado_pago_mixto_cuenta"[\s\S]*\.from\("checkouts"\)[\s\S]*"abc_listar_incidencias_cobro"/, `${ruta}: PM-2, lecturas del estado en paralelo`);
  assert.equal((lector.match(/await supabase\.rpc\(/g) || []).length, 0, `${ruta}: PM-2, ninguna lectura del estado en serie`);
  assert.match(lector, /if \(checkoutIds\.length && !Array\.isArray\(detalleB05\?\.pagos\)\)/, `${ruta}: PM-2, la lectura directa de pagos solo como respaldo`);

  const cobro = t.slice(t.indexOf('async function iniciarCobroCuentaF4('), t.indexOf('async function reintentarCobroF4('));
  assert.match(cobro, /const terminal = recuperada\.recuperado === true && recuperada\.terminalId && recuperada\.sessionId\s*\? \{ terminalId: recuperada\.terminalId, sessionId: recuperada\.sessionId \}\s*: await contextoTerminalA02\(/, `${ruta}: PM-2, reutiliza el terminal recién comprobado`);
  const marca = cobro.indexOf('marcarEmisionPendienteF4(empresaId, localActivoId, recuperada.cuentaId, checkoutCompletado.id, opciones);\n        // PM-2');
  // D-28b: hay dos cierres; el del efectivo es el que va después de su marca.
  const cierre = cobro.indexOf('await cerrarCuentaPagadaF4(recuperada.cuentaId, checkoutCompletado.id, recuperada.cuentaVersion, terminal)\n', marca);
  const emision = cobro.indexOf('const fiscalEmitido = await emitirCheckoutFiscalC07D(');
  const desmarca = cobro.indexOf('if (checkoutCompletado?.id && emisionTerminadaF4(fiscalEmitido)) desmarcarEmisionPendienteF4(');
  assert.ok(marca > 0 && marca < cierre && cierre < emision && emision < desmarca, `${ruta}: PM-1, marca antes de cerrar y emitir; se borra después`);
  assert.ok(cobro.indexOf('avisarAvanceF4(estadoFinal,') > 0 && cobro.indexOf('avisarAvanceF4(estadoFinal,') < cierre, `${ruta}: PM-2, la pantalla se actualiza antes de cerrar la cuenta`);
  const marcaH23 = cobro.indexOf('marcarEmisionPendienteF4(empresaId, localActivoId, recuperada.cuentaId, checkoutCompletado.id, opciones);\n        avisarAvanceF4(estadoPrevio');
  assert.ok(marcaH23 > 0 && marcaH23 < cobro.indexOf('const fiscalCierre = await emitirCheckoutFiscalC07D('), `${ruta}: PM-1, también en «Cerrar cuenta pagada»`);
  assert.match(cobro, /if \(emisionTerminadaF4\(fiscalCierre\)\) desmarcarEmisionPendienteF4\(/, `${ruta}: PM-1, se borra la marca de «Cerrar cuenta pagada»`);

  assert.match(t, /window\.addEventListener\("beforeunload", avisarAntesDeSalir\)/, `${ruta}: PM-1, aviso antes de salir`);
  assert.match(t, /if \(!\(procesandoCobroF4 \|\| procesandoVentaRapida\) \|\| typeof window === "undefined"\) return void 0;/, `${ruta}: PM-1, el aviso solo mientras se procesa`);
  assert.match(t, /Promise\.resolve\(reanudarEmisionesPendientesF4\(\)\)/, `${ruta}: PM-1, se reanuda al abrir el TPV`);
  assert.match(t, /iniciarCobroCuentaF4, reintentarCobroF4, reanudarEmisionesPendientesF4, venderRapidoEfectivoA02, leerEstadoCobroF4, emitirCheckoutFiscalC07D, resolverTarjetaSimuladaQa,/, `${ruta}: PM-1, la función llega al TPV`);
  assert.match(t, /opcionesServidor\.alAvanzar = \(estadoParcial, mensajeParcial\) =>/, `${ruta}: PM-2, el TPV recibe el avance`);

  // Las marcas, en un localStorage simulado.
  const ini = t.indexOf('  function claveEmisionesPendientesF4(');
  const fin = t.indexOf('  async function reanudarEmisionesPendientesF4(');
  const almacen = new Map();
  const localStorage = { getItem: (k) => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)), removeItem: (k) => almacen.delete(k) };
  const m = new Function('localStorage', t.slice(ini, fin) + '\nreturn { leerEmisionesPendientesF4, marcarEmisionPendienteF4, desmarcarEmisionPendienteF4, emisionTerminadaF4 };')(localStorage);
  m.marcarEmisionPendienteF4('E', 'L', 'c1', 'k1', { codigoSerie: 'TPV' });
  m.marcarEmisionPendienteF4('E', 'L', 'c1', 'k1', {});
  m.marcarEmisionPendienteF4('E', 'L', 'c2', 'k2', {});
  assert.equal(m.leerEmisionesPendientesF4('E', 'L').length, 2, 'PM-1: sin duplicados por cuenta y checkout');
  assert.equal(m.leerEmisionesPendientesF4('E', 'OTRO').length, 0, 'PM-1: separado por local');
  m.desmarcarEmisionPendienteF4('E', 'L', 'c1', 'k1');
  assert.deepEqual(m.leerEmisionesPendientesF4('E', 'L').map((x) => x.cuentaId), ['c2']);
  m.desmarcarEmisionPendienteF4('E', 'L', 'c2', 'k2');
  assert.equal(almacen.size, 0, 'PM-1: sin pendientes no queda nada guardado');
  almacen.set('la_suite_f4_emision_pendiente_v1:E:L', JSON.stringify([{ cuentaId: 'v', checkoutId: 'k', at: '2020-01-01T00:00:00Z' }]));
  assert.equal(m.leerEmisionesPendientesF4('E', 'L').length, 0, 'PM-1: las marcas antiguas caducan');
  assert.equal(m.emisionTerminadaF4({ ok: true }), true);
  assert.equal(m.emisionTerminadaF4({ ok: false, disponible: false }), true, 'PM-1: sin emisión activa no se reintenta');
  assert.equal(m.emisionTerminadaF4({ ok: false, error: 'x' }), false);
}

// PM-2, segunda tanda (13/12/2026): más lecturas a la vez y el resultado en pantalla sin esperar al estado fiscal.
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  const terminal = t.slice(t.indexOf('async function contextoTerminalA02('), t.indexOf('function esConflictoVersionA06('));
  const anticipado = terminal.indexOf('const vinculosAnticipadosA02 = terminalId && !permitirSinSesion');
  assert.ok(anticipado > 0 && anticipado < terminal.indexOf('await qTerminales;'), `${ruta}: el vínculo de caja se pide a la vez que el terminal`);
  assert.match(terminal, /await \(vinculosAnticipadosA02 \|\| consultarVinculosTerminalA02\(terminalId\)\)/, `${ruta}: sin terminal guardado, el vínculo se pide después`);
  const cobro = t.slice(t.indexOf('async function iniciarCobroCuentaF4('), t.indexOf('async function reintentarCobroF4('));
  assert.match(cobro, /await Promise\.all\(\[recuperarCuentaA06\(\), leerEstadoCobroF4\(\)\]\)/, `${ruta}: cuenta y estado del cobro a la vez`);
  assert.match(cobro, /String\(estadoPrevioAnticipado\.cuentaId \|\| ""\) === String\(recuperada\.cuentaId\)\s*\? estadoPrevioAnticipado\s*: await leerEstadoCobroF4\(\)/, `${ruta}: si la cuenta no coincide, el estado se vuelve a leer`);
  const ui = t.slice(t.indexOf('async function ejecutarCobroF4('), t.indexOf('async function resolverTarjetaQaUI('));
  assert.ok(ui.indexOf('setEstadoCobroF4(resultado);') > 0 && ui.indexOf('setEstadoCobroF4(resultado);') < ui.indexOf('adjuntarEstadoFiscalC07D(resultado)'), `${ruta}: el resultado se muestra antes del estado fiscal`);
  assert.match(ui, /setEstadoCobroF4\(\(actual\) => \(actual === resultado \? conFiscal : actual\)\)/, `${ruta}: el estado fiscal no pisa un estado más nuevo`);
  // Ticket: no se abre solo; se puede ver o imprimir, y tras imprimir se cierra.
  assert.match(t, /function imprimirTicketDirecto\(ticket\) \{\s*if \(!ticket\) return;\s*setTicketVenta\(ticket\);\s*setImprimirTicketPendiente\(true\);/, `${ruta}: imprimir abre el ticket solo para imprimirlo`);
  assert.match(t, /window\.addEventListener\("afterprint", \(\) => setTicketVenta\(null\), \{ once: true \}\);\s*imprimirTicketVenta\(\);/, `${ruta}: tras imprimir, el ticket se cierra`);
  assert.match(t, /"data-ticket-c07d-imprimir": "qa", onClick: \(\) => imprimirTicketDirecto\(ticketCobroFiscalC07D\(\)\) \}, "Imprimir ticket"/, `${ruta}: imprimir también desde el cobro de una cuenta`);
}

// PM-2, tercera tanda (13/12/2026): la venta rápida no espera al refresco de stock ni repite lecturas en medio del cobro.
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  const cobro = t.slice(t.indexOf('async function iniciarCobroCuentaF4('), t.indexOf('async function reintentarCobroF4('));
  const efectivo = cobro.slice(cobro.indexOf('const estadoFinal = await leerEstadoCobroF4();'));
  assert.ok(efectivo.indexOf('const configuracionFiscalAnticipada = ') > 0 && efectivo.indexOf('const configuracionFiscalAnticipada = ') < efectivo.indexOf('await cerrarCuentaPagadaF4('), `${ruta}: la configuración fiscal se pide antes de cerrar la cuenta`);
  assert.match(efectivo, /configuracionAnticipada: configuracionFiscalAnticipada/, `${ruta}: la emisión usa la configuración ya pedida`);
  assert.match(efectivo, /Promise\.resolve\(\)\s*\.then\(\(\) => sincronizarStockPm07\(\{ setProductos, setMovimientos, localActivoId \}\)\)\s*\.catch\(/, `${ruta}: el refresco de stock no bloquea el final del cobro`);
  assert.ok(!/await sincronizarStockPm07\(\{ setProductos, setMovimientos, localActivoId \}\)/.test(efectivo.slice(0, efectivo.indexOf('if (medio === "TARJETA"'))), `${ruta}: el cobro en efectivo ya no espera al refresco`);
  const emitir = t.slice(t.indexOf('async function emitirCheckoutFiscalC07D('), t.indexOf('async function resolverTarjetaSimuladaQa('));
  assert.match(emitir, /await \(opciones\?\.configuracionAnticipada \|\| leerConfiguracionEmisionC07D\(tipoDocumento\)\)/, `${ruta}: sin configuración anticipada se lee como antes`);
  const efecto = t.slice(t.indexOf('const fixture = c07dD24EstadoCobroFixtureInicial();'));
  assert.ok(efecto.indexOf('if (procesandoVentaRapida) return () => { activo = false; };') > 0 && efecto.indexOf('if (procesandoVentaRapida) return') < efecto.indexOf('Promise.resolve(leerEstadoCobroF4())'), `${ruta}: sin lecturas del cobro mientras se procesa la venta rápida`);
  assert.match(efecto, /configEmpresa\?\.id, procesandoVentaRapida\]\);/, `${ruta}: al terminar la venta rápida se lee el estado una vez`);
}

// PM-2, tercera tanda: el contexto de terminal se recuerda 10 s y se olvida al abrir o cerrar caja y tras cualquier rechazo.
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  const terminal = t.slice(t.indexOf('async function contextoTerminalA02('), t.indexOf('function esConflictoVersionA06('));
  assert.match(terminal, /if \(recordado && Date\.now\(\) - recordado\.at < 10000\) return \{ \.\.\.recordado\.valor \};/, `${ruta}: memoria de 10 s`);
  assert.ok(terminal.indexOf('const claveMemoriaTerminalA02 = terminalId && !permitirSinSesion') > terminal.indexOf('const userId ='), `${ruta}: la memoria va por usuario y terminal`);
  assert.ok(terminal.indexOf('memoriaTerminalA02.set(') > terminal.indexOf('if (!cajaSesion) throw'), `${ruta}: solo se recuerda un contexto con sesión de caja abierta`);
  for (const rpc of ['"abc_abrir_sesion_caja"', '"abc_iniciar_cierre_sesion_caja"', '"abc_finalizar_cierre_sesion_caja"', '"abc_reabrir_cierre_provisional"', 'const rpcNombre = modo === "denominaciones"']) {
    const i = t.indexOf(rpc, t.indexOf('function crearLogicaVenta('));
    assert.ok(i > 0 && t.lastIndexOf('globalThis.__laSuiteMemoriaTerminalA02?.clear();', i) > i - 260, `${ruta}: se olvida el contexto antes de ${rpc}`);
  }
  assert.match(t, /function errorRpcA02\(error\) \{[\s\S]{0,420}globalThis\.__laSuiteMemoriaTerminalA02\?\.clear\(\);/, `${ruta}: un rechazo olvida el contexto`);
  assert.match(t, /function mensajeErrorCobroF4\(error\) \{[\s\S]{0,420}globalThis\.__laSuiteMemoriaTerminalA02\?\.clear\(\);/, `${ruta}: un fallo de cobro olvida el contexto`);
}

// PM-2, tercera tanda: al guardar la venta, terminal, catálogo y modalidades se piden a la vez.
for (const ruta of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const t = fs.readFileSync(ruta, 'utf8');
  assert.match(t, /const \[contexto, \{ data: catalogo, error: catalogoError \}\] = await Promise\.all\(\[\s*contextoTerminalA02\(supabase, empresaId, localActivoId\),\s*supabase\s*\.from\("catalogo_tpv_productos"\)/, `${ruta}: terminal y catálogo a la vez`);
  assert.match(t, /const modalidadAnticipadaA02 = pending \? null : /, `${ruta}: con una venta pendiente no se vuelve a pedir la modalidad`);
  assert.ok(t.indexOf('const modalidadAnticipadaA02 = ') > 0 && t.indexOf('const modalidadAnticipadaA02 = ') < t.indexOf('const [contexto, { data: catalogo'), `${ruta}: la modalidad se pide a la vez`);
  assert.match(t, /if \(modalidadAnticipadaA02\) modalidadAnticipadaA02\.catch\(\(\) => \{\}\);/, `${ruta}: un fallo anticipado no queda sin tratar`);
  assert.match(t, /const modalidadApertura = await modalidadAnticipadaA02;/, `${ruta}: la modalidad se usa solo al crear la venta pendiente`);
}

console.log('REDISENO_P06_PROPINA_CONTRACT=PASS');
