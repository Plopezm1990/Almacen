import fs from 'node:fs';

const source = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8');
const bundle = fs.readFileSync('fuente.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');
const storageBootstrap = fs.readFileSync('index-storage-bootstrap.js', 'utf8');
const euroAssetNames = [
  'assets/euro/banknotes/banknote-5.jpg', 'assets/euro/banknotes/banknote-10.jpg', 'assets/euro/banknotes/banknote-20.jpg',
  'assets/euro/banknotes/banknote-50.jpg', 'assets/euro/banknotes/banknote-100.jpg', 'assets/euro/banknotes/banknote-200.jpg',
  'assets/euro/banknotes/banknote-500.jpg', 'assets/euro/coins/coin-2.png', 'assets/euro/coins/coin-1.png',
  'assets/euro/coins/coin-0.50.png', 'assets/euro/coins/coin-0.20.png', 'assets/euro/coins/coin-0.10.png',
  'assets/euro/coins/coin-0.05.png', 'assets/euro/coins/coin-0.02.png', 'assets/euro/coins/coin-0.01.png'
];
const euroCredits = fs.readFileSync('assets/euro/README.md', 'utf8');

function functionBlock(name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`, 'g');
  const matches = [...source.matchAll(re)];
  if (matches.length !== 1) throw new Error(`PM08_${name}_COUNT=${matches.length}`);
  const start = matches[0].index;
  const parenOpen = source.indexOf('(', start);
  let parenDepth = 0, parameterQuote = null, parameterEscaped = false;
  let open = -1;
  for (let i = parenOpen; i < source.length; i++) {
    const char = source[i];
    if (parameterQuote) {
      if (parameterEscaped) parameterEscaped = false;
      else if (char === '\\') parameterEscaped = true;
      else if (char === parameterQuote) parameterQuote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') { parameterQuote = char; continue; }
    if (char === '(') parenDepth++;
    if (char === ')' && --parenDepth === 0) {
      open = source.indexOf('{', i + 1);
      break;
    }
  }
  if (open < 0) throw new Error(`PM08_${name}_SIN_APERTURA`);
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = open; i < source.length; i++) {
    const char = source[i], next = source[i + 1] || '';
    if (lineComment) { if (char === '\n') lineComment = false; continue; }
    if (blockComment) { if (char === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; i++; continue; }
    if (char === '/' && next === '*') { blockComment = true; i++; continue; }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '{') depth++;
    if (char === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`PM08_${name}_SIN_CIERRE`);
}

const sync = functionBlock('sincronizarCajaPm08');
const caja = functionBlock('crearLogicaCaja');
const movimientosCaja = functionBlock('crearLogicaMovimientosCaja');
const devoluciones = functionBlock('crearLogicaDevoluciones');
const uiDevoluciones = functionBlock('Devoluciones');
const uiMovimientos = functionBlock('BloqueEntradasSalidas');
const uiArqueo = functionBlock('ArqueoCaja');

const checks = {
  sintaxis_sin_nowtime_inexistente: !source.includes('nowTime('),
  sync_caja_rls: sync.includes('.from("caja_operaciones")'),
  sync_arqueos_rls: sync.includes('.from("arqueos_caja")'),
  sync_devoluciones_cliente_rls: sync.includes('.from("devoluciones_venta")'),
  sync_devoluciones_proveedor_rls: sync.includes('.from("devoluciones_proveedor")'),
  sync_tras_contexto: source.includes('await sincronizarCajaPm08({ setArqueos, setMovimientosCaja, setDevoluciones });'),

  caja_arqueo_async: caja.includes('async function addArqueo(data)'),
  caja_arqueo_rpc: caja.includes('.rpc("abc_registrar_arqueo_caja"') && !caja.includes('.rpc("registrar_arqueo_caja"'),
  caja_anulacion_rpc: caja.includes('.rpc("anular_arqueo_caja"'),
  caja_cero_valido: caja.includes('efectivoContado < 0') && !caja.includes('efectivoContado <= 0'),
  caja_sin_borrado_fisico: !caja.includes('setArqueos((s2) => s2.filter'),
  caja_anulacion_trazable_local: caja.includes('estado: "ANULADO"') && caja.includes('anuladoMotivo'),
  caja_efecto_cero_no_falseado: caja.includes('Number.isFinite(efecto) ? efecto : fallback'),

  movimiento_alta_rpc: movimientosCaja.includes('.rpc("abc_registrar_movimiento_caja"') && !movimientosCaja.includes('.rpc("registrar_movimiento_caja"'),
  movimiento_reverso_rpc: movimientosCaja.includes('.rpc("abc_revertir_movimiento_caja"') && !movimientosCaja.includes('.rpc("revertir_movimiento_caja"'),
  movimiento_tipo_canonico: movimientosCaja.includes('["ENTRADA", "RETIRADA"]'),
  movimiento_importe_positivo: movimientosCaja.includes('imp <= 0'),
  // Nombre de variable agnóstico (a2 en origen, a22 tras un renombrado
  // del empaquetador): lo que importa es la condición en sí.
  movimiento_bloquea_arqueo_activo: /\w+\.estado !== "ANULADO"/.test(movimientosCaja),
  movimiento_sin_borrado_fisico: !movimientosCaja.includes('setMovimientosCaja((s2) => s2.filter'),
  movimiento_reverso_con_motivo: movimientosCaja.includes('if (!motivoLimpio)'),

  // Prefijo estable: el sufijo de versión de la RPC puede cambiar entre
  // rondas (renombrada a _pm09 tras esta), lo que importa es que sigue
  // siendo la RPC atómica de devolución de venta.
  devolucion_cliente_rpc_atomica: /\.rpc\("registrar_devolucion_venta(_\w+)?"/.test(devoluciones),
  devolucion_proveedor_rpc_atomica: devoluciones.includes('.rpc("registrar_devolucion_proveedor"'),
  devolucion_exige_venta: devoluciones.includes('if (!ventaId)'),
  devolucion_cantidad_positiva: devoluciones.includes('cant <= 0'),
  devolucion_reembolso_no_negativo: devoluciones.includes('reembolsoNum < 0'),
  devolucion_limite_cantidad: devoluciones.includes('cantidadDevuelta + cant > cantidadOriginal'),
  devolucion_limite_reembolso: devoluciones.includes('reembolsado + reembolsoNum >'),
  devolucion_proveedor_sin_deficit: devoluciones.includes('tipo: "DEVOLUCION_PROVEEDOR"') && devoluciones.includes('permitirDeficit: false'),
  devolucion_contexto_local: devoluciones.includes('producto no pertenece al local activo') || devoluciones.includes('El producto no pertenece al local activo'),

  idempotencia_borrador_localstorage: source.includes('localStorage.setItem(clave, JSON.stringify(valor))'),
  // El texto exacto mostrado al usuario cambió en una ronda posterior;
  // lo que importa es que sigue existiendo el bloqueo por operación
  // pendiente sin confirmar (mismo mecanismo que PM09 P17).
  idempotencia_conflicto_payload: source.includes('operación sin confirmar') || source.includes('operación anterior pendiente'),
  idempotencia_doble_click_devolucion: uiDevoluciones.includes('if (enviando) return'),
  idempotencia_doble_click_movimiento: uiMovimientos.includes('if (enviando || periodoCerrado) return'),
  idempotencia_doble_click_arqueo: uiArqueo.includes('if (enviando || yaArqueado) return'),
  timeout_conserva_borrador: source.includes('function esErrorTransitorioPM08') && source.includes('pendiente: true'),

  ui_devolucion_elige_venta: uiDevoluciones.includes('Venta original y producto'),
  ui_devolucion_medio_reintegro: uiDevoluciones.includes('Medio de reintegro'),
  ui_devolucion_min_cantidad: uiDevoluciones.includes('min: "0.000001"'),
  ui_movimiento_min_importe: uiMovimientos.includes('min: "0.01"'),
  ui_arqueo_admite_cero: uiArqueo.includes('min: "0"') && uiArqueo.includes('contadoNumero < 0'),
  ui_arqueo_modo_conteo_explicito: uiArqueo.includes('modoConteo') && uiArqueo.includes('estaEnModoDenominaciones') && uiArqueo.includes('setModoConteo("manual")'),
  ui_arqueo_denominaciones_cero_real: uiArqueo.includes('const totalDenominaciones = totalDenominacionesCentimos / 100') && uiArqueo.includes('const contadoNumero = estaEnModoDenominaciones ? totalDenominaciones'),
  ui_arqueo_denominaciones_limite_canonico: uiArqueo.includes('MAX_UNIDADES_DENOMINACION = 100000') && uiArqueo.includes('clavesDenominacionValidas'),
  ui_arqueo_denominaciones_no_exige_manual: uiArqueo.includes('!estaEnModoDenominaciones && (!Number.isFinite(contadoManualNumero)'),
  ui_arqueo_limpia_fecha_sin_borrador: uiArqueo.includes('reemplazarDenominaciones({}, false);') && uiArqueo.includes('setModoConteo("manual");') && uiArqueo.includes('setNotas("");'),
  ui_arqueo_imagenes_euro_locales: uiArqueo.includes('./assets/euro/banknotes/banknote-') && uiArqueo.includes('./assets/euro/coins/coin-') && uiArqueo.includes('onError'),
  ui_arqueo_assets_euro_presentes: euroAssetNames.every((name) => fs.existsSync(name)) && euroCredits.includes('Banco Central Europeo') && euroCredits.includes('Comisión Europea'),
  ui_arqueo_subtotal_denominacion: uiArqueo.includes('Subtotal: ${formatearImporteArqueoPM08') && uiArqueo.includes('data-denominacion-valor') && uiArqueo.includes('formatearImporteArqueoPM08(Math.round(valor * 100) * cantidad / 100)'),
  ui_arqueo_controles_tactiles_amplios: uiArqueo.includes('minWidth: 48') && uiArqueo.includes('minHeight: 48'),
  ui_arqueo_denominaciones_tactiles: uiArqueo.includes('role: "tablist"') && uiArqueo.includes('Billetes en euros') && uiArqueo.includes('Monedas en euros') && uiArqueo.includes('data-arqueo-denominaciones-ayuda') && !uiArqueo.includes('title: esMoneda ? "Tocar para añadir moneda"'),
  ui_arqueo_denominaciones_editables: uiArqueo.includes('inputMode: "numeric"') && uiArqueo.includes('Cantidad de ${esMoneda ? "monedas" : "billetes"}') && uiArqueo.includes('reemplazarDenominaciones({ ...denominacionesActualesRef.current'),
  ui_arqueo_total_flujo_normal: uiArqueo.includes('data-arqueo-total-fijo') && uiArqueo.includes('data-arqueo-summary-final') && uiArqueo.includes('position: "static"') && !uiArqueo.includes('position: "sticky"') && uiArqueo.includes('scrollMarginBottom'),
  ui_arqueo_layout_por_contenedor: uiArqueo.includes('data-arqueo-layout": "container-fit"') && uiArqueo.includes('gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))"') && uiArqueo.includes('containerType: "inline-size"'),
  ui_arqueo_shell_movil_scoped: source.includes('"data-arqueo-shell": tab === "caja"') && source.includes('"data-arqueo-toolbar": tab === "caja"') && source.includes('data-arqueo-search') && source.includes('[data-arqueo-shell="1"] [data-arqueo-search="nonessential"]') && source.includes('@media (max-width: 639px)'),
  ui_arqueo_cero_visible_tras_decremento: uiArqueo.includes('[clave]: String(siguiente)') && !uiArqueo.includes('[clave]: siguiente ? String(siguiente) : ""'),
  ui_arqueo_denominacion_formato_es: uiArqueo.includes('const formatearDenominacion = (valor) => valor.toFixed(2)') && uiArqueo.includes('replace(".", ",")') && source.includes('formatearDenominacionArqueoPM08') && !uiArqueo.includes('const etiqueta = valor < 1 ? valor.toFixed(2) : valor.toFixed(0)'),
  ui_arqueo_importes_formato_es_integral: source.includes('formatearImporteArqueoPM08') && uiArqueo.includes('formatearImporteArqueoPM08(efectivoEsperado)') && uiArqueo.includes('formatearImporteArqueoPM08(importe)') && uiArqueo.includes('formatearImporteArqueoPM08(netoCaja)') && uiArqueo.includes('formatearImporteArqueoPM08(totalRecuperadoCentimos / 100)') && uiArqueo.includes('formatearImporteArqueoPM08(Math.round(valor * 100) * cantidad / 100)') && source.includes('formatearDenominacionArqueoPM08'),
  ui_arqueo_resumen_sin_duplicacion_aria: uiArqueo.includes('className: "sr-only", "aria-hidden": "true"'),
  ui_arqueo_resguardo_imprimible: source.includes('abrirResguardoArqueoPM08') && uiArqueo.includes('data-arqueo-resguardo') && uiArqueo.includes('Guardar como PDF'),
  ui_arqueo_resguardo_interno_sin_popup: source.includes('function ResguardoArqueoPM08') && source.includes('modal-arqueo-impresion') && uiArqueo.includes('setResguardoEnVista') && source.includes('window.print()') && !source.slice(source.indexOf('function abrirResguardoArqueoPM08'), source.indexOf('function ResguardoArqueoPM08')).includes('window.open'),
  ui_arqueo_resguardo_clasifica_1_2_euros_como_monedas: source.includes('fila.valor >= 5 ? `Billete') && source.includes('Moneda de ${formatearDenominacionArqueoPM08(fila.valor)}'),
  ui_arqueo_borrador_aislado_por_sesion: source.includes('function claveArqueoPM08') && source.includes('leerBorradorArqueo(fecha, sessionIdServidor)') && source.includes('contextoCaja?.sessionId'),
  ui_arqueo_recuperacion_reimprimible: uiArqueo.includes('data-arqueo-conteo-recuperado') && uiArqueo.includes('Abrir resguardo recuperado') && source.includes('denominacionesRecuperadas') && source.includes('unidadesRecuperadas'),
  ui_arqueo_recupera_cierre_final: source.includes('permitirCerradaFinal') && source.includes('historico.data') && source.includes('hasta'),
  ui_arqueo_desglosa_medios_pago: uiArqueo.includes('data-arqueo-medios') && uiArqueo.includes('porMedio'),
  ui_arqueo_muestra_contexto_sesion: uiArqueo.includes('data-arqueo-contexto') && uiArqueo.includes('sessionId') && uiArqueo.includes('operatingDay') && source.includes('localId: contexto.localId') && source.includes('cajaId: contexto.cajaId') && source.includes('terminalId: ["ABIERTA", "EN_CIERRE"].includes(contexto.sessionEstado) ? contexto.terminalId : null') && uiArqueo.includes('const claveContextoArqueo'),
  ui_arqueo_filtra_movimientos_por_sesion: uiArqueo.includes('movimientosCaja.filter') && uiArqueo.includes('sessionIdServidor'),
  ui_arqueo_marca_medios_informativos: uiArqueo.includes('data-arqueo-conciliacion-alcance') && uiArqueo.includes('No se utiliza para aprobar el cierre.'),
  ui_arqueo_deduplica_mixtos: source.includes('detallesMixtosAplicados') && source.includes('identidadVenta') && source.includes('detallePago.transferencia'),
  ui_arqueo_exige_motivo_con_diferencia: uiArqueo.includes('Motivo del descuadre (obligatorio)') && uiArqueo.includes('diferencia antes de confirmar'),
  ui_tpv_acceso_arqueo_desde_venta_y_sala: source.includes('data-tpv-arqueo') && bundle.includes('data-tpv-arqueo') && source.includes('Abrir arqueo y cierre'),
  ui_reverso_no_eliminar: uiMovimientos.includes('Revertir con motivo') && !uiMovimientos.includes('aria-label": "Eliminar movimiento'),
  ui_arqueo_anular_no_borrar: uiArqueo.includes('Anular arqueo registrado') && !uiArqueo.includes('Borrar y repetir'),

  storage_bootstrap_wired: /<script src="\.\/index-storage-bootstrap\.js(?:\?[^\"]*)?"><\/script>/.test(index),
  storage_ledgers_rpc: storageBootstrap.includes('var LEDGERS_RPC = {') && storageBootstrap.includes('arqueos: true') && storageBootstrap.includes('movimientosCaja: true') && storageBootstrap.includes('devoluciones: true'),
  storage_cache_por_usuario_pm08: storageBootstrap.includes('arqueos: true, movimientosCaja: true, devoluciones: true'),
  storage_get_no_lee_bloque_global: storageBootstrap.includes('if (esLedgerRpc && !esPagosFactura)'),
  storage_set_no_upsert_bloque_global: storageBootstrap.includes('if (esLedgerRpc) {') && storageBootstrap.includes('Los ledgers remotos solo se escriben mediante RPC transaccional'),
  storage_pendientes_no_resube_ledger: storageBootstrap.includes('if (LEDGERS_RPC[key])'),

  // PM08 regresión: una normalización inicial de productos no puede salir
  // antes de publicar empresa/local, y el guardado reactivo debe reintentarse
  // cuando ese contexto se hidrata después de la lista.
  productos_bootstrap_publica_contexto: source.includes('window.__localActivoIdParaContexto = localInicial;') && source.includes('window.__empresaActivaIdParaContexto = localInicialObj?.empresaId || empresaLegacyUnicaId || null;') && source.includes('await saveKey("productos", productosFinales);'),
  productos_reactivo_depende_contexto: source.includes('window.__empresaActivaIdParaContexto = empresaDelLocalActivo?.id ? String(empresaDelLocalActivo.id) : null;') && source.includes('}, [productos, ready, localActivoId, empresaDelLocalActivo?.id]);'),
  productos_bundle_mantiene_guard: bundle.includes('window.__localActivoIdParaContexto = localInicial;') && bundle.includes('}, [productos, ready, localActivoId, empresaDelLocalActivo?.id]);'),
};

for (const [name, passed] of Object.entries(checks)) {
  console.log(`PM08_FRONTEND_${name.toUpperCase()}=${passed ? 1 : 0}`);
  if (!passed) process.exitCode = 1;
}

if (process.exitCode) throw new Error('PM08_FRONTEND_CONTRACT_FAIL');
console.log(`PM08_FRONTEND_CHECKS=${Object.keys(checks).length}`);
console.log('PM08_FRONTEND_CONTRACT_OK=1');
