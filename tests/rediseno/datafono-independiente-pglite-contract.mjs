/**
 * Contrato PGlite de supabase/migrations/20261221180000_abc_datafono_independiente.sql
 *
 *   node tests/rediseno/datafono-independiente-pglite-contract.mjs
 *
 * Tarjeta con datáfono independiente (21/12/2026, decisiones D20 y D23): el personal cobra en el datáfono del negocio y
 * declara en el TPV si se ha cobrado o no. Se ejecutan las funciones REALES del repositorio (esquema A08, bloqueo de cobro
 * A08.2, reembolsos con aprobación D13); solo es un doble la función que calcula el día operativo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
process.env.A09_PGLITE_PACKAGE_ROOT ??= path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite');
const { bootstrapA08 } = await import('../f3/a09/local-pglite-bootstrap.mjs');
const leer = (r) => readFile(path.join(raiz, r), 'utf8');
const MIG = await leer(process.env.DATAFONO_MIG || 'supabase/migrations/20261221180000_abc_datafono_independiente.sql');
const INTERLOCK = await leer('supabase/migrations/20260927203000_abc_f3_a08_2_payment_interlock.sql');
const D13 = await leer('supabase/migrations/20261003100000_abc_config_d13_reembolsos_aprobacion.sql');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${!ok && detalle !== '' ? ' — ' + (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)) : ''}`);
}
function funcion(sql, cabecera) {
  const i = sql.toLowerCase().indexOf(cabecera.toLowerCase());
  if (i < 0) throw new Error('no encontrada: ' + cabecera);
  const resto = sql.slice(i);
  const marca = resto.match(/\bas\s+(\$[a-z_0-9]*\$)/i);
  const ini = marca.index + marca[0].length;
  return resto.slice(0, resto.indexOf(marca[1], ini) + marca[1].length) + ';';
}

const U = { jefe: '11111111-1111-1111-1111-111111111111', ajeno: '22222222-2222-2222-2222-222222222222', caja: '33333333-3333-3333-3333-333333333333', cocina: '44444444-4444-4444-4444-444444444444' };
const T = '90000000-0000-0000-0000-000000000101';
const HOY = '2026-12-21';
const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const db = await bootstrapA08();
await db.exec(`reset role;
  create function private.abc_resolver_operating_day_contexto(p_empresa_id text,p_local_id text,p_occurred_at timestamptz)
    returns jsonb language sql stable as $f$ select jsonb_build_object('operating_day', coalesce(nullif(current_setting('test.dia',true),''),'${HOY}')) $f$;`);
for (const c of ['create function private.abc_bloquear_cuenta_cobro_interlock(', 'CREATE OR REPLACE FUNCTION public.abc_resolver_intento(']) await db.exec(funcion(INTERLOCK, c));
await db.exec(`alter table public.reembolsos add column aprobado_por uuid references auth.users(id) on delete restrict, add column aprobado_at timestamptz;`);
for (const c of ['create or replace function public.abc_solicitar_reembolso(', 'create function public.abc_aprobar_reembolso(']) await db.exec(funcion(D13, c));

await db.exec(`create table public.abc_cobro_incidencias(empresa_id text, local_id text, intento_id uuid, estado text);
  insert into public.empresas(id,nombre) values ('E1','Uno'),('E2','Dos');
  insert into public.locales(id,empresa_id,nombre) values ('L1','E1','L1'),('L2','E2','L2');
  insert into auth.users(id) values ('${U.jefe}'),('${U.ajeno}'),('${U.caja}'),('${U.cocina}') on conflict do nothing;
  insert into public.membresias_usuario(user_id,empresa_id,local_id,todos_locales,rol,activo) values
    ('${U.jefe}','E1','L1',false,'Propietario',true),('${U.ajeno}','E2','L2',false,'Propietario',true),
    ('${U.caja}','E1','L1',false,'Cajero/a',true),('${U.cocina}','E1','L1',false,'Cocina',true);
  insert into public.entidades_fiscales(id,empresa_id,nombre_legal,identificador_fiscal,country_code,simulada) values ('10000000-0000-0000-0000-0000000000f1','E1','A','SIM-DF','ES',true);
  insert into public.entidad_fiscal_monedas(empresa_id,entidad_fiscal_id,currency_code,es_principal,activa) values ('E1','10000000-0000-0000-0000-0000000000f1','EUR',true,true);
  insert into public.entidad_fiscal_locales(empresa_id,local_id,entidad_fiscal_id,activa) values ('E1','L1','10000000-0000-0000-0000-0000000000f1',true);
  insert into public.entidad_fiscal_local_monedas(empresa_id,local_id,entidad_fiscal_id,currency_code,activa) values ('E1','L1','10000000-0000-0000-0000-0000000000f1','EUR',true);
  insert into public.terminales_tpv(id,empresa_id,local_id,nombre,activo) values ('${T}','E1','L1','TPV',true);
`);
const como = (u) => db.exec(`select set_config('request.jwt.claim.sub','${u ?? ''}',false), set_config('request.jwt.claims','${u ? JSON.stringify({ sub: u, role: 'authenticated' }) : ''}',false),
  set_config('app.test_empresa','${u === U.ajeno ? 'E2' : 'E1'}',false), set_config('app.test_local','${u === U.ajeno ? 'L2' : 'L1'}',false)`);
const filas = async (q, p = []) => (await db.query(q, p)).rows;
const una = async (q, p = []) => (await filas(q, p))[0];
const err = async (f) => { try { await f(); return 'SIN_ERROR'; } catch (e) { return String(e.message || e); } };

/** Deja una cuenta con un cobro iniciado, igual que hace la pantalla. */
async function iniciar(n, { total = 20, importe = total, medio = 'TARJETA', recibido = null, cambio = null } = {}) {
  const x = { cuenta: id(3, n), venta: id(7, n), checkout: id(4, n), pago: id(5, n), intento: id(6, n) };
  await como(U.jefe);
  await db.exec(`insert into public.cuentas_comerciales(id,empresa_id,local_id,currency_code,modalidad,estado,version,created_by,opened_operating_day) values ('${x.cuenta}','E1','L1','EUR','MESA','ABIERTA',1,'${U.jefe}','${HOY}');
    insert into public.ventas_fiscales(id,empresa_id,local_id,cuenta_id,entidad_fiscal_id,currency_code,estado,version,subtotal,descuento_total,impuestos_total,total,snapshot_calculo,created_by,created_operating_day)
      values ('${x.venta}','E1','L1','${x.cuenta}','10000000-0000-0000-0000-0000000000f1','EUR','ABIERTA',1,${total},0,0,${total},'{}','${U.jefe}','${HOY}');`);
  await db.query(`select public.abc_abrir_checkout($1,'E1','L1',$2,$3,array[$4::uuid],$5)`, [`prueba.checkout.${n}`, x.checkout, x.cuenta, x.venta, HOY]);
  await db.query(`select public.abc_iniciar_cobro($1,'E1','L1',$2,$3,$4,$5,$6,'EUR',$7,$8,$9)`, [`prueba.pago.${n}`, x.checkout, x.pago, x.intento, medio, importe, T, recibido, cambio]);
  return x;
}
const cobrar = async (intento, { empresa = 'E1', local = 'L1', importe = 20, resultado = 'COBRADO', ref = null, motivo = null } = {}) =>
  (await una(`select public.abc_datafono_resolver_cobro($1,$2,$3,$4::numeric,$5,$6,$7) r`, [empresa, local, intento, importe, resultado, ref, motivo])).r;
const devolver = async (reembolso, { importe = 5, resultado = 'DEVUELTO', ref = null, motivo = null } = {}) =>
  (await una(`select public.abc_datafono_resolver_reembolso('E1','L1',$1,$2::numeric,$3,$4,$5) r`, [reembolso, importe, resultado, ref, motivo])).r;
const estado = (x) => una(`select i.estado, i.provider_code, i.captured_amount, i.settled_amount, i.settlement_status, i.provider_snapshot snap, p.estado pago, c.estado checkout,
    (select estado from public.efectos_pendientes e where e.dedupe_key='pago-intento:'||i.id::text) efecto,
    (select coalesce(sum(sale_amount),0) from public.pago_aplicaciones a where a.intento_id=i.id) aplicado
  from public.pago_intentos i join public.pagos p on p.id=i.pago_id join public.checkouts c on c.id=p.checkout_id where i.id=$1`, [x.intento]);

if (!MIG) throw new Error('migración vacía');
await db.exec(MIG);

// 1. Cobrado: lo declara un Cajero/a.
const a = await iniciar(1);
await como(U.caja);
const r1 = await cobrar(a.intento, { ref: ' 004512 ' });
const e1 = await estado(a);
check('1.1 el pago, el intento y el checkout quedan completos', r1.ok === true && e1.estado === 'CONFIRMADO' && e1.pago === 'CONFIRMADO' && e1.checkout === 'COMPLETADO' && Number(e1.aplicado) === 20, e1);
check('1.2 el aviso pendiente se completa (deja de bloquear el cierre de caja)', e1.efecto === 'COMPLETADO', e1);
check('1.3 consta como declarado, no verificado, y sin liquidar por el banco', e1.provider_code === 'DATAFONO_INDEPENDIENTE' && e1.snap.verificado === false && e1.snap.referencia === '004512' && e1.settled_amount === null && e1.settlement_status === 'PENDIENTE', e1);
const ev1 = await una(`select actor_user_id a, executor_kind k, payload p, operating_day::text d from public.abc_eventos where event_type='DATAFONO_COBRO_DECLARADO' and aggregate_id=$1`, [a.pago]);
check('1.4 queda quién lo declaró (no quien inició el cobro), el importe y el día', ev1?.a === U.caja && ev1.k === 'USER' && Number(ev1.p.importe) === 20 && ev1.p.resultado === 'COBRADO' && ev1.d === HOY, ev1);
check('1.5 no mueve efectivo', (await una(`select count(*)::int n from public.caja_operaciones where origen_id=$1`, [a.pago])).n === 0);

// 2. Repeticiones.
const r2 = await cobrar(a.intento, { ref: 'otra' });
check('2.1 repetir el mismo resultado no duplica nada', r2.ok === true && r2.already_resolved === true && Number((await estado(a)).aplicado) === 20
  && (await una(`select count(*)::int n from public.abc_eventos where event_type='DATAFONO_COBRO_DECLARADO' and aggregate_id=$1`, [a.pago])).n === 1, r2);
check('2.2 no se puede cambiar un cobrado a no cobrado', /datafono_estado_incompatible/.test(await err(() => cobrar(a.intento, { resultado: 'NO_COBRADO' }))));

// 3. No cobrado: se libera el saldo y se puede volver a cobrar.
const b = await iniciar(2);
await cobrar(b.intento, { resultado: 'NO_COBRADO', motivo: 'Tarjeta rechazada' });
const e3 = await estado(b);
check('3.1 no cobrado: intento rechazado, nada aplicado y aviso completado', e3.estado === 'RECHAZADO' && Number(e3.aplicado) === 0 && e3.efecto === 'COMPLETADO' && e3.snap.motivo === 'Tarjeta rechazada', e3);
await como(U.jefe);
await db.query(`select public.abc_iniciar_cobro('prueba.pago.2b','E1','L1',$1,$2,$3,'TARJETA',20,'EUR',$4,null,null)`, [b.checkout, id(5, 92), id(6, 92), T]);
await cobrar(id(6, 92));
check('3.2 el segundo intento se cobra', (await estado({ intento: id(6, 92) })).checkout === 'COMPLETADO');

// 4. Rechazos: nada cambia.
const c = await iniciar(3);
check('4.1 importe distinto', /datafono_importe_distinto/.test(await err(() => cobrar(c.intento, { importe: 19.99 }))));
check('4.2 resultado desconocido', /datafono_resultado_invalido/.test(await err(() => cobrar(c.intento, { resultado: 'QUIZAS' }))));
check('4.3 la referencia no puede ser un número de tarjeta', /datafono_referencia_invalida/.test(await err(() => cobrar(c.intento, { ref: '4111 1111 1111 1111' }))));
check('4.3b ni en el motivo', /datafono_motivo_invalido/.test(await err(() => cobrar(c.intento, { resultado: 'NO_COBRADO', motivo: 'tarjeta 4111-1111-1111-1111' }))));
check('4.4 referencia demasiado larga', /datafono_referencia_invalida/.test(await err(() => cobrar(c.intento, { ref: 'x'.repeat(41) }))));
check('4.5 intento inexistente', /datafono_intento_no_encontrado/.test(await err(() => cobrar(id(6, 999)))));
await como(U.cocina); check('4.6 Cocina no puede', /abc_cobro_no_autorizado/.test(await err(() => cobrar(c.intento))));
await como(U.ajeno); check('4.7 otra empresa no puede', /abc_cobro_no_autorizado/.test(await err(() => cobrar(c.intento))));
check('4.8 ni pidiéndolo desde su propio local', /datafono_intento_no_encontrado/.test(await err(() => cobrar(c.intento, { empresa: 'E2', local: 'L2' }))));
await como(null); check('4.9 sin usuario', /abc_cobro_no_autorizado/.test(await err(() => cobrar(c.intento))));
check('4.10 tras los rechazos el intento sigue pendiente', (await estado(c)).estado === 'PENDIENTE');
const ef = await iniciar(4, { medio: 'EFECTIVO', recibido: 20, cambio: 0 });
check('4.11 el efectivo no se confirma por aquí', /datafono_solo_tarjeta/.test(await err(() => cobrar(ef.intento))));
await db.query(`update public.efectos_pendientes set attempt_count=1 where dedupe_key=$1`, ['pago-intento:' + c.intento]);
check('4.12 si un proveedor conectado ya tocó el cobro, no se declara a mano', /datafono_cobro_en_proveedor/.test(await err(() => cobrar(c.intento))));
await db.query(`update public.efectos_pendientes set attempt_count=0 where dedupe_key=$1`, ['pago-intento:' + c.intento]);
await db.query(`insert into public.abc_cobro_incidencias values ('E1','L1',$1,'ABIERTA')`, [c.intento]);
check('4.13 con una incidencia abierta se resuelve por la incidencia', /datafono_incidencia_abierta/.test(await err(() => cobrar(c.intento))));

// 5. Pago mixto: la tarjeta cubre solo su parte.
const m = await iniciar(5, { total: 30, importe: 12.5 });
await cobrar(m.intento, { importe: 12.5 });
const e5 = await estado(m);
check('5.1 pago parcial: confirmado sin completar el checkout', e5.estado === 'CONFIRMADO' && Number(e5.aplicado) === 12.5 && e5.checkout !== 'COMPLETADO', e5);

// 6. Devoluciones.
const pedir = async (n, pago, importe, quien = U.jefe) => {
  await como(quien);
  await db.query(`select public.abc_solicitar_reembolso($1,'E1','L1',$2,$3,$4,'Prueba',$5,$6)`, [`prueba.reembolso.${n}`, id(8, n), pago, importe, T, HOY]);
  return id(8, n);
};
const reem = (x) => una(`select r.*, (select estado from public.efectos_pendientes e where e.dedupe_key='reembolso:'||r.id::text) efecto from public.reembolsos r where id=$1`, [x]);
const d1 = await pedir(1, a.pago, 5);
await db.exec(`select set_config('test.dia','2026-12-22',false)`);
const rd = await devolver(d1, { ref: '88' });
const ed = await reem(d1);
check('6.1 devuelto en el datáfono: confirmado y sin aviso pendiente', rd.ok === true && ed.estado === 'CONFIRMADO' && ed.efecto === 'COMPLETADO' && ed.provider_code === 'DATAFONO_INDEPENDIENTE' && ed.provider_snapshot.verificado === false, ed);
check('6.2 repetir no duplica', (await devolver(d1)).already_resolved === true);
check('6.3 no se puede cambiar el resultado', /datafono_estado_incompatible/.test(await err(() => devolver(d1, { resultado: 'NO_DEVUELTO' }))));
const d2 = await pedir(2, a.pago, 3);
await como(U.caja); check('6.4 un Cajero/a no puede declarar devoluciones', /abc_confirmar_reembolso_no_autorizado/.test(await err(() => devolver(d2, { importe: 3 }))));
await como(U.jefe);
await db.query(`update public.reembolsos set aprobado_por=null, aprobado_at=null where id=$1`, [d2]);
check('6.5 sin aprobar no se devuelve', /datafono_reembolso_sin_aprobar/.test(await err(() => devolver(d2, { importe: 3 }))));
await db.query(`update public.reembolsos set aprobado_por=created_by, aprobado_at=now() where id=$1`, [d2]);
check('6.6 importe distinto', /datafono_importe_distinto/.test(await err(() => devolver(d2, { importe: 4 }))));
await devolver(d2, { importe: 3, resultado: 'NO_DEVUELTO', motivo: 'Sin línea' });
check('6.7 no devuelto: queda rechazado y sin aviso', (await reem(d2)).estado === 'RECHAZADO' && (await reem(d2)).efecto === 'COMPLETADO');
await db.exec(`select public.abc_iniciar_cobro('prueba.pago.otro','E1','L1','${m.checkout}','${id(5, 77)}','${id(6, 77)}','TARJETA',17.5,'EUR','${T}',null,null);
  select public.abc_resolver_intento('prueba.otro.proveedor','E1','L1','${id(6, 77)}','CONFIRMADO','OTRO_PROVEEDOR','X-1',17.5,17.5,null,'{}');`);
const d3 = await pedir(3, id(5, 77), 1);
check('6.8 lo que cobró otro proveedor no se devuelve por aquí', /datafono_cobro_no_declarado/.test(await err(() => devolver(d3, { importe: 1 }))));

// 7. Cuadre del día.
const resumen = async (dia) => (await una(`select public.abc_datafono_resumen_dia('E1','L1',$1) r`, [dia])).r;
const s1 = await resumen(HOY), s2 = await resumen('2026-12-22');
check('7.1 cobros del día: 20 + 20 + 12,50; los no cobrados no suman', Number(s1.cobrado) === 52.5 && s1.cobros === 3 && Number(s1.devuelto) === 0 && Number(s1.neto) === 52.5, s1);
check('7.2 la devolución cuenta el día en que se hace, no el de la venta', Number(s2.cobrado) === 0 && Number(s2.devuelto) === 5 && s2.devoluciones === 1 && Number(s2.neto) === -5, s2);
check('7.3 sin día, usa el del servidor', (await resumen(null)).operating_day === '2026-12-22');
check('7.4 cuenta lo que queda por declarar', s1.pendientes === 1, s1);
await como(U.ajeno); check('7.5 otra empresa no ve el cuadre', /abc_caja_no_autorizado/.test(await err(() => resumen(HOY))));

// 8. Permisos y definición.
for (const f of ['abc_datafono_resolver_cobro(text,text,uuid,numeric,text,text,text)', 'abc_datafono_resolver_reembolso(text,text,uuid,numeric,text,text,text)', 'abc_datafono_resumen_dia(text,text,date)']) {
  const p = await una(`select has_function_privilege('authenticated','public.${f}','execute') a, has_function_privilege('anon','public.${f}','execute') b, has_function_privilege('service_role','public.${f}','execute') s, prosecdef d, proconfig::text c from pg_proc where oid='public.${f}'::regprocedure`);
  check(`8 ${f.split('(')[0]}: solo usuarios con sesión, search_path vacío`, p.a && !p.b && !p.s && p.d && p.c.includes('search_path='), p);
}
check('8.1 el navegador no puede llamar al resolvedor interno', (await una(`select has_function_privilege('authenticated','public.abc_resolver_intento(text,text,text,uuid,text,text,text,numeric,numeric,numeric,jsonb)','execute') x`)).x === false);

await db.close();
console.log(fallos === 0 ? 'DATAFONO_INDEPENDIENTE_PGLITE_CONTRACT=PASS' : `DATAFONO_INDEPENDIENTE_PGLITE_CONTRACT=FAIL (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
