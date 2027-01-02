/**
 * F3-4: el código de las funciones de servidor que el programa usa está en el repositorio.
 * ---------------------------------------------------------------------------
 * entrevista-personal, importar-albaran e importar-nomina estaban en producción sin su código aquí
 * (docs/plan-maestro/F3_REVISION_PRODUCCION_2027-01-02.md). Se copiaron tal cual de producción el
 * 02/01/2027, sin cambiar nada. entrevista-personal-neutral (sin uso, para retirar) se guarda aparte,
 * en supabase/functions-retiradas/, para que nadie la despliegue por error.
 *
 * Comprueba:
 *  - que están los archivos y que son los mismos que se copiaron (huella sha256);
 *  - que cada una comprueba la sesión y el cargo antes de llamar a la IA;
 *  - que no llevan la dirección de un proyecto ni claves escritas;
 *  - que el manifiesto de seguridad las registra con el mismo verify_jwt que producción;
 *  - que el programa las sigue usando.
 *
 *   node tests/plan-maestro/f3-funciones-produccion-contract.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
let fallos = 0;
function check(nombre, ok, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
}
function leer(rel) {
  const p = path.join(raiz, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
}
const sha = (s) => createHash('sha256').update(s).digest('hex');

// Huellas del código copiado de producción el 02/01/2027 (versiones 14, 18, 12 y 4).
const COPIAS = {
  'supabase/functions/entrevista-personal/index.ts': '9b719ec7ac074fd92ba0176c114e31edb4bf3f7c724d600bde040e6320794483',
  'supabase/functions/importar-albaran/index.ts': '1ce6f983a419d2a73a0fc72b26a9226173487bc07895db79a457c17e1d301eea',
  'supabase/functions/importar-albaran/deno.json': 'a9a29da36c2576f755dd868b9f553a02afdf7d7bccf52e97e65c7f68cf36bfef',
  'supabase/functions/importar-nomina/index.ts': '60ce9fb1f0fd168127b7bdbeddd1d72b79c8c86efc759b70704a22f2d1555c09',
  'supabase/functions/importar-nomina/deno.json': 'a9a29da36c2576f755dd868b9f553a02afdf7d7bccf52e97e65c7f68cf36bfef',
  'supabase/functions-retiradas/entrevista-personal-neutral/index.ts': 'f7923ec47ab5707b2e20d4ef261511ae76d24a3e006d216b211988e0be83ac3b',
};

for (const [rel, huella] of Object.entries(COPIAS)) {
  const s = leer(rel);
  check(`existe ${rel}`, s !== null);
  if (s !== null) check(`${rel} es la copia de producción`, sha(s) === huella, sha(s));
}

const USADAS = [
  { slug: 'entrevista-personal', verifyJwt: true, roles: ['Propietario', 'Encargado'], sesion: /supabaseAdmin\.auth\.getUser\(match\[1\]\)/, ia: 'anthropic.messages.create(' },
  { slug: 'importar-albaran', verifyJwt: false, roles: ['Propietario', 'Encargado'], sesion: /\/auth\/v1\/user`/, ia: 'https://api.anthropic.com/v1/messages' },
  { slug: 'importar-nomina', verifyJwt: false, roles: ['Propietario'], sesion: /\/auth\/v1\/user`/, ia: 'https://api.anthropic.com/v1/messages' },
];

const manifiesto = JSON.parse(leer('supabase/functions/edge-security-manifest.json'));
const programa = leer('fuente.js') || '';

for (const f of USADAS) {
  const s = leer(`supabase/functions/${f.slug}/index.ts`);
  if (s === null) continue;
  check(`${f.slug}: sin dirección de proyecto escrita`, !/https:\/\/[a-z]{20}\.supabase\.co/i.test(s));
  check(`${f.slug}: sin claves escritas`, !/sb_secret_|sb_publishable_|eyJ[a-zA-Z0-9_-]{20,}|sk-ant-/.test(s));
  check(`${f.slug}: pide «Authorization: Bearer»`, /authorization\.match\(\/\^Bearer\\s\+\(\.\+\)\$\/i\)/.test(s));
  const iSesion = s.search(f.sesion);
  const iPerfil = s.indexOf('perfiles');
  const iLlamada = s.indexOf('await autenticar(req)') >= 0 ? s.indexOf('await autenticar(req)') : s.indexOf('await autorizar(req)');
  const iIa = s.lastIndexOf(f.ia);
  check(`${f.slug}: comprueba la sesión con el servidor`, iSesion >= 0);
  check(`${f.slug}: comprueba el cargo en perfiles`, iPerfil > iSesion);
  check(`${f.slug}: la comprobación va antes que la IA`, iLlamada >= 0 && iLlamada < iIa, `${iLlamada} < ${iIa}`);
  check(`${f.slug}: solo perfiles activos`, /activo !== true/.test(s));
  for (const rol of f.roles) check(`${f.slug}: admite ${rol}`, s.includes(`"${rol}"`));
  if (f.roles.length === 1) check(`${f.slug}: no admite Encargado`, !s.includes('"Encargado"'));
  const m = manifiesto.functions.find((x) => x.slug === f.slug);
  check(`${f.slug}: está en el manifiesto de seguridad`, !!m);
  if (m) {
    check(`${f.slug}: verify_jwt igual que producción (${f.verifyJwt})`, m.verify_jwt === f.verifyJwt);
    check(`${f.slug}: expuesta solo con sesión`, m.exposure === 'authenticated');
  }
  check(`${f.slug}: el programa la usa`, programa.includes(f.slug));
}

check('entrevista-personal-neutral no está entre las funciones desplegables',
  !existsSync(path.join(raiz, 'supabase/functions/entrevista-personal-neutral')));
check('entrevista-personal-neutral no está en el manifiesto',
  !manifiesto.functions.some((x) => x.slug === 'entrevista-personal-neutral'));
check('el programa no usa entrevista-personal-neutral', !programa.includes('entrevista-personal-neutral'));

if (fallos) {
  console.log(`F3_FUNCIONES_PRODUCCION_FALLOS=${fallos}`);
  process.exit(1);
}
console.log('F3_FUNCIONES_PRODUCCION_OK=1');
