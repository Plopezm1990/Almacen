/**
 * Día de trabajo al abrir la caja (21/12/2026): lo decide el servidor, no el reloj del navegador.
 *
 *   (cd tests/f3/a09 && npm ci)   # una vez, instala PGlite
 *   node tests/rediseno/dia-apertura-caja-servidor-pglite-contract.mjs
 *
 * Qué se comprueba:
 *   - La migración 20261221100000 es la función de producción y QA (md5 c3d3fffb…, leída el 21/12) más la
 *     comprobación del día, y nada más.
 *   - Con el día del servidor la caja se abre y el fondo lleva ese día.
 *   - Con otro día (navegador con la hora o la zona mal) se rechaza y no se guarda nada.
 *   - Reintentar una apertura ya hecha devuelve su resultado aunque el día haya cambiado.
 *   - El navegador (fuente.js y su copia de recuperación) pide el día al servidor antes de abrir.
 * El cálculo del día (private.abc_resolver_operating_day_contexto) se sustituye por una tabla que fija el día:
 * esa función no cambia y ya la usan el resto de operaciones.
 */
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261221100000_abc_apertura_caja_dia_servidor.sql'), 'utf8');

let fallos = 0;
const check = (nombre, ok, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FALLO]'} ${nombre}${extra && !ok ? ' — ' + extra : ''}`);
  if (!ok) fallos++;
};

// ---- 1. La migración es la función de producción más la comprobación ------------------------------
const inicio = MIG.indexOf('CREATE OR REPLACE FUNCTION');
let cuerpo = MIG.slice(inicio).replace(/;\n$/, '\n');
const bloque = /\n  -- Día de trabajo \(21\/12\/2026\)[\s\S]*?using detail=format\('enviado=%s servidor=%s',p_operating_day,v_dia_servidor\);\n  end if;\n/;
check('la migración contiene un único bloque de comprobación del día', (cuerpo.match(new RegExp(bloque.source, 'g')) || []).length === 1);
const original = cuerpo.replace(bloque, '').replace('  v_result jsonb;\n  v_dia_servidor date;\nbegin', '  v_result jsonb;\nbegin');
const md5 = crypto.createHash('md5').update(original).digest('hex');
check('sin el bloque, la función es la de producción y QA (md5 c3d3fffb…)', md5 === 'c3d3fffb18c342d24842ed4c8168fac0', md5);
check('la comprobación va después de la repetición idempotente',
  cuerpo.indexOf("return coalesce(v_cmd->'resultado',v_cmd);") < cuerpo.indexOf('v_dia_servidor:='));

// ---- 2. Entorno -------------------------------------------------------------------------------------
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; create schema private;
  grant usage on schema public, auth, private to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;

  create table private.dia_fijo(local_id text primary key, dia date);
  create function private.abc_resolver_operating_day_contexto(p_e text, p_l text, p_at timestamptz) returns jsonb
    language sql stable as $$ select jsonb_build_object('operating_day', (select dia from private.dia_fijo where local_id=p_l)) $$;
  create function private.abc_tiene_capacidad(p_e text, p_l text, p_c text) returns boolean language sql stable as $$ select true $$;
  create function private.abc_usuario_activo_local(p_e text, p_l text, p_u uuid) returns boolean language sql stable as $$ select true $$;
  create function private.abc_ajuste_cajas_max(p_e text, p_l text) returns integer language sql stable as $$ select 10 $$;
  create function private.abc_request_hash(p jsonb) returns text language sql immutable as $$ select md5(p::text) $$;
  create table private.ops(operation_id text primary key, resultado jsonb);
  create function private.abc_operacion_iniciar(p_op text, p_e text, p_l text, p_tipo text, p_req jsonb, p_t uuid) returns jsonb
    language plpgsql as $$
    declare r jsonb;
    begin
      select resultado into r from private.ops where operation_id=p_op;
      if found then return jsonb_build_object('replayed', true, 'resultado', r); end if;
      insert into private.ops values (p_op, null);
      return jsonb_build_object('replayed', false);
    end $$;
  create function private.abc_operacion_completar(p_op text, p_res jsonb) returns void language sql as
    $$ update private.ops set resultado=p_res where operation_id=p_op $$;

  create table public.cajas_fisicas(id uuid primary key, empresa_id text, local_id text, activo boolean);
  create table public.terminales_tpv(id uuid primary key, empresa_id text, local_id text, activo boolean);
  create table public.caja_sesiones(id uuid primary key, empresa_id text, local_id text, caja_id uuid, estado text,
    version int, abierta_at timestamptz, abierta_por uuid);
  create table public.caja_sesion_terminales(empresa_id text, local_id text, session_id uuid, terminal_id uuid,
    desde timestamptz, hasta timestamptz);
  create table public.caja_sesion_responsables(empresa_id text, local_id text, session_id uuid, user_id uuid,
    desde timestamptz, asignado_por uuid, motivo text, hasta timestamptz);
  create table public.caja_operaciones(operation_id text primary key, tipo text, empresa_id text, local_id text, fecha date,
    importe numeric, efecto_efectivo numeric, medio_pago text, concepto text, origen_tipo text, origen_id text, payload jsonb,
    actor_user_id uuid, abc_command_id text, caja_id uuid, session_id uuid, terminal_id uuid, currency_code text,
    operating_day date, occurred_at timestamptz, categoria text);
  create table public.abc_eventos(empresa_id text, local_id text, operation_id text, aggregate_type text, aggregate_id text,
    event_type text, payload jsonb, actor_user_id uuid, terminal_id uuid, occurred_at timestamptz, operating_day date);

  insert into private.dia_fijo values ('L1', date '2026-12-21');
  insert into public.cajas_fisicas values ('00000000-0000-0000-0000-0000000000c1','E1','L1',true),
                                          ('00000000-0000-0000-0000-0000000000c2','E1','L1',true);
  insert into public.terminales_tpv values ('00000000-0000-0000-0000-0000000000a1','E1','L1',true),
                                           ('00000000-0000-0000-0000-0000000000a2','E1','L1',true);
`);
await db.exec(MIG);
await db.exec(`set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000f1"}'`);

const abrir = (op, sesion, caja, terminal, dia) => db.query(
  `select public.abc_abrir_sesion_caja($1,'E1','L1',$2::uuid,$3::uuid,'00000000-0000-0000-0000-0000000000f1'::uuid,$4::uuid,'EUR',50,$5::date) r`,
  [op, sesion, caja, terminal, dia]);
const error = async (fn) => { try { await fn(); return null; } catch (e) { return String(e.message); } };

// ---- 3. Comportamiento ------------------------------------------------------------------------------
const S1 = '00000000-0000-0000-0000-0000000000b1';
const S2 = '00000000-0000-0000-0000-0000000000b2';
const C1 = '00000000-0000-0000-0000-0000000000c1';
const C2 = '00000000-0000-0000-0000-0000000000c2';
const T1 = '00000000-0000-0000-0000-0000000000a1';
const T2 = '00000000-0000-0000-0000-0000000000a2';

const e1 = await error(() => abrir('op-mal', S2, C2, T2, '2026-12-20'));
check('con el día del navegador distinto al del servidor se rechaza', /operating_day_cliente_no_autoritativo/.test(e1 || ''), e1);
const nada = await db.query(`select (select count(*) from public.caja_sesiones)::int s, (select count(*) from public.caja_operaciones)::int o,
  (select count(*) from public.abc_eventos)::int e`);
check('el rechazo no guarda sesión, fondo ni evento', nada.rows[0].s === 0 && nada.rows[0].o === 0 && nada.rows[0].e === 0, JSON.stringify(nada.rows[0]));
const e0 = await error(() => abrir('op-nulo', S2, C2, T2, null));
check('sin día sigue pidiendo los parámetros', /apertura_caja_parametros_requeridos/.test(e0 || ''), e0);

const r1 = await abrir('op-bien', S1, C1, T1, '2026-12-21');
check('con el día del servidor se abre', r1.rows[0].r.ok === true && r1.rows[0].r.estado === 'ABIERTA', JSON.stringify(r1.rows[0].r));
const fondo = await db.query(`select operating_day::text d, fecha::text f from public.caja_operaciones where session_id=$1`, [S1]);
check('el fondo lleva el día del servidor', fondo.rows[0]?.d === '2026-12-21' && fondo.rows[0]?.f === '2026-12-21', JSON.stringify(fondo.rows));
const ev = await db.query(`select operating_day::text d from public.abc_eventos where aggregate_id=$1`, [S1]);
check('el evento de apertura lleva el día del servidor', ev.rows[0]?.d === '2026-12-21');

await db.exec(`update private.dia_fijo set dia = date '2026-12-22'`);
const r2 = await abrir('op-bien', S1, C1, T1, '2026-12-21');
check('reintentar la misma apertura tras cambiar el día devuelve su resultado', r2.rows[0].r.ok === true && r2.rows[0].r.session_id === S1, JSON.stringify(r2.rows[0].r));
const e2 = await error(() => abrir('op-ayer', S2, C2, T2, '2026-12-21'));
check('una apertura nueva con el día anterior se rechaza', /operating_day_cliente_no_autoritativo/.test(e2 || ''), e2);
const r3 = await abrir('op-hoy', S2, C2, T2, '2026-12-22');
check('una apertura nueva con el día nuevo del servidor se abre', r3.rows[0].r.ok === true);

// ---- 4. El navegador pide el día al servidor -------------------------------------------------------
for (const f of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
  const src = await readFile(path.join(raiz, f), 'utf8');
  const i = src.indexOf('supabase.rpc("abc_abrir_sesion_caja"');
  check(`${f}: hay una única llamada de apertura`, i > 0 && src.indexOf('supabase.rpc("abc_abrir_sesion_caja"', i + 1) === -1);
  const antes = src.slice(Math.max(0, i - 1500), i);
  const llamada = src.slice(i, i + 700);
  check(`${f}: antes de abrir pide el día con abc_obtener_dia_operativo_local`, antes.includes('supabase.rpc("abc_obtener_dia_operativo_local"'));
  check(`${f}: manda ese día y no el reloj del equipo`, /p_operating_day: operatingDay\n/.test(llamada) && !/todayISO\(\)|hoy\(\)/.test(llamada));
  check(`${f}: si el servidor no da día, no abre`, antes.includes('throw new Error("operating_day_servidor_ausente")'));
  check(`${f}: el rechazo del servidor tiene mensaje en castellano`,
    src.includes('if (msg.includes("operating_day_cliente_no_autoritativo")) return "El día operativo lo determina el servidor; recarga el TPV antes de continuar.";'));
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nPASS');
process.exit(fallos ? 1 : 0);
