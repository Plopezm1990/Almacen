// Convierte lo que se aplicó en producción con B1 y B2 (12/12/2026) en dos migraciones del repositorio.
//
//   node docs/rediseno/auditoria-tpv/igualar-qa-prod/herramientas/armar_migraciones_b1_b2.mjs          (escribe)
//   node docs/rediseno/auditoria-tpv/igualar-qa-prod/herramientas/armar_migraciones_b1_b2.mjs --check  (solo compara)
//
// Punto de partida: APLICAR_B1_produccion.sql y APLICAR_B2_produccion.sql. El texto que se ejecutó en producción es
// lo que va entre su «begin;» y su «commit;» (md5 comprobado más abajo, el mismo que se verificó en producción).
//
// Cambios para que sea una migración que se puede volver a ejecutar sin romper nada:
//   - se quitan los dos candados (comprueban la huella exacta de producción del 12/12; en otra base fallarían);
//   - se quitan los «SET ...» que trae el volcado de pg_dump (afectarían al resto de la sesión);
//   - CREATE TABLE / CREATE [UNIQUE] INDEX pasan a «IF NOT EXISTS»;
//   - cada «ADD CONSTRAINT» y la identidad de abc_b07_eventos_proveedor.id solo se añaden si faltan;
//   - «drop constraint» pasa a «drop constraint if exists», y la política abc_p18_qr_select se borra antes de crearla.
// Todo lo demás (funciones, permisos, políticas, disparadores) queda literal.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '../../../../..');
const carpeta = path.resolve(aqui, '..');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

export const BLOQUES = {
  B1: {
    aplicar: 'APLICAR_B1_produccion.sql',
    md5Aplicado: 'a407c1ec9dfedfb5f43a812e7d1f4ac3',
    migracion: '20261212140000_b1_tpv_y_caja_igualar_produccion.sql',
    titulo: 'B1 · TPV y caja (igualar producción con QA)',
  },
  B2: {
    aplicar: 'APLICAR_B2_produccion.sql',
    md5Aplicado: '869a3f97c1da1cd55f615b71e006ead7',
    migracion: '20261212150000_b2_funciones_nuevas_igualar_produccion.sql',
    titulo: 'B2 · Funciones y tablas nuevas (igualar producción con QA)',
  },
};

// El texto que se ejecutó en producción: entre «begin;\n» y el «commit;\n» final.
export function textoAplicado(aplicar) {
  const ini = aplicar.indexOf('\nbegin;\n');
  if (ini < 0 || !aplicar.endsWith('commit;\n')) throw new Error('APLICAR sin begin/commit');
  return aplicar.slice(ini + '\nbegin;\n'.length, aplicar.length - 'commit;\n'.length);
}

function quitarCandados(s) {
  const re = /do \$candado\$\n[\s\S]*?\n\$candado\$;\n/g;
  const n = (s.match(re) || []).length;
  if (n !== 2) throw new Error(`se esperaban 2 candados y hay ${n}`);
  return s.replace(re, '');
}

// Divide en sentencias de primer nivel respetando cadenas, comentarios y $etiquetas$.
function sentencias(s) {
  const out = [];
  let i = 0, ini = 0, dolar = null;
  while (i < s.length) {
    if (dolar) {
      if (s.startsWith(dolar, i)) { i += dolar.length; dolar = null; } else i++;
      continue;
    }
    const c = s[i];
    if (c === '-' && s[i + 1] === '-') { const f = s.indexOf('\n', i); i = f < 0 ? s.length : f + 1; continue; }
    if (c === "'") { i++; while (i < s.length) { if (s[i] === "'" && s[i + 1] === "'") i += 2; else if (s[i] === "'") { i++; break; } else i++; } continue; }
    if (c === '$') { const m = /^\$[A-Za-z_]*\$/.exec(s.slice(i, i + 64)); if (m) { dolar = m[0]; i += dolar.length; continue; } }
    if (c === ';') { out.push(s.slice(ini, i + 1)); i++; ini = i; continue; }
    i++;
  }
  if (s.slice(ini).trim()) out.push(s.slice(ini));
  return out;
}

const sinComentarios = (st) => st.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n').trim();

function guardarRestriccion(st) {
  const cuerpo = sinComentarios(st);
  const m = /^alter table (?:only )?([a-z_]+\.[a-z0-9_]+)\s+add constraint ([a-z0-9_]+)\b/i.exec(cuerpo);
  if (!m) return null;
  if (cuerpo.includes('$ddl$')) throw new Error('etiqueta $ddl$ ocupada');
  const pre = st.slice(0, st.indexOf(cuerpo));
  return `${pre}do $guarda$ begin\n  if not exists (select 1 from pg_constraint where conname = '${m[2]}' and conrelid = '${m[1]}'::regclass) then\n    execute $ddl$${cuerpo.replace(/;$/, '')}$ddl$;\n  end if;\nend $guarda$;`;
}

export function armarMigracion(bloque, aplicar) {
  const def = BLOQUES[bloque];
  const s = textoAplicado(aplicar);
  if (md5(s) !== def.md5Aplicado) throw new Error(`${bloque}: el texto no es el aplicado en producción (md5 ${md5(s)})`);
  const partes = sentencias(quitarCandados(s));
  const cuenta = { tabla: 0, indice: 0, restriccion: 0, identidad: 0, set: 0, drop: 0, politica: 0 };
  const salida = [];
  for (let st of partes) {
    const c = sinComentarios(st);
    if (/^SET [a-z_]+ = /.test(c) || /^SELECT pg_catalog\.set_config\(/.test(c)) { cuenta.set++; salida.push(st.slice(0, st.indexOf(c))); continue; }
    if (/^CREATE TABLE [a-z_]+\./.test(c)) { st = st.replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS '); cuenta.tabla++; }
    else if (/^CREATE (UNIQUE )?INDEX [a-z0-9_]+ ON /.test(c)) { st = st.replace(/CREATE (UNIQUE )?INDEX /, (x) => x + 'IF NOT EXISTS '); cuenta.indice++; }
    else if (/^alter table (?:only )?[a-z_.0-9]+\s+add constraint /i.test(c)) { st = guardarRestriccion(st); cuenta.restriccion++; }
    else if (/^alter table [a-z_.0-9]+ drop constraint [a-z0-9_]+;$/i.test(c)) { st = st.replace(/drop constraint /i, 'drop constraint if exists '); cuenta.drop++; }
    else if (/^ALTER TABLE public\.abc_b07_eventos_proveedor ALTER COLUMN id ADD GENERATED/.test(c)) {
      const pre = st.slice(0, st.indexOf(c));
      st = `${pre}do $guarda$ begin\n  if (select attidentity from pg_attribute where attrelid = 'public.abc_b07_eventos_proveedor'::regclass and attname = 'id') = '' then\n    execute $ddl$${c.replace(/;$/, '')}$ddl$;\n  end if;\nend $guarda$;`;
      cuenta.identidad++;
    } else if (/^CREATE POLICY abc_p18_qr_select ON public\.abc_fiscal_qr_documentos /.test(c)) {
      const pre = st.slice(0, st.indexOf(c));
      st = `${pre}drop policy if exists abc_p18_qr_select on public.abc_fiscal_qr_documentos;\n${c}`;
      cuenta.politica++;
    }
    salida.push(st);
  }
  const cabecera = [
    `-- ${def.titulo}`,
    '--',
    `-- YA APLICADA en producción el 12/12/2026, con autorización del propietario, desde ${def.aplicar}`,
    `-- (docs/rediseno/auditoria-tpv/igualar-qa-prod/). En QA todo esto ya existía. Texto aplicado: md5 ${def.md5Aplicado}.`,
    '-- Esta migración es ese mismo texto, sin los dos candados de huella (solo valían para producción del 12/12),',
    '-- sin los SET del volcado de pg_dump y con guardas para poder ejecutarse otra vez sin efecto:',
    '-- IF NOT EXISTS en tablas e índices, y las restricciones y la identidad solo se añaden si faltan.',
    '-- Generada por docs/rediseno/auditoria-tpv/igualar-qa-prod/herramientas/armar_migraciones_b1_b2.mjs.',
    '-- Contrato: tests/rediseno/b1-b2-migraciones-produccion-contract.mjs.',
    '',
  ].join('\n');
  return { texto: cabecera + salida.join(''), cuenta };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const comprobar = process.argv.includes('--check');
  let mal = 0;
  for (const [b, def] of Object.entries(BLOQUES)) {
    const aplicar = readFileSync(path.join(carpeta, def.aplicar), 'utf8');
    const { texto, cuenta } = armarMigracion(b, aplicar);
    const destino = path.join(raiz, 'supabase/migrations', def.migracion);
    if (comprobar) {
      const igual = readFileSync(destino, 'utf8') === texto;
      if (!igual) mal++;
      console.log(`${b}: ${igual ? 'igual' : 'DISTINTO'} ${JSON.stringify(cuenta)}`);
    } else {
      writeFileSync(destino, texto);
      console.log(`${b}: escrito ${def.migracion} md5 ${md5(texto)} ${JSON.stringify(cuenta)}`);
    }
  }
  process.exit(mal ? 1 : 0);
}
