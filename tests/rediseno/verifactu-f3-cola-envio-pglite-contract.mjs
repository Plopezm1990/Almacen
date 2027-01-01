/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261219120000_abc_verifactu_f3_cola_envio_qa.sql
 *
 *   node tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
 *
 * D6, fase 3: cola de envío al entorno de pruebas de la AEAT. Qué se fija:
 *   1. Solo los registros ENCADENADO entran en la cola, como PENDIENTE y en orden de secuencia.
 *   2. Reclamar: un lote por obligado, en orden, como máximo el límite pedido; un solo envío en curso.
 *   3. Control de flujo: se respeta TiempoEsperaEnvio (60 s si la AEAT no lo da), salvo con 1000 pendientes.
 *   4. Resultado por línea: aceptado, aceptado con errores, rechazado, duplicado y líneas que faltan.
 *   5. Fallo del envío completo: RETRYABLE vuelve a PENDIENTE; UNKNOWN queda DESCONOCIDO y se reintenta;
 *      REJECTED vuelve a PENDIENTE y detiene al obligado hasta reanudarlo.
 *   6. Envío abandonado (5 minutos sin respuesta): sus registros quedan DESCONOCIDO y se reintentan.
 *   7. Seguridad (solo service_role) e idempotencia.
 *   (11. Fase 4: envío automático con pg_net, pg_cron y Vault simulados.)
 *   (12. Fase 5: subsanación y anulación con las marcas del anexo 6 de «Validaciones y errores».)
 *   (13. Fase 5b: incidencias (Orden HAC/1177/2024, art. 16.4) y exportación del XML oficial.)
 *   (14. Fase 6a: datos del QR del ticket a partir del alta VERI*FACTU de la venta.)
 *   8. Integración con el trabajador real (fiscal/verifactu/trabajador.mjs) y una AEAT simulada:
 *      las huellas de la base de datos coinciden con las del XML y el resultado queda anotado.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const MIG2 = await readFile(path.join(raiz, 'supabase/migrations/20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql'), 'utf8');
const { procesarCiclo, prepararExportacion } = await import(new URL('fiscal/verifactu/trabajador.mjs', 'file://' + raiz + '/'));
const { validarConXsd } = await import(new URL('fiscal/verifactu/esquemas.mjs', 'file://' + raiz + '/'));
const CORRECTO = await readFile(path.join(raiz, 'tests/fiscal/fixtures/verifactu/correcto.xml'), 'utf8');
const MIG3 = await readFile(path.join(raiz, 'supabase/migrations/20261219120000_abc_verifactu_f3_cola_envio_qa.sql'), 'utf8');
const MIG3B = await readFile(path.join(raiz, 'supabase/migrations/20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql'), 'utf8');
const MIG3C = await readFile(path.join(raiz, 'supabase/migrations/20261219140000_abc_verifactu_f3c_panel_qa.sql'), 'utf8');
const MIG4 = await readFile(path.join(raiz, 'supabase/migrations/20261219150000_abc_verifactu_f4_envio_automatico_qa.sql'), 'utf8');
const MIG5 = await readFile(path.join(raiz, 'supabase/migrations/20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql'), 'utf8');
const MIG5B = await readFile(path.join(raiz, 'supabase/migrations/20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql'), 'utf8');
const MIG6A = await readFile(path.join(raiz, 'supabase/migrations/20261219180000_abc_verifactu_f6a_qr_ticket_qa.sql'), 'utf8');
const MIG6B = await readFile(path.join(raiz, 'supabase/migrations/20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql'), 'utf8');
const MIG6C = await readFile(path.join(raiz, 'supabase/migrations/20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql'), 'utf8');
const MIG6D = await readFile(path.join(raiz, 'supabase/migrations/20261219210000_abc_verifactu_f6d_produccion_barreras.sql'), 'utf8');
const MIG6D2 = await readFile(path.join(raiz, 'supabase/migrations/20261219220000_abc_verifactu_f6d2_produccion_panel.sql'), 'utf8');
const MIG6D3 = await readFile(path.join(raiz, 'supabase/migrations/20261219230000_abc_verifactu_f6d3_qr_auto_produccion.sql'), 'utf8');
const MIG6D5 = await readFile(path.join(raiz, 'supabase/migrations/20261219236000_abc_verifactu_f6d5_exportar_produccion.sql'), 'utf8');
const MIG6D4 = await readFile(path.join(raiz, 'supabase/migrations/20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql'), 'utf8');
const MIG6D6 = await readFile(path.join(raiz, 'supabase/migrations/20261220100000_abc_verifactu_f6d6_consola_plataforma.sql'), 'utf8');
const MIG6D7 = await readFile(path.join(raiz, 'supabase/migrations/20261220110000_abc_verifactu_f6d7_entidad_real.sql'), 'utf8');
const MIG6D8 = await readFile(path.join(raiz, 'supabase/migrations/20261220120000_abc_verifactu_f6d8_ticket_emisor.sql'), 'utf8');

let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
async function intenta(db, sql, params) {
  try { return { ok: true, filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
async function exec(db, sql) {
  try { await db.exec(sql); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && (e.message || e)) }; }
}
const uno = async (db, sql, params) => (await db.query(sql, params)).rows[0];

const E = 'EMP-VF3', L = 'LOC-VF3';
const ENT = 'e0000000-0000-4000-8000-000000000001';
const ENT_SIN_NIF = 'e0000000-0000-4000-8000-000000000002';

const ANDAMIO = `
  create schema if not exists private;
  create schema if not exists auth;
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
  end $$;
  -- Como en Supabase: permisos por defecto amplios en public. La migración debe retirarlos.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;

  create table public.entidades_fiscales (
    id uuid primary key, empresa_id text not null, nombre_legal text not null, identificador_fiscal text,
    country_code text, simulada boolean, activa boolean, version bigint, datos_legales jsonb,
    created_at timestamptz default now(), updated_at timestamptz default now());
  create table public.abc_c05_documentos_emitidos (
    id uuid primary key, empresa_id text, local_id text, serie_id uuid, tipo_documento text, codigo_serie text,
    numero bigint, estado text, operation_id text, documento_origen_id text, resultado jsonb,
    emitido_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now(),
    session_id uuid, entidad_fiscal_id uuid);
  create table public.ventas_fiscales (
    id uuid primary key, empresa_id text, local_id text, cuenta_id uuid, entidad_fiscal_id uuid, currency_code text,
    estado text, version bigint, subtotal numeric, descuento_total numeric, impuestos_total numeric, total numeric,
    snapshot_calculo jsonb, locked_at timestamptz, created_by uuid, created_at timestamptz default now(),
    created_operating_day date);
  create table public.venta_fiscal_lineas (
    id uuid primary key default gen_random_uuid(), empresa_id text, local_id text, venta_fiscal_id uuid,
    source_line_id uuid, entidad_fiscal_id uuid, currency_code text, cantidad numeric, precio_unitario numeric,
    descuento numeric, base numeric, impuesto numeric, total numeric, snapshot jsonb, created_at timestamptz default now());
  create table public.abc_c07d_registros_fiscales (
    id uuid primary key default gen_random_uuid(), empresa_id text not null, entidad_fiscal_id uuid not null,
    local_id text not null, documento_id uuid not null, secuencia bigint not null, evento text not null default 'EMISION',
    estado text not null default 'CONFIRMADO', snapshot jsonb not null default '{}'::jsonb, hash_anterior_sha256 text,
    hash_sha256 text not null default repeat('0', 64), operation_id text not null, actor_user_id uuid,
    created_at timestamptz not null default now());

  insert into public.entidades_fiscales(id, empresa_id, nombre_legal, identificador_fiscal, country_code, simulada, activa)
  values ('${ENT}', '${E}', 'Bar "Peña" & Cía SL', '89890001K', 'ES', true, true),
         ('${ENT_SIN_NIF}', '${E}', 'Sin NIF SL', null, 'ES', true, true);
`;

let contador = 0;
/** Inserta venta, líneas, documento C05 emitido y registro C07-D (lo que hace la emisión real). */
async function emitir(db, { entidad = ENT, lineas, total, moneda = 'EUR', emitido, generado, serie = 'TPV-A' }) {
  contador++;
  const venta = `b0000000-0000-4000-8000-${String(contador).padStart(12, '0')}`;
  const doc = `d0000000-0000-4000-8000-${String(contador).padStart(12, '0')}`;
  const impuestos = lineas.reduce((s, l) => s + l[2], 0);
  await db.query(
    `insert into public.ventas_fiscales(id, empresa_id, local_id, entidad_fiscal_id, currency_code, estado, impuestos_total, total)
     values ($1, $2, $3, $4, $5, 'CERRADA', $6, $7)`,
    [venta, E, L, entidad, moneda, impuestos, total],
  );
  for (const [pct, base, imp] of lineas) {
    await db.query(
      `insert into public.venta_fiscal_lineas(empresa_id, local_id, venta_fiscal_id, entidad_fiscal_id, currency_code, base, impuesto, total, snapshot)
       values ($1, $2, $3, $4, $5, $6, $7, $6::numeric + $7::numeric, $8::jsonb)`,
      [E, L, venta, entidad, moneda, base, imp, JSON.stringify(pct === null ? { base } : { impuesto_pct: pct, base })],
    );
  }
  await db.query(
    `insert into public.abc_c05_documentos_emitidos(id, empresa_id, local_id, tipo_documento, codigo_serie, numero, estado, documento_origen_id, emitido_at, entidad_fiscal_id)
     values ($1, $2, $3, 'FACTURA', $4, $5, 'EMITIDO', $6, $7, $8)`,
    [doc, E, L, serie, contador, venta, emitido, entidad],
  );
  const r = await uno(
    db,
    `insert into public.abc_c07d_registros_fiscales(empresa_id, entidad_fiscal_id, local_id, documento_id, secuencia, operation_id, created_at)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [E, entidad, L, doc, contador, 'op-' + contador, generado],
  );
  return r.id;
}
const fila = (db, registroId) => uno(db, `select * from public.abc_verifactu_registros where registro_id = $1`, [registroId]);

const db = new PGlite();
check('andamio', (await exec(db, ANDAMIO)).ok);
// Permisos de la base real, reducidos a lo que usa la fase 3: el usuario 'u-permiso' tiene ABC_EMISOR_CAMBIAR en LOC-VF3.
check('andamio de permisos', (await exec(db, `
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function private.abc_tiene_capacidad(p_empresa_id text, p_local_id text, p_capacidad text) returns boolean
    language sql stable as $$ select auth.uid() = '11111111-1111-4111-8111-111111111111'::uuid
      and p_empresa_id = '${E}' and p_local_id = '${L}' and p_capacidad = 'ABC_EMISOR_CAMBIAR' $$;
  create function private.abc_c05_entidad_para_local(p_empresa_id text, p_local_id text) returns uuid
    language sql stable as $$ select case when p_local_id = '${L}' then '${ENT}'::uuid end $$;
  grant usage on schema private to authenticated;`)).ok);
check('migración de la fase 2', (await exec(db, MIG2)).ok);
// Un registro encadenado antes de la fase 3: la migración debe meterlo en la cola.
let t = Date.parse('2026-12-18T09:00:00Z');
const hora = () => new Date((t += 1000)).toISOString();
const venta = (n = 1) => ({ lineas: [[10, n, n / 10]], total: n * 1.1, emitido: hora(), generado: hora() });
await emitir(db, venta());
const m = await exec(db, MIG3);
check('la migración de la fase 3 se aplica', m.ok, m.error);

const estado = async () => (await db.query(
  `select s.secuencia::int, s.estado, s.intentos, s.codigo_error, s.csv from public.abc_verifactu_envio_estado s
    where s.empresa_id = $1 and s.entidad_fiscal_id = $2 order by s.secuencia`, [E, ENT])).rows;
const reclamar = async (limite = 1000) => (await uno(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, $3) r`, [E, ENT, limite])).r;
const registrar = async (envio, resultado) => (await uno(db, `select public.abc_verifactu_qa_registrar_resultado($1, $2::jsonb) r`, [envio, JSON.stringify(resultado)])).r;
const sinEspera = () => exec(db, `update public.abc_verifactu_flujo set no_antes_de = now() - interval '1 second'`);
const flujo = () => uno(db, `select * from public.abc_verifactu_flujo where empresa_id = $1 and entidad_fiscal_id = $2`, [E, ENT]);

// 1. Entrada en la cola
check('registro anterior a la fase 3 encolado por la migración', JSON.stringify((await estado()).map((x) => [x.secuencia, x.estado])) === '[[1,"PENDIENTE"]]');
await emitir(db, venta(2));
await emitir(db, { ...venta(), entidad: ENT_SIN_NIF });
await emitir(db, venta(3));
const e1 = await estado();
check('los ENCADENADO entran como PENDIENTE; los BLOQUEADO no', e1.length === 3 && e1.every((x) => x.estado === 'PENDIENTE') && e1.map((x) => x.secuencia).join() === '1,2,3', JSON.stringify(e1));
check('BLOQUEADO fuera de la cola', (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado where entidad_fiscal_id = $1`, [ENT_SIN_NIF])).n === 0);

// 2. Reclamar
const l1 = await reclamar(2);
check('reclama un lote con el límite pedido y en orden', l1.ok === true && l1.entorno === 'PRUEBAS' && l1.registros.length === 2
  && l1.registros.map((r) => Number(r.secuencia)).join() === '1,2', JSON.stringify(l1).slice(0, 200));
check('el lote trae todo lo necesario para el XML', ['id_emisor', 'nombre_razon_emisor', 'num_serie_factura', 'fecha_expedicion', 'tipo_factura',
  'cuota_total', 'importe_total', 'desglose', 'fecha_hora_huso_gen', 'huella'].every((k) => l1.registros[0][k] != null)
  && l1.registros[1].huella_anterior === l1.registros[0].huella && l1.registros[1].anterior?.numSerieFactura === l1.registros[0].num_serie_factura);
const e2 = await estado();
check('los reclamados pasan a EN_ENVIO con un intento', e2.filter((x) => x.estado === 'EN_ENVIO' && x.intentos === 1).length === 2 && e2[2].estado === 'PENDIENTE');
const l1b = await reclamar();
check('un solo envío en curso por obligado', l1b.ok === false && l1b.motivo === 'ENVIO_EN_CURSO' && l1b.envio_id === l1.envio_id, JSON.stringify(l1b));

// 4. Resultado por línea
const nums = l1.registros.map((r) => r.num_serie_factura);
const res1 = await registrar(l1.envio_id, { nivel: 'LINEAS', outcome: 'ACCEPTED_WITH_ERRORS', estadoEnvio: 'ParcialmenteCorrecto', csv: 'A-CSV-1',
  tiempoEsperaSegundos: 120, httpStatus: 200,
  lineas: [{ numSerieFactura: nums[0], outcome: 'ACCEPTED' }, { numSerieFactura: nums[1], outcome: 'ACCEPTED_WITH_ERRORS', codigoError: '2000', descripcionError: 'Aviso' }] });
check('registrar resultado', res1.ok === true && res1.replayed === false, JSON.stringify(res1));
const e3 = await estado();
check('líneas: ACEPTADO y ACEPTADO_CON_ERRORES con CSV y código', e3[0].estado === 'ACEPTADO' && e3[0].csv === 'A-CSV-1'
  && e3[1].estado === 'ACEPTADO_CON_ERRORES' && e3[1].codigo_error === '2000', JSON.stringify(e3));
const env1 = await uno(db, `select * from public.abc_verifactu_envios where id = $1`, [l1.envio_id]);
check('el envío queda RESPONDIDO con sus datos', env1.estado === 'RESPONDIDO' && env1.outcome === 'ACCEPTED_WITH_ERRORS' && env1.csv === 'A-CSV-1'
  && env1.tiempo_espera_segundos === 120 && env1.http_status === 200 && env1.respondido_at !== null);
check('repetir el resultado no cambia nada', (await registrar(l1.envio_id, { nivel: 'ENVIO', outcome: 'UNKNOWN' })).replayed === true
  && JSON.stringify(await estado()) === JSON.stringify(e3));

// 3. Control de flujo
const f1 = await flujo();
check('espera de la AEAT anotada (120 s) y sin envío en curso', f1.envio_en_curso === null && (new Date(f1.no_antes_de) - Date.now()) > 100000, String(f1.no_antes_de));
const esp = await reclamar();
check('antes del tiempo de espera no se envía', esp.ok === false && esp.motivo === 'ESPERA' && esp.pendientes === 1, JSON.stringify(esp));
await sinEspera();

const l2 = await reclamar();
const nums2 = l2.registros.map((r) => r.num_serie_factura);
await registrar(l2.envio_id, { nivel: 'LINEAS', outcome: 'REJECTED', estadoEnvio: 'Incorrecto', lineas: [
  { numSerieFactura: nums2[0], outcome: 'REJECTED', codigoError: '1100', descripcionError: 'Valor no válido' }] });
const e4 = await estado();
check('línea rechazada: RECHAZADO con código, sin CSV y sin detener al obligado', e4[2].estado === 'RECHAZADO' && e4[2].codigo_error === '1100' && e4[2].csv === null
  && (await flujo()).detenido_motivo === null, JSON.stringify(e4[2]));
const f2 = await flujo();
check('sin TiempoEsperaEnvio se esperan 60 s', Math.abs((new Date(f2.no_antes_de) - Date.now()) - 60000) < 5000, String(f2.no_antes_de));

// Duplicado aceptado y línea que falta en la respuesta
await emitir(db, venta(4)); await emitir(db, venta(5));
await sinEspera();
const l3 = await reclamar();
check('el rechazado no se reenvía solo (lo subsana la fase 5)', l3.registros.map((r) => Number(r.secuencia)).join() === '4,5', JSON.stringify(l3.registros?.map((r) => r.secuencia)));
await registrar(l3.envio_id, { nivel: 'LINEAS', outcome: 'ACCEPTED', estadoEnvio: 'Correcto', tiempoEsperaSegundos: 0,
  lineas: [{ numSerieFactura: l3.registros[0].num_serie_factura, outcome: 'ACCEPTED' }] });
const e5 = await estado();
check('línea ausente en la respuesta: DESCONOCIDO', e5[3].estado === 'ACEPTADO' && e5[4].estado === 'DESCONOCIDO', JSON.stringify(e5.slice(3)));

// 5. Fallo del envío completo
const l4 = await reclamar();
check('DESCONOCIDO se reintenta (tiempo de espera 0)', l4.ok === true && l4.registros.map((r) => Number(r.secuencia)).join() === '5', JSON.stringify(l4).slice(0, 120));
await registrar(l4.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE', httpStatus: 503, error: 'HTTP 503' });
check('RETRYABLE: vuelve a PENDIENTE', (await estado())[4].estado === 'PENDIENTE' && (await estado())[4].intentos === 2);
await sinEspera();
const l5 = await reclamar();
await registrar(l5.envio_id, { nivel: 'ENVIO', outcome: 'UNKNOWN', error: 'Tiempo de espera agotado' });
check('UNKNOWN: queda DESCONOCIDO', (await estado())[4].estado === 'DESCONOCIDO');
await sinEspera();
const l6 = await reclamar();
await registrar(l6.envio_id, { nivel: 'ENVIO', outcome: 'REJECTED', httpStatus: 500, error: 'SOAP Fault: esquema no válido' });
const f3 = await flujo();
check('REJECTED del envío: registros a PENDIENTE y obligado DETENIDO', (await estado())[4].estado === 'PENDIENTE'
  && f3.detenido_motivo === 'SOAP Fault: esquema no válido', JSON.stringify(f3));
await sinEspera();
const det = await reclamar();
check('detenido: no se reclama nada', det.ok === false && det.motivo === 'DETENIDO', JSON.stringify(det));
const rea = (await uno(db, `select public.abc_verifactu_qa_reanudar($1, $2) r`, [E, ENT])).r;
check('reanudar', rea.reanudado === true && (await flujo()).detenido_motivo === null);
const l7 = await reclamar();
check('tras reanudar se envía', l7.ok === true && l7.registros.length === 1);

// 6. Envío abandonado
check('dentro de 5 minutos sigue en curso', (await reclamar()).motivo === 'ENVIO_EN_CURSO');
await exec(db, `update public.abc_verifactu_envios set created_at = now() - interval '6 minutes' where id = '${l7.envio_id}'`);
const l8 = await reclamar();
const env7 = await uno(db, `select estado, outcome from public.abc_verifactu_envios where id = $1`, [l7.envio_id]);
check('envío abandonado: SIN_RESPUESTA/UNKNOWN y sus registros se reintentan', env7.estado === 'SIN_RESPUESTA' && env7.outcome === 'UNKNOWN'
  && l8.ok === true && l8.registros.map((r) => Number(r.secuencia)).join() === '5', JSON.stringify({ env7, l8: l8.motivo }));
const tarde = await registrar(l7.envio_id, { nivel: 'LINEAS', outcome: 'ACCEPTED', lineas: [] });
check('una respuesta tardía del envío abandonado no pisa el reintento', tarde.replayed === true && (await estado())[4].estado === 'EN_ENVIO');
await registrar(l8.envio_id, { nivel: 'LINEAS', outcome: 'ACCEPTED', estadoEnvio: 'Correcto', lineas: [{ numSerieFactura: l8.registros[0].num_serie_factura, outcome: 'ACCEPTED' }] });
check('el reintento se acepta (duplicado = ya registrado)', (await estado())[4].estado === 'ACEPTADO');

// Con 1000 pendientes se envía aunque no haya pasado la espera
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = now() + interval '1 hour'`);
const pend = (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado where estado = 'PENDIENTE'`)).n;
check('con menos de 1000 pendientes se espera', (await reclamar()).motivo === (pend > 0 ? 'ESPERA' : 'SIN_PENDIENTES'));
// Sin la FK para poder crear 1000 filas de cola sin sus registros (solo en esta prueba).
await exec(db, `alter table public.abc_verifactu_envio_estado drop constraint abc_verifactu_envio_estado_registro_verifactu_id_fkey`);
await exec(db, `insert into public.abc_verifactu_envio_estado(registro_verifactu_id, empresa_id, entidad_fiscal_id, secuencia, num_serie_factura)
  select gen_random_uuid(), '${E}', '${ENT}', 100 + g, 'X-' || g from generate_series(1, 1000) g`);
const mil = await reclamar();
check('con 1000 pendientes se envía sin esperar y el lote no pasa de 1000', mil.ok === true && (await uno(db,
  `select registros from public.abc_verifactu_envios where id = $1`, [mil.envio_id])).registros === 1000, JSON.stringify(mil).slice(0, 120));
await exec(db, `delete from public.abc_verifactu_envio_estado where num_serie_factura like 'X-%'`);
await exec(db, `delete from public.abc_verifactu_flujo; delete from public.abc_verifactu_envio_estado where estado = 'EN_ENVIO'`);

// Parámetros y resultados inválidos
check('límite fuera de rango rechazado', !(await intenta(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, 1001)`, [E, ENT])).ok);
check('outcome desconocido rechazado', !(await intenta(db, `select public.abc_verifactu_qa_registrar_resultado($1, '{"outcome":"OK"}'::jsonb)`, [l8.envio_id])).ok);

// Autorización de la persona que pide el envío
const autorizar = async (usuario, local = L) => {
  await exec(db, `set request.jwt.claim.sub = '${usuario}'`);
  await exec(db, 'set role authenticated');
  const r = await intenta(db, `select public.abc_verifactu_qa_autorizar_envio($1, $2) r`, [E, local]);
  await exec(db, 'reset role');
  await exec(db, `set request.jwt.claim.sub = ''`);
  return r;
};
const aut = await autorizar('11111111-1111-4111-8111-111111111111');
check('con ABC_EMISOR_CAMBIAR: autorizado y el obligado lo decide el servidor', aut.ok && aut.filas[0].r.entidad_fiscal_id === ENT, aut.error);
const noAut = await autorizar('22222222-2222-4222-8222-222222222222');
check('sin la capacidad: no autorizado', !noAut.ok && /verifactu_envio_no_autorizado/.test(noAut.error), noAut.error);
const sinSesion = await intenta(db, `select public.abc_verifactu_qa_autorizar_envio($1, $2) r`, [E, L]);
check('sin sesión: no autorizado', !sinSesion.ok && /verifactu_envio_no_autorizado/.test(sinSesion.error), sinSesion.error);
await exec(db, 'set role anon');
const anonAut = await intenta(db, `select public.abc_verifactu_qa_autorizar_envio($1, $2) r`, [E, L]);
await exec(db, 'reset role');
check('anon no puede pedir envíos', !anonAut.ok && /permission denied/.test(anonAut.error), anonAut.error);

// 7. Seguridad e idempotencia
for (const rol of ['anon', 'authenticated']) {
  for (const [nombre, sql] of [
    ['leer la cola', `select count(*) from public.abc_verifactu_envio_estado`],
    ['leer los envíos', `select count(*) from public.abc_verifactu_envios`],
    ['reclamar', `select public.abc_verifactu_qa_reclamar_lote('${E}', '${ENT}', 1)`],
    ['anotar resultados', `select public.abc_verifactu_qa_registrar_resultado('${l8.envio_id}', '{"outcome":"ACCEPTED"}'::jsonb)`],
    ['reanudar', `select public.abc_verifactu_qa_reanudar('${E}', '${ENT}')`],
  ]) {
    await exec(db, `set role ${rol}`);
    const r = await intenta(db, sql);
    await exec(db, 'reset role');
    check(`${rol} no puede ${nombre}`, !r.ok && /permission denied/.test(r.error), r.error);
  }
}
await exec(db, `grant usage on schema public to service_role`);
await exec(db, 'set role service_role');
const sr = await intenta(db, `select public.abc_verifactu_qa_reclamar_lote('${E}', '${ENT}', 1) r`);
await exec(db, 'reset role');
check('service_role sí puede reclamar', sr.ok, sr.error);
const rlsN = await uno(db, `select count(*)::int n from pg_class where relrowsecurity and oid in
  ('public.abc_verifactu_envios'::regclass, 'public.abc_verifactu_envio_estado'::regclass, 'public.abc_verifactu_flujo'::regclass)`);
check('RLS activado en las tres tablas', rlsN.n === 3);

// 8. Integración con el trabajador y una AEAT simulada
await exec(db, `delete from public.abc_verifactu_flujo`);
await emitir(db, venta(6)); await emitir(db, venta(7));
const linea = CORRECTO.match(/<tikR:RespuestaLinea>.*<\/tikR:RespuestaLinea>/s)[0];
const enviados = [];
const ciclo = await procesarCiclo({
  reclamar: async () => (await uno(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, 1000) r`, [E, ENT])).r,
  enviar: async (sobre) => {
    enviados.push(sobre);
    const nums = [...sobre.matchAll(/<sum1:NumSerieFactura>([^<]+)<\/sum1:NumSerieFactura>/g)].map((x) => x[1]);
    const propios = [...new Set(nums)];
    const lineas = propios.map((n) => linea.replace(/T-2026\/000001/, n)).join('');
    return { texto: CORRECTO.replace(/<tikR:RespuestaLinea>.*<\/tikR:RespuestaLinea>/s, lineas).replace('<tikR:TiempoEsperaEnvio>60<', '<tikR:TiempoEsperaEnvio>30<'), httpStatus: 200 };
  },
  registrar: async (envio, resultado) => (await uno(db, `select public.abc_verifactu_qa_registrar_resultado($1, $2::jsonb) r`, [envio, JSON.stringify(resultado)])).r,
});
check('el trabajador envía y anota el resultado', ciclo.enviado === true && ciclo.outcome === 'ACCEPTED' && ciclo.anotado?.ok === true, JSON.stringify(ciclo).slice(0, 300));
const cuerpoEnviado = (enviados[0] ?? '').replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1');
const xsdEnv = validarConXsd(cuerpoEnviado, 'SuministroLR.xsd');
check('el XML enviado pasa el XSD oficial', xsdEnv.ok, xsdEnv.errores.join(' | '));
const huellasBd = (await db.query(`select r.huella from public.abc_verifactu_registros r join public.abc_verifactu_envio_estado s
  on s.registro_verifactu_id = r.id where s.ultimo_envio_id = $1 order by r.secuencia`, [ciclo.envioId])).rows.map((x) => x.huella);
check('el XML enviado lleva las huellas de la base de datos', huellasBd.length > 0 && huellasBd.every((h) => (enviados[0] ?? '').includes(`<sum1:Huella>${h}</sum1:Huella>`)), String(huellasBd.length));
const tras = await db.query(`select estado, csv from public.abc_verifactu_envio_estado where ultimo_envio_id = $1`, [ciclo.envioId]);
check('registros del envío ACEPTADO con CSV', tras.rows.length === ciclo.registros && tras.rows.every((x) => x.estado === 'ACEPTADO' && x.csv === 'A-ABCDEF0123456789'), JSON.stringify(tras.rows));
check('espera de 30 s anotada', (await uno(db, `select tiempo_espera_segundos t from public.abc_verifactu_envios where id = $1`, [ciclo.envioId])).t === 30);
check('el siguiente ciclo no envía nada si no hay pendientes', (await procesarCiclo({
  reclamar: async () => (await uno(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, 1000) r`, [E, ENT])).r,
  enviar: async () => { throw new Error('no debería enviar'); }, registrar: async () => { throw new Error('no debería anotar'); },
})).motivo === 'SIN_PENDIENTES');

const antes = (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado`)).n;
const m2 = await exec(db, MIG3);
check('la migración aplicada dos veces no falla ni duplica la cola', m2.ok && (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado`)).n === antes, m2.error);

// 9. Fase 3b: fabricante de pruebas fuera del repositorio y reenvío de rechazados
const m3b = await exec(db, MIG3B);
check('la migración de la fase 3b se aplica', m3b.ok, m3b.error);
check('la fase 3b no lleva ningún NIF de fabricante escrito', !/insert into private\.abc_verifactu_fabricante_qa/i.test(MIG3B));
await exec(db, `delete from public.abc_verifactu_flujo`);
await emitir(db, venta(8));
const sinFab = await reclamar();
check('sin fabricante configurado, el lote trae sistema_informatico nulo', sinFab.ok && sinFab.sistema_informatico === null, JSON.stringify(sinFab.sistema_informatico));
await registrar(sinFab.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE' });
await sinEspera();
const malNif = await intenta(db, `insert into private.abc_verifactu_fabricante_qa(nif, nombre_razon) values ('123', 'X')`);
check('el fabricante exige un NIF de 9 caracteres', !malNif.ok && /abc_verifactu_fabricante_qa_nif_ck/.test(malNif.error), malNif.error);
await exec(db, `insert into private.abc_verifactu_fabricante_qa(nif, nombre_razon) values ('B12345674', 'Fabricante QA SL')`);
const lineaMal = linea.replace('<tikR:EstadoRegistro>Correcto</tikR:EstadoRegistro>',
  '<tikR:EstadoRegistro>Incorrecto</tikR:EstadoRegistro><tikR:CodigoErrorRegistro>4109</tikR:CodigoErrorRegistro><tikR:DescripcionErrorRegistro>Error en el bloque de SistemaInformatico</tikR:DescripcionErrorRegistro>');
const enviados3b = [];
const cicloMal = await procesarCiclo({
  reclamar: async () => (await uno(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, 1000) r`, [E, ENT])).r,
  enviar: async (sobre) => {
    enviados3b.push(sobre);
    const n = sobre.match(/<sum1:IDFactura><sum1:IDEmisorFactura>[^<]+<\/sum1:IDEmisorFactura><sum1:NumSerieFactura>([^<]+)</)[1];
    return { texto: CORRECTO.replace('EstadoEnvio>Correcto<', 'EstadoEnvio>Incorrecto<').replace(/<tikR:RespuestaLinea>.*<\/tikR:RespuestaLinea>/s, lineaMal.replace(/T-2026\/000001/, n)), httpStatus: 200 };
  },
  registrar: async (envio, resultado) => (await uno(db, `select public.abc_verifactu_qa_registrar_resultado($1, $2::jsonb) r`, [envio, JSON.stringify(resultado)])).r,
});
check('el fabricante configurado va en el XML enviado', /<sum1:SistemaInformatico><sum1:NombreRazon>Fabricante QA SL<\/sum1:NombreRazon><sum1:NIF>B12345674<\/sum1:NIF>/.test(enviados3b[0] ?? ''));
const xsd3b = validarConXsd((enviados3b[0] ?? '').replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1'), 'SuministroLR.xsd');
check('y el XML sigue pasando el XSD oficial', xsd3b.ok, xsd3b.errores.join(' | '));
const rech = await uno(db, `select estado, codigo_error, intentos from public.abc_verifactu_envio_estado where ultimo_envio_id = $1`, [cicloMal.envioId]);
check('el 4109 deja el registro RECHAZADO con su código', cicloMal.outcome === 'REJECTED' && rech.estado === 'RECHAZADO' && rech.codigo_error === '4109', JSON.stringify(rech));
for (const rol of ['anon', 'authenticated']) {
  for (const [nombre, sql] of [
    ['reintentar rechazados', `select public.abc_verifactu_qa_reintentar_rechazados('${E}', '${ENT}')`],
    ['leer el fabricante', `select count(*) from private.abc_verifactu_fabricante_qa`],
  ]) {
    await exec(db, `set role ${rol}`);
    const r = await intenta(db, sql);
    await exec(db, 'reset role');
    check(`${rol} no puede ${nombre}`, !r.ok && /permission denied/.test(r.error), r.error);
  }
}
const reint = (await uno(db, `select public.abc_verifactu_qa_reintentar_rechazados($1, $2) r`, [E, ENT])).r;
const totalRech = (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado where estado = 'RECHAZADO'`)).n;
const vuelto = await uno(db, `select estado, codigo_error, descripcion_error from public.abc_verifactu_envio_estado where ultimo_envio_id = $1`, [cicloMal.envioId]);
check('reintentar devuelve los rechazados a PENDIENTE y limpia el error', reint.ok && reint.reintentados >= 2 && totalRech === 0
  && vuelto.estado === 'PENDIENTE' && vuelto.codigo_error === null && vuelto.descripcion_error === null, JSON.stringify([reint, vuelto]));
check('reintentar otra vez no cambia nada', (await uno(db, `select public.abc_verifactu_qa_reintentar_rechazados($1, $2) r`, [E, ENT])).r.reintentados === 0);
await sinEspera();
const reenvio = await reclamar();
check('el registro reintentado se vuelve a reclamar, con el fabricante', reenvio.ok && reenvio.registros.some((r) => r.num_serie_factura === (enviados3b[0] ?? '').match(/<sum1:NumSerieFactura>([^<]+)</)[1])
  && reenvio.sistema_informatico?.nif === 'B12345674', JSON.stringify(reenvio).slice(0, 300));
const m3b2 = await exec(db, MIG3B);
check('la migración de la fase 3b aplicada dos veces no falla y conserva el fabricante', m3b2.ok
  && (await uno(db, `select count(*)::int n from private.abc_verifactu_fabricante_qa`)).n === 1, m3b2.error);

// 10. Fase 3c: lectura para el panel VERI*FACTU (pruebas)
const m3c = await exec(db, MIG3C);
check('la migración de la fase 3c se aplica', m3c.ok, m3c.error);
const panel = async (usuario, rol = 'authenticated', local = L) => {
  if (usuario) await exec(db, `set request.jwt.claim.sub = '${usuario}'`);
  await exec(db, `set role ${rol}`);
  const r = await intenta(db, `select public.abc_verifactu_qa_estado_local($1, $2, 50) r`, [E, local]);
  await exec(db, 'reset role');
  await exec(db, `set request.jwt.claim.sub = ''`);
  return r;
};
const p1 = await panel('11111111-1111-4111-8111-111111111111');
const d1 = p1.ok ? p1.filas[0].r : null;
check('panel con ABC_EMISOR_CAMBIAR: devuelve emisor, flujo, resumen, registros y envíos', p1.ok && d1.ok === true && d1.entorno === 'PRUEBAS'
  && d1.emisor?.entidad_fiscal_id === ENT && Array.isArray(d1.registros) && d1.registros.length > 0 && Array.isArray(d1.envios)
  && d1.envios.length <= 5 && typeof d1.resumen?.pendientes === 'number', p1.error || JSON.stringify(d1).slice(0, 300));
check('panel: el NIF del obligado sale enmascarado', d1 && d1.emisor.nif_final === '01K' && !JSON.stringify(d1).includes('89890001K'));
check('panel: no devuelve la cadena, el desglose, la huella completa ni el fabricante', d1
  && !/"cadena"|"desglose"|"huella"|B12345674|sistema_informatico/.test(JSON.stringify(d1))
  && d1.registros.every((r) => r.huella_inicio === null || r.huella_inicio.length === 16));
const totalCola = (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado where empresa_id = $1 and entidad_fiscal_id = $2`, [E, ENT])).n;
check('panel: el resumen cuadra con la cola', d1 && d1.resumen.pendientes + d1.resumen.aceptados + d1.resumen.rechazados === totalCola, JSON.stringify([d1?.resumen, totalCola]));
check('panel: registros del más nuevo al más antiguo', d1 && d1.registros.every((r, i, a) => i === 0 || a[i - 1].creado_at >= r.creado_at));
const p2 = await panel('22222222-2222-4222-8222-222222222222');
check('panel sin la capacidad: SIN_PERMISO y ningún dato', p2.ok && p2.filas[0].r.ok === false && p2.filas[0].r.motivo === 'SIN_PERMISO'
  && Object.keys(p2.filas[0].r).length === 2, p2.error);
const p3 = await panel(null);
check('panel sin sesión: SIN_PERMISO', p3.ok && p3.filas[0].r.motivo === 'SIN_PERMISO', p3.error);
const p4 = await panel(null, 'anon');
check('anon no puede leer el panel', !p4.ok && /permission denied/.test(p4.error), p4.error);
const p5 = await intenta(db, `select has_function_privilege('service_role', 'public.abc_verifactu_qa_estado_local(text,text,integer)', 'execute') a,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_estado_local(text,text,integer)', 'execute') b`);
check('panel: solo authenticated puede ejecutarla', p5.ok && p5.filas[0].a === false && p5.filas[0].b === true, JSON.stringify(p5));
check('la migración de la fase 3c aplicada dos veces no falla', (await exec(db, MIG3C)).ok);

// 11. Fase 4: envío automático (pg_net, pg_cron y Vault simulados)
check('andamio de pg_net, pg_cron y Vault', (await exec(db, `
  create schema if not exists net;
  create table net.llamadas (id bigserial primary key, url text, body jsonb, headers jsonb, timeout_ms integer);
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
    headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language sql as $$
    insert into net.llamadas(url, body, headers, timeout_ms) values (url, body, headers, timeout_milliseconds) returning id $$;
  create schema if not exists vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
    language sql as $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;
  create schema if not exists cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job(jobname, schedule, command) values (job_name, schedule, command)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;`)).ok);
const m4 = await exec(db, MIG4);
check('la migración de la fase 4 se aplica', m4.ok, m4.error);
const token = (await uno(db, `select decrypted_secret t from vault.decrypted_secrets where name = 'verifactu_qa_auto_token'`)).t;
check('el token del aviso se genera en Vault (64 caracteres) y no está en la migración', /^[0-9a-f]{64}$/.test(token) && !MIG4.includes(token));
check('la migración no lleva claves escritas', !/eyJ[a-zA-Z0-9_-]{20,}|sb_publishable_|sb_secret_/.test(MIG4));
const job = await uno(db, `select schedule, command from cron.job where jobname = 'verifactu-qa-barrido'`);
check('barrido programado cada minuto', job?.schedule === '* * * * *' && /abc_verifactu_qa_barrido\(\)/.test(job.command));
const llamadas = async () => (await db.query(`select * from net.llamadas order by id`)).rows;
const U1 = '11111111-1111-4111-8111-111111111111';
const comoPersona = async (usuario, rol, sql, params) => {
  if (usuario) await exec(db, `set request.jwt.claim.sub = '${usuario}'`);
  await exec(db, `set role ${rol}`);
  const r = await intenta(db, sql, params);
  await exec(db, 'reset role');
  await exec(db, `set request.jwt.claim.sub = ''`);
  return r;
};
const configurar = (activo, usuario = U1, rol = 'authenticated') =>
  comoPersona(usuario, rol, `select public.abc_verifactu_qa_configurar_auto($1, $2, $3) r`, [E, L, activo]);
const autoEstado = (usuario = U1) => comoPersona(usuario, 'authenticated', `select public.abc_verifactu_qa_auto_estado($1, $2) r`, [E, L]);
await exec(db, `update public.abc_verifactu_flujo set detenido_motivo = null, detenido_at = null, envio_en_curso = null, no_antes_de = null`);

await emitir(db, venta());
check('desactivado por defecto: una venta no avisa a nadie', (await llamadas()).length === 0);
const c1 = await configurar(true, '22222222-2222-4222-8222-222222222222');
check('activar sin la capacidad: SIN_PERMISO', c1.ok && c1.filas[0].r.motivo === 'SIN_PERMISO', c1.error);
const c2 = await configurar(true, null, 'anon');
check('anon no puede activar', !c2.ok && /permission denied/.test(c2.error), c2.error);
const c3 = await configurar(true);
check('sin la clave pública en Vault: SIN_CONFIGURAR y sigue desactivado', c3.ok && c3.filas[0].r.motivo === 'SIN_CONFIGURAR'
  && (await uno(db, `select count(*)::int n from private.abc_verifactu_auto_qa where activo`)).n === 0, JSON.stringify(c3));
await exec(db, `select vault.create_secret(repeat('k', 40), 'verifactu_qa_clave_publica', 'prueba')`);
const c4 = await configurar(true);
const tras4 = await llamadas();
check('activar con permiso: queda activo y avisa al momento porque hay pendientes', c4.ok && c4.filas[0].r.ok === true
  && tras4.length === 1 && tras4[0].body.origen === 'ACTIVACION', JSON.stringify([c4, tras4.length]));
const av = tras4[0];
check('el aviso va al trabajador de QA con el token, la clave pública y el obligado del servidor', av
  && av.url === 'https://qjqorixtkilwsndqayyx.supabase.co/functions/v1/verifactu-worker-qa'
  && av.headers['x-verifactu-auto'] === token && av.headers.Authorization === 'Bearer ' + 'k'.repeat(40)
  && av.body.modo === 'AUTOMATICO' && av.body.empresaId === E && av.body.entidadFiscalId === ENT && av.timeout_ms === 60000);
const ae1 = await autoEstado();
check('estado para el panel: activo y configurado, sin token ni clave', ae1.ok && ae1.filas[0].r.activo === true
  && ae1.filas[0].r.configurado === true && ae1.filas[0].r.ultimo_aviso_origen === 'ACTIVACION'
  && !JSON.stringify(ae1.filas[0].r).includes(token) && !JSON.stringify(ae1.filas[0].r).includes("kkkk"), JSON.stringify(ae1));
check('estado sin la capacidad: SIN_PERMISO', (await autoEstado('22222222-2222-4222-8222-222222222222')).filas?.[0]?.r?.motivo === 'SIN_PERMISO');

await emitir(db, venta());
check('una venta a menos de 10 s del último aviso no repite el aviso', (await llamadas()).length === 1);
const atras = () => exec(db, `update private.abc_verifactu_auto_qa set ultimo_aviso_at = now() - interval '11 seconds'`);
await atras();
await emitir(db, venta());
let ll = await llamadas();
check('tras una venta se avisa al trabajador (origen VENTA)', ll.length === 2 && ll[1].body.origen === 'VENTA', JSON.stringify(ll.map((x) => x.body.origen)));
await atras();
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = now() + interval '50 seconds' where empresa_id = '${E}' and entidad_fiscal_id = '${ENT}'`);
await emitir(db, venta());
check('si la AEAT pide esperar, la venta no avisa', (await llamadas()).length === 2);
check('si la AEAT pide esperar, el barrido tampoco', (await uno(db, `select private.abc_verifactu_qa_barrido() n`)).n === 0 && (await llamadas()).length === 2);
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = now() - interval '1 second' where empresa_id = '${E}' and entidad_fiscal_id = '${ENT}'`);
const b1 = (await uno(db, `select private.abc_verifactu_qa_barrido() n`)).n;
ll = await llamadas();
check('pasada la espera, el barrido avisa (origen BARRIDO)', b1 === 1 && ll.length === 3 && ll[2].body.origen === 'BARRIDO');
await atras();
await exec(db, `update public.abc_verifactu_flujo set detenido_motivo = 'prueba', detenido_at = now() where empresa_id = '${E}' and entidad_fiscal_id = '${ENT}'`);
check('con el obligado detenido no se avisa', (await uno(db, `select private.abc_verifactu_qa_barrido() n`)).n === 0);
await exec(db, `update public.abc_verifactu_flujo set detenido_motivo = null, detenido_at = null where empresa_id = '${E}' and entidad_fiscal_id = '${ENT}'`);
await exec(db, `begin`);
await emitir(db, venta());
await exec(db, `rollback`);
check('una venta deshecha no deja aviso', (await llamadas()).length === 3);

// Un fallo de pg_net no bloquea la venta.
await atras();
await exec(db, `alter function net.http_post(text, jsonb, jsonb, jsonb, integer) rename to http_post_ok;
  create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
    headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language plpgsql as $$
    begin raise exception 'pg_net caído'; end $$;`);
const ventaConFallo = await intenta(db, `select 1`).then(async () => {
  try { await emitir(db, venta()); return true; } catch (e) { return String(e.message || e); }
});
check('si pg_net falla, la venta se cobra igual', ventaConFallo === true, String(ventaConFallo));
await exec(db, `drop function net.http_post(text, jsonb, jsonb, jsonb, integer);
  alter function net.http_post_ok(text, jsonb, jsonb, jsonb, integer) rename to http_post;`);

// Comprobación del token en el trabajador
const validar = (tok, ent = ENT) => uno(db, `select public.abc_verifactu_qa_validar_auto($1, $2, $3) r`, [tok, E, ent]);
check('token correcto y activado: ok', (await validar(token)).r.ok === true);
check('token incorrecto: TOKEN_NO_VALIDO', (await validar('0'.repeat(64))).r.motivo === 'TOKEN_NO_VALIDO');
check('sin token: TOKEN_NO_VALIDO', (await validar(null)).r.motivo === 'TOKEN_NO_VALIDO');
check('obligado sin activar: DESACTIVADO', (await validar(token, ENT_SIN_NIF)).r.motivo === 'DESACTIVADO');
const permisos4 = await uno(db, `select
  has_function_privilege('service_role', 'public.abc_verifactu_qa_validar_auto(text,text,uuid)', 'execute') sv,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_validar_auto(text,text,uuid)', 'execute') au,
  has_function_privilege('anon', 'public.abc_verifactu_qa_validar_auto(text,text,uuid)', 'execute') an,
  has_function_privilege('anon', 'public.abc_verifactu_qa_configurar_auto(text,text,boolean)', 'execute') an2,
  has_function_privilege('authenticated', 'private.abc_verifactu_qa_barrido()', 'execute') au2,
  has_function_privilege('authenticated', 'private.abc_verifactu_qa_avisar(text,uuid,text)', 'execute') au3`);
check('validar el token: solo service_role; barrido y aviso: nadie', permisos4.sv && !permisos4.au && !permisos4.an && !permisos4.an2 && !permisos4.au3 && !permisos4.au2, JSON.stringify(permisos4));
const lecturaTabla = await comoPersona(U1, 'authenticated', `select * from private.abc_verifactu_auto_qa`);
check('nadie con sesión lee la tabla de activación', !lecturaTabla.ok && /permission denied/.test(lecturaTabla.error), lecturaTabla.error);

const c5 = await configurar(false);
await atras();
await emitir(db, venta());
check('desactivado otra vez: la venta no avisa y el token deja de valer', c5.ok && (await llamadas()).length === 3
  && (await validar(token)).r.motivo === 'DESACTIVADO');
await exec(db, `update public.entidades_fiscales set identificador_fiscal = 'QA-A2-TEST' where id = '${ENT}'`);
const c6 = await configurar(true);
check('con un NIF que no es de 9 caracteres no se activa', c6.ok && c6.filas[0].r.motivo === 'NIF_NO_VALIDO', JSON.stringify(c6));
await exec(db, `update public.entidades_fiscales set identificador_fiscal = '89890001K' where id = '${ENT}'`);
const m4b = await exec(db, MIG4);
check('la migración de la fase 4 aplicada dos veces no falla, conserva el token y no duplica el barrido', m4b.ok
  && (await uno(db, `select decrypted_secret t from vault.decrypted_secrets where name = 'verifactu_qa_auto_token'`)).t === token
  && (await uno(db, `select count(*)::int n from cron.job`)).n === 1, m4b.error);

// 12. Fase 5: subsanación y anulación (Validaciones y errores v1.2.2, anexo 6)
const m5 = await exec(db, MIG5);
check('la migración de la fase 5 se aplica', m5.ok, m5.error);
check('la cadena existente sigue siendo válida tras la fase 5', (await uno(db, `select private.abc_verifactu_verificar_cadena($1, $2) r`, [E, ENT])).r.ok === true);
// Punto de partida limpio: todo lo anterior aceptado, sin espera ni detención.
await exec(db, `update public.abc_verifactu_envio_estado set estado = 'ACEPTADO' where estado <> 'ACEPTADO';
  update public.abc_verifactu_flujo set detenido_motivo = null, detenido_at = null, envio_en_curso = null, no_antes_de = null`);
const reg = (id) => uno(db, `select * from public.abc_verifactu_registros where id = $1`, [id]);
const colaDe = (id) => uno(db, `select * from public.abc_verifactu_envio_estado where registro_verifactu_id = $1`, [id]);
const marcarCola = (id, estado) => exec(db, `update public.abc_verifactu_envio_estado set estado = '${estado}' where registro_verifactu_id = '${id}'`);
const operativa = async (id) => (await uno(db, `select private.abc_verifactu_qa_operativa($1, $2, $3) r`, [E, ENT, id])).r;
const pedir = async (fn, id, motivo = 'Prueba de la fase 5', usuario = U1, rol = 'authenticated') => {
  const r = await comoPersona(usuario, rol, `select public.${fn}($1, $2, $3, $4) r`, [E, L, id, motivo]);
  return r.ok ? r.filas[0].r : { error: r.error };
};
const ultimoReg = () => uno(db, `select * from public.abc_verifactu_registros where empresa_id = $1 and entidad_fiscal_id = $2
  and estado = 'ENCADENADO' order by secuencia desc limit 1`, [E, ENT]);
const cadenaOk = async () => (await uno(db, `select private.abc_verifactu_verificar_cadena($1, $2) r`, [E, ENT])).r;

await emitir(db, venta(3));
const ra = await ultimoReg();
check('subsanar mientras la AEAT no ha respondido: ESPERANDO_RESPUESTA', (await pedir('abc_verifactu_qa_subsanar', ra.id)).motivo === 'ESPERANDO_RESPUESTA');
await marcarCola(ra.id, 'RECHAZADO');
const op1 = await operativa(ra.id);
check('alta rechazada: no existe en la AEAT; subsanar con RechazoPrevio X y anular con SinRegistroPrevio S', op1.puede_subsanar && op1.puede_anular
  && op1.existe_en_aeat === false && op1.subsanar.rechazo_previo === 'X' && op1.anular.sin_registro_previo === 'S'
  && op1.anular.rechazo_previo === null, JSON.stringify(op1));
check('subsanar sin la capacidad: SIN_PERMISO', (await pedir('abc_verifactu_qa_subsanar', ra.id, 'motivo', '22222222-2222-4222-8222-222222222222')).motivo === 'SIN_PERMISO');
check('subsanar sin sesión: SIN_PERMISO', (await pedir('abc_verifactu_qa_subsanar', ra.id, 'motivo', null)).motivo === 'SIN_PERMISO');
check('anon no puede subsanar ni anular', /permission denied/.test((await pedir('abc_verifactu_qa_subsanar', ra.id, 'motivo', null, 'anon')).error ?? '')
  && /permission denied/.test((await pedir('abc_verifactu_qa_anular', ra.id, 'motivo', null, 'anon')).error ?? ''));
check('el motivo es obligatorio (3 a 200 caracteres)', (await pedir('abc_verifactu_qa_subsanar', ra.id, '  ')).motivo === 'MOTIVO_NO_VALIDO'
  && (await pedir('abc_verifactu_qa_anular', ra.id, 'x'.repeat(201))).motivo === 'MOTIVO_NO_VALIDO');
check('un registro que no es del obligado del local: NO_ENCONTRADO', (await pedir('abc_verifactu_qa_subsanar', '00000000-0000-4000-8000-000000000999')).motivo === 'NO_ENCONTRADO');

const previo = await ultimoReg();
const s1 = await pedir('abc_verifactu_qa_subsanar', ra.id, 'Rechazada por el bloque SistemaInformatico');
const sub1 = s1.ok ? await reg(s1.registro_id) : null;
check('subsanar una alta rechazada: nuevo registro al final de la cadena con Subsanacion S y RechazoPrevio X', s1.ok === true
  && sub1.tipo_registro === 'ALTA' && sub1.subsanacion === 'S' && sub1.rechazo_previo === 'X' && sub1.sin_registro_previo === null
  && Number(sub1.secuencia) === Number(previo.secuencia) + 1 && sub1.huella_anterior === previo.huella
  && sub1.registro_id === null && sub1.registro_corregido_id === ra.id && sub1.solicitado_por === U1, JSON.stringify([s1, sub1]).slice(0, 400));
check('la subsanación conserva factura e importes y tiene huella nueva', sub1 && sub1.num_serie_factura === ra.num_serie_factura
  && sub1.fecha_expedicion === ra.fecha_expedicion && sub1.importe_total === ra.importe_total && sub1.cuota_total === ra.cuota_total
  && JSON.stringify(sub1.desglose) === JSON.stringify(ra.desglose) && sub1.huella !== ra.huella && sub1.fecha_hora_huso_gen !== ra.fecha_hora_huso_gen);
check('la subsanación entra en la cola como PENDIENTE', (await colaDe(sub1.id))?.estado === 'PENDIENTE');
check('la cadena sigue siendo válida con la subsanación', (await cadenaOk()).ok === true);
check('el registro corregido ya no se puede corregir: HAY_UN_REGISTRO_POSTERIOR', (await pedir('abc_verifactu_qa_anular', ra.id)).motivo === 'HAY_UN_REGISTRO_POSTERIOR');
check('reenviar rechazados tal cual no toca un rechazado que ya tiene subsanación', (await uno(db, `select public.abc_verifactu_qa_reintentar_rechazados($1, $2) r`, [E, ENT])).r.reintentados === 0
  && (await colaDe(ra.id)).estado === 'RECHAZADO');

// Un envío no lleva dos registros de la misma factura.
await emitir(db, venta(4));
const rb = await ultimoReg();
await marcarCola(ra.id, 'PENDIENTE');
const loteCorte = await reclamar();
const numsCorte = (loteCorte.registros ?? []).map((x) => x.registro_verifactu_id);
check('el lote se corta antes del segundo registro de la misma factura', loteCorte.ok && numsCorte.includes(ra.id)
  && !numsCorte.includes(sub1.id) && !numsCorte.includes(rb.id), JSON.stringify(numsCorte));
await registrar(loteCorte.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE' });
await marcarCola(ra.id, 'RECHAZADO');
await sinEspera();

/** AEAT simulada: responde Correcto (o lo indicado) a cada registro, alta o anulación. */
const respuestaAeat = (estados = {}) => async (sobre) => {
  enviados5.push(sobre);
  const regs = [...sobre.matchAll(/<sum1:(RegistroAlta|RegistroAnulacion)>.*?<sum1:NumSerieFactura(?:Anulada)?>([^<]+)</g)];
  const lineas = regs.map(([, tipo, n]) => {
    let l = linea.replace(/T-2026\/000001/, n);
    if (tipo === 'RegistroAnulacion') l = l.replace(/TipoOperacion>Alta</, 'TipoOperacion>Anulacion<');
    if (estados[n] === 'Incorrecto') l = l.replace('<tikR:EstadoRegistro>Correcto</tikR:EstadoRegistro>',
      '<tikR:EstadoRegistro>Incorrecto</tikR:EstadoRegistro><tikR:CodigoErrorRegistro>1100</tikR:CodigoErrorRegistro><tikR:DescripcionErrorRegistro>Valor no válido</tikR:DescripcionErrorRegistro>');
    return l;
  }).join('');
  return { texto: CORRECTO.replace(/<tikR:RespuestaLinea>.*<\/tikR:RespuestaLinea>/s, lineas), httpStatus: 200 };
};
const enviados5 = [];
const cicloF5 = async (estados) => {
  await sinEspera();
  return procesarCiclo({ reclamar: () => reclamar(), enviar: respuestaAeat(estados), registrar: (envio, r) => registrar(envio, r) });
};
const xsdOk = (sobre) => validarConXsd((sobre ?? '').replace(/^.*<soapenv:Body>(.*)<\/soapenv:Body>.*$/s, '<?xml version="1.0" encoding="UTF-8"?>$1'), 'SuministroLR.xsd');

const c51 = await cicloF5();
const env51 = enviados5.at(-1) ?? '';
check('el trabajador envía la subsanación con Subsanacion S y RechazoPrevio X y la AEAT la acepta', c51.enviado && c51.outcome === 'ACCEPTED'
  && /<sum1:NombreRazonEmisor>[^<]+<\/sum1:NombreRazonEmisor><sum1:Subsanacion>S<\/sum1:Subsanacion><sum1:RechazoPrevio>X<\/sum1:RechazoPrevio>/.test(env51)
  && env51.includes(`<sum1:Huella>${sub1.huella}</sum1:Huella>`) && (await colaDe(sub1.id)).estado === 'ACEPTADO', JSON.stringify(c51).slice(0, 300));
check('y el XML de la subsanación pasa el XSD oficial', xsdOk(env51).ok, xsdOk(env51).errores.join(' | '));

const op2 = await operativa(sub1.id);
check('subsanación aceptada: existe en la AEAT; subsanar sin RechazoPrevio y anular sin marcas', op2.existe_en_aeat === true
  && op2.subsanar.rechazo_previo === null && op2.anular.sin_registro_previo === null && op2.anular.rechazo_previo === null, JSON.stringify(op2));
const s2 = await pedir('abc_verifactu_qa_subsanar', sub1.id, 'Nombre del emisor corregido');
check('segunda subsanación sin RechazoPrevio', s2.ok && s2.subsanacion === 'S' && s2.rechazo_previo === null, JSON.stringify(s2));
await cicloF5({ [ra.num_serie_factura]: 'Incorrecto' });
check('la AEAT rechaza la segunda subsanación', (await colaDe(s2.registro_id)).estado === 'RECHAZADO');
check('tras una subsanación rechazada, la siguiente lleva RechazoPrevio S', (await operativa(s2.registro_id)).subsanar.rechazo_previo === 'S');

await exec(db, `update public.entidades_fiscales set identificador_fiscal = 'B12345674' where id = '${ENT}'`);
check('si el NIF del obligado ha cambiado no se corrige ni se anula: NIF_CAMBIADO', (await operativa(s2.registro_id)).motivo === 'NIF_CAMBIADO');
await exec(db, `update public.entidades_fiscales set identificador_fiscal = '89890001K' where id = '${ENT}'`);

const a1 = await pedir('abc_verifactu_qa_anular', s2.registro_id, 'Venta registrada por error');
const anu1 = a1.ok ? await reg(a1.registro_id) : null;
check('anular una factura que existe en la AEAT: RegistroAnulacion sin marcas y sin importes', a1.ok && anu1.tipo_registro === 'ANULACION'
  && anu1.sin_registro_previo === null && anu1.rechazo_previo === null && anu1.subsanacion === null
  && anu1.importe_total === null && anu1.desglose === null && anu1.num_serie_factura === ra.num_serie_factura, JSON.stringify(a1));
check('la anulación usa la cadena de anulación', anu1 && anu1.cadena.startsWith(`IDEmisorFacturaAnulada=89890001K&NumSerieFacturaAnulada=${ra.num_serie_factura}&`));
check('la cadena sigue siendo válida con la anulación', (await cadenaOk()).ok === true);
await cicloF5({ [ra.num_serie_factura]: 'Incorrecto' });
check('la AEAT rechaza la anulación', (await colaDe(anu1.id)).estado === 'RECHAZADO');
const a2 = await pedir('abc_verifactu_qa_anular', anu1.id, 'Reintento de la anulación');
check('tras una anulación rechazada, la siguiente lleva RechazoPrevio S', a2.ok && a2.rechazo_previo === 'S' && a2.sin_registro_previo === null, JSON.stringify(a2));
const c54 = await cicloF5();
const env54 = enviados5.at(-1) ?? '';
check('el trabajador envía la anulación y la AEAT la acepta', c54.outcome === 'ACCEPTED' && (await colaDe(a2.registro_id)).estado === 'ACEPTADO'
  && /<sum1:RegistroAnulacion>.*<sum1:RechazoPrevio>S<\/sum1:RechazoPrevio><sum1:Encadenamiento>/s.test(env54), JSON.stringify(c54).slice(0, 200));
check('y el XML de la anulación pasa el XSD oficial', xsdOk(env54).ok, xsdOk(env54).errores.join(' | '));
const op3 = await operativa(a2.registro_id);
check('factura anulada: ya no se puede subsanar ni anular (ANULADA)', op3.anulada === true && op3.motivo === 'ANULADA' && !op3.puede_subsanar && !op3.puede_anular);

// Anulación de una factura que la AEAT nunca registró.
await emitir(db, venta(5));
const rc = await ultimoReg();
await cicloF5({ [rc.num_serie_factura]: 'Incorrecto' });
const a3 = await pedir('abc_verifactu_qa_anular', rc.id, 'Venta duplicada por error');
check('anular una factura que la AEAT rechazó: SinRegistroPrevio S', a3.ok && a3.sin_registro_previo === 'S' && a3.rechazo_previo === null, JSON.stringify(a3));
const c55 = await cicloF5();
const env55 = enviados5.at(-1) ?? '';
check('se envía con SinRegistroPrevio S y pasa el XSD', c55.outcome === 'ACCEPTED' && /<sum1:SinRegistroPrevio>S<\/sum1:SinRegistroPrevio>/.test(env55) && xsdOk(env55).ok);
check('la cadena completa sigue siendo válida', (await cadenaOk()).ok === true);

// Restricciones e inmutabilidad.
const mal1 = await intenta(db, `insert into public.abc_verifactu_registros(empresa_id, entidad_fiscal_id, local_id, documento_id, tipo_registro, estado, motivo_bloqueo, registro_corregido_id, subsanacion)
  values ($1, $2, $3, $4, 'ANULACION', 'BLOQUEADO', 'x', $5, 'S')`, [E, ENT, L, ra.documento_id, ra.id]);
check('una anulación no puede llevar Subsanacion ni ser un registro bloqueado', !mal1.ok && /abc_verifactu_f5_/.test(mal1.error), mal1.error);
const mal2 = await intenta(db, `insert into public.abc_verifactu_registros(empresa_id, entidad_fiscal_id, local_id, documento_id, estado, motivo_bloqueo)
  values ($1, $2, $3, $4, 'BLOQUEADO', 'x')`, [E, ENT, L, ra.documento_id]);
check('un registro sin venta ni registro corregido no se admite', !mal2.ok && /abc_verifactu_f5_origen_ck/.test(mal2.error), mal2.error);
const mal3 = await intenta(db, `update public.abc_verifactu_registros set motivo_usuario = 'cambio' where id = $1`, [a2.registro_id]);
check('los registros de la fase 5 tampoco se pueden modificar', !mal3.ok && /verifactu_registro_inmutable/.test(mal3.error), mal3.error);
const perm5 = await uno(db, `select
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_subsanar(text,text,uuid,text)', 'execute') su,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_anular(text,text,uuid,text)', 'execute') an,
  has_function_privilege('anon', 'public.abc_verifactu_qa_subsanar(text,text,uuid,text)', 'execute') su_anon,
  has_function_privilege('authenticated', 'private.abc_verifactu_qa_operativa(text,uuid,uuid)', 'execute') op,
  has_function_privilege('authenticated', 'private.abc_verifactu_qa_crear_seguimiento(text,text,uuid,text,text)', 'execute') cs,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') rl`);
check('subsanar y anular: solo authenticated; las funciones internas y el lote, nadie con sesión', perm5.su && perm5.an && !perm5.su_anon && !perm5.op && !perm5.cs && !perm5.rl, JSON.stringify(perm5));

// Panel.
const pf5 = await comoPersona(U1, 'authenticated', `select public.abc_verifactu_qa_estado_local($1, $2, 100) r`, [E, L]);
const df5 = pf5.ok ? pf5.filas[0].r : null;
const filaAnu = df5?.registros.find((x) => x.id === a2.registro_id);
const filaRc = df5?.registros.find((x) => x.id === rc.id);
check('panel: cada registro trae su tipo, sus marcas, su motivo y qué se puede hacer', df5?.ok && filaAnu?.tipo_registro === 'ANULACION'
  && filaAnu.rechazo_previo === 'S' && filaAnu.corrige === true && filaAnu.motivo_usuario === 'Reintento de la anulación'
  && filaAnu.operativa?.motivo === 'ANULADA' && filaRc?.operativa?.motivo === 'HAY_UN_REGISTRO_POSTERIOR', pf5.error || JSON.stringify(filaAnu));
check('panel: sigue sin devolver la cadena, el desglose ni la huella completa', df5 && !/"cadena"|"desglose"|"huella"/.test(JSON.stringify(df5)));
check('la migración de la fase 5 aplicada dos veces no falla', (await exec(db, MIG5)).ok && (await cadenaOk()).ok === true);

// 13. Fase 5b: incidencias (Orden HAC/1177/2024, art. 16.4) y exportación
const m5b = await exec(db, MIG5B);
check('la migración de la fase 5b se aplica', m5b.ok, m5b.error);
const U2 = '33333333-3333-4333-8333-333333333333';
// Andamio: U2 solo puede cobrar en el local (cajero/a).
await exec(db, `create or replace function private.abc_tiene_capacidad(p_empresa_id text, p_local_id text, p_capacidad text) returns boolean
  language sql stable as $$ select p_empresa_id = '${E}' and p_local_id = '${L}' and (
    (auth.uid() = '${U1}'::uuid and p_capacidad = 'ABC_EMISOR_CAMBIAR')
    or (auth.uid() = '${U2}'::uuid and p_capacidad = 'ABC_COBRO_INICIAR')) $$`);
await exec(db, `update public.abc_verifactu_envio_estado set estado = 'ACEPTADO' where estado <> 'ACEPTADO';
  update public.abc_verifactu_flujo set detenido_motivo = null, detenido_at = null, envio_en_curso = null, no_antes_de = null, fallos_seguidos = 0;
  update private.abc_verifactu_auto_qa set activo = false`);
const aviso = async (usuario = U2, rol = 'authenticated') => {
  const r = await comoPersona(usuario, rol, `select public.abc_verifactu_qa_aviso_incidencia($1, $2) r`, [E, L]);
  return r.ok ? r.filas[0].r : { error: r.error };
};
const segundosEspera = async () => (await uno(db, `select extract(epoch from no_antes_de - now())::int s from public.abc_verifactu_flujo
  where empresa_id = $1 and entidad_fiscal_id = $2`, [E, ENT])).s;
check('sin nada pendiente no hay aviso', (await aviso()).incidencia === false && (await aviso()).pendientes === 0, JSON.stringify(await aviso()));

await emitir(db, venta(1)); await emitir(db, venta(2));
const conInc = async () => (await db.query(`select s.secuencia::int, s.estado, s.incidencia, s.incidencia_desde is not null d
  from public.abc_verifactu_envio_estado s where s.empresa_id = $1 and s.entidad_fiscal_id = $2 and s.estado not in ('ACEPTADO', 'RECHAZADO')
  order by s.secuencia`, [E, ENT])).rows;
check('dos ventas pendientes, sin incidencia: no hay aviso', (await conInc()).length === 2 && (await conInc()).every((x) => !x.incidencia)
  && (await aviso()).incidencia === false && (await aviso()).pendientes === 2);
await sinEspera();
const q1 = await reclamar();
check('el lote sin incidencia lo dice (incidencia false)', q1.ok && q1.incidencia === false && q1.registros.length === 2, JSON.stringify(q1).slice(0, 200));
await registrar(q1.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE', httpStatus: 503, error: 'AEAT no disponible' });
const q1i = await conInc();
check('un fallo técnico (RETRYABLE) marca la incidencia en sus registros', q1i.length === 2 && q1i.every((x) => x.estado === 'PENDIENTE' && x.incidencia && x.d), JSON.stringify(q1i));
const q1f = await flujo();
check('primer fallo: espera de 60 s y 1 fallo seguido', q1f.fallos_seguidos === 1 && Math.abs((await segundosEspera()) - 60) <= 2, JSON.stringify([q1f.fallos_seguidos, await segundosEspera()]));
const q1av = await aviso();
check('aviso para quien cobra: incidencia y cuántos faltan por remitir, sin datos fiscales', q1av.ok && q1av.incidencia === true && q1av.pendientes === 2
  && q1av.desde && q1av.detenido === false && !/huella|desglose|importe|nif|num_serie/i.test(JSON.stringify(q1av)), JSON.stringify(q1av));
check('aviso sin capacidad en el local: SIN_PERMISO', (await aviso('22222222-2222-4222-8222-222222222222')).motivo === 'SIN_PERMISO');
check('anon no puede leer el aviso', /permission denied/.test((await aviso(null, 'anon')).error || ''));

await sinEspera();
const q2 = await reclamar();
check('el reintento sale con incidencia', q2.ok && q2.incidencia === true && q2.registros.length === 2);
await registrar(q2.envio_id, { nivel: 'ENVIO', outcome: 'UNKNOWN', error: 'Fallo de transporte: RED' });
check('segundo fallo (UNKNOWN): DESCONOCIDO, sigue con incidencia y la espera sube a 120 s', (await conInc()).every((x) => x.estado === 'DESCONOCIDO' && x.incidencia)
  && (await flujo()).fallos_seguidos === 2 && Math.abs((await segundosEspera()) - 120) <= 2, String(await segundosEspera()));
await exec(db, `update public.abc_verifactu_flujo set fallos_seguidos = 7`);
await sinEspera();
const q3 = await reclamar();
await registrar(q3.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE', httpStatus: 502 });
check('la espera nunca pasa de 15 minutos (se reintenta más de una vez por hora)', Math.abs((await segundosEspera()) - 900) <= 2, String(await segundosEspera()));
await sinEspera();
const q4 = await reclamar();
await registrar(q4.envio_id, { nivel: 'ENVIO', outcome: 'REJECTED', error: 'SOAP Fault' });
check('un rechazo del envío completo no es incidencia técnica: no suma fallos ni marca nada nuevo; detiene', (await flujo()).fallos_seguidos === 8
  && (await flujo()).detenido_motivo !== null);
check('con el obligado detenido y registros pendientes también se avisa', (await aviso()).incidencia === true && (await aviso()).detenido === true);
await exec(db, `update public.abc_verifactu_flujo set detenido_motivo = null, detenido_at = null`);

// Una venta nueva, sin incidencia: el lote no la mezcla con las que sí la tienen.
await emitir(db, venta(3));
const nueva = await ultimoReg();
check('la venta nueva entra sin incidencia', (await colaDe(nueva.id)).incidencia === false);
const c61 = await cicloF5();
const env61 = enviados5.at(-1) ?? '';
check('el envío de los registros con incidencia lleva Incidencia S en la cabecera y la AEAT lo acepta', c61.outcome === 'ACCEPTED' && c61.registros === 2
  && /<sum:Cabecera><sum1:ObligadoEmision>.*<\/sum1:ObligadoEmision><sum1:RemisionVoluntaria><sum1:Incidencia>S<\/sum1:Incidencia><\/sum1:RemisionVoluntaria><\/sum:Cabecera>/s.test(env61)
  && !env61.includes(nueva.huella), JSON.stringify(c61).slice(0, 200));
check('y pasa el XSD oficial', xsdOk(env61).ok, xsdOk(env61).errores.join(' | '));
check('una respuesta de la AEAT pone a cero los fallos seguidos', (await flujo()).fallos_seguidos === 0);
check('aviso: queda 1 pendiente sin incidencia, así que ya no se avisa', (await aviso()).incidencia === false && (await aviso()).pendientes === 1);
const c62 = await cicloF5();
const env62 = enviados5.at(-1) ?? '';
check('la venta nueva sale en el envío siguiente, sin marca de incidencia', c62.outcome === 'ACCEPTED' && c62.registros === 1
  && env62.includes(nueva.huella) && !/Incidencia/.test(env62));
check('aceptados: la marca de incidencia se conserva como historial', (await colaDe(nueva.id)).incidencia === false
  && (await db.query(`select count(*)::int n from public.abc_verifactu_envio_estado where incidencia and estado = 'ACEPTADO'`)).rows[0].n >= 2);

// Envío abandonado.
await emitir(db, venta(4));
const ab = await ultimoReg();
await sinEspera();
const q5 = await reclamar();
await exec(db, `update public.abc_verifactu_envios set created_at = now() - interval '6 minutes' where id = '${q5.envio_id}'`);
await sinEspera();
const q6 = await reclamar();
check('un envío abandonado deja sus registros con incidencia y el reintento la lleva', (await colaDe(ab.id)).incidencia === true && q6.ok && q6.incidencia === true, JSON.stringify(q6).slice(0, 150));
await registrar(q6.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE', httpStatus: 503 });

// Barrido: con el envío automático activado, más de 5 minutos sin remitir es incidencia.
await cicloF5();
await emitir(db, venta(5));
const vieja = await ultimoReg();
await exec(db, `set session_replication_role = replica;
  update public.abc_verifactu_registros set created_at = now() - interval '6 minutes' where id = '${vieja.id}';
  set session_replication_role = origin;`);
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = null, fallos_seguidos = 0`);
await uno(db, `select private.abc_verifactu_qa_barrido() n`);
check('con el envío automático desactivado el barrido no marca nada', (await colaDe(vieja.id)).incidencia === false);
await exec(db, `insert into private.abc_verifactu_auto_qa(empresa_id, entidad_fiscal_id, activo) values ('${E}', '${ENT}', true)
  on conflict (empresa_id, entidad_fiscal_id) do update set activo = true`);
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = now() + interval '50 seconds'`);
await uno(db, `select private.abc_verifactu_qa_barrido() n`);
check('si la AEAT ha pedido esperar, esperar no es una incidencia', (await colaDe(vieja.id)).incidencia === false);
await exec(db, `update public.abc_verifactu_flujo set no_antes_de = null`);
await uno(db, `select private.abc_verifactu_qa_barrido() n`);
check('activado y más de 5 minutos sin remitir: el barrido marca la incidencia', (await colaDe(vieja.id)).incidencia === true);
await exec(db, `update private.abc_verifactu_auto_qa set activo = false`);

// Panel.
const pf6 = await comoPersona(U1, 'authenticated', `select public.abc_verifactu_qa_estado_local($1, $2, 100) r`, [E, L]);
const df6 = pf6.ok ? pf6.filas[0].r : null;
check('panel: cuántos pendientes tienen incidencia, desde cuándo y la marca de cada registro', df6?.ok && df6.resumen.con_incidencia === 1
  && df6.resumen.incidencia_desde && df6.registros.find((x) => x.id === vieja.id)?.incidencia === true
  && typeof df6.flujo.fallos_seguidos === 'number', pf6.error || JSON.stringify(df6?.resumen));
check('panel: sigue sin devolver la cadena, el desglose ni la huella completa', df6 && !/"cadena"|"desglose"|"huella"/.test(JSON.stringify(df6)));
await cicloF5();

// Exportación.
const hoy = (await uno(db, `select (now() at time zone 'Europe/Madrid')::date::text d`)).d;
const exportar = async (desde, hasta, parte = 1, usuario = U1, rol = 'authenticated') => {
  const r = await comoPersona(usuario, rol, `select public.abc_verifactu_qa_exportar($1, $2, $3::date, $4::date, $5) r`, [E, L, desde, hasta, parte]);
  return r.ok ? r.filas[0].r : { error: r.error };
};
// El periodo es el año en curso en Madrid (con un año fijo, la prueba fallaba al cambiar de año).
const anio = hoy.slice(0, 4);
const qex = await exportar(`${anio}-01-01`, `${anio}-12-31`);
const totalBd = (await uno(db, `select count(*)::int n from public.abc_verifactu_registros where empresa_id = $1 and entidad_fiscal_id = $2
  and estado = 'ENCADENADO' and (created_at at time zone 'Europe/Madrid')::date between $3::date and $4::date`, [E, ENT, `${anio}-01-01`, `${anio}-12-31`])).n;
check('exportar: todos los registros encadenados del periodo, en orden, en una parte', qex.ok && qex.total === totalBd && qex.total > 0
  && qex.partes === 1 && qex.registros.length === qex.total && qex.registros.every((x, i, a) => i === 0 || Number(x.secuencia) > Number(a[i - 1].secuencia)),
  JSON.stringify({ ok: qex.ok, motivo: qex.motivo, total: qex.total, bd: totalBd, hoy }));
const qxe = qex.ok ? await prepararExportacion(qex).catch((e) => ({ error: e.code || e.message })) : { error: 'sin datos' };
const xsdEx = qxe.xml ? validarConXsd(qxe.xml, 'SuministroLR.xsd') : { ok: false, errores: [qxe.error] };
check('el XML exportado lleva todos los registros (altas, subsanaciones y anulaciones), con sus huellas comprobadas, y pasa el XSD',
  qxe.registros === qex.total && /<sum1:RegistroAnulacion>/.test(qxe.xml) && /<sum1:Subsanacion>S</.test(qxe.xml) && xsdEx.ok, xsdEx.errores?.join(' | '));
check('el XML exportado no lleva sobre SOAP ni marca de incidencia', qxe.xml && !/soapenv|Incidencia/.test(qxe.xml));
check('exportar: cada registro trae su estado y su CSV para el resumen', qex.ok && qex.registros.some((x) => x.estado === 'ACEPTADO' && x.csv));
check('exportar: una parte que no existe', (await exportar(`${anio}-01-01`, `${anio}-12-31`, 2)).motivo === 'PARTE_INEXISTENTE');
check('exportar: periodo al revés o de más de un año', (await exportar('2026-12-31', '2026-01-01')).motivo === 'PERIODO_INVALIDO'
  && (await exportar('2025-01-01', '2026-12-31')).motivo === 'PERIODO_INVALIDO');
check('exportar: un periodo sin registros', (await exportar('2020-01-01', '2020-01-31')).motivo === 'SIN_REGISTROS');
check('exportar: quien solo cobra no puede (SIN_PERMISO); anon tampoco', (await exportar(`${anio}-01-01`, `${anio}-12-31`, 1, U2)).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await exportar(`${anio}-01-01`, `${anio}-12-31`, 1, null, 'anon')).error || ''));
const perm6 = await uno(db, `select
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_aviso_incidencia(text,text)', 'execute') av,
  has_function_privilege('anon', 'public.abc_verifactu_qa_aviso_incidencia(text,text)', 'execute') av_anon,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_exportar(text,text,date,date,integer)', 'execute') qex,
  has_function_privilege('anon', 'public.abc_verifactu_qa_exportar(text,text,date,date,integer)', 'execute') ex_anon,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_registrar_resultado(uuid,jsonb)', 'execute') rr,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') rl,
  has_function_privilege('authenticated', 'private.abc_verifactu_qa_barrido()', 'execute') ba`);
check('aviso y exportar: solo authenticated; lote, resultado y barrido: nadie con sesión', perm6.av && !perm6.av_anon && perm6.qex && !perm6.ex_anon
  && !perm6.rr && !perm6.rl && !perm6.ba, JSON.stringify(perm6));
const mal6 = await intenta(db, `update public.abc_verifactu_envio_estado set incidencia = true, incidencia_desde = null where registro_verifactu_id = $1`, [nueva.id]);
check('la marca de incidencia siempre va con su fecha', !mal6.ok && /abc_verifactu_envio_estado_incidencia_ck/.test(mal6.error), mal6.error);
check('la cadena completa sigue siendo válida', (await cadenaOk()).ok === true);
check('la migración de la fase 5b aplicada dos veces no falla', (await exec(db, MIG5B)).ok && (await uno(db, `select count(*)::int n from cron.job`)).n === 1);

// 14. Fase 6a: datos del QR del ticket (Orden HAC/1177/2024, arts. 20 y 21)
const m6a = await exec(db, MIG6A);
check('la migración de la fase 6a se aplica', m6a.ok, m6a.error);
const qrTicket = async (ventaId, usuario = U2, rol = 'authenticated', local = L) => {
  const r = await comoPersona(usuario, rol, `select public.abc_verifactu_qa_qr_ticket($1, $2, $3::uuid) r`, [E, local, ventaId]);
  return r.ok ? r.filas[0].r : { error: r.error };
};
const ventaDe = async (registroC07) => (await uno(db, `select d.documento_origen_id v from public.abc_c07d_registros_fiscales c
  join public.abc_c05_documentos_emitidos d on d.id = c.documento_id where c.id = $1`, [registroC07])).v;
const c07qr = await emitir(db, venta(7));
const vqr = await ventaDe(c07qr);
const alta6 = await fila(db, c07qr);
const d6 = await qrTicket(vqr);
check('6a: el QR usa exactamente NIF, serie y número, fecha e importe del alta enviada', d6.ok && d6.entorno === 'PRUEBAS'
  && d6.nif === alta6.id_emisor && d6.numserie === alta6.num_serie_factura && d6.fecha === alta6.fecha_expedicion
  && d6.importe === alta6.importe_total && d6.estado_envio === 'PENDIENTE' && d6.anulada === false, JSON.stringify(d6));
check('6a: solo esos datos: ni huella, ni cadena, ni desglose', d6.ok && !/huella|cadena|desglose|cuota/i.test(JSON.stringify(d6)));
check('6a: formatos que admite el QR (DD-MM-AAAA e importe con punto y dos decimales)', /^\d{2}-\d{2}-\d{4}$/.test(d6.fecha ?? '') && /^\d+\.\d{2}$/.test(d6.importe ?? ''));
const ventaAnulada = (await uno(db, `select d.documento_origen_id v from public.abc_verifactu_registros a
  join public.abc_c05_documentos_emitidos d on d.id = a.documento_id
  where a.empresa_id = $1 and a.tipo_registro = 'ANULACION' and a.estado = 'ENCADENADO' limit 1`, [E]))?.v;
const dan = ventaAnulada ? await qrTicket(ventaAnulada) : { ok: false };
check('6a: una factura anulada después conserva su QR y lo indica', dan.ok && dan.anulada === true, JSON.stringify(dan));
const ventaSubsanada = (await uno(db, `select d.documento_origen_id v, o.num_serie_factura n, o.importe_total i from public.abc_verifactu_registros s
  join public.abc_verifactu_registros o on o.documento_id = s.documento_id and o.registro_id is not null
  join public.abc_c05_documentos_emitidos d on d.id = s.documento_id
  where s.empresa_id = $1 and s.subsanacion = 'S' and s.estado = 'ENCADENADO' limit 1`, [E]));
const dsu = ventaSubsanada ? await qrTicket(ventaSubsanada.v) : { ok: false };
check('6a: con subsanación, el QR sigue siendo el del alta original (misma factura)', dsu.ok && dsu.numserie === ventaSubsanada.n && dsu.importe === ventaSubsanada.i, JSON.stringify(dsu));
const c07sin = await emitir(db, { ...venta(8), entidad: ENT_SIN_NIF });
check('6a: sin registro VERI*FACTU encadenado (entidad sin NIF) no hay QR VERI*FACTU', (await qrTicket(await ventaDe(c07sin))).motivo === 'NO_VERIFACTU');
check('6a: una venta que no existe en el local: SIN_DOCUMENTO', (await qrTicket('b0000000-0000-4000-8000-999999999999')).motivo === 'SIN_DOCUMENTO');
check('6a: otro local no ve la venta', (await qrTicket(vqr, U2, 'authenticated', 'OTRO')).motivo === 'SIN_PERMISO');
check('6a: sin capacidad en el local: SIN_PERMISO; anon no puede', (await qrTicket(vqr, '22222222-2222-4222-8222-222222222222')).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await qrTicket(vqr, null, 'anon')).error || ''));
check('6a: quien gestiona el emisor también lo ve', (await qrTicket(vqr, U1)).ok === true);
check('6a: sin venta: PARAMETROS_INVALIDOS', (await qrTicket(null)).motivo === 'PARAMETROS_INVALIDOS');
const perm6a = await uno(db, `select has_function_privilege('authenticated', 'public.abc_verifactu_qa_qr_ticket(text,text,uuid)', 'execute') a,
  has_function_privilege('anon', 'public.abc_verifactu_qa_qr_ticket(text,text,uuid)', 'execute') n`);
check('6a: solo authenticated', perm6a.a && !perm6a.n, JSON.stringify(perm6a));
check('la migración de la fase 6a aplicada dos veces no falla', (await exec(db, MIG6A)).ok);
check('la cadena completa sigue siendo válida tras la fase 6a', (await cadenaOk()).ok === true);

// 15. Fase 6c: identidad completa del sistema informático desde la configuración (no escrita en el código)
const m6b = await exec(db, MIG6B);
check('la migración de la fase 6b se aplica (requisito de la 6c)', m6b.ok, m6b.error);
const m6c = await exec(db, MIG6C);
check('la migración de la fase 6c se aplica', m6c.ok, m6c.error);
check('6c: la migración no lleva ningún NIF ni nombre de productor escrito', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6C)
  && !/insert into private\.abc_verifactu_(fabricante_qa|declaraciones)/i.test(MIG6C));
const sistemaDe = async (entorno) => (await uno(db, `select private.abc_verifactu_sistema_informatico($1) s`, [entorno])).s;
const sis6 = (await uno(db, `select private.abc_verifactu_sistema_actual() s`)).s;
const si6 = await sistemaDe('PRUEBAS');
check('6c: en pruebas, productor del fabricante configurado y sistema del servidor', si6?.nif === 'B12345674' && si6.nombre_razon === 'Fabricante QA SL'
  && si6.nombre_sistema === sis6.nombre && si6.id_sistema === sis6.id && si6.version === sis6.version
  && si6.numero_instalacion === '1' && si6.solo_verifactu === 'S' && si6.multi_ot === 'S' && si6.indicador_multiples_ot === 'S', JSON.stringify(si6));
check('6c: entorno inventado: nulo', (await sistemaDe('OTRO')) === null);
check('6c: producción sin declaración vigente: nulo (no se envía con identidad inventada)', (await sistemaDe('PRODUCCION')) === null);
await exec(db, `update private.abc_verifactu_instalaciones set numero_instalacion = 'QA-7' where entorno = 'PRUEBAS'`);
await emitir(db, venta(9));
await sinEspera();
const enviados6 = [];
const ciclo6c = await procesarCiclo({ reclamar: () => reclamar(), enviar: async (sobre) => { enviados6.push(sobre); return respuestaAeat()(sobre); },
  registrar: (envio, r) => registrar(envio, r) });
const sobre6 = enviados6.at(-1) ?? '';
check('6c: el lote enviado lleva el bloque completo del sistema (versión, instalación y marcas)', ciclo6c.ok !== false
  && sobre6.includes('<sum1:NIF>B12345674</sum1:NIF>') && sobre6.includes(`<sum1:NombreSistemaInformatico>${sis6.nombre.replace('&', '&amp;')}</sum1:NombreSistemaInformatico>`)
  && sobre6.includes(`<sum1:Version>${sis6.version}</sum1:Version>`) && sobre6.includes('<sum1:NumeroInstalacion>QA-7</sum1:NumeroInstalacion>')
  && sobre6.includes('<sum1:TipoUsoPosibleSoloVerifactu>S</sum1:TipoUsoPosibleSoloVerifactu>'), sobre6.slice(0, 200) || JSON.stringify(ciclo6c));
const xsd6 = xsdOk(sobre6);
check('6c: y pasa el XSD oficial', xsd6.ok, xsd6.errores?.join(' | '));
const qex6 = await exportar(`${anio}-01-01`, `${anio}-12-31`);
check('6c: la exportación trae la misma identidad completa', qex6.ok && qex6.sistema_informatico?.numero_instalacion === 'QA-7'
  && qex6.sistema_informatico.version === sis6.version && qex6.sistema_informatico.nif === 'B12345674', JSON.stringify(qex6.sistema_informatico));
const qxe6 = qex6.ok ? await prepararExportacion(qex6).catch((e) => ({ error: e.code || e.message })) : { error: 'sin datos' };
check('6c: el XML exportado lleva la instalación y pasa el XSD', qxe6.xml?.includes('<sum1:NumeroInstalacion>QA-7</sum1:NumeroInstalacion>')
  && validarConXsd(qxe6.xml, 'SuministroLR.xsd').ok, qxe6.error);
await exec(db, `update private.abc_verifactu_instalaciones set numero_instalacion = '1' where entorno = 'PRUEBAS'`);
const malInst = await intenta(db, `update private.abc_verifactu_instalaciones set numero_instalacion = '' where entorno = 'PRUEBAS'`);
const largaInst = await intenta(db, `update private.abc_verifactu_instalaciones set numero_instalacion = repeat('x', 101) where entorno = 'PRUEBAS'`);
check('6c: el número de instalación no puede quedar vacío ni pasar de 100', !malInst.ok && !largaInst.ok);

// Producción: la identidad sale de la declaración responsable vigente de producción (firma el administrador).
const hoy6 = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const datosProd = (productor) => ({ entorno: 'PRODUCCION', sistema: { componentes: 'Componentes de prueba suficientemente largos' },
  productor, firma: { fecha: hoy6, localidad: 'Madrid', pais: 'España' }, anexo: {} });
const insertarProd = (productor, rev, estado = 'VIGENTE') =>
  intenta(db, `insert into private.abc_verifactu_declaraciones(entorno, version_sistema, revision, estado, datos, operation_id, firmada_por)
    select 'PRODUCCION', $1, $2, $3, (private.abc_verifactu_declaracion_normalizar('PRODUCCION', $4::jsonb)) -> 'datos', $5, $6::uuid`,
    [sis6.version, rev, estado, JSON.stringify(datosProd(productor)), `op-prod-6c-${rev}`, U1]);
const pOtro = await insertarProd({ tipo: 'PERSONA_FISICA', nombre: 'Persona Productora Extranjera', otroId: { tipo: '03', numero: 'X1234', pais: 'PT' }, direccion: 'Rua Ficticia 1, Lisboa' }, 1);
check('6c: declaración de producción con identificador extranjero: se guarda', pOtro.ok, pOtro.error);
check('6c: sin NIF español el sistema de producción queda nulo (la AEAT pide NIF del productor)', (await sistemaDe('PRODUCCION')) === null);
await exec(db, `update private.abc_verifactu_declaraciones set estado = 'SUSTITUIDA', sustituida_at = now() where entorno = 'PRODUCCION' and revision = 1`);
const pNif = await insertarProd({ tipo: 'PERSONA_FISICA', nombre: 'Persona Productora De Pruebas', nif: 'b12345674', direccion: 'Calle Ficticia 1, 28001 Madrid' }, 2);
const siP = await sistemaDe('PRODUCCION');
check('6c: con declaración vigente de producción, el productor es el declarado y la versión la del sistema', pNif.ok && siP?.nif === 'B12345674'
  && siP.nombre_razon === 'Persona Productora De Pruebas' && siP.version === sis6.version && siP.numero_instalacion === '1', JSON.stringify(siP) + (pNif.error ?? ''));
check('6c: con declaración de producción, pruebas sigue usando su propia identidad', (await sistemaDe('PRUEBAS'))?.nombre_razon === 'Fabricante QA SL');

// Tipo de productor en la declaración responsable (persona física o entidad).
const firmar6 = (d, op) => comoPersona(U1, 'authenticated', `select public.abc_verifactu_declaracion_firmar($1, $2, 'PRUEBAS', $3::jsonb, $4) r`,
  [E, L, JSON.stringify(d), op]).then((r) => (r.ok ? r.filas[0].r : { error: r.error }));
const datosPru = (tipo) => ({ ...datosProd({ tipo, nombre: 'Persona Productora De Pruebas', nif: 'B12345674', direccion: 'Calle Ficticia 1, 28001 Madrid' }), entorno: 'PRUEBAS' });
const tMal = await firmar6(datosPru('SOCIEDAD'), 'op-tipo-malo-6c');
check('6c: tipo de productor inventado: DATOS_INVALIDOS en h_tipo', tMal.ok === false && tMal.motivo === 'DATOS_INVALIDOS' && tMal.campo === 'h_tipo', JSON.stringify(tMal));
const tPf = await firmar6(datosPru('PERSONA_FISICA'), 'op-tipo-pf-6c');
const leida6 = await comoPersona(U1, 'authenticated', `select public.abc_verifactu_declaracion_leer($1, $2) r`, [E, L]);
const dv6 = leida6.ok ? leida6.filas[0].r.vigentes.PRUEBAS?.datos : null;
check('6c: persona física: se firma y se guarda el tipo', tPf.ok === true && dv6?.productor.tipo === 'PERSONA_FISICA'
  && Object.keys(dv6.productor).sort().join(',') === 'direccion,nif,nombre,otroId,tipo', JSON.stringify(dv6?.productor ?? tPf));
const tSin = await firmar6(datosPru(undefined), 'op-tipo-sin-6c');
check('6c: sin tipo (declaraciones anteriores) sigue valiendo, con tipo vacío', tSin.ok === true && tSin.revision === tPf.revision + 1, JSON.stringify(tSin));

const perm6c = await uno(db, `select has_function_privilege('authenticated', 'private.abc_verifactu_sistema_informatico(text)', 'execute') a,
  has_function_privilege('anon', 'private.abc_verifactu_sistema_informatico(text)', 'execute') n,
  has_function_privilege('service_role', 'private.abc_verifactu_sistema_informatico(text)', 'execute') s,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') ra,
  has_function_privilege('service_role', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') rs,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_exportar(text,text,date,date,integer)', 'execute') ea,
  has_function_privilege('anon', 'public.abc_verifactu_qa_exportar(text,text,date,date,integer)', 'execute') en,
  has_table_privilege('authenticated', 'private.abc_verifactu_instalaciones', 'select') ti`);
check('6c: permisos: la identidad solo para el servidor; reclamar solo service_role; exportar solo authenticated', !perm6c.a && !perm6c.n && perm6c.s
  && !perm6c.ra && perm6c.rs && perm6c.ea && !perm6c.en && !perm6c.ti, JSON.stringify(perm6c));
const inst2 = (await uno(db, `select string_agg(entorno || '=' || numero_instalacion, ',' order by entorno) v from private.abc_verifactu_instalaciones`)).v;
check('la migración de la fase 6c aplicada dos veces no falla y no pisa la instalación', (await exec(db, MIG6C)).ok
  && (await uno(db, `select string_agg(entorno || '=' || numero_instalacion, ',' order by entorno) v from private.abc_verifactu_instalaciones`)).v === inst2
  && inst2 === 'PRODUCCION=1,PRUEBAS=1', inst2);
check('la cadena completa sigue siendo válida tras la fase 6c (la identidad no entra en la huella)', (await cadenaOk()).ok === true);

// 16. Fase 6d: barreras para enviar a la AEAT de producción (opción A: certificado de cada negocio)
const sinAdmin = await exec(db, MIG6D);
check('6d: sin el administrador de la plataforma la migración no se aplica', !sinAdmin.ok && /f6d:/.test(sinAdmin.error), sinAdmin.error);
const ADMIN = '44444444-4444-4444-8444-444444444444';
await exec(db, `create function private.es_admin_plataforma() returns boolean language sql stable as $$ select auth.uid() = '${ADMIN}'::uuid $$`);
const m6d = await exec(db, MIG6D);
check('la migración de la fase 6d se aplica', m6d.ok, m6d.error);
check('6d: la migración no lleva ningún NIF ni certificado ni dirección de la AEAT', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D)
  && !/BEGIN CERTIFICATE|PRIVATE KEY|agenciatributaria|prewww|flqercbgpgmmfaakrwkc/.test(MIG6D));
const como6 = async (usuario, sql, params, rol = 'authenticated') => {
  const r = await comoPersona(usuario, rol, sql, params);
  return r.ok ? r.filas[0].r : { error: r.error };
};
const estadoProd = (u = ADMIN, rol = 'authenticated') => como6(u, `select public.abc_verifactu_prod_estado() r`, [], rol);
const interruptor = (activo, conf, motivo, op, u = ADMIN) =>
  como6(u, `select public.abc_verifactu_prod_interruptor($1, $2, $3, $4) r`, [activo, conf, motivo, op]);
const activar = (ent, nif, ref, op, u = ADMIN, motivo = 'Primer negocio de prueba') =>
  como6(u, `select public.abc_verifactu_prod_activar_obligado($1, $2, $3, $4, $5, $6) r`, [E, ent, nif, ref, motivo, op]);
const desactivar = (ent, op, u = ADMIN) => como6(u, `select public.abc_verifactu_prod_desactivar_obligado($1, $2, $3, $4) r`, [E, ent, 'Prueba de desactivar', op]);
const autorizarProd = (u = ADMIN, ent = ENT) => como6(u, `select public.abc_verifactu_prod_autorizar_envio($1, $2) r`, [E, ent]);
const reclamarProd = async () => (await uno(db, `select public.abc_verifactu_prod_reclamar_lote($1, $2, 1000) r`, [E, ENT])).r;
const enEnvio = async () => (await uno(db, `select count(*)::int n from public.abc_verifactu_envio_estado where estado = 'EN_ENVIO'`)).n;
const envios = async () => (await uno(db, `select count(*)::int n from public.abc_verifactu_envios`)).n;

await emitir(db, venta(10));
await sinEspera();
const enviosAntes = await envios();
const r6a = await reclamarProd();
check('6d: el interruptor general nace APAGADO y no se reclama nada', r6a.ok === false && r6a.motivo === 'PRODUCCION_APAGADA'
  && (await enEnvio()) === 0 && (await envios()) === enviosAntes, JSON.stringify(r6a));
const est0 = await estadoProd();
check('6d: el administrador ve el estado (apagado, sin negocios)', est0.ok && est0.activo === false && est0.obligados.length === 0, JSON.stringify(est0));
check('6d: nadie más ve el estado; anon no puede', (await estadoProd(U1)).motivo === 'SIN_PERMISO' && (await estadoProd(null)).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await estadoProd(ADMIN, 'anon')).error || ''));

// Sin declaración de producción vigente no se puede encender.
await exec(db, `update private.abc_verifactu_declaraciones set estado = 'SUSTITUIDA', sustituida_at = now() where entorno = 'PRODUCCION' and estado = 'VIGENTE'`);
check('6d: sin declaración de producción la identidad no está lista', (await estadoProd()).identidad_lista === false);
check('6d: encender sin declaración de producción: SIN_DECLARACION_PRODUCCION',
  (await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido de prueba', 'op-6d-enc-0')).motivo === 'SIN_DECLARACION_PRODUCCION');
const pv3 = await insertarProd({ tipo: 'PERSONA_FISICA', nombre: 'Persona Productora De Pruebas', nif: 'B12345674', direccion: 'Calle Ficticia 1, 28001 Madrid' }, 3);
check('6d: (andamio) declaración de producción vigente', pv3.ok && (await estadoProd()).identidad_lista === true, pv3.error);
check('6d: encender exige escribir «ACTIVAR PRODUCCION»', (await interruptor(true, 'activar', 'Encendido de prueba', 'op-6d-enc-1')).motivo === 'CONFIRMACION_INCORRECTA');
check('6d: encender exige un motivo', (await interruptor(true, 'ACTIVAR PRODUCCION', ' ', 'op-6d-enc-2')).motivo === 'MOTIVO_REQUERIDO');
check('6d: encender exige una operación', (await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido de prueba', 'x')).motivo === 'PARAMETROS_INVALIDOS');
check('6d: quien no es administrador no enciende', (await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido de prueba', 'op-6d-enc-3', U1)).motivo === 'SIN_PERMISO');
check('6d: nada de lo anterior encendió el interruptor', (await estadoProd()).activo === false);
const enc = await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido de prueba', 'op-6d-enc-ok');
const encRep = await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido de prueba', 'op-6d-enc-ok');
check('6d: el administrador lo enciende; repetir la operación no repite el cambio', enc.ok && enc.activo === true && encRep.replayed === true
  && (await uno(db, `select count(*)::int n from private.abc_verifactu_produccion_eventos where tipo = 'ENCENDER'`)).n === 1, JSON.stringify([enc, encRep]));

const r6b = await reclamarProd();
check('6d: encendido pero sin activar el negocio: no se reclama nada', r6b.motivo === 'OBLIGADO_NO_ACTIVADO' && (await enEnvio()) === 0 && (await envios()) === enviosAntes);
check('6d: activar con un NIF que no es el de la entidad: NIF_NO_COINCIDE', (await activar(ENT, 'B12345674', 'NEG1', 'op-6d-act-1')).motivo === 'NIF_NO_COINCIDE');
check('6d: activar una entidad sin NIF: ENTIDAD_SIN_NIF', (await activar(ENT_SIN_NIF, '89890001K', 'NEG1', 'op-6d-act-2')).motivo === 'ENTIDAD_SIN_NIF');
check('6d: activar una entidad que no existe: ENTIDAD_NO_ENCONTRADA',
  (await activar('e0000000-0000-4000-8000-0000000000ff', '89890001K', 'NEG1', 'op-6d-act-3')).motivo === 'ENTIDAD_NO_ENCONTRADA');
check('6d: referencia de certificado no válida', (await activar(ENT, '89890001K', 'neg-1', 'op-6d-act-4')).motivo === 'CERTIFICADO_REF_INVALIDA');
check('6d: quien no es administrador no activa', (await activar(ENT, '89890001K', 'NEG1', 'op-6d-act-5', U1)).motivo === 'SIN_PERMISO');
const act = await activar(ENT, ' 89890001k ', 'neg1', 'op-6d-act-ok');
check('6d: el administrador activa el negocio escribiendo su NIF (sin importar espacios ni minúsculas)', act.ok && act.certificado_ref === 'NEG1', JSON.stringify(act));
check('6d: (andamio) autorizar el envío manual: solo el administrador', (await autorizarProd()).certificado_ref === 'NEG1' && (await autorizarProd(U1)).motivo === 'SIN_PERMISO');

await sinEspera();
const enviosProd = [];
const cicloProd = await procesarCiclo({ reclamar: () => reclamarProd(), enviar: async (sobre) => { enviosProd.push(sobre); return respuestaAeat()(sobre); },
  registrar: (envio, r) => registrar(envio, r), permitirProduccion: true });
const sobreProd = enviosProd.at(-1) ?? '';
check('6d: con todo en orden sale un lote de producción con la identidad declarada y pasa el XSD', cicloProd.enviado === true && cicloProd.outcome === 'ACCEPTED'
  && sobreProd.includes('<sum1:NombreRazon>Persona Productora De Pruebas</sum1:NombreRazon><sum1:NIF>B12345674</sum1:NIF>') && xsdOk(sobreProd).ok,
  JSON.stringify(cicloProd) + ' ' + (xsdOk(sobreProd).errores ?? []).join(' | '));
check('6d: el lote dice qué certificado usar (la referencia, nunca el certificado)', /NEG1/.test(JSON.stringify(await (async () => {
  await emitir(db, venta(11)); await sinEspera();
  const l = await reclamarProd();
  await registrar(l.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE' });
  return { ref: l.certificado_ref, entorno: l.entorno };
})())));

await exec(db, `update public.entidades_fiscales set identificador_fiscal = 'B12345674' where id = '${ENT}'`);
await sinEspera();
check('6d: si cambia el NIF de la entidad después de activarla, deja de enviarse', (await reclamarProd()).motivo === 'NIF_CAMBIADO' && (await enEnvio()) === 0);
await exec(db, `update public.entidades_fiscales set identificador_fiscal = '89890001K' where id = '${ENT}'`);
const des = await desactivar(ENT, 'op-6d-des-ok');
check('6d: desactivar el negocio corta el envío', des.ok && (await reclamarProd()).motivo === 'OBLIGADO_NO_ACTIVADO');
const est1 = await estadoProd();
check('6d: el estado muestra solo el final del NIF', est1.obligados[0]?.nif_final === '01K' && est1.obligados[0].estado === 'DESACTIVADO'
  && !JSON.stringify(est1).includes('89890001K'), JSON.stringify(est1));
check('6d: desactivar un negocio no activado: OBLIGADO_NO_ACTIVADO', (await desactivar(ENT_SIN_NIF, 'op-6d-des-2')).motivo === 'OBLIGADO_NO_ACTIVADO');
check('6d: la migración aplicada dos veces no falla ni apaga ni borra nada', (await exec(db, MIG6D)).ok && (await estadoProd()).activo === true
  && (await estadoProd()).obligados.length === 1);
const apa = await interruptor(false, null, 'Apagado de prueba', 'op-6d-apa-ok');
check('6d: apagar no pide confirmación escrita y corta todo', apa.ok && (await reclamarProd()).motivo === 'PRODUCCION_APAGADA'
  && (await autorizarProd()).motivo === 'PRODUCCION_APAGADA');
const perm6d = await uno(db, `select has_function_privilege('authenticated', 'public.abc_verifactu_prod_reclamar_lote(text,uuid,integer)', 'execute') ra,
  has_function_privilege('service_role', 'public.abc_verifactu_prod_reclamar_lote(text,uuid,integer)', 'execute') rs,
  has_function_privilege('anon', 'public.abc_verifactu_prod_interruptor(boolean,text,text,text)', 'execute') ia,
  has_function_privilege('authenticated', 'private.abc_verifactu_prod_listo(text,uuid)', 'execute') la,
  has_table_privilege('authenticated', 'private.abc_verifactu_obligados_produccion', 'select') ta,
  has_table_privilege('authenticated', 'private.abc_verifactu_produccion', 'select') tb`);
check('6d: permisos: el lote solo para el servidor; tablas cerradas; anon no toca nada', !perm6d.ra && perm6d.rs && !perm6d.ia && !perm6d.la && !perm6d.ta && !perm6d.tb, JSON.stringify(perm6d));
check('la cadena completa sigue siendo válida tras la fase 6d', (await cadenaOk()).ok === true);

// 17. Fase 6d (parte 2): estado de producción por local para la pantalla y entidades simuladas
const m6d2 = await exec(db, MIG6D2);
check('la migración de la fase 6d-2 se aplica', m6d2.ok, m6d2.error);
check('6d-2: la migración no lleva ningún NIF ni certificado ni dirección de la AEAT', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D2)
  && !/BEGIN CERTIFICATE|PRIVATE KEY|agenciatributaria|prewww|flqercbgpgmmfaakrwkc/.test(MIG6D2));
const estLocal = (u = ADMIN, local = L, rol = 'authenticated') => como6(u, `select public.abc_verifactu_prod_estado_local($1, $2) r`, [E, local], rol);
const el0 = await estLocal();
check('6d-2: el administrador ve el estado del local (apagado, negocio desactivado, por qué no se envía)', el0.ok && el0.activo === false
  && el0.entidad?.entidad_fiscal_id === ENT && el0.entidad.nif_final === '01K' && el0.entidad.tiene_nif === true && el0.entidad.simulada === true
  && el0.obligado?.estado === 'DESACTIVADO' && el0.listo?.motivo === 'PRODUCCION_APAGADA' && el0.identidad_lista === true
  && typeof el0.resumen?.pendientes === 'number' && el0.eventos.length >= 1 && el0.eventos.length <= 5, JSON.stringify(el0));
check('6d-2: el estado del local no muestra el NIF completo', !JSON.stringify(el0).includes('89890001K'));
check('6d-2: nadie más ve el estado del local; anon no puede', (await estLocal(U1)).motivo === 'SIN_PERMISO' && (await estLocal(null)).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await estLocal(ADMIN, L, 'anon')).error || ''));
check('6d-2: un local sin entidad fiscal: SIN_ENTIDAD_FISCAL', (await estLocal(ADMIN, 'OTRO-LOCAL')).motivo === 'SIN_ENTIDAD_FISCAL');
check('6d-2: una entidad simulada no se puede activar para producción', (await activar(ENT, '89890001K', 'NEG1', 'op-6d2-act-sim')).motivo === 'ENTIDAD_SIMULADA');
await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido 6d-2', 'op-6d2-enc');
await exec(db, `update public.entidades_fiscales set simulada = false where id = '${ENT}'`);
const act2 = await activar(ENT, '89890001K', 'NEG1', 'op-6d2-act-ok');
const el1 = await estLocal();
check('6d-2: con la entidad real, encendido y activado: listo para enviar con su certificado', act2.ok && el1.activo === true && el1.obligado.estado === 'ACTIVO'
  && el1.obligado.nif_coincide === true && el1.listo?.ok === true && el1.listo.certificado_ref === 'NEG1' && el1.eventos[0]?.tipo === 'ACTIVAR_OBLIGADO', JSON.stringify(el1));
await exec(db, `update public.entidades_fiscales set simulada = true where id = '${ENT}'`);
await sinEspera();
check('6d-2: si la entidad vuelve a ser simulada, no se reclama nada', (await reclamarProd()).motivo === 'ENTIDAD_SIMULADA' && (await enEnvio()) === 0
  && (await estLocal()).listo?.motivo === 'ENTIDAD_SIMULADA');
await interruptor(false, null, 'Apagado 6d-2', 'op-6d2-apa');
await desactivar(ENT, 'op-6d2-des');
check('6d-2: la migración aplicada dos veces no falla', (await exec(db, MIG6D2)).ok && (await estLocal()).activo === false);
const perm6d2 = await uno(db, `select has_function_privilege('anon', 'public.abc_verifactu_prod_estado_local(text,text)', 'execute') ea,
  has_function_privilege('authenticated', 'private.abc_verifactu_prod_listo(text,uuid)', 'execute') la`);
check('6d-2: permisos: anon no ve el estado; la comprobación interna sigue cerrada', !perm6d2.ea && !perm6d2.la, JSON.stringify(perm6d2));
check('la cadena completa sigue siendo válida tras la fase 6d-2', (await cadenaOk()).ok === true);

// 18. Fase 6d (parte 3): separación pruebas/producción, QR de producción y envío automático de producción
const m6d3 = await exec(db, MIG6D3);
check('la migración de la fase 6d-3 se aplica', m6d3.ok, m6d3.error);
const tokenProd = (await uno(db, `select decrypted_secret t from vault.decrypted_secrets where name = 'verifactu_prod_auto_token'`))?.t;
check('6d-3: el token del aviso de producción se genera en Vault (64) y no está en la migración; sin NIF ni claves escritas',
  /^[0-9a-f]{64}$/.test(tokenProd ?? '') && !MIG6D3.includes(tokenProd) && tokenProd !== token
  && !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D3) && !/eyJ[a-zA-Z0-9_-]{20,}|sb_publishable_|sb_secret_|BEGIN CERTIFICATE|PRIVATE KEY|flqercbgpgmmfaakrwkc|qjqorixtkilwsndqayyx/.test(MIG6D3));
const perm6d3 = await uno(db, `select to_regprocedure('private.abc_verifactu_cola_reclamar_lote(text,uuid,integer)') is not null nucleo,
  has_function_privilege('service_role', 'private.abc_verifactu_cola_reclamar_lote(text,uuid,integer)', 'execute') ns,
  has_function_privilege('service_role', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') qs,
  has_function_privilege('authenticated', 'public.abc_verifactu_qa_reclamar_lote(text,uuid,integer)', 'execute') qa,
  has_function_privilege('service_role', 'public.abc_verifactu_prod_validar_auto(text,text,uuid)', 'execute') vs,
  has_function_privilege('authenticated', 'public.abc_verifactu_prod_validar_auto(text,text,uuid)', 'execute') va`);
check('6d-3: el núcleo de la cola pasa a private (nadie lo llama de fuera); la entrada de pruebas y el aviso, solo el servidor',
  perm6d3.nucleo && !perm6d3.ns && perm6d3.qs && !perm6d3.qa && perm6d3.vs && !perm6d3.va, JSON.stringify(perm6d3));
const reclamarQa = async () => (await uno(db, `select public.abc_verifactu_qa_reclamar_lote($1, $2, 1000) r`, [E, ENT])).r;

// Negocio sin activar: pruebas sigue igual.
const c18a = await emitir(db, venta(18));
await sinEspera();
const l18a = await reclamarQa();
check('6d-3: un negocio sin activar sigue enviándose a pruebas', l18a.ok === true && l18a.entorno === 'PRUEBAS', JSON.stringify(l18a).slice(0, 200));
await registrar(l18a.envio_id, { nivel: 'ENVIO', outcome: 'ACCEPTED', registros: [] });
check('6d-3: QR de un negocio sin activar: pruebas', (await qrTicket(await ventaDe(c18a))).entorno === 'PRUEBAS');

// Negocio activado para producción.
await exec(db, `update public.entidades_fiscales set simulada = false where id = '${ENT}'`);
const act3 = await activar(ENT, '89890001K', 'NEG1', 'op-6d3-act');
const c18b = await emitir(db, venta(19));
await sinEspera();
check('6d-3: (andamio) negocio activado con el interruptor apagado', act3.ok && (await estLocal()).activo === false);
const l18b = await reclamarQa();
check('6d-3: la cola de pruebas rechaza un negocio activado para producción sin tocar nada', l18b.ok === false && l18b.motivo === 'ENTIDAD_EN_PRODUCCION'
  && (await enEnvio()) === 0, JSON.stringify(l18b));
await exec(db, `insert into private.abc_verifactu_auto_qa(empresa_id, entidad_fiscal_id, activo) values ('${E}', '${ENT}', true)
  on conflict (empresa_id, entidad_fiscal_id) do update set activo = true, ultimo_aviso_at = null`);
check('6d-3: el aviso automático de pruebas no avisa a un negocio de producción',
  (await uno(db, `select private.abc_verifactu_qa_auto_listo($1, $2) r`, [E, ENT])).r === false);
await exec(db, `update private.abc_verifactu_auto_qa set activo = false`);
const q18b = await qrTicket(await ventaDe(c18b));
check('6d-3: QR de un negocio activado: producción (aunque el interruptor esté apagado), con los datos del alta', q18b.ok && q18b.entorno === 'PRODUCCION'
  && q18b.nif === '89890001K', JSON.stringify(q18b));
await exec(db, `update public.entidades_fiscales set identificador_fiscal = 'B12345674' where id = '${ENT}'`);
check('6d-3: si su activación no cuadra (NIF cambiado), no hay QR hasta arreglarlo', (await qrTicket(await ventaDe(c18b))).motivo === 'PRODUCCION_NO_LISTA');
await exec(db, `update public.entidades_fiscales set identificador_fiscal = '89890001K' where id = '${ENT}'`);

// Envío automático de producción: sin configurar (como en QA) no avisa a nadie.
const llamadas6d3 = async () => (await uno(db, `select count(*)::int n from net.llamadas`)).n;
await interruptor(true, 'ACTIVAR PRODUCCION', 'Encendido 6d-3', 'op-6d3-enc');
const ll0 = await llamadas6d3();
await emitir(db, venta(20));
check('6d-3: sin la dirección del trabajador y la clave en Vault no se avisa a nadie', (await llamadas6d3()) === ll0
  && (await estLocal()).auto?.configurado === false
  && (await uno(db, `select private.abc_verifactu_prod_barrido() r`)).r === 0);
check('6d-3: el barrido de producción queda programado cada minuto',
  (await uno(db, `select schedule, command from cron.job where jobname = 'verifactu-prod-barrido'`))?.command === 'select private.abc_verifactu_prod_barrido()');
await exec(db, `select vault.create_secret('https://abcdefghijklmnopqrst.supabase.co/functions/v1/verifactu-worker', 'verifactu_prod_url_trabajador', 'prueba');
  select vault.create_secret(repeat('p', 40), 'verifactu_prod_clave_publica', 'prueba')`);
check('6d-3: con la configuración guardada en Vault queda configurado', (await estLocal()).auto?.configurado === true);
await sinEspera();
await emitir(db, venta(21));
const aviso6d3 = await uno(db, `select url, body, headers from net.llamadas order by id desc limit 1`);
check('6d-3: tras una venta de un negocio listo se avisa al trabajador de producción con el token de Vault', (await llamadas6d3()) === ll0 + 1
  && aviso6d3.url === 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/verifactu-worker' && aviso6d3.body.modo === 'AUTOMATICO'
  && aviso6d3.body.entidadFiscalId === ENT && aviso6d3.body.origen === 'VENTA' && aviso6d3.headers['x-verifactu-auto'] === tokenProd, JSON.stringify(aviso6d3));
await emitir(db, venta(22));
check('6d-3: no se repite el aviso en menos de 10 s', (await llamadas6d3()) === ll0 + 1 && (await estLocal()).auto?.ultimo_aviso_origen === 'VENTA');
await exec(db, `update private.abc_verifactu_obligados_produccion set ultimo_aviso_at = now() - interval '11 seconds'`);
check('6d-3: el barrido avisa a los negocios listos con registros pendientes', (await uno(db, `select private.abc_verifactu_prod_barrido() r`)).r === 1
  && (await uno(db, `select body from net.llamadas order by id desc limit 1`)).body.origen === 'BARRIDO');
const validarProd = async (tk) => (await uno(db, `select public.abc_verifactu_prod_validar_auto($1, $2, $3) r`, [tk, E, ENT])).r;
check('6d-3: el trabajador valida el aviso: token correcto y negocio listo → certificado', (await validarProd(tokenProd)).certificado_ref === 'NEG1'
  && (await validarProd('x'.repeat(64))).motivo === 'TOKEN_NO_VALIDO' && (await validarProd(null)).motivo === 'TOKEN_NO_VALIDO');
const lp = await reclamarProd();
check('6d-3: el lote de producción sigue saliendo (con el núcleo de la cola)', lp.ok === true && lp.entorno === 'PRODUCCION' && lp.certificado_ref === 'NEG1', JSON.stringify(lp).slice(0, 200));
await registrar(lp.envio_id, { nivel: 'ENVIO', outcome: 'RETRYABLE' });
await interruptor(false, null, 'Apagado 6d-3', 'op-6d3-apa');
await exec(db, `update private.abc_verifactu_obligados_produccion set ultimo_aviso_at = null`);
await sinEspera();
check('6d-3: con el interruptor apagado ni se avisa ni se valida', (await uno(db, `select private.abc_verifactu_prod_barrido() r`)).r === 0
  && (await validarProd(tokenProd)).motivo === 'PRODUCCION_APAGADA');

// Base solo de producción (se activará al llevar el motor a producción).
await desactivar(ENT, 'op-6d3-des');
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = true`);
check('6d-3: en una base solo de producción nada va a pruebas y un negocio sin activar no tiene QR VERI*FACTU',
  (await reclamarQa()).motivo === 'SOLO_PRODUCCION' && (await qrTicket(await ventaDe(c18a))).motivo === 'SIN_ACTIVAR_PRODUCCION'
  && (await uno(db, `select private.abc_verifactu_qa_auto_listo($1, $2) r`, [E, ENT])).r === false);
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = false;
  update public.entidades_fiscales set simulada = true where id = '${ENT}'`);
const m6d3b = await exec(db, MIG6D3);
check('6d-3: la migración aplicada dos veces no falla ni cambia el token ni duplica el barrido', m6d3b.ok
  && (await uno(db, `select decrypted_secret t from vault.decrypted_secrets where name = 'verifactu_prod_auto_token'`)).t === tokenProd
  && (await uno(db, `select count(*)::int n from cron.job where jobname = 'verifactu-prod-barrido'`)).n === 1
  && (await reclamarQa()).ok !== undefined, m6d3b.error);
check('la cadena completa sigue siendo válida tras la fase 6d-3', (await cadenaOk()).ok === true);

// 19. Fase 6d (parte 4): en una base solo de producción, solo los negocios activados generan registros
const m6d4 = await exec(db, MIG6D4);
check('6d-4: la migración se aplica', m6d4.ok, m6d4.error);
const regsDe = async () => (await uno(db, `select count(*)::int n from public.abc_verifactu_registros where empresa_id = $1 and entidad_fiscal_id = $2`, [E, ENT])).n;
const r19a = await regsDe();
await emitir(db, venta(23));
check('6d-4: en QA (no solo producción) la venta sigue generando su registro', (await regsDe()) === r19a + 1);
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = true`);
const r19b = await regsDe();
await emitir(db, venta(24));
check('6d-4: solo producción y negocio sin activar: la venta no genera registro VERI*FACTU (ni nada pendiente de enviar)', (await regsDe()) === r19b);
await exec(db, `update public.entidades_fiscales set simulada = false where id = '${ENT}'`);
const act19 = await activar(ENT, '89890001K', 'NEG1', 'op-6d4-act');
await emitir(db, venta(25));
check('6d-4: al activarlo, sus ventas vuelven a generar registro y la cadena sigue válida', act19.ok && (await regsDe()) === r19b + 1
  && (await cadenaOk()).ok === true, JSON.stringify(act19));
await desactivar(ENT, 'op-6d4-des');
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = false;
  update public.entidades_fiscales set simulada = true where id = '${ENT}'`);
check('6d-4: la migración aplicada dos veces no falla', (await exec(db, MIG6D4)).ok);

// 20. Fase 6d (parte 5): exportación de los registros de producción
const m6d5 = await exec(db, MIG6D5);
check('6d-5: la migración se aplica', m6d5.ok, m6d5.error);
const negocio = (u = U1, rol = 'authenticated') => como6(u, `select public.abc_verifactu_prod_negocio($1, $2) r`, [E, L], rol);
const exportarProd = (desde, hasta, parte = 1, u = U1, rol = 'authenticated') =>
  como6(u, `select public.abc_verifactu_prod_exportar($1, $2, $3::date, $4::date, $5) r`, [E, L, desde, hasta, parte], rol);
const n20a = await negocio();
check('6d-5: el negocio ve si está activado para producción (desactivado, pero lo estuvo)', n20a.ok && n20a.en_produccion === false && n20a.alguna_vez === true, JSON.stringify(n20a));
check('6d-5: quien solo cobra no lo ve; anon tampoco', (await negocio(U2)).motivo === 'SIN_PERMISO' && /permission denied/.test((await negocio(null, 'anon')).error || ''));
await exec(db, `update public.entidades_fiscales set simulada = false where id = '${ENT}'`);
const act20 = await activar(ENT, '89890001K', 'NEG1', 'op-6d5-act');
await emitir(db, venta(26));
check('6d-5: (andamio) negocio activado de nuevo', act20.ok && (await negocio()).en_produccion === true && (await negocio(ADMIN)).ok === true);
check('6d-5: la exportación de pruebas ya no exporta un negocio de producción', (await exportar(`${anio}-01-01`, `${anio}-12-31`)).motivo === 'ENTIDAD_EN_PRODUCCION');
const px = await exportarProd(`${anio}-01-01`, `${anio}-12-31`);
check('6d-5: en QA solo exporta los registros creados desde la activación, con la identidad de producción', px.ok && px.entorno === 'PRODUCCION'
  && px.total === 1 && px.registros.length === 1 && px.sistema_informatico?.nif, JSON.stringify(px).slice(0, 300));
const pxe = px.ok ? await prepararExportacion(px, { permitirProduccion: true }).catch((e) => ({ error: e.code || e.message })) : { error: 'sin datos' };
const xsd20 = pxe.xml ? validarConXsd(pxe.xml, 'SuministroLR.xsd') : { ok: false, errores: [pxe.error] };
check('6d-5: el XML de producción se construye con permiso y pasa el XSD', pxe.registros === 1 && xsd20.ok, xsd20.errores?.join(' | '));
const sinPermiso20 = px.ok ? await prepararExportacion(px).then(() => 'construido', (e) => e.code || e.message) : 'sin datos';
check('6d-5: sin el permiso de producción el módulo no construye el XML', sinPermiso20 !== 'construido', sinPermiso20);
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = true`);
const totalEnt = (await uno(db, `select count(*)::int n from public.abc_verifactu_registros where empresa_id = $1 and entidad_fiscal_id = $2
  and estado = 'ENCADENADO' and (created_at at time zone 'Europe/Madrid')::date between $3::date and $4::date`, [E, ENT, `${anio}-01-01`, `${anio}-12-31`])).n;
const px2 = await exportarProd(`${anio}-01-01`, `${anio}-12-31`, 1, ADMIN);
check('6d-5: en una base solo de producción exporta todos los registros del negocio (y la de pruebas se niega)', px2.ok && px2.total === totalEnt
  && (await exportar(`${anio}-01-01`, `${anio}-12-31`)).motivo === 'SOLO_PRODUCCION', JSON.stringify({ total: px2.total, totalEnt, motivo: px2.motivo }));
check('6d-5: quien solo cobra no puede exportar; anon tampoco; periodo inválido', (await exportarProd(`${anio}-01-01`, `${anio}-12-31`, 1, U2)).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await exportarProd(`${anio}-01-01`, `${anio}-12-31`, 1, null, 'anon')).error || '')
  && (await exportarProd('2026-12-31', '2026-01-01')).motivo === 'PERIODO_INVALIDO');
await desactivar(ENT, 'op-6d5-des');
await exec(db, `update private.abc_verifactu_produccion set solo_produccion = false;
  update public.entidades_fiscales set simulada = true where id = '${ENT}'`);
await exec(db, `create temp table obligados_copia as select * from private.abc_verifactu_obligados_produccion;
  delete from private.abc_verifactu_obligados_produccion`);
check('6d-5: un negocio que nunca se activó para producción no exporta nada de producción', (await exportarProd(`${anio}-01-01`, `${anio}-12-31`)).motivo === 'NO_PRODUCCION'
  && (await negocio()).alguna_vez === false);
await exec(db, `insert into private.abc_verifactu_obligados_produccion select * from obligados_copia`);
check('6d-5: la migración aplicada dos veces no falla', (await exec(db, MIG6D5)).ok);

// 21. Fase 6d (parte 6): producción también desde la consola de la plataforma (el administrador no es de ningún negocio)
const sinLocales = await exec(db, MIG6D6);
check('6d-6: sin la tabla de locales la migración no se aplica', !sinLocales.ok && /f6d6:/.test(sinLocales.error), sinLocales.error);
await exec(db, `create table public.locales (id text primary key, empresa_id text not null, nombre text, activo boolean, created_at timestamptz default now(), datos jsonb);
  insert into public.locales(id, empresa_id, nombre, activo) values ('${L}', '${E}', 'Local "Centro" <b>', true), ('LOC-VF3-CERRADO', '${E}', 'Antiguo', false),
    ('LOC-OTRA', 'EMP-OTRA', 'De otra empresa', true)`);
const m6d6 = await exec(db, MIG6D6);
check('6d-6: la migración se aplica', m6d6.ok, m6d6.error);
check('6d-6: la migración no lleva ningún NIF ni certificado ni dirección de la AEAT', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D6)
  && !/BEGIN CERTIFICATE|PRIVATE KEY|agenciatributaria|prewww|flqercbgpgmmfaakrwkc|qjqorixtkilwsndqayyx/.test(MIG6D6));
const locales21 = (u = ADMIN, emp = E, rol = 'authenticated') => como6(u, `select public.plataforma_listar_locales($1) r`, [emp], rol);
const lc = await locales21();
check('6d-6: el administrador ve los locales de la empresa (activos primero), solo id, nombre y si está activo', lc.ok && lc.locales.length === 2
  && lc.locales[0].id === L && lc.locales[0].activo === true && lc.locales[1].activo === false
  && lc.locales.every((x) => Object.keys(x).sort().join() === 'activo,id,nombre'), JSON.stringify(lc));
check('6d-6: no mezcla locales de otra empresa', !JSON.stringify(lc).includes('LOC-OTRA'));
check('6d-6: nadie más ve los locales; anon no puede; empresa vacía o enorme se rechaza', (await locales21(U1)).motivo === 'SIN_PERMISO'
  && (await locales21(null)).motivo === 'SIN_PERMISO' && /permission denied/.test((await locales21(ADMIN, E, 'anon')).error || '')
  && (await locales21(ADMIN, '')).motivo === 'PARAMETROS_INVALIDOS' && (await locales21(ADMIN, 'x'.repeat(201))).motivo === 'PARAMETROS_INVALIDOS');
const leer21 = (u, local = L) => como6(u, `select public.abc_verifactu_declaracion_leer($1, $2) r`, [E, local]);
const dAdmin = await leer21(ADMIN, 'LOC-VF3-CERRADO');
check('6d-6: el administrador lee las declaraciones sin permisos en el local y solo puede firmar la de producción', dAdmin.ok === true
  && dAdmin.puede_firmar?.PRODUCCION === true && dAdmin.puede_firmar?.PRUEBAS === false && Array.isArray(dAdmin.historial), JSON.stringify(dAdmin).slice(0, 300));
check('6d-6: los demás, igual que antes: con permisos sí, sin sesión no', (await leer21(U1)).ok === true && (await leer21(null)).motivo === 'SIN_PERMISO');
check('6d-6: quien no es administrador ni tiene permisos en el local sigue sin poder leerlas', (await leer21('55555555-5555-4555-8555-555555555555')).motivo === 'SIN_PERMISO');
const perm6d6 = await uno(db, `select has_function_privilege('anon', 'public.plataforma_listar_locales(text)', 'execute') a,
  has_function_privilege('authenticated', 'public.plataforma_listar_locales(text)', 'execute') b`);
check('6d-6: permisos: anon no puede listar locales; las sesiones sí (y el servidor decide)', !perm6d6.a && perm6d6.b, JSON.stringify(perm6d6));
check('6d-6: la migración aplicada dos veces no falla', (await exec(db, MIG6D6)).ok && (await locales21()).ok === true);
check('la cadena completa sigue siendo válida tras la fase 6d-6', (await cadenaOk()).ok === true);

// 22. Fase 6d (parte 7): datos fiscales reales de la entidad (hasta ahora toda entidad nacía simulada y no había forma de cambiarlo)
const m6d7 = await exec(db, MIG6D7);
check('6d-7: la migración se aplica', m6d7.ok, m6d7.error);
check('6d-7: la migración no lleva ningún NIF ni certificado ni dirección de la AEAT', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D7)
  && !/BEGIN CERTIFICATE|PRIVATE KEY|agenciatributaria|prewww|flqercbgpgmmfaakrwkc|qjqorixtkilwsndqayyx/.test(MIG6D7));
const nifOk = async (v) => (await uno(db, `select private.abc_verifactu_nif_valido($1) r`, [v])).r;
const buenos = await Promise.all(['12345678Z', 'X1234567L', 'Z1234567R', 'B12345674', 'b-1234567 4', '89890001K'].map(nifOk));
const malos = await Promise.all(['12345678A', 'B12345675', 'QA-A2-TEST', '', null, '1234567Z', 'I12345674'].map(nifOk));
check('6d-7: NIF, NIE y CIF con control: los buenos pasan (con espacios o guiones también) y los malos no', buenos.every((x) => x === true) && malos.every((x) => x === false),
  JSON.stringify({ buenos, malos }));
const entidad22 = (real, ent, nombre, nif, op, u = ADMIN, motivo = 'Datos del titular, con su autorización', rol = 'authenticated') =>
  como6(u, `select public.abc_verifactu_prod_entidad_fiscal($1, $2, $3, $4, $5, $6, $7) r`, [E, ent, real, nombre, nif, motivo, op], rol);
const fila22 = async (ent) => uno(db, `select nombre_legal, identificador_fiscal, simulada, version from public.entidades_fiscales where id = $1`, [ent]);
const eventos22 = async (tipo) => (await uno(db, `select count(*)::int n from private.abc_verifactu_produccion_eventos where tipo = $1`, [tipo])).n;
check('6d-7: solo el administrador: los demás SIN_PERMISO; anon no puede; sin motivo no', (await entidad22(true, ENT_SIN_NIF, 'Chocolatería De Ejemplo SL', 'B12345674', 'op-6d7-u1', U1)).motivo === 'SIN_PERMISO'
  && (await entidad22(true, ENT_SIN_NIF, 'Chocolatería De Ejemplo SL', 'B12345674', 'op-6d7-null', null)).motivo === 'SIN_PERMISO'
  && /permission denied/.test((await entidad22(true, ENT_SIN_NIF, 'X SL', 'B12345674', 'op-6d7-anon', ADMIN, 'Motivo', 'anon')).error || '')
  && (await entidad22(true, ENT_SIN_NIF, 'Chocolatería De Ejemplo SL', 'B12345674', 'op-6d7-mot', ADMIN, ' ')).motivo === 'MOTIVO_REQUERIDO');
check('6d-7: NIF con el control mal o razón social vacía se rechazan, y la entidad no cambia',
  (await entidad22(true, ENT_SIN_NIF, 'Chocolatería De Ejemplo SL', 'B12345675', 'op-6d7-nifmal')).motivo === 'NIF_INVALIDO'
  && (await entidad22(true, ENT_SIN_NIF, ' ', 'B12345674', 'op-6d7-nommal')).motivo === 'NOMBRE_INVALIDO'
  && (await fila22(ENT_SIN_NIF)).simulada === true && (await fila22(ENT_SIN_NIF)).identificador_fiscal === null);
const r22 = await entidad22(true, ENT_SIN_NIF, '  Chocolatería   De Ejemplo SL ', 'b-1234567 4', 'op-6d7-real');
const f22 = await fila22(ENT_SIN_NIF);
check('6d-7: el administrador escribe la razón social y el NIF y la entidad pasa a real', r22.ok && r22.simulada === false && r22.nif_final === '674'
  && f22.simulada === false && f22.identificador_fiscal === 'B12345674' && f22.nombre_legal === 'Chocolatería De Ejemplo SL', JSON.stringify({ r22, f22 }));
const ev22 = await uno(db, `select resultado::text t, motivo, actor from private.abc_verifactu_produccion_eventos where operation_id = 'op-6d7-real'`);
check('6d-7: queda en el registro de cambios con su motivo, sin el NIF completo', ev22?.motivo === 'Datos del titular, con su autorización'
  && ev22.actor === ADMIN && !ev22.t.includes('B12345674'), JSON.stringify(ev22));
const rep22 = await entidad22(true, ENT_SIN_NIF, 'Otra SL', '12345678Z', 'op-6d7-real');
check('6d-7: repetir la misma operación devuelve lo mismo y no cambia nada', rep22.replayed === true && (await fila22(ENT_SIN_NIF)).identificador_fiscal === 'B12345674'
  && (await eventos22('ENTIDAD_REAL')) === 1);
const est22 = await estLocal();
check('6d-7: la entidad con registros encadenados no puede cambiar de NIF ni de razón social',
  (await entidad22(true, ENT, 'Bar "Peña" & Cía SL', 'B12345674', 'op-6d7-otro-nif')).motivo === 'ENTIDAD_CON_REGISTROS'
  && (await entidad22(true, ENT, 'Otro nombre SL', '89890001K', 'op-6d7-otro-nom')).motivo === 'ENTIDAD_CON_REGISTROS'
  && (await fila22(ENT)).simulada === true, JSON.stringify(est22.entidad));
const r22b = await entidad22(true, ENT, 'Bar "Peña" & Cía SL', '89890001K', 'op-6d7-ent');
check('6d-7: con los mismos datos que su cadena sí se marca como real (y la pantalla lo ve)', r22b.ok && (await fila22(ENT)).simulada === false
  && (await estLocal()).entidad?.simulada === false, JSON.stringify(r22b));
const act22 = await activar(ENT, '89890001K', 'NEG1', 'op-6d7-act');
check('6d-7: con el negocio activado no se puede tocar la entidad (ni volver a simulada)', act22.ok
  && (await entidad22(false, ENT, null, null, 'op-6d7-sim-activo')).motivo === 'OBLIGADO_ACTIVO'
  && (await entidad22(true, ENT, 'Bar "Peña" & Cía SL', '89890001K', 'op-6d7-real-activo')).motivo === 'OBLIGADO_ACTIVO', JSON.stringify(act22));
await desactivar(ENT, 'op-6d7-des');
const sim22 = await entidad22(false, ENT, null, null, 'op-6d7-sim');
check('6d-7: desactivado el negocio, se puede volver a simulada y queda registrado', sim22.ok && sim22.simulada === true && (await fila22(ENT)).simulada === true
  && (await eventos22('ENTIDAD_SIMULADA')) === 1 && (await fila22(ENT)).identificador_fiscal === '89890001K', JSON.stringify(sim22));
check('6d-7: la pantalla del administrador ve el cambio en «Últimos cambios»', ((await estLocal()).eventos || []).some((e) => e.tipo === 'ENTIDAD_SIMULADA'));
check('6d-7: entidad de otra empresa o inexistente: ENTIDAD_NO_ENCONTRADA', (await entidad22(false, '00000000-0000-4000-8000-000000000999', null, null, 'op-6d7-nada')).motivo === 'ENTIDAD_NO_ENCONTRADA');
const perm6d7 = await uno(db, `select has_function_privilege('anon', 'public.abc_verifactu_prod_entidad_fiscal(text,uuid,boolean,text,text,text,text)', 'execute') a,
  has_function_privilege('authenticated', 'public.abc_verifactu_prod_entidad_fiscal(text,uuid,boolean,text,text,text,text)', 'execute') b,
  has_function_privilege('authenticated', 'private.abc_verifactu_nif_valido(text)', 'execute') c`);
check('6d-7: permisos: anon no; las sesiones sí (y el servidor decide); la comprobación del NIF es interna', !perm6d7.a && perm6d7.b && !perm6d7.c, JSON.stringify(perm6d7));
check('6d-7: la migración aplicada dos veces no falla', (await exec(db, MIG6D7)).ok);
check('la cadena completa sigue siendo válida tras la fase 6d-7', (await cadenaOk()).ok === true);

// 23. Fase 6d (parte 8): el ticket imprime el mismo emisor que el registro (antes salía de la configuración)
const m6d8 = await exec(db, MIG6D8);
check('6d-8: la migración se aplica', m6d8.ok, m6d8.error);
check('6d-8: la migración no lleva ningún NIF ni certificado ni dirección de la AEAT', !/'(?=[A-Z0-9]*\d)[A-Z0-9]{9}'/.test(MIG6D8)
  && !/BEGIN CERTIFICATE|PRIVATE KEY|agenciatributaria|prewww|flqercbgpgmmfaakrwkc|qjqorixtkilwsndqayyx/.test(MIG6D8));
const d6d8 = await qrTicket(vqr);
check('6d-8: el QR del ticket da también el nombre del emisor del mismo registro, y lo demás igual', d6d8.ok && d6d8.entorno === 'PRUEBAS'
  && d6d8.nif === alta6.id_emisor && d6d8.nombre === alta6.nombre_razon_emisor && d6d8.numserie === alta6.num_serie_factura
  && d6d8.importe === alta6.importe_total && d6d8.anulada === false, JSON.stringify(d6d8));
check('6d-8: sigue sin dar huella, cadena ni desglose', d6d8.ok && !/huella|cadena|desglose|cuota/i.test(JSON.stringify(d6d8)));
check('6d-8: sin registro VERI*FACTU sigue sin datos (la pantalla usa la configuración)', (await qrTicket(await ventaDe(c07sin))).motivo === 'NO_VERIFACTU');
check('6d-8: otro local sigue sin verlo', (await qrTicket(vqr, U2, 'authenticated', 'OTRO')).motivo === 'SIN_PERMISO');
const perm6d8 = await uno(db, `select has_function_privilege('authenticated', 'public.abc_verifactu_qa_qr_ticket(text,text,uuid)', 'execute') a,
  has_function_privilege('anon', 'public.abc_verifactu_qa_qr_ticket(text,text,uuid)', 'execute') n`);
check('6d-8: solo authenticated', perm6d8.a && !perm6d8.n, JSON.stringify(perm6d8));
check('6d-8: la migración aplicada dos veces no falla', (await exec(db, MIG6D8)).ok);

await db.close();
console.log(fallos === 0 ? '\nVERIFACTU_F3_COLA=PASS' : `\nVERIFACTU_F3_COLA=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
