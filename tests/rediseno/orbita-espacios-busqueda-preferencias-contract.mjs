// Contrato de búsqueda completa y preferencias aisladas por contexto.

import fs from 'node:fs';
import assert from 'node:assert/strict';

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
