import { cp, mkdir, readdir, rm, access, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { renderHeadersForContext } from './netlify-csp.mjs';
import { CUADRA_PRO_CONFIG_PATH, configCuadraProPublicada, textoConfigCuadraPro } from './cuadra-pro-publicacion.mjs';

const execFileAsync = promisify(execFile);
const root = process.cwd();
const outName = '.netlify-dist';
const outDir = path.join(root, outName);
const tailwindOut = path.join(outDir, 'tailwind.generated.css');

const excludedRootEntries = new Set([
  '.git',
  '.github',
  '.gitignore',
  outName,
  'node_modules',
  'package.json',
  'package-lock.json',
  'tests',
  'supabase',
  'source-recovery',
  'docs',
  'tools',
  'netlify.toml',
  // CUADRA PRO: el servicio Python se despliega aparte; su código no se publica en la web.
  'services',
]);

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const entries = await readdir(root, { withFileTypes: true });
const copied = [];
const excluded = [];

for (const entry of entries) {
  if (excludedRootEntries.has(entry.name)) {
    excluded.push(entry.name);
    continue;
  }
  await cp(path.join(root, entry.name), path.join(outDir, entry.name), {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    verbatimSymlinks: true,
  });
  copied.push(entry.name);
}

// CUADRA PRO (fase 1): encendido y servicio por entorno; apagado si no hay variables.
const cuadraPro = configCuadraProPublicada(process.env);
await writeFile(path.join(outDir, CUADRA_PRO_CONFIG_PATH), textoConfigCuadraPro(cuadraPro), 'utf8');

const publishedHeadersPath = path.join(outDir, '_headers');
const templateHeaders = await readFile(publishedHeadersPath, 'utf8');
await writeFile(
  publishedHeadersPath,
  renderHeadersForContext(templateHeaders, process.env.CONTEXT, { cuadraProApiUrl: cuadraPro.apiUrl }),
  'utf8',
);

const tailwindCli = path.join(root, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
await access(tailwindCli);
await execFileAsync(process.execPath, [
  tailwindCli,
  '-c', path.join(root, '.github', 'tailwind', 'tailwind.config.cjs'),
  '-i', path.join(root, '.github', 'tailwind', 'input.css'),
  '-o', tailwindOut,
  '--minify',
], { cwd: root, maxBuffer: 16 * 1024 * 1024 });

const css = await readFile(tailwindOut, 'utf8');
if (css.length < 10000) throw new Error(`Tailwind output is unexpectedly small: ${css.length} bytes`);
// AP-5D (AP-90): Tailwind va en la capa «base», la más débil. Así la-apariencia.css le gana sin !important.
await writeFile(tailwindOut, '@layer base, componentes, disenos, impresion;\n@layer base {\n' + css + '\n}\n', 'utf8');

for (const required of [
  'index.html',
  'fuente.js',
  // AP-5E (AP-91): librerías de PDF y Excel, fuera de fuente.js (se cargan al usarlas).
  'fuente-documentos.js',
  'inventario-motor-stock-v1.js',
  'puerta-arranque.js',
  'edge-auth-patch.js',
  'reset-pruebas-preview.js',
  'index-storage-bootstrap.js',
  'index-loader.js',
  'index-mounted.js',
  'restablecer-contrasena.js',
  'tailwind.generated.css',
  '_headers',
]) {
  await access(path.join(outDir, required));
}

console.log(`NETLIFY_PUBLISH_DIR=${outName}`);
console.log(`TAILWIND_CSS_BYTES=${css.length}`);
console.log(`COPIED_ROOT_ENTRIES=${copied.sort().join(',')}`);
console.log(`CUADRA_PRO=${cuadraPro.activo ? 'encendido' : 'apagado'}${cuadraPro.apiUrl ? ' con servicio' : ''}`);
console.log(`EXCLUDED_ROOT_ENTRIES=${excluded.sort().join(',')}`);
