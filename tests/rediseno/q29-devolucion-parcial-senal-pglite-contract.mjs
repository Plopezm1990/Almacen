/**
 * Q29 · D-05, segunda parte: devolver solo una parte de la señal de un encargo.
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/q29-devolucion-parcial-senal-pglite-contract.mjs
 *
 * Qué se usa: el mismo entorno que tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs (funciones de producción
 * copiadas y comprobadas por md5), la migración D-05 ya aplicada en producción y encima la migración Q29.
 * La función nueva es public.abc_devolver_parte_pago_encargo_caja(p_id, p_operation_id, p_pago_id, p_importe, p_motivo,
 * p_terminal_id). p_importe nulo = «lo que queda por devolver».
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
const RUTA_Q29 = path.join(raiz, 'supabase/migrations/20270101150000_q29_devolucion_parcial_senal.sql');
let MIG29 = '';
try { MIG29 = await readFile(RUTA_Q29, 'utf8'); } catch { MIG29 = ''; }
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
let q29Aplicada = false;
try { if (MIG29) { await db.exec(MIG29); q29Aplicada = true; } } catch (e) { console.log('error al aplicar Q29: ' + e.message); }
check('existe la migración Q29 y se aplica sobre D-05', q29Aplicada);
if (!q29Aplicada) { console.log('Q29_DEVOLUCION_PARCIAL=FAIL (sin migración)'); process.exit(1); }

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


const devolverParte = (id, pago, importe, motivo, terminal, opId = id) => como(
  `select public.abc_devolver_parte_pago_encargo_caja($1,$2,$3,$4,$5,$6) r`, [id, opId, pago, importe, motivo, terminal]);
const pendienteDe = async (enc) => Number((await db.query(`select round(coalesce(sum(case when estado='CONFIRMADO' then importe else -importe end),0),2) n
  from public.pagos_encargo where encargo_id='${enc}'`)).rows[0].n);

// ---- Devolver una parte en efectivo --------------------------------------------------------------------
let r = await cobrar('pago-encargo:ENC1:senal', 'ENC1', 'SEÑAL', 10, 'Efectivo', T1);
check('señal de 10 € en efectivo: cobrada y el arqueo pasa a 60', r.ok && Number(await esperado()) === 60, r.error);

r = await devolverParte('parcial-1', 'pago-encargo:ENC1:senal', 4, 'El cliente quita una tarta', T1);
const d1 = r.ok ? r.filas[0].r : {};
check('devolver 4 € de los 10: se registra', r.ok && d1.ok === true && d1.replayed === false, r.error);
check('… y dice lo devuelto (4) y lo que queda (6)', Number(d1.devuelto) === 4 && Number(d1.restante) === 6, JSON.stringify(d1));
check('… el reverso guarda 4 €, apunta al pago y marca que es parcial', await cuenta(`select count(*) n from public.pagos_encargo
  where id='parcial-1' and estado='REVERSO' and revierte_pago_id='pago-encargo:ENC1:senal' and importe=4
  and datos->>'motivo'='El cliente quita una tarta' and (datos->>'parcial')::boolean`) === 1);
check('… y sale de la caja: REEMBOLSO de 4 € en efectivo, DEVOLUCION_ENCARGO, en la sesión del terminal', await cuenta(`select count(*) n
  from public.caja_operaciones where origen_tipo='PAGO_ENCARGO_REVERSO' and origen_id='parcial-1' and tipo='REEMBOLSO'
  and medio_pago='EFECTIVO' and importe=4 and efecto_efectivo=-4 and categoria='DEVOLUCION_ENCARGO' and session_id='${S1}'
  and terminal_id='${T1}' and concepto='Devolución parcial de señal de encargo'`) === 1);
check('… el arqueo esperado baja a 56', Number(await esperado()) === 56);
check('… y el saldo cobrado del encargo queda en 6', await pendienteDe('ENC1') === 6);

r = await devolverParte('parcial-1', 'pago-encargo:ENC1:senal', 4, 'El cliente quita una tarta', T1);
check('repetir la misma petición: repite el resultado, sin duplicar', r.ok && r.filas[0].r.replayed === true
  && await cuenta(`select count(*) n from public.pagos_encargo where revierte_pago_id='pago-encargo:ENC1:senal'`) === 1
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='parcial-1'`) === 1, r.error);
check('… y el arqueo sigue en 56', Number(await esperado()) === 56);

r = await devolverParte('parcial-1', 'pago-encargo:ENC1:senal', 5, 'El cliente quita una tarta', T1);
check('el mismo identificador con otro importe: conflicto', !r.ok && /operation_id_conflict/.test(r.error), r.error);

r = await devolverParte('parcial-2', 'pago-encargo:ENC1:senal', 7, 'Demasiado', T1);
check('devolver más de lo que queda (7 > 6): rechazado y sin movimiento', !r.ok && /devolucion_supera_cobrado/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='parcial-2'`) === 0
  && await cuenta(`select count(*) n from public.pagos_encargo where id='parcial-2'`) === 0, r.error);

r = await devolverParte('parcial-3', 'pago-encargo:ENC1:senal', 0, 'Cero', T1);
check('importe 0: rechazado', !r.ok && /importe_invalido/.test(r.error), r.error);
r = await devolverParte('parcial-3', 'pago-encargo:ENC1:senal', -2, 'Negativo', T1);
check('importe negativo: rechazado', !r.ok && /importe_invalido/.test(r.error), r.error);
r = await devolverParte('parcial-3', 'pago-encargo:ENC1:senal', 1, '   ', T1);
check('sin motivo: rechazado', !r.ok && /motivo_requerido/.test(r.error), r.error);

r = await devolverParte('parcial-4', 'pago-encargo:ENC1:senal', 1, 'Sin caja', T2);
check('efectivo sin caja abierta en el terminal: rechazado y no queda nada', !r.ok && /sesion_caja_no_abierta/.test(r.error)
  && await cuenta(`select count(*) n from public.pagos_encargo where id='parcial-4'`) === 0, r.error);
r = await devolverParte('parcial-4', 'pago-encargo:ENC1:senal', 1, 'Sin terminal', null);
check('efectivo sin terminal: rechazado', !r.ok && /sesion_caja_no_abierta/.test(r.error), r.error);

r = await revertir('reverso-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', 'todo', T1);
check('tras una devolución parcial, el reverso completo de siempre se rechaza (pago_ya_revertido)', !r.ok && /pago_ya_revertido/.test(r.error), r.error);

r = await devolverParte('resto-encargo:pago-encargo:ENC1:senal', 'pago-encargo:ENC1:senal', null, 'Se cancela', T1);
const d2 = r.ok ? r.filas[0].r : {};
check('importe vacío = devolver lo que queda: devuelve 6 y no queda nada', r.ok && Number(d2.devuelto) === 10 && Number(d2.restante) === 0
  && Number(d2.pago?.importe) === 6, r.error || JSON.stringify(d2));
check('… el arqueo vuelve a 50 y el encargo queda sin cobros', Number(await esperado()) === 50 && await pendienteDe('ENC1') === 0);

r = await devolverParte('parcial-5', 'pago-encargo:ENC1:senal', 1, 'Otra vez', T1);
check('ya devuelto entero: otra devolución se rechaza (pago_ya_revertido)', !r.ok && /pago_ya_revertido/.test(r.error), r.error);
r = await devolverParte('parcial-5', 'pago-encargo:ENC1:senal', null, 'Otra vez', T1);
check('… también con importe vacío', !r.ok && /pago_ya_revertido/.test(r.error), r.error);

// ---- Con tarjeta y con el reverso completo de antes ----------------------------------------------------
r = await cobrar('pago-encargo:ENC3:senal', 'ENC3', 'SEÑAL', 20, 'Tarjeta', null);
check('señal de 20 € con tarjeta de un encargo de 40', r.ok, r.error);
r = await devolverParte('parcial-t1', 'pago-encargo:ENC3:senal', 5, 'Ajuste', null);
check('devolver 5 € con tarjeta: se registra sin caja ni terminal', r.ok && r.filas[0].r.caja_operation_id === null
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='parcial-t1'`) === 0, r.error);
check('… y el arqueo no cambia (50)', Number(await esperado()) === 50);
r = await cobrar('pago-encargo:ENC3:resto2', 'ENC3', 'RESTO_ENTREGA', 26, 'Tarjeta', null);
check('el pendiente del encargo cuenta la devolución: 26 € supera lo que falta (25)', !r.ok && /pago_supera_saldo/.test(r.error), r.error);
r = await cobrar('pago-encargo:ENC3:resto', 'ENC3', 'RESTO_ENTREGA', 25, 'Tarjeta', null);
check('… y 25 € sí se pueden cobrar', r.ok, r.error);

r = await cobrar('pago-encargo:ENC2:senal', 'ENC2', 'SEÑAL', 8, 'Efectivo', T1);
r = await revertir('reverso-encargo:pago-encargo:ENC2:senal', 'pago-encargo:ENC2:senal', 'todo', T1);
check('reverso completo de siempre sobre otra señal: sigue funcionando', r.ok, r.error);
r = await devolverParte('parcial-e2', 'pago-encargo:ENC2:senal', 1, 'Después', T1);
check('… y después no se puede devolver una parte más', !r.ok && /pago_ya_revertido/.test(r.error), r.error);
r = await devolverParte('parcial-r', 'reverso-encargo:pago-encargo:ENC2:senal', 1, 'Sobre un reverso', T1);
check('no se puede devolver sobre un reverso (solo sobre cobros confirmados)', !r.ok && /pago_original_no_encontrado/.test(r.error), r.error);
r = await devolverParte('parcial-x', 'no-existe', 1, 'x', T1);
check('pago que no existe: rechazado', !r.ok && /pago_original_no_encontrado/.test(r.error), r.error);

await db.exec(`insert into public.pagos_encargo(id,operation_id,encargo_id,empresa_id,local_id,concepto,importe,fecha,estado,medio_pago)
  values ('pago-ajeno','op-ajeno-000001','ENCX','E2','LX','SEÑAL',3,'2026-12-01','CONFIRMADO','Efectivo')`);
r = await devolverParte('parcial-ajeno', 'pago-ajeno', 1, 'x', T1);
check('pago de otra empresa: rechazado y sin movimiento', !r.ok && /contexto_no_autorizado/.test(r.error)
  && await cuenta(`select count(*) n from public.caja_operaciones where origen_id='parcial-ajeno'`) === 0, r.error);

// ---- Permisos ---------------------------------------------------------------------------------------------
r = await cobrar('pago-encargo:ENC4:senal', 'ENC4', 'SEÑAL', 6, 'Efectivo', T1);
await db.exec(`insert into private.niega values ('FINANZAS')`);
r = await devolverParte('parcial-p', 'pago-encargo:ENC4:senal', 1, 'Sin permiso', T1);
check('sin permiso de finanzas (solo Propietario y Encargado): rechazado', !r.ok && /reverso_pago_encargo_no_autorizado/.test(r.error), r.error);
await db.exec(`delete from private.niega`);
r = await como(`select public.abc_devolver_parte_pago_encargo_caja('parcial-u','parcial-u','pago-encargo:ENC4:senal',1,'x','${T1}') r`, [], null);
check('sin usuario: rechazado', !r.ok && /no_autorizado/.test(r.error), r.error);
const acl = (await db.query(`select p.proacl::text acl from pg_proc p where p.proname='abc_devolver_parte_pago_encargo_caja'`)).rows[0]?.acl || '';
check('EXECUTE solo para authenticated', /authenticated=X/.test(acl) && !/anon=X|service_role=X|(^|[{,])=X/.test(acl), acl);
const def = (await db.query(`select prosecdef, proconfig::text cfg from pg_proc where proname='abc_devolver_parte_pago_encargo_caja'`)).rows[0] || {};
check('SECURITY DEFINER con search_path vacío', def.prosecdef === true && /search_path=(\\?"){2}/.test(def.cfg || ''), JSON.stringify(def));

// ---- Migración ----------------------------------------------------------------------------------------------
let dos;
try { await db.exec(MIG29); dos = false; } catch (e) { dos = /Q29_PREFLIGHT_FALLO/.test(e.message); }
check('aplicarla dos veces se rechaza en la comprobación previa', dos);
check('no cambia las funciones ya publicadas (registrar, revertir ni las de D-05)',
  !/create (or replace )?function public\.(registrar_pago_encargo|revertir_pago_encargo|abc_cobrar_pago_encargo_caja|abc_revertir_pago_encargo_caja)\b/i.test(MIG29));
const DESHACER = path.join(raiz, 'supabase/production-migrations/devolucion-parcial-senal/RQ29_deshacer_q29_devolucion_parcial_senal.sql');
let deshecha = false;
try { await db.exec(await readFile(DESHACER, 'utf8')); deshecha = (await db.query(`select to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)') p`)).rows[0].p === null; } catch (e) { console.log(e.message); }
check('el deshacer la quita', deshecha);
const BASE_PAQ = path.join(raiz, 'supabase/production-migrations/devolucion-parcial-senal');
const todasTrue = async (archivo) => {
  const fila = (await db.query(await readFile(path.join(BASE_PAQ, archivo), 'utf8'))).rows[0] || {};
  const malas = Object.entries(fila).filter(([, v]) => v !== true).map(([k]) => k);
  return { ok: Object.keys(fila).length > 0 && malas.length === 0, malas };
};
let pre = await todasTrue('PREFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql');
check('comprobación previa: todo true antes de aplicar', pre.ok, pre.malas.join(','));
let reaplicada = false;
try { await db.exec(MIG29); reaplicada = true; } catch (e) { console.log(e.message); }
check('… y se puede volver a aplicar', reaplicada);
const post = await todasTrue('POSTFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql');
check('comprobación posterior: todo true después de aplicar', post.ok, post.malas.join(','));
pre = await todasTrue('PREFLIGHT_Q29_devolucion_parcial_senal_solo_lectura.sql');
check('… y la previa avisa si ya está aplicada (q29_no_aplicada = false)', !pre.ok && pre.malas.join() === 'q29_no_aplicada', pre.malas.join(','));

console.log(`Q29_DEVOLUCION_PARCIAL=${fallos ? 'FAIL' : 'PASS'}${fallos ? ` (${fallos})` : ''}`);
process.exit(fallos ? 1 : 0);
