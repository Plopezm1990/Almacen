// Contrato estructural de la Fase 2. La prueba no sustituye al recorrido
// visual; evita que el shell legado vuelva a tomar la propiedad del menú.

import fs from 'node:fs';
import assert from 'node:assert/strict';

const fuente = fs.readFileSync('fuente.js', 'utf8');
const shell = fs.readFileSync('la-orbita-shell.js', 'utf8');
const css = fs.readFileSync('la-apariencia.css', 'utf8');

assert.match(fuente, /function SidebarOrbitaEspacios\(props\)/, 'fuente: existe el lateral React de espacios');
assert.match(fuente, /data-la-navegacion.*espacios-v1/, 'fuente: el lateral tiene un modo explícito para el shell');
assert.match(fuente, /crearModeloEspaciosOrbita\(grupos, \{ mostrarEnlaceDevolucionProveedor \}\)/, 'fuente: el lateral consume el modelo filtrado');
assert.match(fuente, /aria-pressed.*espacioActual/, 'fuente: el selector refleja el espacio visible autorizado');
assert.match(fuente, /Todos los módulos/, 'fuente: existe el directorio virtual');
assert.match(fuente, /function PestanasAreaOrbita[\s\S]*?return null;/, 'fuente: la fila de pestañas duplicada no se monta en la opción 3');
assert.match(fuente, /\["plantasLocales", "espaciosLocales"\][\s\S]*?cacheLocalOmitida[\s\S]*?estructuraServidor/, 'fuente: las plantas y espacios no vuelven a escribirse en el almacén KV cuando ya tienen fuente servidor');

assert.match(shell, /var menuEspacios = marco\.querySelector\(':scope > \[data-la-navegacion="espacios-v1"\]'/, 'shell: detecta el menú nuevo explícito');
assert.match(shell, /var sidebar = menuEspacios \|\| prepararSidebar\(\)/, 'shell: conserva el camino legacy para otros modos');
assert.match(shell, /if \(!menuEspacios\) \{[\s\S]*?prepararToggle\(sidebar\);/, 'shell: solo el menú legacy recibe mutaciones y toggle');

assert.match(css, /--la-shell-width: 240px/, 'css: escritorio expandido mide 240 px');
assert.match(css, /--la-shell-width: 72px/, 'css: contraído mide 72 px');
assert.match(css, /:has\(> aside\[data-la-navegacion="espacios-v1"\]\[data-la-navegacion-contraida="true"\]\)\s*\{\s*--la-shell-width: 72px;/, 'css: la columna del grid se contrae junto al lateral nuevo');
assert.match(css, /\.la-orbita-shell:has\(> aside\.la-orbita-sidebar\.la-orbita-colapsada\)\s*\{\s*--la-shell-width: 76px;/, 'css: el lateral legacy contraído no deja una columna negra');
assert.doesNotMatch(css, /aside\[data-la-navegacion="espacios-v1"\]\s+\[data-la-navegacion-contraida="true"\]/, 'css: no busca el estado contraído en un descendiente inexistente');
assert.match(css, /\.la-orbita-espacios-brand img\s*\{[^}]*width: 128px; height: 94px;/, 'css: el logo expandido usa la misma proporción que la cabecera');
assert.match(css, /\.la-orbita-espacios-brand \.la-orbita-espacios-label\s*\{\s*display: none;/, 'css: el lateral no duplica el nombre junto al logotipo maestro');
assert.match(css, /@media \(min-width: 768px\) and \(max-width: 1199px\)[\s\S]*?--la-shell-width: 72px/, 'css: tablet reserva solo un rail de 72 px');
assert.match(css, /data-la-navegacion="espacios-v1"[^}]*display: none !important/, 'css: móvil no reserva lateral');
assert.match(css, /\.la-orbita-espacios-sidebar\s*\{[\s\S]*?display: flex;[\s\S]*?overflow: hidden;[\s\S]*?overscroll-behavior: contain;/, 'css: el lateral nuevo no compite con su lista por el desplazamiento');
assert.match(css, /\.la-orbita-espacios-nav\s*\{[\s\S]*?overflow-x: hidden;[\s\S]*?overflow-y: auto;[\s\S]*?overscroll-behavior: contain;/, 'css: la lista del lateral es la única zona vertical desplazable');
assert.match(css, /\.la-orbita-main\s*\{[\s\S]*?overflow-x: hidden !important;[\s\S]*?overflow-y: auto(?: !important)?;[\s\S]*?overscroll-behavior: contain;/, 'css: el contenido central no arrastra el viewport ni crea scroll horizontal');
assert.match(css, /\.la-orbita-shell\s*\{[\s\S]*?max-width: 100vw;[\s\S]*?overscroll-behavior: none;/, 'css: el shell queda contenido en el viewport');

console.log('REDISENO_ORBITA_ESPACIOS_UI=OK');
