import fs from 'node:fs';
import vm from 'node:vm';

const codigo = fs.readFileSync('reset-pruebas-preview.js', 'utf8');
const PROD = 'flqercbgpgmmfaakrwkc.supabase.co';

class StorageFake {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(String(k), String(v)); }
  removeItem(k) { this.m.delete(k); }
}

function documentFake() {
  const head = { appendChild() {} };
  return { head, documentElement: head, createElement() { return { setAttribute() {} }; } };
}

async function probar(hostname, debeSerPreview) {
  let llamadasRed = 0;
  const window = {
    location: { hostname, href: `https://${hostname}/` },
    localStorage: new StorageFake(),
    sessionStorage: new StorageFake(),
    Storage: StorageFake,
    setInterval() { return 0; },
    clearInterval() {},
    URL,
    console,
    fetch: async (input) => {
      llamadasRed++;
      return { ok: true, input };
    }
  };
  window.window = window;

  const document = documentFake();
  window.document = document;
  const ctx = vm.createContext({ window, localStorage: window.localStorage, URL, document, Storage: StorageFake, console });
  vm.runInContext(codigo, ctx, { filename: 'reset-pruebas-preview.js' });

  if (debeSerPreview) {
    if (window.__modoPruebasQA !== true || window.__modoPruebasLocal === true) throw new Error(`${hostname}: modo QA no activo`);
    if (window.__qaFetchProduccionBloqueado !== true) throw new Error(`${hostname}: wrapper no instalado`);
    try {
      await window.fetch(`https://${PROD}/rest/v1/__pm02_probe`);
      throw new Error(`${hostname}: fetch productivo resolvio`);
    } catch (e) {
      if (!String(e?.message || e).includes('QA_BLOCKED_PRODUCTION_SUPABASE')) throw e;
    }
    if (llamadasRed !== 0) throw new Error(`${hostname}: la peticion productiva alcanzo fetch original`);

    await window.fetch('https://cdn.tailwindcss.com/');
    if (llamadasRed !== 1) throw new Error(`${hostname}: trafico no productivo bloqueado por error`);
  } else {
    if (window.__modoPruebasLocal === true) throw new Error(`${hostname}: QA activado fuera de Preview`);
    if (window.__qaFetchProduccionBloqueado === true) throw new Error(`${hostname}: wrapper instalado fuera de Preview`);
    await window.fetch(`https://${PROD}/rest/v1/__pm02_probe`);
    if (llamadasRed !== 1) throw new Error(`${hostname}: comportamiento normal alterado`);
  }

  return { hostname, debeSerPreview, llamadasRed };
}

const resultados = [];
resultados.push(await probar('deploy-preview-13--chic-entremet-9107cf.netlify.app', true));
resultados.push(await probar('6a9a7afd0fe79b0009cac69b--chic-entremet-9107cf.netlify.app', true));
resultados.push(await probar('chic-entremet-9107cf.netlify.app', false));
resultados.push(await probar('main--chic-entremet-9107cf.netlify.app', false));

console.log(JSON.stringify(resultados, null, 2));
console.log('PM02_BARRERA_FETCH_OK=1');
console.log('PM02_PRODUCCION_NO_AFECTADA=1');
