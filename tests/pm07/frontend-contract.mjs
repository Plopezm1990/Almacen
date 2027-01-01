import fs from 'node:fs';

const s = fs.readFileSync('source-recovery/fuente-recuperado.js', 'utf8').replace(/\r\n/g, '\n');

function functionBlock(name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`, 'g');
  const matches = [...s.matchAll(re)];
  if (matches.length !== 1) throw new Error(`PM07_${name}_COUNT=${matches.length}`);
  const start = matches[0].index;
  const open = s.indexOf('{', start);
  let depth = 0, quote = null, esc = false, line = false, block = false;
  for (let i = open; i < s.length; i++) {
    const c = s[i], n = s[i + 1] || '';
    if (line) { if (c === '\n') line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (quote) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return s.slice(start, i + 1);
  }
  throw new Error(`PM07_${name}_SIN_CIERRE`);
}

const venta = functionBlock('venderCarrito');
const anular = functionBlock('anularVenta');
const interno = functionBlock('traspasarStock');
const interlocal = functionBlock('traspasarEntreLocales');
const contexto = functionBlock('sincronizarContextoPm07');

const checks = {
  sync_helper_unico: (s.match(/async function sincronizarStockPm07\(/g) || []).length === 1,
  contexto_cloud_helper_unico: (s.match(/async function sincronizarContextoPm07\(/g) || []).length === 1,
  // El contexto de empresa/local pertenece al puente seguro. El cargador
  // legado de PM07 solo puede recuperar productos y nunca ampliar la
  // asignacion autorizada de una cuenta de empleado.
  contexto_cloud_lee_solo_productos: contexto.includes('.from("almacen_kv")') && contexto.includes('.in("key", ["productos"])') && !contexto.includes('"empresas", "locales", "localActivoId"'),
  contexto_cloud_no_hidrata_locales: !contexto.includes('setLocales('),
  contexto_cloud_no_hidrata_local_activo: !contexto.includes('setLocalActivoId('),
  contexto_cloud_hidrata_productos: contexto.includes('setProductos(productosNube.filter') || /const listaServidor = productosNube\.filter\([^;]+\);[\s\S]{0,120}setProductos\(listaServidor\)/.test(contexto),
  contexto_cloud_solo_propietario_una_vez: s.includes('const sincronizarContextoCompleto = perfilContextoListo && miPerfil.rol === "Propietario"') && /await\s+sincronizarContextoPm07\(\{\s*setProductos,\s*empresaId:\s*empresaContexto,[\s\S]*?localActivoId,[\s\S]*?esContextoVigente\s*\}\)/.test(s),
  // RPC con prefijo estable: el sufijo de versión (_pm07 en origen, _pm09
  // desde una ronda posterior que las renombró) puede volver a cambiar;
  // lo que importa es que sigue siendo la RPC atómica de venta/reverso de
  // carrito, no una llamada distinta.
  venta_rpc_pm07: /supabase\.rpc\("registrar_venta_stock_carrito(_\w+)?"/.test(venta),
  venta_solo_un_fallback_offline: (venta.match(/return resultadoLocal;/g) || []).length === 1,
  venta_fallo_cloud_no_muta_local: venta.includes('No se ha descontado stock localmente.'),
  venta_sin_rpc_antigua: !venta.includes('descontar_stock_carrito'),
  reverso_rpc_pm07: /supabase\.rpc\("revertir_venta_stock_carrito(_\w+)?"/.test(anular),
  reverso_sin_rpc_antigua: !anular.includes('anular_venta_tpv'),
  traslado_interno_rpc_pm07: interno.includes('supabase.rpc("trasladar_stock_interno"'),
  traslado_interlocal_rpc_pm07: interlocal.includes('supabase.rpc("trasladar_stock_entre_locales"'),
  traslado_interlocal_sin_mutacion_local_en_error_cloud: interlocal.includes('No se modific') && interlocal.includes('ning') && interlocal.includes('local'),
  venta_offline_sin_deficit: s.includes('documentoOrigenId: documentoOrigenId || ventaId,\n        afectaStockTotal: true,\n        afectaStockPisoVenta: true,\n        permitirDeficit: false,'),
  // El nombre de la variable de iteración (p2 en origen, p22 tras un
  // renombrado del empaquetador) no es lo relevante; lo relevante es que
  // NINGUNA variable de ese patrón aparezca con precedencia ambigua sin
  // paréntesis (`?` inmediatamente tras _pm07Servidor sin `(` delante).
  alertas_sin_precedencia_ambigua: !/tipo !== "elaborado" && \w+\._pm07Servidor \?/.test(s),
  alertas_pm07_parentesis: (s.match(/tipo !== "elaborado" && \(\w+\._pm07Servidor \?/g) || []).length >= 2,
  // El aviso previo de stock de un producto del servidor se calcula con el stock AUTORITATIVO del servidor (el total), no con el local. Desde H-15
  // (Ola 4) lo hace repartoStockDeVentaTpv, que ademas lo reparte entre piso y almacen; el servidor sigue siendo quien rechaza si no alcanza.
  tpv_precheck_autoritativo: /(\w+)\.producto\._pm07Servidor \? Number\(\1\.producto\.stock\) \|\| 0 : Number\(\1\.producto\.stockPisoVenta\) \|\| 0/.test(s)
    || s.includes('const total = Math.max(0, Number(servidor ? producto.stock : producto.stockPisoVenta) || 0);'),
  tpv_vendibles_autoritativo: /(\w+)\._pm07Servidor \? Number\(\1\.stock\) \|\| 0 : Number\(\1\.stockPisoVenta\) \|\| 0/.test(s),
  submit_traspaso_async: s.includes('async function submit() {\n    const res = await traspasarStock('),
  submit_interlocal_async: s.includes('async function submitEntreLocales() {\n    const res = await traspasarEntreLocales('),
  envio_piso_async: s.includes('async function enviarAPisoDeVenta(orden)') && s.includes('await traspasarStock(productoId'),
  reconciliacion_cloud_autoritativa: /const teoricoReal = \w+\._pm07Servidor \? teoricoCache : teoricoHistorico/.test(s),
  reconciliacion_cloud_no_muta_local: /if \(\w+\._pm07Servidor\) return \{ ok: true, sinCambios: true, autoritativoServidor: true \}/.test(s),
};

for (const [k, ok] of Object.entries(checks)) {
  console.log(`PM07_${k.toUpperCase()}=${ok ? 1 : 0}`);
  if (!ok) process.exitCode = 1;
}
if (process.exitCode) throw new Error('PM07_FRONTEND_CONTRACT_FAIL');
console.log('PM07_FRONTEND_CONTRACT_OK=1');
