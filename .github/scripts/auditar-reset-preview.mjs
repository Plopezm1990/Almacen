import fs from 'node:fs';
import vm from 'node:vm';

const codigo = fs.readFileSync('reset-pruebas-preview.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');

class LocalStorageFake {
  constructor(inicial = {}) { this.map = new Map(Object.entries(inicial)); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? String(this.map.get(k)) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  snapshot() { return Object.fromEntries(this.map); }
}

let fallos = 0;
function check(condicion, mensaje) {
  if (condicion) console.log(`[OK] ${mensaje}`);
  else { console.error(`[FAIL] ${mensaje}`); fallos++; }
}

function documentFake() {
  const head = { appendChild() {} };
  return { head, documentElement: head, createElement() { return { setAttribute() {} }; } };
}

function ejecutar(hostname, inicial) {
  const localStorage = new LocalStorageFake(inicial);
  const sessionStorage = new LocalStorageFake();
  const document = documentFake();
  const window = {
    location: { hostname, href: `https://${hostname}/`, hash: '' },
    localStorage,
    sessionStorage,
    Storage: LocalStorageFake,
    setInterval() { return 0; },
    clearInterval() {},
    fetch: async () => ({ ok: true })
  };
  window.window = window;
  window.document = document;
  const contexto = vm.createContext({ window, localStorage, document, Storage: LocalStorageFake, console });
  vm.runInContext(codigo, contexto, { filename: 'reset-pruebas-preview.js' });
  return { window, localStorage, contexto };
}

const estructura = {
  'almacen:empresas': '[{"id":"empresa-a"}]',
  'almacen:locales': '[{"id":"a1","empresaId":"empresa-a"}]',
  'almacen:localActivoId': '"a1"',
  'almacen:configEmpresa': '{"marca":"Empresa A"}',
  'almacen:disenoMenu': '"B"',
  'almacen:temaOscuro': 'false',
  'almacen:pinPropietario': '"hash-pin"'
};

const operativos = {
  'almacen:productos': '[{"id":"p1"}]',
  'almacen:proveedores': '[{"id":"prov1"}]',
  'almacen:clientes': '[{"id":"c1"}]',
  'almacen:pedidos': '[{"id":"ped1"}]',
  'almacen:movimientos': '[{"id":"m1"}]',
  'almacen:arqueos': '[{"id":"a1"}]',
  'almacen:empleados': '[{"id":"e1"}]',
  'almacen:facturasDirectas': '[{"id":"f1"}]',
  'almacen:historialRespaldos': '[{"id":"r1"}]',
  'almacen:auditoria': '[{"id":"au1"}]',
  'almacen:claveFuturaOperativa': '[{"id":"x1"}]',
  'almacen__pendientes': '["productos","pedidos"]',
  'almacen__borrados:movimientos': '["m-antiguo"]',
  'almacen__borrados:productos': '["p-antiguo"]',
  'almacen__caducidades_avisadas': '["lote1"]',
  'sb-auth-token-de-prueba': 'NO_TOCAR'
};

const previewHost = 'deploy-preview-10--chic-entremet-9107cf.netlify.app';
const prodHost = 'chic-entremet-9107cf.netlify.app';

// PREVIEW: debe limpiar la copia anterior, dejar el bootstrap QA mínimo y
// conservar la autenticación ajena al almacén.
const preview = ejecutar(previewHost, { ...estructura, ...operativos });
const snapPreview = preview.localStorage.snapshot();
check(preview.window.__modoPruebasQA === true, 'Preview entra en modo QA');
check(preview.window.__modoPruebasLocal === false, 'Preview conectado no se marca como modo local');
check(preview.window.__resetPruebasEjecutado === true, 'Preview ejecuta el reset en la primera carga');
const bootstrap = ['almacen:empresas', 'almacen:locales', 'almacen:localActivoId', 'almacen:productos', 'almacen:movimientos'];
for (const k of bootstrap) check(k in snapPreview, `Deja bootstrap QA: ${k}`);
for (const k of Object.keys(estructura).concat(Object.keys(operativos)).filter(k => k.startsWith('almacen:') && !bootstrap.includes(k))) {
  check(!(k in snapPreview), `Borra dato anterior: ${k}`);
}
check(!('almacen__pendientes' in snapPreview), 'Elimina cola de pendientes anterior');
check(!('almacen__borrados:movimientos' in snapPreview) && !('almacen__borrados:productos' in snapPreview), 'Elimina marcadores de borrados anteriores');
check(!('almacen__caducidades_avisadas' in snapPreview), 'Elimina avisos de caducidad de datos antiguos');
check(snapPreview['sb-auth-token-de-prueba'] === 'NO_TOCAR', 'No toca almacenamiento de autenticación ajeno a almacen:');
check(snapPreview['la_suite_reset_total_20260904_v6_qa'] === '1', 'Deja marcador de reset QA realizado');

// Una sola vez: los datos creados DESPUÉS del reset deben sobrevivir a una recarga.
preview.localStorage.setItem('almacen:productos', '[{"id":"nuevo-test"}]');
vm.runInContext(codigo, preview.contexto, { filename: 'reset-pruebas-preview.js' });
check(preview.localStorage.getItem('almacen:productos')?.includes('nuevo-test'), 'No vuelve a borrar los datos nuevos en cada recarga');

// PRODUCCIÓN: absolutamente nada debe alterarse.
const inicialProd = { ...estructura, ...operativos };
const prod = ejecutar(prodHost, inicialProd);
const snapProd = prod.localStorage.snapshot();
check(prod.window.__modoPruebasLocal !== true, 'Producción no entra en modo de pruebas');
check(JSON.stringify(snapProd) === JSON.stringify(inicialProd), 'Producción queda byte-a-byte sin modificaciones');
check(!('la_suite_reset_pruebas_multilocal_v1' in snapProd), 'Producción no recibe marcador del reset');

// Integración estática: el reset se carga antes de la aplicación.
const posReset = index.indexOf('src="./reset-pruebas-preview.js"');
const fuente = fs.readFileSync('fuente.js', 'utf8');
check(index.includes('src="./reset-pruebas-preview.js"></script>') && index.indexOf('src="./reset-pruebas-preview.js"></script>') < index.indexOf('src="./fuente.js?v='), 'index carga el reset antes de la aplicación');
check(codigo.includes('window.__modoPruebasQA = true;') && codigo.includes('QA_BLOCKED_PRODUCTION_SUPABASE'), 'Preview activa QA y bloquea Supabase productivo');
check(posReset >= 0 && fuente.includes('window.__modoPruebasLocal') && fuente.includes('!window.__modoPruebasLocal'), 'La aplicación distingue modo local y sincronización');

if (fallos) {
  console.error(`\n${fallos} comprobación(es) fallaron.`);
  process.exit(1);
}
console.log('\nRESET PREVIEW: TODAS LAS COMPROBACIONES PASARON');
