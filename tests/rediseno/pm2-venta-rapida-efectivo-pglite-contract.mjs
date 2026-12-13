/**
 * Contrato PGlite de supabase/migrations/20261213130000_pm2_venta_rapida_efectivo_una_operacion.sql
 *
 *   node tests/rediseno/pm2-venta-rapida-efectivo-pglite-contract.mjs
 *
 * PM-2 (13/12/2026): «Cobrar ahora» en efectivo pasa de 13 llamadas del navegador a una sola. La función nueva solo
 * encadena las funciones públicas de siempre. Aquí esas funciones son dobles que anotan cada llamada y llevan un estado
 * mínimo (versiones, líneas, checkout, caja), y se fija:
 *   1. El orden de las llamadas, los identificadores de operación (los mismos que usa la pantalla) y que cada paso
 *      recibe la versión que devolvió el anterior.
 *   2. La marca interna de venta rápida se apaga antes de preparar el checkout.
 *   3. El importe sale del saldo del servidor y el cambio es recibido − importe.
 *   4. Repetir con los mismos datos devuelve el resultado guardado sin volver a llamar a nada; con otros datos, conflicto.
 *   5. Todo o nada: si falta efectivo o la caja no está abierta, no queda ni la cuenta ni la operación.
 *   6. Rechaza líneas con opciones, productos fuera del catálogo, usuarios sin sesión, y solo «authenticated» la ejecuta.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261213130000_pm2_venta_rapida_efectivo_una_operacion.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}

const ANDAMIO = String.raw`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  create schema if not exists private;
  create schema if not exists auth;
  create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;

  create table public.llamadas (n serial primary key, fn text, op text, args jsonb, marca text);
  create table public.catalogo_tpv_productos (empresa_id text, local_id text, producto_id text, currency_code text, activo boolean, precio numeric);
  create table public.cuentas_comerciales (id uuid primary key, empresa_id text, local_id text, estado text, version bigint);
  create table public.pedidos_tpv (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, version bigint);
  create table public.pedido_lineas (id uuid primary key, empresa_id text, local_id text, pedido_id uuid, estado text, version bigint, total numeric);
  create table public.checkouts (id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, estado text, version bigint);
  create table public.caja_sesiones (id uuid primary key, empresa_id text, local_id text, caja_id uuid, estado text, version bigint);
  create table public.abc_operaciones (operation_id text primary key, empresa_id text, local_id text, command_type text,
    request_hash text, status text, resultado jsonb, error text);

  create function private.abc_operacion_iniciar(p_operation_id text, p_empresa_id text, p_local_id text, p_command_type text, p_request jsonb, p_terminal_id uuid)
  returns jsonb language plpgsql as $f$
  declare v public.abc_operaciones%rowtype;
  begin
    select * into v from public.abc_operaciones where operation_id = p_operation_id;
    if found then
      if v.command_type <> p_command_type or v.request_hash <> md5(p_request::text) then raise exception 'operation_id_conflict'; end if;
      return jsonb_build_object('ok', true, 'replayed', true, 'status', v.status, 'resultado', v.resultado);
    end if;
    insert into public.abc_operaciones values (p_operation_id, p_empresa_id, p_local_id, p_command_type, md5(p_request::text), 'PROCESANDO', null, null);
    return jsonb_build_object('ok', true, 'replayed', false, 'status', 'PROCESANDO');
  end $f$;
  create function private.abc_operacion_completar(p_operation_id text, p_resultado jsonb) returns jsonb language plpgsql as $f$
  begin
    update public.abc_operaciones set status = 'COMPLETADA', resultado = p_resultado where operation_id = p_operation_id and status = 'PROCESANDO';
    if not found then raise exception 'abc_operacion_no_procesando'; end if;
    return '{}'::jsonb;
  end $f$;

  create function public.anotar(p_fn text, p_op text, p_args jsonb) returns void language sql as $f$
    insert into public.llamadas(fn, op, args, marca) values (p_fn, p_op, p_args, coalesce(current_setting('app.abc_venta_rapida', true), ''))
  $f$;

  create function public.abc_abrir_cuenta(p_operation_id text, p_empresa_id text, p_local_id text, p_cuenta_id uuid, p_modalidad text,
    p_currency_code text, p_responsable_actual uuid, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('abrir', p_operation_id, jsonb_build_object('modalidad', p_modalidad, 'moneda', p_currency_code, 'responsable', p_responsable_actual, 'dia', p_operating_day));
    insert into public.cuentas_comerciales values (p_cuenta_id, p_empresa_id, p_local_id, 'ABIERTA', 1);
    return jsonb_build_object('ok', true, 'cuenta_id', p_cuenta_id, 'version', 1, 'operating_day', '2026-12-13');
  end $f$;
  create function public.abc_crear_pedido(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid, p_cuenta_id uuid,
    p_expected_cuenta_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('crear', p_operation_id, jsonb_build_object('cuenta_version', p_expected_cuenta_version, 'dia', p_operating_day));
    update public.cuentas_comerciales set version = version + 1 where id = p_cuenta_id;
    insert into public.pedidos_tpv values (p_pedido_id, p_empresa_id, p_local_id, p_cuenta_id, 'BORRADOR', 1);
    return jsonb_build_object('ok', true, 'version', 1, 'cuenta_version', 2);
  end $f$;
  create function public.abc_agregar_linea_pedido(p_operation_id text, p_empresa_id text, p_local_id text, p_linea_id uuid, p_pedido_id uuid,
    p_producto_id text, p_cantidad numeric, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ declare v bigint; t numeric; begin
    perform public.anotar('agregar', p_operation_id, jsonb_build_object('pedido_version', p_expected_pedido_version, 'producto', p_producto_id, 'cantidad', p_cantidad));
    select precio * p_cantidad into t from public.catalogo_tpv_productos where producto_id = p_producto_id;
    update public.pedidos_tpv set version = version + 1 where id = p_pedido_id returning version into v;
    insert into public.pedido_lineas values (p_linea_id, p_empresa_id, p_local_id, p_pedido_id, 'BORRADOR', 1, t);
    return jsonb_build_object('ok', true, 'linea_id', p_linea_id, 'linea_version', 1, 'pedido_version', v, 'estado', 'BORRADOR', 'total', t);
  end $f$;
  create function public.abc_actualizar_nota_linea(p_operation_id text, p_empresa_id text, p_local_id text, p_linea_id uuid, p_nota text,
    p_expected_linea_version bigint, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ declare v bigint; lv bigint; begin
    perform public.anotar('nota', p_operation_id, jsonb_build_object('linea_version', p_expected_linea_version, 'pedido_version', p_expected_pedido_version, 'nota', p_nota));
    update public.pedido_lineas set version = version + 1 where id = p_linea_id returning version into lv;
    update public.pedidos_tpv set version = version + 1 where id = (select pedido_id from public.pedido_lineas where id = p_linea_id) returning version into v;
    return jsonb_build_object('ok', true, 'linea_version', lv, 'pedido_version', v);
  end $f$;
  create function public.abc_confirmar_linea_pedido(p_operation_id text, p_empresa_id text, p_local_id text, p_linea_id uuid,
    p_expected_linea_version bigint, p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ declare v bigint; lv bigint; begin
    perform public.anotar('confirmar', p_operation_id, jsonb_build_object('linea_version', p_expected_linea_version, 'pedido_version', p_expected_pedido_version));
    update public.pedido_lineas set version = version + 1, estado = 'CONFIRMADA' where id = p_linea_id returning version into lv;
    update public.pedidos_tpv set version = version + 1, estado = 'ABIERTO' where id = (select pedido_id from public.pedido_lineas where id = p_linea_id) returning version into v;
    return jsonb_build_object('ok', true, 'linea_version', lv, 'pedido_version', v, 'estado', 'CONFIRMADA');
  end $f$;
  create function public.abc_completar_venta_rapida(p_operation_id text, p_empresa_id text, p_local_id text, p_pedido_id uuid,
    p_expected_pedido_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ declare v bigint; begin
    perform public.anotar('completar', p_operation_id, jsonb_build_object('pedido_version', p_expected_pedido_version));
    perform set_config('app.abc_venta_rapida', txid_current()::text, true);
    update public.pedido_lineas set estado = 'SERVIDA', version = version + 3 where pedido_id = p_pedido_id;
    update public.pedidos_tpv set version = version + 4, estado = 'ENVIADO' where id = p_pedido_id returning version into v;
    return jsonb_build_object('ok', true, 'pedido_version', v);
  end $f$;
  create function public.abc_preparar_checkout_cuenta(p_operation_id text, p_empresa_id text, p_local_id text, p_checkout_id uuid, p_cuenta_id uuid,
    p_expected_cuenta_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('preparar', p_operation_id, jsonb_build_object('cuenta_version', p_expected_cuenta_version));
    update public.cuentas_comerciales set version = version + 1 where id = p_cuenta_id;
    insert into public.checkouts values (p_checkout_id, p_empresa_id, p_local_id, p_cuenta_id, 'ABIERTO', 1);
    return jsonb_build_object('ok', true, 'checkout_id', p_checkout_id);
  end $f$;
  create function public.abc_estado_cobro_cuenta(p_empresa_id text, p_local_id text, p_cuenta_id uuid)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('estado', null, '{}'::jsonb);
    return jsonb_build_object('ok', true, 'saldo', (select sum(l.total) from public.pedido_lineas l join public.pedidos_tpv p on p.id = l.pedido_id where p.cuenta_id = p_cuenta_id));
  end $f$;
  create function public.abc_iniciar_cobro(p_operation_id text, p_empresa_id text, p_local_id text, p_checkout_id uuid, p_pago_id uuid, p_intento_id uuid,
    p_medio text, p_importe_objetivo numeric, p_payment_currency_code text, p_terminal_id uuid, p_importe_recibido numeric, p_cambio_entregado numeric)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('iniciar', p_operation_id, jsonb_build_object('medio', p_medio, 'importe', p_importe_objetivo, 'moneda', p_payment_currency_code,
      'recibido', p_importe_recibido, 'cambio', p_cambio_entregado, 'checkout', p_checkout_id, 'pago', p_pago_id));
    return jsonb_build_object('ok', true);
  end $f$;
  create function public.abc_confirmar_efectivo(p_operation_id text, p_empresa_id text, p_local_id text, p_intento_id uuid, p_caja_id uuid,
    p_session_id uuid, p_terminal_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ begin
    perform public.anotar('efectivo', p_operation_id, jsonb_build_object('caja', p_caja_id));
    update public.checkouts set estado = 'COMPLETADO' where estado = 'ABIERTO';
    update public.cuentas_comerciales set version = version + 1;
    return jsonb_build_object('ok', true, 'checkout_estado', 'COMPLETADO');
  end $f$;
  create function public.abc_cerrar_cuenta_pagada(p_operation_id text, p_empresa_id text, p_local_id text, p_cuenta_id uuid, p_checkout_id uuid,
    p_expected_cuenta_version bigint, p_terminal_id uuid, p_session_id uuid, p_operating_day date)
  returns jsonb language plpgsql as $f$ declare v bigint; begin
    perform public.anotar('cerrar', p_operation_id, jsonb_build_object('cuenta_version', p_expected_cuenta_version));
    update public.cuentas_comerciales set version = version + 1, estado = 'CERRADA' where id = p_cuenta_id returning version into v;
    update public.pedidos_tpv set estado = 'CERRADO' where cuenta_id = p_cuenta_id;
    return jsonb_build_object('ok', true, 'cuenta_version', v, 'estado', 'CERRADA');
  end $f$;

  insert into public.catalogo_tpv_productos values ('E','L','agua','EUR',true,0.99), ('E','L','cafe','EUR',true,1.40), ('E','L','viejo','EUR',false,2);
  insert into public.caja_sesiones values ('00000000-0000-0000-0000-0000000000c1','E','L','00000000-0000-0000-0000-0000000000ca','ABIERTA',1);
`;

const U = '00000000-0000-0000-0000-0000000000aa';
const T = '00000000-0000-0000-0000-0000000000a1';
const S = '00000000-0000-0000-0000-0000000000c1';
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
function venta(base, lineas, recibido, extra = {}) {
  return {
    op: `vr.efectivo.${id(base)}`, cuenta: id(base), pedido: id(base + 1), checkout: id(base + 2), pago: id(base + 3), intento: id(base + 4),
    lineas, recibido, sesion: S, ...extra
  };
}
const llamar = (db, v) => db.query(
  `select public.abc_venta_rapida_efectivo($1,'E','L',$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) r`,
  [v.op, T, v.sesion, v.cuenta, v.pedido, v.checkout, v.pago, v.intento, JSON.stringify(v.lineas), v.recibido]
);
async function error(db, v) {
  try { await llamar(db, v); return null; } catch (e) { return String(e.message || e); }
}
const filas = async (db, sql, p = []) => (await db.query(sql, p)).rows;

const db = new PGlite();
await db.exec(ANDAMIO);
await db.exec(MIG);
await db.exec(`select set_config('test.uid', '${U}', false)`);

// 1. Venta normal: dos líneas (una con nota) y 5 € entregados.
const v1 = venta(100, [
  { linea_id: id(201), producto_id: 'agua', cantidad: 2, nota: '' },
  { linea_id: id(202), producto_id: 'cafe', cantidad: 1, nota: 'sin azúcar' }
], 5);
const r1 = (await llamar(db, v1)).rows[0].r;
const ll = await filas(db, 'select fn, op, args, marca from public.llamadas order by n');
check('1.1 la venta termina bien', r1.ok === true && r1.replayed === false && r1.cuenta_estado === 'CERRADA', JSON.stringify(r1).slice(0, 120));
check('1.2 orden de las llamadas', ll.map((x) => x.fn).join(',') === 'abrir,crear,agregar,confirmar,agregar,nota,confirmar,completar,preparar,estado,iniciar,efectivo,cerrar',
  ll.map((x) => x.fn).join(','));
const op = (fn, i = 0) => ll.filter((x) => x.fn === fn)[i]?.op;
check('1.3 mismos identificadores de operación que la pantalla',
  op('abrir') === `a02.1.open.${v1.cuenta}` && op('crear') === `a02.1.order.${v1.pedido}`
  && op('agregar') === `a02.1.line.${id(201)}` && op('nota') === `a02.1.line.${id(202)}.nota`
  && op('confirmar', 1) === `a05.2.confirm.${id(202)}` && op('preparar') === `f4.b02b03.prepare.${v1.checkout}`
  && op('iniciar') === `f4.b02b03.pay.${v1.intento}` && op('efectivo') === `f4.b02b03.cash.${v1.intento}`
  && /^a05\.3\.venta_rapida\./.test(op('completar')) && op('cerrar')?.startsWith(`f4.cuenta.close.${v1.cuenta}.${v1.checkout}.`));
const args = (fn, i = 0) => ll.filter((x) => x.fn === fn)[i]?.args || {};
check('1.4 cada paso recibe la versión que devolvió el anterior',
  args('crear').cuenta_version === 1 && args('agregar').pedido_version === 1 && args('confirmar').pedido_version === 2
  && args('agregar', 1).pedido_version === 3 && args('nota').pedido_version === 4 && args('confirmar', 1).pedido_version === 5
  && args('completar').pedido_version === 6 && args('preparar').cuenta_version === 2 && args('cerrar').cuenta_version === 4,
  JSON.stringify(ll.map((x) => [x.fn, x.args])).slice(0, 300));
check('1.5 cuenta de barra en la moneda del catálogo, a nombre de quien cobra',
  args('abrir').modalidad === 'BARRA' && args('abrir').moneda === 'EUR' && args('abrir').responsable === U && args('abrir').dia === null);
check('1.6 la marca de venta rápida está apagada antes de preparar el checkout',
  ll.find((x) => x.fn === 'preparar').marca === '' && ll.filter((x) => ['preparar', 'iniciar', 'efectivo', 'cerrar'].includes(x.fn)).every((x) => x.marca === ''));
check('1.7 importe del servidor y cambio = recibido − importe',
  Number(r1.importe) === 3.38 && Number(r1.cambio) === 1.62 && Number(args('iniciar').importe) === 3.38
  && Number(args('iniciar').cambio) === 1.62 && args('iniciar').medio === 'EFECTIVO' && args('iniciar').moneda === 'EUR');
check('1.8 el efectivo va a la caja de la sesión', args('efectivo').caja === '00000000-0000-0000-0000-0000000000ca');
check('1.9 devuelve las líneas con su total y su estado final',
  r1.lineas.length === 2 && Number(r1.lineas[0].total) === 1.98 && r1.lineas[1].nota === 'sin azúcar' && r1.lineas.every((l) => l.estado === 'SERVIDA'));
check('1.10 la operación queda anotada como completada',
  (await filas(db, `select status from public.abc_operaciones where operation_id = $1 and command_type = 'ABC_VENTA_RAPIDA_EFECTIVO'`, [v1.op]))[0]?.status === 'COMPLETADA');

// 2. Repetir la misma llamada (respuesta perdida por la red): mismo resultado y ninguna llamada nueva.
const antes = (await filas(db, 'select count(*)::int n from public.llamadas'))[0].n;
const r2 = (await llamar(db, v1)).rows[0].r;
check('2.1 repetir devuelve el resultado guardado', r2.replayed === true && r2.checkout_id === r1.checkout_id && Number(r2.importe) === 3.38);
check('2.2 repetir no vuelve a cobrar', (await filas(db, 'select count(*)::int n from public.llamadas'))[0].n === antes);
check('2.3 mismo identificador con otros datos: conflicto', /operation_id_conflict/.test(await error(db, { ...v1, recibido: 10 })));

// 3. Todo o nada.
const cuentasAntes = (await filas(db, 'select count(*)::int n from public.cuentas_comerciales'))[0].n;
const v3 = venta(300, [{ linea_id: id(401), producto_id: 'cafe', cantidad: 3 }], 2);
check('3.1 efectivo insuficiente: error', /efectivo_insuficiente/.test(await error(db, v3)));
check('3.2 … y no queda nada (ni cuenta ni operación)',
  (await filas(db, 'select count(*)::int n from public.cuentas_comerciales'))[0].n === cuentasAntes
  && (await filas(db, 'select count(*)::int n from public.abc_operaciones where operation_id = $1', [v3.op]))[0].n === 0);
await db.exec(`update public.caja_sesiones set estado = 'CIERRE_PROVISIONAL'`);
const v4 = venta(500, [{ linea_id: id(601), producto_id: 'agua', cantidad: 1 }], 1);
check('3.3 caja no abierta: error y nada guardado', /sesion_caja_no_abierta/.test(await error(db, v4))
  && (await filas(db, 'select count(*)::int n from public.pedidos_tpv where id = $1', [v4.pedido]))[0].n === 0);
await db.exec(`update public.caja_sesiones set estado = 'ABIERTA'`);

// 4. Entradas que no se aceptan.
check('4.1 líneas con opciones: van por el camino de siempre',
  /venta_rapida_lineas_invalidas/.test(await error(db, venta(700, [{ linea_id: id(801), producto_id: 'agua', cantidad: 1, configuracion: {} }], 5))));
check('4.2 sin líneas', /venta_rapida_lineas_invalidas/.test(await error(db, venta(710, [], 5))));
check('4.3 producto inactivo o fuera del catálogo',
  /catalogo_tpv_incompleto/.test(await error(db, venta(720, [{ linea_id: id(821), producto_id: 'viejo', cantidad: 1 }], 5))));
check('4.4 efectivo con más de dos decimales',
  /efectivo_recibido_cambio_inconsistente/.test(await error(db, venta(730, [{ linea_id: id(831), producto_id: 'agua', cantidad: 1 }], 5.001))));
await db.exec(`select set_config('test.uid', '', false)`);
check('4.5 sin usuario: no autorizada',
  /venta_rapida_no_autorizada/.test(await error(db, venta(740, [{ linea_id: id(841), producto_id: 'agua', cantidad: 1 }], 5))));

// 5. Permisos y definición.
const firma = 'public.abc_venta_rapida_efectivo(text,text,text,uuid,uuid,uuid,uuid,uuid,uuid,uuid,jsonb,numeric)';
const perm = (await filas(db, `select has_function_privilege('authenticated', '${firma}', 'execute') a, has_function_privilege('anon', '${firma}', 'execute') b`))[0];
check('5.1 solo «authenticated» puede ejecutarla', perm.a === true && perm.b === false);
const def = (await filas(db, `select prosecdef, proconfig from pg_proc where oid = '${firma}'::regprocedure`))[0];
check('5.2 security definer con search_path vacío', def.prosecdef === true && String(def.proconfig).includes('search_path=""'));
await db.exec(MIG);
check('5.3 la migración se puede volver a aplicar', true);

console.log(fallos === 0 ? 'PM2_VENTA_RAPIDA_EFECTIVO_PGLITE_CONTRACT=PASS' : `PM2_VENTA_RAPIDA_EFECTIVO_PGLITE_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
