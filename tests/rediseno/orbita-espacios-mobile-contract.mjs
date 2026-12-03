// Contrato de la Fase 3: directorio táctil y subvista de módulo.

import fs from 'node:fs';
import assert from 'node:assert/strict';

const fuente = fs.readFileSync('fuente.js', 'utf8');
const css = fs.readFileSync('la-apariencia.css', 'utf8');

assert.match(fuente, /function NavInferiorOrbitaEspacios\(/, 'fuente: existe el directorio móvil por espacios');
assert.match(fuente, /setVista\("modulo"\)/, 'fuente: abrir un módulo entra en una segunda vista');
assert.match(fuente, /‹ Volver/, 'fuente: la segunda vista tiene retorno accesible');
assert.match(fuente, /data-la-panel-tablet/, 'fuente: tablet tiene estado de panel superpuesto separado de la contracción');
assert.match(fuente, /function NavInferior\([\s\S]*?if \(diseno === "orbita"\) return import_react4\.default\.createElement\(NavInferiorOrbitaEspacios/, 'fuente: Órbita usa el menú móvil nuevo y otros diseños conservan el camino existente');
assert.match(fuente, /100dvh|safe-area|safe-area-inset/, 'fuente: el flujo móvil mantiene la referencia de altura segura');

assert.match(css, /@media \(max-width: 767px\)[\s\S]*?data-la-navegacion="espacios-v1"/, 'css: el lateral no reserva espacio en móvil');
assert.match(css, /la-orbita-mobile-module[\s\S]*?min-height: 48px/, 'css: las tarjetas táctiles respetan 48 px');
assert.match(css, /la-orbita-mobile-directory-detail/, 'css: existe la segunda vista de detalle');
assert.match(css, /@media \(min-width: 768px\) and \(max-width: 1199px\)/, 'css: el rango tablet está delimitado');
assert.match(css, /data-la-panel-tablet="true"[\s\S]*?width: 280px/, 'css: tablet abre un panel superpuesto con nombres');

console.log('REDISENO_ORBITA_ESPACIOS_MOVIL=OK');
