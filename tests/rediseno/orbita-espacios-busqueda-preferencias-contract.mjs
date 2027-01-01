// Contrato de búsqueda completa y preferencias aisladas por contexto.

import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

const fuente = fs.readFileSync('fuente.js', 'utf8');
const shell = fs.readFileSync('la-orbita-shell.js', 'utf8');

assert.match(fuente, /window\.__laNavegacionEspacios = \{/, 'fuente: publica un puente de catálogo para el shell');
assert.match(fuente, /listar: \(\) => modelo\.todosLosModulos\.flatMap/, 'fuente: la búsqueda recibe globales, espacios y Otros');
assert.match(fuente, /navegar: \(id\) =>/, 'fuente: el puente navega mediante el callback protegido');
assert.match(fuente, /la-navegacion-espacios:v1:/, 'fuente: las preferencias tienen versión y clave contextual');
assert.match(fuente, /localStorage\.getItem|localStorage\.setItem/, 'fuente: captura almacenamiento corrupto o bloqueado');
assert.match(fuente, /ambitoNavegacion: ambitoRumbo/, 'fuente: la clave usa el ámbito existente de usuario/empresa/local');

assert.match(shell, /window\.__laNavegacionEspacios/, 'shell: detecta el puente de catálogo');
assert.match(shell, /puenteEspacios\.listar\(\)/, 'shell: no depende de botones visibles para buscar');
assert.match(shell, /puenteEspacios\.navegar\(item\.id\)/, 'shell: la búsqueda usa la navegación protegida');
assert.match(shell, /aceptada !== false/, 'shell: el diálogo no se cierra si el guard cancela');

console.log('REDISENO_ORBITA_BUSQUEDA_PREFERENCIAS=OK');

// Real React renders and DOM events. CI UI runners provide CFG6_UI_DEPS;
// plain static runners can still execute the structural assertions above.
const requireUI = createRequire(process.env.CFG6_UI_DEPS
  ? path.resolve(process.env.CFG6_UI_DEPS, 'package.json')
  : path.resolve('package.json'));
let deps;
try {
  deps = { React: requireUI('react'), client: requireUI('react-dom/client'), JSDOM: requireUI('jsdom').JSDOM };
} catch (error) {
  if (process.env.CFG6_UI_DEPS) throw error;
  console.log('ORBITA_SIDEBAR_EVENTOS=SKIP (configure CFG6_UI_DEPS with React, react-dom and jsdom)');
}
if (deps) {
  const { React, client, JSDOM } = deps;
  const act = React.act || requireUI('react-dom/test-utils').act;
  const dom = new JSDOM('<div id="test-root"></div>', { url: 'https://qa.invalid/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let tablet = false;
  const listeners = new Set();
  window.matchMedia = () => ({
    get matches() { return tablet; },
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  });
  const Icon = (props) => React.createElement('svg', { 'aria-hidden': props['aria-hidden'] });
  const Empty = () => null;
  const extract = (source) => {
    const model = source.slice(source.indexOf('const AREAS_ORBITA = ['), source.indexOf('function agruparNavegacionRediseno(grupos, diseno) {'));
    const sidebar = source.slice(source.indexOf('function SidebarOrbitaEspacios(props) {'), source.indexOf('function SidebarGrupos(props) {'));
    // APAR-4 (26/12/2026): la cabecera del menú enseña la marca del negocio cuando la hay.
    const marca = source.slice(source.indexOf('function useMarcaNegocioAPAR4() {'), source.indexOf('\n}\n', source.indexOf('function MarcaNegocioAPAR4(')) + 3);
    return new Function('import_react4', 'Boxes', 'Files', 'ChevronRight', 'BotonTema', 'BotonSeguridadCuenta', 'BotonModoEmpleado', 'LOGO_PROYECTO', 'NOMBRE_PROYECTO',
      model + '\n' + marca + '\n' + sidebar + '\nreturn { SidebarOrbitaEspacios, crearModeloEspaciosOrbita };')(
        { ...React, default: React }, Icon, Icon, Icon, Empty, Empty, Empty, './la-suite-logo.svg', 'L&A Suite');
  };
  for (const file of ['fuente.js', 'source-recovery/fuente-recuperado.js']) {
    const { SidebarOrbitaEspacios: Sidebar, crearModeloEspaciosOrbita: model } = extract(fs.readFileSync(file, 'utf8'));
    const item = (id) => ({ id, label: id, icon: Icon });
    const grupos = [
      { items: ['dashboard', 'direccion', 'buscar', 'venta', 'clientes', 'caja', 'devoluciones', 'productos', 'personal', 'auditoria', 'pantalla_futura'].map(item) },
      { devolucionProveedor: true, items: ['pedidos', 'proveedores'].map(item) },
    ];
    let accepted = false;
    const calls = [];
    let providerCalls = 0;
    let props = { grupos, tab: 'dashboard', ambitoNavegacion: file + ':A', mostrarEnlaceDevolucionProveedor: true,
      setTab: (id) => { calls.push(id); return accepted; },
      irADevolucionProveedor: () => { providerCalls++; return accepted; } };
    const host = document.getElementById('test-root');
    const root = client.createRoot(host);
    const render = async (updates = {}) => { props = { ...props, ...updates }; await act(async () => root.render(React.createElement(Sidebar, props))); };
    const button = (label) => Array.from(host.querySelectorAll('button')).find((el) => el.getAttribute('aria-label') === label);
    const click = async (el) => { assert.ok(el, file + ': target exists'); await act(async () => { el.focus(); el.click(); }); };
    const module = (id) => host.querySelector('[data-la-orbita-module="' + id + '"] button');
    const screen = (id) => host.querySelector('[data-la-orbita-screen="' + id + '"]');
    const aside = () => host.querySelector('aside');
    await render();
    assert.ok(module('servicio'), 'Inicio starts with modules');
    assert.equal(module('inicio').getAttribute('aria-label'), 'Paneles', 'Global module is distinct from Inicio shortcut');
    assert.ok(button('Todos los módulos').closest('.la-orbita-espacios-footer'));
    assert.equal(button('Todos los módulos').closest('nav'), null, 'Directory remains outside scrolling nav');
    assert.equal(screen('venta'), null);
    await click(module('servicio'));
    assert.equal(document.activeElement, button('Volver a módulos'), 'Explicit desktop exploration focuses Back');
    assert.equal(calls.length, 0, 'Exploring does not navigate or discard pending forms');
    assert.ok(screen('venta'));
    assert.equal(module('compras'), null, 'Details replace module list');
    await click(screen('venta'));
    assert.deepEqual(calls, ['venta'], 'Screen uses existing guard');
    assert.ok(screen('venta'), 'Rejected guard preserves details');
    await click(button('Volver a módulos'));
    assert.equal(document.activeElement, module('servicio'), 'Desktop Back restores module focus');
    const external = document.createElement('button');
    document.body.append(external);
    external.focus();
    await render({ tab: 'venta' });
    assert.equal(document.activeElement, external, 'Passive desktop route does not steal focus');
    await render({ ambitoNavegacion: file + ':passive' });
    assert.equal(document.activeElement, external, 'Passive context does not steal focus');
    await render({ tab: 'dashboard', ambitoNavegacion: file + ':A' });
    await click(module('inicio'));
    accepted = true;
    await click(button('Inicio'));
    assert.ok(module('servicio'), 'Accepted Inicio restores root even when dashboard was already active');
    accepted = false;
    calls.length = 1;
    await click(button('Gestión'));
    assert.ok(module('equipo'));
    assert.equal(module('servicio'), null);
    await click(button('Todos los módulos'));
    const expected = model(grupos, { mostrarEnlaceDevolucionProveedor: true }).todosLosModulos;
    assert.deepEqual(Array.from(host.querySelectorAll('[data-la-orbita-module]')).map((el) => el.dataset.laOrbitaModule), expected.map((m) => m.id));
    for (const m of expected) {
      await click(module(m.id));
      assert.equal(document.activeElement, button('Volver a módulos'), 'Directory exploration focuses Back');
      assert.deepEqual(Array.from(host.querySelectorAll('[data-la-orbita-screen]')).map((el) => el.dataset.laOrbitaScreen), m.pantallas.map((s) => s.id), 'All authorized destinations preserved: ' + m.id);
      await click(button('Volver a módulos'));
      assert.equal(document.activeElement, module(m.id), 'Directory Back restores exact module focus');
    }
    await click(module('compras'));
    await click(screen('devolucion_proveedor'));
    assert.equal(providerCalls, 1, 'Provider uses its dedicated callback');
    assert.deepEqual(calls, ['venta'], 'Provider never becomes an invented setTab route');
    assert.equal(window.__laNavegacionEspacios.navegar('forbidden'), false);
    const restricted = [{ items: ['dashboard', 'personal'].map(item) }];
    window.localStorage.setItem('la-navegacion-espacios:v1:' + file + ':B', JSON.stringify({ espacio: 'gestion', contraido: true }));
    await render({ grupos: restricted, ambitoNavegacion: file + ':B' });
    assert.equal(screen('devolucion_proveedor'), null, 'Context removes stale details');
    assert.equal(window.__laNavegacionEspacios.listar().some((s) => s.id === 'pedidos'), false);
    assert.equal(aside().dataset.laRail, 'true', 'New context preference is read before saving');
    assert.ok(button('Gestión').querySelector('.la-orbita-espacios-space-short').textContent === 'G');
    assert.ok(module('equipo').title);
    await render({ grupos, ambitoNavegacion: file + ':A' });
    await act(async () => { tablet = true; listeners.forEach((fn) => fn()); });
    assert.equal(aside().dataset.laRail, 'true', 'Tablet automatically becomes rail');
    await click(button('Operación'));
    const opener = module('compras');
    await click(opener);
    assert.equal(aside().dataset.laPanelTablet, 'true');
    assert.equal(document.activeElement, button('Volver a módulos'), 'Overlay receives focus');
    await click(screen('pedidos'));
    assert.equal(aside().dataset.laPanelTablet, 'true', 'Rejected guard leaves overlay open');
    await act(async () => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(aside().dataset.laPanelTablet, 'false');
    assert.equal(document.activeElement, module('compras'), 'Escape restores focus to remounted rail module');
    await click(button('Abrir menú de navegación'));
    assert.equal(aside().dataset.laPanelTablet, 'true');
    await click(button('Volver a módulos'));
    assert.equal(document.activeElement, module('compras'), 'Tablet Back restores module focus without closing panel');
    await click(module('compras'));
    external.focus();
    await render({ tab: 'proveedores' });
    assert.equal(document.activeElement, external, 'Passive tablet route does not steal focus');
    await render({ ambitoNavegacion: file + ':tablet-passive' });
    assert.equal(document.activeElement, external, 'Passive tablet context does not steal focus');
    await click(module('compras'));
    accepted = true;
    await click(screen('devolucion_proveedor'));
    assert.equal(aside().dataset.laPanelTablet, 'false', 'Accepted provider guard closes overlay');
    await act(async () => { tablet = false; listeners.forEach((fn) => fn()); });
    assert.equal(aside().dataset.laPanelTablet, 'false', 'Resize closes overlay');
    await act(async () => root.unmount());
    external.remove();
    assert.equal(listeners.size, 0, 'Responsive listener is cleaned up');
    assert.equal(window.__laNavegacionEspacios, undefined, 'Search bridge is cleaned up');
  }
  dom.window.close();
  console.log('ORBITA_SIDEBAR_EVENTOS=PASS (bundle + mirror, React/DOM)');
}
