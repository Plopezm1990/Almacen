#!/usr/bin/env node
// Genera el paquete productivo de «Espacios por local» a partir de las 23
// migraciones del repositorio, sin reescribir su contenido.
//
// - Respeta el orden cronológico real (el mismo con el que se aplicaron en QA):
//   20261218260000 (permisos) va antes de 20261221150000/160000, que vuelven a
//   definir funciones que ese archivo también define.
// - Cada tramo es una sola transacción: se quitan solo las líneas exactas
//   `begin;` y `commit;` de los originales y se envuelven entre un preflight y
//   un postflight propios del tramo.
// - Comprueba el sha256 de cada original contra el historial de conciliación.
//
// Uso: node supabase/production-migrations/espacios-locales/generar-paquete.mjs [--check]
//   --check  no escribe; falla si los archivos generados no coinciden.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const migrations = path.join(repo, 'supabase', 'migrations');
const historialPath = path.join(repo, 'docs', 'plan-abc', 'ESPACIOS_LOCAL_HISTORIAL_CONCILIACION_2026-12-20.json');
const historial = JSON.parse(fs.readFileSync(historialPath, 'utf8'));
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

export const TRAMOS = [
  {
    id: 'T01',
    file: 'T01_estructura.sql',
    titulo: 'estructura: plantas, espacios, saldos espaciales y núcleo de stock',
    originales: [
      '20261217065626_espacios_locales_estructura.sql',
      '20261217180000_espacios_locales_admin_hardening.sql',
      '20261217230000_espacios_locales_stock_nucleo.sql',
    ],
  },
  {
    id: 'T02',
    file: 'T02_operacion_permisos.sql',
    titulo: 'operación coordinada, inventario PM12, ventas/reversos, cierres y permisos por cargo',
    originales: [
      '20261218100000_espacios_locales_writer_adapters.sql',
      '20261218130000_espacios_locales_cubeta_compatibilidad.sql',
      '20261218150000_espacios_locales_traspaso_proyeccion.sql',
      '20261218170000_espacios_locales_inventario_pm12.sql',
      '20261218180000_espacios_locales_cancelacion_pm12.sql',
      '20261218200000_espacios_locales_pm12_legacy_guard.sql',
      '20261218201000_espacios_locales_pm12_inventario_hardening.sql',
      '20261218210000_espacios_locales_ventas_reversos.sql',
      '20261218220000_espacios_locales_cierres_diagnostico.sql',
      '20261218230000_espacios_locales_pm12_documento_hardening.sql',
      '20261218240000_espacios_locales_pm12_documento_coordination.sql',
      '20261218250000_espacios_locales_pm12_p0_incremental.sql',
      '20261218260000_espacios_locales_pm12_permisos_cargos.sql',
    ],
  },
  {
    id: 'T03',
    file: 'T03_correcciones_produccion.sql',
    titulo: 'compatibilidad con producción y correcciones de la prueba en ACTIVO',
    originales: [
      '20261221100000_espacios_locales_produccion_compatibilidad.sql',
      '20261221110000_espacios_locales_eliminar_planta_segura.sql',
      '20261221120000_espacios_locales_eliminar_planta_auth_guard.sql',
      '20261221130000_espacios_locales_revertir_venta_refuerzo_b3.sql',
      '20261221140000_espacios_locales_venta_espacial_saldo_sin_id.sql',
      '20261221150000_espacios_locales_pm12_cierre_hora_utc.sql',
      '20261221160000_espacios_locales_traspaso_resultado_confirmado.sql',
    ],
  },
];

const guardas = JSON.parse(fs.readFileSync(path.join(here, 'guardas.json'), 'utf8'));

function cuerpo(nombre) {
  const texto = fs.readFileSync(path.join(migrations, nombre), 'utf8');
  const registro = historial.repository_migrations.find((m) => m.file === nombre);
  if (!registro) throw new Error(`sin registro en el historial: ${nombre}`);
  if (registro.sha256 !== sha(texto)) throw new Error(`sha256 distinto del historial: ${nombre}`);
  const lineas = texto.replace(/\r\n/g, '\n').split('\n');
  const fuera = lineas.filter((l) => /^\s*(begin|commit)\s*;\s*$/i.test(l)).length;
  const limpio = lineas.filter((l) => !/^\s*(begin|commit)\s*;\s*$/i.test(l)).join('\n').trimEnd();
  return { limpio, sha256: registro.sha256, quitadas: fuera };
}

function sqlLista(arr) {
  return arr.map((x) => `'${x.replace(/'/g, "''")}'`).join(',');
}

function preflight(tramo, g) {
  return `do $preflight$
declare
  v_falta text[] := array[]::text[];
  v_sobra text[] := array[]::text[];
  r text;
begin
  -- Forma de la base: lo que el tramo necesita y ya debe existir.
  foreach r in array array[${sqlLista(g.requiere)}]::text[] loop
    if to_regclass(r) is null and to_regprocedure(r) is null then v_falta := array_append(v_falta, r); end if;
  end loop;
  -- El tramo no puede haberse aplicado antes (ni total ni parcialmente).
  foreach r in array array[${sqlLista(g.no_debe_existir)}]::text[] loop
    if to_regclass(r) is not null or to_regprocedure(r) is not null then v_sobra := array_append(v_sobra, r); end if;
  end loop;
  if cardinality(v_falta) > 0 then
    raise exception 'ESPACIOS_PROD_${tramo.id}_PREFLIGHT_FALTA:%', array_to_string(v_falta, ',');
  end if;
  if cardinality(v_sobra) > 0 then
    raise exception 'ESPACIOS_PROD_${tramo.id}_PREFLIGHT_YA_APLICADO:%', array_to_string(v_sobra, ',');
  end if;${g.preflight_extra ? '\n' + g.preflight_extra : ''}
end $preflight$;`;
}

function postflight(tramo, g) {
  const pares = Object.entries(g.funciones_md5).sort(([a], [b]) => a.localeCompare(b));
  return `do $postflight$
declare
  v_mal text[] := array[]::text[];
  r record;
  v_md5 text;
begin
  -- Cada función que deja el tramo debe tener exactamente el cuerpo ensayado.
  for r in select * from (values
${pares.map(([sig, md5]) => `    ('${sig}', '${md5}')`).join(',\n')}
  ) e(sig, md5) loop
    select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v_md5 is distinct from r.md5 then v_mal := array_append(v_mal, r.sig); end if;
  end loop;
  -- Tablas nuevas con RLS activo y sin permisos para anon.
  foreach v_md5 in array array[${sqlLista(g.tablas_rls)}]::text[] loop
    if to_regclass(v_md5) is null then v_mal := array_append(v_mal, 'falta:' || v_md5);
    elsif not (select c.relrowsecurity from pg_class c where c.oid = to_regclass(v_md5)) then v_mal := array_append(v_mal, 'sin_rls:' || v_md5);
    elsif has_table_privilege('anon', v_md5, 'select,insert,update,delete') then v_mal := array_append(v_mal, 'anon:' || v_md5);
    end if;
  end loop;
  -- Ninguna función del tramo ejecutable por anon.
  for r in select x.sig from (values ${pares.map(([sig]) => `('${sig}')`).join(',')}) x(sig) loop
    if has_function_privilege('anon', to_regprocedure(r.sig), 'execute') then v_mal := array_append(v_mal, 'anon_exec:' || r.sig); end if;
  end loop;${g.postflight_extra ? '\n' + g.postflight_extra : ''}
  if cardinality(v_mal) > 0 then
    raise exception 'ESPACIOS_PROD_${tramo.id}_POSTFLIGHT_FALLO:%', array_to_string(v_mal, ',');
  end if;
end $postflight$;`;
}

export function generar() {
  const salida = {};
  for (const tramo of TRAMOS) {
    const g = guardas[tramo.id];
    if (!g) throw new Error(`sin guardas para ${tramo.id}`);
    const partes = [];
    const indice = [];
    for (const nombre of tramo.originales) {
      const { limpio, sha256, quitadas } = cuerpo(nombre);
      indice.push(`--   ${nombre}  sha256=${sha256}  (begin/commit retirados: ${quitadas})`);
      partes.push(`-- ===== BEGIN ${nombre} =====\n${limpio}\n-- ===== END ${nombre} =====`);
    }
    salida[tramo.file] = `-- Espacios por local · paquete productivo · ${tramo.id}: ${tramo.titulo}
--
-- GENERADO por generar-paquete.mjs. No editar a mano: cambiar los originales y
-- regenerar. Fuera de supabase/migrations/ para que ningún «db push» lo aplique.
-- Solo se aplica en producción con autorización expresa del propietario y en
-- este orden: T01 → T02 → T03. Una sola transacción: si algo falla, no queda nada.
-- No activa ningún local, no carga saldos y no copia datos de QA.
--
-- Originales (orden cronológico, el mismo que QA):
${indice.join('\n')}

begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

${preflight(tramo, g)}

${partes.join('\n\n')}

${postflight(tramo, g)}

commit;
`;
  }
  return salida;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const check = process.argv.includes('--check');
  const salida = generar();
  let mal = 0;
  for (const [file, texto] of Object.entries(salida)) {
    const destino = path.join(here, file);
    if (check) {
      const actual = fs.existsSync(destino) ? fs.readFileSync(destino, 'utf8') : null;
      if (actual !== texto) { console.error(`DESACTUALIZADO ${file}`); mal += 1; }
    } else {
      fs.writeFileSync(destino, texto);
      console.log(`${file} sha256=${sha(texto)}`);
    }
  }
  if (mal) process.exit(1);
  if (check) console.log('ESPACIOS_PAQUETE_PRODUCCION_AL_DIA=PASS');
}
