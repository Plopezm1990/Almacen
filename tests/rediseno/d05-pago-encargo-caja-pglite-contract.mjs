/**
 * D-05 (decisión del propietario, 20/12/2026): la señal de un encargo en efectivo y su devolución entran en el arqueo.
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs
 *
 * Qué se usa:
 *   - La migración 20261220140000_d05_pago_encargo_en_caja.sql, tal cual.
 *   - registrar_pago_encargo, revertir_pago_encargo, abc_previsualizar_arqueo_caja y los dos disparadores de
 *     caja_operaciones, copiados de producción (tests/rediseno/fixtures/d05-funciones-produccion.sql); el md5 de
 *     cada cuerpo se compara con el leído en producción y QA el 20/12.
 *   - Las comprobaciones (CHECK) reales de caja_operaciones sobre tipo, medio, importe y efecto en efectivo.
 *   - Auxiliares de permisos simplificadas: permiten salvo que la prueba las niegue.
 */
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261220140000_d05_pago_encargo_en_caja.sql'), 'utf8');
const PROD = await readFile(path.join(raiz, 'tests/rediseno/fixtures/d05-funciones-produccion.sql'), 'utf8');

let fallos = 0;
const check = (nombre, ok, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FALLO]'} ${nombre}${extra && !ok ? ' — ' + extra : ''}`);
  if (!ok) fallos++;
};

// ---- Copias de producción: huellas ---------------------------------------------------------------
const HUELLAS = {
  'public.registrar_pago_encargo': '36cbc06f9c1b829d688f4215fa344b1a',
  'public.revertir_pago_encargo': '30895f930cd97d773f3ecbe5dd783108',
  'public.abc_previsualizar_arqueo_caja': '20909537720b16d06bd0a4031aee12e4',
  'private.abc_c04_guard_movimiento_post_conteo': 'de7d60de1bb5707be50eabe3f718daac',
  'private.g1_claim_operation_id': '94f3b386fd19040376026f1d428c21dd',
};
const re = /CREATE OR REPLACE FUNCTION ([\w.]+)\([\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/g;
const vistas = {};
for (let m; (m = re.exec(PROD));) vistas[m[1]] = crypto.createHash('md5').update(m[2]).digest('hex');
for (const [f, h] of Object.entries(HUELLAS)) check(`copia de producción idéntica: ${f}`, vistas[f] === h, vistas[f]);

// ---- Entorno ---------------------------------------------------------------------------------------
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema private;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
  grant execute on function auth.uid() to public;

  create table private.niega(clave text primary key);
  create function private.abc_tiene_capacidad(p_e text, p_l text, p_c text) returns boolean language sql stable
    as $$ select not exists(select 1 from private.niega where clave in (p_c, 'TODO')) $$;
  create function private.pm08_puede_operar_caja() returns boolean language sql stable
    as $$ select not exists(select 1 from private.niega where clave in ('OPERAR_CAJA','TODO')) $$;
  create function private.pm06_puede_gestionar_finanzas() returns boolean language sql stable
    as $$ select not exists(select 1 from private.niega where clave in ('FINANZAS','TODO')) $$;
  create function private.la_tiene_empresa(p text) returns boolean language sql stable as $$ select p='E1' $$;
  create function private.la_tiene_local(p text, l text) returns boolean language sql stable as $$ select p='E1' and l in ('L1','L2') $$;
  create function private.pm08_local_operable(p text, l text) returns boolean language sql stable as $$ select true $$;
  create function private.pm08_validar_operation_id(p text) returns text language plpgsql as
    $$ begin if p is null or btrim(p)='' then raise exception 'operation_id_requerido'; end if; return btrim(p); end $$;
  create function private.pm08_validar_dinero(p numeric, a boolean, b boolean) returns numeric language plpgsql as
    $$ begin if p is null or p<=0 then raise exception 'importe_invalido'; end if; return round(p,2); end $$;
  create function private.pm08_bloquear_operation_id(p text) returns void language sql as $$ select pg_advisory_xact_lock(hashtext(p)) $$;
  create table private.g1_operation_ids_global(operation_id text primary key, ledger text not null);

  create table public.encargos_empresa(id text primary key, empresa_id text, local_id text, total numeric);
  create function private.pm14_total_encargo(e text, l text, id text) returns numeric language sql stable
    as $$ select total from public.encargos_empresa where empresa_id=e and local_id=l and encargos_empresa.id=pm14_total_encargo.id $$;

  create table public.pagos_encargo(id text primary key, operation_id text unique not null, encargo_id text, empresa_id text,
    local_id text, concepto text, importe numeric, fecha date, estado text, revierte_pago_id text, medio_pago text,
    datos jsonb default '{}'::jsonb, actor_user_id uuid, created_at timestamptz default now());

  create table public.caja_sesiones(id uuid primary key, empresa_id text, local_id text, caja_id uuid, estado text);
  create table public.caja_sesion_terminales(empresa_id text, local_id text, session_id uuid, terminal_id uuid,
    desde timestamptz default now(), hasta timestamptz);
  create table public.caja_operaciones(
    operation_id text primary key, tipo text, empresa_id text, local_id text, fecha date, importe numeric,
    efecto_efectivo numeric, medio_pago text, concepto text, origen_tipo text, origen_id text, ref_operation_id text,
    payload jsonb, actor_user_id uuid, created_at timestamptz default now(), abc_command_id text, caja_id uuid,
    session_id uuid, terminal_id uuid, currency_code text, operating_day date, occurred_at timestamptz, categoria text,
    check (importe > 0),
    check (medio_pago = any (array['EFECTIVO','TARJETA','TRANSFERENCIA','OTRO'])),
    check (tipo = any (array['ENTRADA','RETIRADA','REEMBOLSO','REVERSO_ENTRADA','REVERSO_RETIRADA'])),
    check (btrim(concepto) <> ''),
    check ((categoria is null) or (nullif(btrim(categoria),'') is not null)),
    check ((currency_code is null) or (currency_code ~ '^[A-Z]{3}$')),
    check (operation_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,199}$'),
    check (((tipo='ENTRADA') and (efecto_efectivo=importe) and (medio_pago='EFECTIVO'))
        or ((tipo='RETIRADA') and (efecto_efectivo=-importe) and (medio_pago='EFECTIVO'))
        or ((tipo='REEMBOLSO') and (efecto_efectivo = case when medio_pago='EFECTIVO' then -importe else 0 end))
        or ((tipo='REVERSO_ENTRADA') and (efecto_efectivo=-importe) and (medio_pago='EFECTIVO') and (ref_operation_id is not null))
        or ((tipo='REVERSO_RETIRADA') and (efecto_efectivo=importe) and (medio_pago='EFECTIVO') and (ref_operation_id is not null)))
  );
`);
await db.exec(PROD);
await db.exec(`
  create trigger abc_f5_c04_guard_movimiento_post_conteo before insert on public.caja_operaciones
    for each row execute function private.abc_c04_guard_movimiento_post_conteo();
  create trigger g1_operation_id_global before insert on public.caja_operaciones
    for each row execute function private.g1_claim_operation_id();
  create trigger g1_operation_id_global before insert on public.pagos_encargo
    for each row execute function private.g1_claim_operation_id();
  grant execute on function public.abc_previsualizar_arqueo_caja(text,text,uuid,uuid,text) to authenticated;
`);
await db.exec(MIG);
check('la migración se aplica', true);

// Datos: S1 abierta en L1 con fondo de 50 €, vinculada a T1. T2 sin sesión. S9 en cierre provisional con T9.
const S1 = '11111111-1111-1111-1111-111111111111', T1 = 'aaaaaaaa-0000-0000-0000-000000000001';
const T2 = 'aaaaaaaa-0000-0000-0000-000000000002', CAJA = 'cccccccc-0000-0000-0000-000000000001';
const S9 = '99999999-9999-9999-9999-999999999999', T9 = 'aaaaaaaa-0000-0000-0000-000000000009';
const U = '1dfacd89-0000-0000-0000-000000000001';
await db.exec(`
  insert into public.encargos_empresa values ('ENC1','E1','L1',30),('ENC2','E1','L1',20),('ENC3','E1','L1',40),('ENC4','E1','L1',10);
  insert into public.caja_sesiones values ('${S1}','E1','L1','${CAJA}','ABIERTA'),('${S9}','E1','L1','${CAJA}','CIERRE_PROVISIONAL');
  insert into public.caja_sesion_terminales(empresa_id,local_id,session_id,terminal_id) values ('E1','L1','${S1}','${T1}'),('E1','L1','${S9}','${T9}');
  insert into public.caja_operaciones(operation_id,tipo,empresa_id,local_id,fecha,importe,efecto_efectivo,medio_pago,concepto,
    origen_tipo,origen_id,caja_id,session_id,terminal_id,currency_code,operating_day,occurred_at,categoria)
  values ('fondo.s1.000001','ENTRADA','E1','L1','2026-12-20',50,50,'EFECTIVO','Fondo','APERTURA','S1','${CAJA}','${S1}','${T1}','EUR','2026-12-20',now(),'FONDO_INICIAL');
  grant select on all tables in schema public to authenticated;
`);

// ---- Ayudas -----------------------------------------------------------------------------------------
async function como(sql, params = [], uid = U) {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid } : {})]);
    await db.exec('set local role authenticated');
    const r = await db.query(sql, params);
    await db.exec('commit');
    return { ok: true, filas: r.rows };
  } catch (e) {
    await db.exec('rollback');
    return { ok: false, error: e.message };
  }
}
const cobrar = (id, enc, concepto, importe, medio, terminal, opId = 'op.' + id) => como(
  `select public.abc_cobrar_pago_encargo_caja($1,$2,$3,'E1','L1',$4,$5,'2026-12-20',$6,'{}'::jsonb,$7) r`,
  [id, opId, enc, concepto, importe, medio, terminal]);
const revertir = (id, pago, motivo, terminal) => como(
  `select public.abc_revertir_pago_encargo_caja($1,$1,$2,$3,$4) r`, [id, pago, motivo, terminal]);
const esperado = async () => (await como(
  `select (public.abc_previsualizar_arqueo_caja('E1','L1','${S1}','${T1}','EUR')->>'expected_amount')::numeric e`)).filas[0].e;
const cuenta = async (sql) => Number((await db.query(sql)).rows[0].n);

// ---- Cobro en efectivo ------------------------------------------------------------------------------
check('arqueo esperado inicial = fondo 50', Number(await esperado()) === 50);

let r = await cobrar('pago-encargo:ENC1:senal', 'ENC1', 'SEÑAL', 10, 'Efectivo', T1);
check('señal de 10 € en efectivo con caja abierta: se registra', r.ok && r.filas[0].r.ok === true && r.filas[0].r.caja_replayed === false, r.error);
check('… y deja una ENTRADA de caja COBRO_ENCARGO en la sesión', await cuenta(`select count(*) n from public.caja_operaciones
  where origen_tipo='PAGO_ENCARGO' and origen_id='pago-encargo:ENC1:senal' and tipo='ENTRADA' and categoria='COBRO_ENCARGO'
  and session_id='${S1}' and terminal_id='${T1}' and importe=10 and efecto_efectivo=10 and currency_code='EUR'
  and operating_day='2026-12-20' and concepto='Señal de encargo'`) === 1);
check('… y el arqueo esperado pasa a 60', Number(await esperado()) === 60);

r = await cobrar('pago-encargo:ENC1:senal', 'ENC1', 'SEÑAL', 10, 'Efectivo', T1);
check('repetir la misma petición no duplica (pago y caja repetidos)', r.ok && r.filas[0].r.replayed === true && r.filas[0].r.caja_replayed === true, r.error);
check('… sigue habiendo un solo pago y un solo movimiento', await cuenta(`select count(*) n from public.pagos_encargo where encargo_id='ENC1'`) === 1
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='pago-encargo:ENC1:senal'`) === 1);
check('… y el arqueo sigue en 60', Number(await esperado()) === 60);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 5, 'Efectivo', T2);
check('efectivo sin caja abierta en el terminal: rechazado (sesion_caja_no_abierta)', !r.ok && /sesion_caja_no_abierta/.test(r.error), r.error);
check('… y no queda ni el pago ni movimiento', await cuenta(`select count(*) n from public.pagos_encargo where encargo_id='ENC2'`) === 0);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 5, 'Efectivo', null);
check('efectivo sin terminal: rechazado', !r.ok && /sesion_caja_no_abierta/.test(r.error), r.error);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 5, 'Efectivo', T9);
check('efectivo con la sesión en cierre provisional: rechazado', !r.ok && /sesion_caja_no_abierta/.test(r.error), r.error);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 25, 'Efectivo', T1);
check('importe mayor que el pendiente: rechazado por la regla de siempre y sin movimiento', !r.ok && /pago_supera_saldo/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='pago-encargo:ENC2:senal'`) === 0, r.error);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 5, 'Tarjeta', null);
check('con tarjeta: se registra como antes, sin terminal ni movimiento de caja', r.ok && r.filas[0].r.caja_operation_id === null
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='pago-encargo:ENC2:senal'`) === 0, r.error);
check('… y el arqueo no cambia (60)', Number(await esperado()) === 60);

await db.exec(`insert into private.niega values ('ABC_COBRO_INICIAR')`);
r = await cobrar('pago-encargo:ENC3:senal', 'ENC3', 'SEÑAL', 5, 'Efectivo', T1);
check('efectivo sin permiso de cobro: rechazado', !r.ok && /pago_encargo_no_autorizado/.test(r.error), r.error);
await db.exec(`delete from private.niega`);

r = await cobrar('pago-encargo:ENC3:senal', 'ENC3', 'SEÑAL', 5, 'Efectivo', T1, null);
check('pago que falla dentro (sin operation_id): no queda movimiento de caja suelto', !r.ok
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='pago-encargo:ENC3:senal'`) === 0, r.error);

r = await como(`select public.abc_cobrar_pago_encargo_caja('x','op.x.000001','ENC3','E1','L1','SEÑAL',5,'2026-12-20','Efectivo','{}'::jsonb,'${T1}') r`, [], null);
check('sin usuario: rechazado', !r.ok && /no_autorizado/.test(r.error), r.error);

r = await cobrar('pago-encargo:ENC4:resto', 'ENC4', 'RESTO_ENTREGA', 10, 'EFECTIVO', T1);
check('el resto de un encargo en efectivo también entra en caja («Resto de encargo»)', r.ok && await cuenta(`select count(*) n from public.caja_operaciones
  where origen_id='pago-encargo:ENC4:resto' and concepto='Resto de encargo'`) === 1, r.error);
check('… y el arqueo pasa a 70', Number(await esperado()) === 70);

// ---- Devolución ------------------------------------------------------------------------------------
r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'Devolución de anticipo: cliente anula', T2);
check('devolver una señal en efectivo sin caja abierta: rechazado y sin reverso', !r.ok && /sesion_caja_no_abierta/.test(r.error)
  && await cuenta(`select count(*) n from public.pagos_encargo where estado='REVERSO'`) === 0, r.error);

await db.exec(`insert into private.niega values ('FINANZAS')`);
r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'motivo', T1);
check('devolver sin permiso de finanzas (Cajero/a): rechazado y sin movimiento', !r.ok && /reverso_pago_encargo_no_autorizado/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO'`) === 0, r.error);
await db.exec(`delete from private.niega`);

r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', '', T1);
check('devolver sin motivo: rechazado y sin movimiento', !r.ok && /motivo_requerido/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO'`) === 0, r.error);

r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'Devolución de anticipo: cliente anula', T1);
check('devolver la señal en efectivo con caja abierta: reverso + REEMBOLSO de caja', r.ok && r.filas[0].r.caja_replayed === false
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO'
     and origen_id='reverso-encargo:pago-encargo:ENC1:senal' and tipo='REEMBOLSO' and medio_pago='EFECTIVO'
     and importe=10 and efecto_efectivo=-10 and categoria='DEVOLUCION_ENCARGO' and session_id='${S1}'
     and concepto='Devolución de señal de encargo' and payload->>'motivo'='Devolución de anticipo: cliente anula'`) === 1, r.error);
check('… y el arqueo baja a 60', Number(await esperado()) === 60);

r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'Devolución de anticipo: cliente anula', T1);
check('repetir la devolución no duplica', r.ok && r.filas[0].r.replayed === true && r.filas[0].r.caja_replayed === true
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO'`) === 1, r.error);

r = await revertir('reverso-otro:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'otra vez', T1);
check('devolver dos veces el mismo pago con otro id: rechazado (pago_ya_revertido) y sin movimiento', !r.ok && /pago_ya_revertido/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO'`) === 1, r.error);

r = await revertir('reverso-encargo:pago-encargo:ENC2:senal', 'pago-encargo:ENC2:senal', 'tarjeta', null);
check('devolver una señal cobrada con tarjeta: reverso de siempre, sin terminal ni caja', r.ok && r.filas[0].r.caja_operation_id === null
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='reverso-encargo:pago-encargo:ENC2:senal'`) === 0, r.error);

// Señal en efectivo cobrada antes de este cambio (sin movimiento de caja): al devolverla, el dinero sale del cajón de hoy.
await db.exec(`insert into public.pagos_encargo(id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,estado,medio_pago)
  values ('pago-encargo:ENC3:senal','anticipo-encargo:ENC3:senal','ENC3','E1','L1','SEÑAL',7,'2026-12-01','CONFIRMADO','Efectivo')`);
r = await revertir('reverso-encargo:pago-encargo:ENC3:senal', 'pago-encargo:ENC3:senal', 'antigua', T1);
check('devolver una señal antigua en efectivo: el reembolso sale de la sesión de hoy', r.ok
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='reverso-encargo:pago-encargo:ENC3:senal' and session_id='${S1}' and efecto_efectivo=-7`) === 1, r.error);
check('… y el arqueo baja a 53', Number(await esperado()) === 53);

await db.exec(`insert into public.pagos_encargo(id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,estado,medio_pago)
  values ('pago-ajeno','op-ajeno-000001','ENCX','E2','LX','SEÑAL',3,'2026-12-01','CONFIRMADO','Efectivo')`);
r = await revertir('reverso-ajeno', 'pago-ajeno', 'motivo', T1);
check('devolver un pago en efectivo de otra empresa: el reverso de siempre lo rechaza (contexto) y sin movimiento', !r.ok
  && /contexto_no_autorizado/.test(r.error) && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='reverso-ajeno'`) === 0, r.error);

r = await revertir('reverso-x', 'no-existe', 'motivo', T1);
check('devolver un pago que no existe: error de siempre', !r.ok && /pago_original_no_encontrado/.test(r.error), r.error);

// Repetición de un cobro cuando la sesión ya se cerró: devuelve el resultado anterior, no da error.
await db.exec(`update public.caja_sesiones set estado='CERRADA_FINAL' where id='${S1}'`);
r = await cobrar('pago-encargo:ENC4:resto', 'ENC4', 'RESTO_ENTREGA', 10, 'EFECTIVO', T1);
check('repetir un cobro ya hecho con la caja ya cerrada: repite el resultado', r.ok && r.filas[0].r.caja_replayed === true, r.error);
r = await cobrar('pago-encargo:ENC3:resto', 'ENC3', 'RESTO_ENTREGA', 5, 'Efectivo', T1);
check('un cobro nuevo en efectivo con la caja cerrada: rechazado', !r.ok && /sesion_caja_no_abierta/.test(r.error), r.error);

// ---- Permisos ---------------------------------------------------------------------------------------
const acl = (await db.query(`select p.proname, p.proacl::text acl from pg_proc p where p.proname in
  ('abc_cobrar_pago_encargo_caja','abc_revertir_pago_encargo_caja','d05_sesion_caja_terminal','d05_es_efectivo') order by 1`)).rows;
const aclDe = (n) => acl.find((x) => x.proname === n)?.acl || '';
check('las dos funciones públicas: EXECUTE solo para authenticated', ['abc_cobrar_pago_encargo_caja', 'abc_revertir_pago_encargo_caja'].every((n) =>
  /authenticated=X/.test(aclDe(n)) && !/anon=X|service_role=X|(^|[{,])=X/.test(aclDe(n))), JSON.stringify(acl));
check('las auxiliares privadas: sin EXECUTE para nadie salvo el dueño', ['d05_sesion_caja_terminal', 'd05_es_efectivo'].every((n) =>
  !/authenticated=X|anon=X|service_role=X|(^|[{,])=X/.test(aclDe(n))), JSON.stringify(acl));
r = await como(`select * from private.d05_sesion_caja_terminal('E1','L1','${T1}')`);
check('authenticated no puede llamar a la auxiliar privada', !r.ok && /permission denied/.test(r.error), r.error);

// ---- Migración ------------------------------------------------------------------------------------
let dos;
try { await db.exec(MIG); dos = false; } catch (e) { dos = /D05_PREFLIGHT_FALLO/.test(e.message); }
check('aplicarla dos veces se rechaza en la comprobación previa', dos);
check('la migración no cambia registrar_pago_encargo ni revertir_pago_encargo', !/create (or replace )?function public\.(registrar|revertir)_pago_encargo/i.test(MIG));

console.log(`D05_PAGO_ENCARGO_CAJA=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
