/**
 * Contrato PGlite de la migración
 *   supabase/migrations/20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql
 *
 *   node tests/rediseno/verifactu-f2-cadena-pglite-contract.mjs
 *
 * D6, fase 2: cada registro C07-D de emisión genera su registro VERI*FACTU con la huella oficial
 * encadenada por obligado. Qué se fija:
 *   1. La huella en SQL reproduce los tres ejemplos oficiales de la AEAT (especificación v0.1.2).
 *   2. Importes, fecha con huso de Madrid y cadena con los valores exactos que exige la AEAT.
 *   3. Emisiones encadenadas; datos incompletos quedan BLOQUEADO con motivo y no rompen la cadena ni la venta.
 *   4. Filas inmutables, sin acceso para anon/authenticated, verificación de cadena y migración idempotente.
 *   5. Paridad con la fase 1: el JS (fiscal/verifactu) calcula la misma cadena y huella, y el XML pasa el XSD.
 * El andamio usa las columnas reales de QA de las tablas que lee el disparador.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const { PGlite } = await import(
  new URL('file://' + path.join(raiz, 'tests/f3/a09/node_modules/@electric-sql/pglite/dist/index.js').replace(/\\/g, '/'))
);
const { calcularHuella, cadenaHuellaAlta } = await import(new URL('fiscal/verifactu/huella.mjs', 'file://' + raiz + '/'));
const { construirRegistroAlta, construirEnvio } = await import(new URL('fiscal/verifactu/registro-xml.mjs', 'file://' + raiz + '/'));
const { validarConXsd } = await import(new URL('fiscal/verifactu/esquemas.mjs', 'file://' + raiz + '/'));
const MIG = await readFile(path.join(raiz, 'supabase/migrations/20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql'), 'utf8');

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

const E = 'EMP-VF2', L = 'LOC-VF2';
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
const a = await exec(db, ANDAMIO);
check('andamio', a.ok, a.error);
const m1 = await exec(db, MIG);
check('la migración se aplica', m1.ok, m1.error);

// 1. Ejemplos oficiales de la AEAT
const H1 = '3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60';
const H2 = 'F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97';
const c1 = await intenta(db, `select private.abc_verifactu_cadena_alta('89890001K','12345678/G33','01-01-2024','F1','12.35','123.45','','2024-01-01T19:20:30+01:00') c`);
check('cadena oficial caso 1', c1.ok && c1.filas[0].c === 'IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00', c1.error || c1.filas?.[0]?.c);
const h1 = await intenta(db, `select private.abc_verifactu_huella(private.abc_verifactu_cadena_alta('89890001K','12345678/G33','01-01-2024','F1','12.35','123.45',null,'2024-01-01T19:20:30+01:00')) h`);
check('huella oficial caso 1 (anterior null = vacía)', h1.ok && h1.filas[0].h === H1, h1.error || h1.filas?.[0]?.h);
const h2 = await intenta(db, `select private.abc_verifactu_huella(private.abc_verifactu_cadena_alta('89890001K','12345679/G34','01-01-2024','F1','12.35','123.45','${H1}','2024-01-01T19:20:35+01:00')) h`);
check('huella oficial caso 2', h2.ok && h2.filas[0].h === H2, h2.error || h2.filas?.[0]?.h);
const h3 = await intenta(db, `select private.abc_verifactu_huella('IDEmisorFacturaAnulada=89890001K&NumSerieFacturaAnulada=12345679/G34&FechaExpedicionFacturaAnulada=01-01-2024&Huella=${H2}&FechaHoraHusoGenRegistro=2024-01-01T19:20:40+01:00') h`);
check('huella oficial caso 3 (anulación)', h3.ok && h3.filas[0].h === '177547C0D57AC74748561D054A9CEC14B4C4EA23D1BEFD6F2E69E3A388F90C68', h3.error);

// 2. Importes y fecha con huso
const imp = await intenta(db, `select private.abc_verifactu_importe(-0.004) a, private.abc_verifactu_importe(1234.5) b, private.abc_verifactu_importe(-5) c, private.abc_verifactu_importe(0) d, private.abc_verifactu_importe(0.995) e`);
check('importes con dos decimales y sin -0.00', imp.ok && JSON.stringify(imp.filas[0]) === JSON.stringify({ a: '0.00', b: '1234.50', c: '-5.00', d: '0.00', e: '1.00' }), imp.error || JSON.stringify(imp.filas?.[0]));
const fh = await intenta(db, `select private.abc_verifactu_fecha_hora_huso('2026-01-15 10:00:00+00') i, private.abc_verifactu_fecha_hora_huso('2026-07-15 10:00:00+00') v,
  private.abc_verifactu_fecha_hora_huso('2026-03-29 00:59:59+00') m1, private.abc_verifactu_fecha_hora_huso('2026-03-29 01:00:00+00') m2,
  private.abc_verifactu_fecha_hora_huso('2026-12-31 23:00:00+00') n`);
check('fecha con huso de Madrid (invierno, verano, cambio de hora, fin de año)', fh.ok && JSON.stringify(fh.filas[0]) === JSON.stringify({
  i: '2026-01-15T11:00:00+01:00', v: '2026-07-15T12:00:00+02:00', m1: '2026-03-29T01:59:59+01:00', m2: '2026-03-29T03:00:00+02:00', n: '2027-01-01T00:00:00+01:00',
}), fh.error || JSON.stringify(fh.filas?.[0]));

// 3. Emisiones reales
const r1 = await emitir(db, { lineas: [[10, 10, 1], [21, 20, 4.2]], total: 35.2, emitido: '2026-12-17 20:59:58+00', generado: '2026-12-17 21:00:00+00' });
const f1 = await fila(db, r1);
check('primera emisión: ENCADENADO, secuencia 1, sin huella anterior', f1?.estado === 'ENCADENADO' && Number(f1?.secuencia) === 1 && f1?.huella_anterior === null, JSON.stringify(f1 && { e: f1.estado, s: f1.secuencia, m: f1.motivo_bloqueo }));
check('datos AEAT de la primera emisión',
  f1?.id_emisor === '89890001K' && f1?.nombre_razon_emisor === 'Bar "Peña" & Cía SL' && f1?.num_serie_factura === 'TPV-A-000001'
  && f1?.fecha_expedicion === '17-12-2026' && f1?.tipo_factura === 'F2' && f1?.cuota_total === '5.20' && f1?.importe_total === '35.20'
  && f1?.fecha_hora_huso_gen === '2026-12-17T22:00:00+01:00',
  JSON.stringify(f1 && [f1.id_emisor, f1.num_serie_factura, f1.fecha_expedicion, f1.cuota_total, f1.importe_total, f1.fecha_hora_huso_gen]));
const ordenado = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
check('desglose agrupado por tipo de IVA', ordenado(f1?.desglose) === ordenado([
  { claveRegimen: '01', calificacionOperacion: 'S1', tipoImpositivo: '10.00', baseImponible: '10.00', cuotaRepercutida: '1.00' },
  { claveRegimen: '01', calificacionOperacion: 'S1', tipoImpositivo: '21.00', baseImponible: '20.00', cuotaRepercutida: '4.20' },
]), JSON.stringify(f1?.desglose));
check('la huella guardada es la de la cadena guardada', f1?.huella === (await uno(db, `select private.abc_verifactu_huella($1) h`, [f1?.cadena ?? ''])).h);

const r2 = await emitir(db, { lineas: [[10, 1, 0.1], [10, 2, 0.2]], total: 3.3, emitido: '2026-07-01 10:00:00+00', generado: '2026-07-01 10:00:01+00' });
const f2 = await fila(db, r2);
check('segunda emisión encadena con la primera', f2?.estado === 'ENCADENADO' && Number(f2?.secuencia) === 2 && f2?.huella_anterior === f1?.huella
  && JSON.stringify(f2?.anterior) === JSON.stringify({ idEmisorFactura: '89890001K', numSerieFactura: 'TPV-A-000001', fechaExpedicionFactura: '17-12-2026' }),
  JSON.stringify(f2 && { s: f2.secuencia, a: f2.anterior }));
check('dos líneas del mismo tipo se suman en una', f2?.desglose?.length === 1 && f2.desglose[0].baseImponible === '3.00' && f2.desglose[0].cuotaRepercutida === '0.30');
check('verano: huso +02:00', f2?.fecha_hora_huso_gen === '2026-07-01T12:00:01+02:00', f2?.fecha_hora_huso_gen);

// 4. Datos incompletos
const rSin = await emitir(db, { entidad: ENT_SIN_NIF, lineas: [[10, 1, 0.1]], total: 1.1, emitido: '2026-12-17 21:01:00+00', generado: '2026-12-17 21:01:00+00' });
const fSin = await fila(db, rSin);
check('entidad sin NIF: BLOQUEADO/SIN_NIF, sin huella ni secuencia', fSin?.estado === 'BLOQUEADO' && fSin?.motivo_bloqueo === 'SIN_NIF' && fSin?.huella === null && fSin?.secuencia === null, JSON.stringify(fSin && [fSin.estado, fSin.motivo_bloqueo]));
const rCero = await emitir(db, { lineas: [[0, 5, 0]], total: 5, emitido: '2026-12-17 21:02:00+00', generado: '2026-12-17 21:02:00+00' });
check('IVA al 0 %: TIPO_IVA_NO_SOPORTADO', (await fila(db, rCero))?.motivo_bloqueo === 'TIPO_IVA_NO_SOPORTADO');
const rSinPct = await emitir(db, { lineas: [[null, 5, 0.5]], total: 5.5, emitido: '2026-12-17 21:02:30+00', generado: '2026-12-17 21:02:30+00' });
check('línea sin porcentaje de IVA: TIPO_IVA_NO_SOPORTADO', (await fila(db, rSinPct))?.motivo_bloqueo === 'TIPO_IVA_NO_SOPORTADO');
const rMal = await emitir(db, { lineas: [[10, 10, 1]], total: 12, emitido: '2026-12-17 21:03:00+00', generado: '2026-12-17 21:03:00+00' });
check('totales que no cuadran: TOTALES_INCOHERENTES', (await fila(db, rMal))?.motivo_bloqueo === 'TOTALES_INCOHERENTES');
const rUsd = await emitir(db, { lineas: [[10, 10, 1]], total: 11, moneda: 'USD', emitido: '2026-12-17 21:04:00+00', generado: '2026-12-17 21:04:00+00' });
check('moneda distinta de EUR: MONEDA_NO_EUR', (await fila(db, rUsd))?.motivo_bloqueo === 'MONEDA_NO_EUR');
const rSinLineas = await emitir(db, { lineas: [], total: 0, emitido: '2026-12-17 21:05:00+00', generado: '2026-12-17 21:05:00+00' });
check('venta sin líneas: SIN_LINEAS', (await fila(db, rSinLineas))?.motivo_bloqueo === 'SIN_LINEAS');
const muchas = Array.from({ length: 13 }, (_, i) => [i + 1, 1, (i + 1) / 100]);
const rMuchas = await emitir(db, { lineas: muchas, total: 13 + muchas.reduce((s, l) => s + l[2], 0), emitido: '2026-12-17 21:06:00+00', generado: '2026-12-17 21:06:00+00' });
check('más de 12 tipos de IVA: DESGLOSE_DEMASIADO_GRANDE', (await fila(db, rMuchas))?.motivo_bloqueo === 'DESGLOSE_DEMASIADO_GRANDE');
const rLarga = await emitir(db, { lineas: [[10, 1, 0.1]], total: 1.1, serie: 'S'.repeat(55), emitido: '2026-12-17 21:07:00+00', generado: '2026-12-17 21:07:00+00' });
check('serie de más de 60 caracteres: SERIE_DEMASIADO_LARGA', (await fila(db, rLarga))?.motivo_bloqueo === 'SERIE_DEMASIADO_LARGA');

const r3 = await emitir(db, { lineas: [[21, 100, 21]], total: 121, emitido: '2026-12-17 21:10:00+00', generado: '2026-12-17 21:10:00+00' });
const f3 = await fila(db, r3);
check('tras los bloqueos la cadena sigue: secuencia 3 encadenada a la 2', f3?.estado === 'ENCADENADO' && Number(f3?.secuencia) === 3 && f3?.huella_anterior === f2?.huella);
const total = await uno(db, `select count(*)::int n from public.abc_c07d_registros_fiscales`);
const totalVf = await uno(db, `select count(*)::int n from public.abc_verifactu_registros`);
check('cada registro C07-D tiene exactamente un registro VERI*FACTU', total.n === totalVf.n && total.n === contador, `${total.n}/${totalVf.n}`);

// Un evento distinto de EMISION no genera registro de alta (la anulación llega en la fase 5)
await db.query(`insert into public.abc_c07d_registros_fiscales(empresa_id, entidad_fiscal_id, local_id, documento_id, secuencia, evento, operation_id)
  values ($1, $2, $3, $4, 999, 'ANULACION', 'op-anul')`, [E, ENT, L, 'd0000000-0000-4000-8000-000000000001']);
check('ANULACION no genera alta', (await uno(db, `select count(*)::int n from public.abc_verifactu_registros`)).n === totalVf.n);

// Un fallo inesperado no impide la venta
await exec(db, `alter table public.venta_fiscal_lineas rename column snapshot to snapshot_x`);
const rErr = await intenta(db, `insert into public.abc_c07d_registros_fiscales(empresa_id, entidad_fiscal_id, local_id, documento_id, secuencia, operation_id)
  values ($1, $2, $3, $4, 1000, 'op-err') returning id`, [E, ENT, L, 'd0000000-0000-4000-8000-000000000001']);
check('error interno: el registro C07-D se guarda igual', rErr.ok, rErr.error);
const fErr = rErr.ok ? await fila(db, rErr.filas[0].id) : null;
check('error interno: BLOQUEADO con ERROR_INTERNO y SQLSTATE', /^ERROR_INTERNO:[0-9A-Z]{5}$/.test(fErr?.motivo_bloqueo ?? ''), fErr?.motivo_bloqueo);
await exec(db, `alter table public.venta_fiscal_lineas rename column snapshot_x to snapshot`);

// 5. Inmutabilidad, verificación y seguridad
const up = await intenta(db, `update public.abc_verifactu_registros set importe_total = '0.00' where registro_id = $1`, [r1]);
check('UPDATE rechazado', !up.ok && /verifactu_registro_inmutable/.test(up.error), up.error);
const del = await intenta(db, `delete from public.abc_verifactu_registros where registro_id = $1`, [r1]);
check('DELETE rechazado', !del.ok && /verifactu_registro_inmutable/.test(del.error), del.error);
const ver = await uno(db, `select private.abc_verifactu_verificar_cadena($1, $2) v`, [E, ENT]);
check('verificar_cadena: cadena sana', ver.v.ok === true && ver.v.encadenados === 3 && ver.v.primera_rotura === null, JSON.stringify(ver.v));
await exec(db, `alter table public.abc_verifactu_registros disable trigger user;
  update public.abc_verifactu_registros set importe_total = '36.20' where registro_id = '${r1}';
  alter table public.abc_verifactu_registros enable trigger user;`);
const ver2 = await uno(db, `select private.abc_verifactu_verificar_cadena($1, $2) v`, [E, ENT]);
check('verificar_cadena: detecta una alteración en la secuencia 1', ver2.v.ok === false && Number(ver2.v.primera_rotura) === 1, JSON.stringify(ver2.v));
await exec(db, `alter table public.abc_verifactu_registros disable trigger user;
  update public.abc_verifactu_registros set importe_total = '35.20' where registro_id = '${r1}';
  alter table public.abc_verifactu_registros enable trigger user;`);
const verEnt2 = await uno(db, `select private.abc_verifactu_verificar_cadena($1, $2) v`, [E, ENT_SIN_NIF]);
check('verificar_cadena: obligado sin registros encadenados', verEnt2.v.ok === true && verEnt2.v.encadenados === 0);

for (const rol of ['anon', 'authenticated']) {
  await exec(db, `set role ${rol}`);
  const lec = await intenta(db, `select count(*) from public.abc_verifactu_registros`);
  await exec(db, 'reset role');
  check(`${rol} no puede leer la tabla`, !lec.ok && /permission denied/.test(lec.error), lec.error);
  await exec(db, `set role ${rol}`);
  const fn = await intenta(db, `select private.abc_verifactu_huella('x')`);
  await exec(db, 'reset role');
  check(`${rol} no puede ejecutar las funciones`, !fn.ok, fn.error);
}
const rls = await uno(db, `select relrowsecurity r from pg_class where oid = 'public.abc_verifactu_registros'::regclass`);
check('RLS activado', rls.r === true);

// 6. Paridad con la fase 1 (JS) y XSD oficial
const encadenados = (await db.query(`select * from public.abc_verifactu_registros where estado = 'ENCADENADO' order by secuencia`)).rows;
for (const f of encadenados) {
  const cadenaJs = cadenaHuellaAlta({
    idEmisorFactura: f.id_emisor, numSerieFactura: f.num_serie_factura, fechaExpedicionFactura: f.fecha_expedicion,
    tipoFactura: f.tipo_factura, cuotaTotal: f.cuota_total, importeTotal: f.importe_total,
    huellaAnterior: f.huella_anterior, fechaHoraHusoGenRegistro: f.fecha_hora_huso_gen,
  });
  check(`paridad JS secuencia ${f.secuencia}: cadena`, cadenaJs === f.cadena);
  check(`paridad JS secuencia ${f.secuencia}: huella`, (await calcularHuella(cadenaJs)) === f.huella);
  const reg = await construirRegistroAlta({
    obligado: { nombreRazon: f.nombre_razon_emisor, nif: f.id_emisor },
    numSerieFactura: f.num_serie_factura, fechaExpedicionFactura: f.fecha_expedicion, tipoFactura: f.tipo_factura,
    descripcionOperacion: 'Venta en TPV', desglose: f.desglose, cuotaTotal: f.cuota_total, importeTotal: f.importe_total,
    anterior: f.anterior ? { ...f.anterior, huella: f.huella_anterior } : null, fechaHoraHusoGenRegistro: f.fecha_hora_huso_gen,
  });
  check(`paridad JS secuencia ${f.secuencia}: el XML lleva la huella de la base de datos`, reg.huella === f.huella);
  const xsd = validarConXsd(construirEnvio({ obligado: { nombreRazon: f.nombre_razon_emisor, nif: f.id_emisor }, registros: [reg], entorno: 'PRUEBAS' }), 'SuministroLR.xsd');
  check(`paridad JS secuencia ${f.secuencia}: el XML pasa el XSD oficial`, xsd.ok, xsd.errores.join(' | '));
}

// 7. Idempotencia
const m2 = await exec(db, MIG);
check('la migración aplicada dos veces no falla', m2.ok, m2.error);
const r4 = await emitir(db, { lineas: [[10, 1, 0.1]], total: 1.1, emitido: '2026-12-17 21:20:00+00', generado: '2026-12-17 21:20:00+00' });
const f4 = await fila(db, r4);
check('tras reaplicar: un solo registro por emisión y la cadena sigue', Number(f4?.secuencia) === 4
  && (await uno(db, `select count(*)::int n from public.abc_verifactu_registros where registro_id = $1`, [r4])).n === 1);

await db.close();
console.log(fallos === 0 ? '\nVERIFACTU_F2_CADENA=PASS' : `\nVERIFACTU_F2_CADENA=FAIL (${fallos})`);
process.exit(fallos === 0 ? 0 : 1);
