// Contrato de la opción 3: espacio -> módulo -> pantalla.
// El modelo se ejecuta desde fuente.js y desde su espejo; no se copia aquí.

import fs from 'node:fs';
import assert from 'node:assert/strict';
import '../helpers/ap3a-formatos-global.mjs'; // 3A: funciones comunes de nombres, dinero, fechas y plurales

function extraerModelo(texto, nombre) {
  const ini = texto.indexOf('const AREAS_ORBITA = [');
  const fin = texto.indexOf('function agruparNavegacionRediseno(grupos, diseno) {', ini);
  assert.ok(ini > 0 && fin > ini, `${nombre}: no se encuentra el bloque del modelo de Órbita`);
  const bloque = texto.slice(ini, fin);
  return new Function(`${bloque}\nreturn { AREAS_ORBITA, ESPACIOS_ORBITA, crearModeloEspaciosOrbita, resolverDestinoModuloOrbita, resolverUbicacionOrbita };`)();
}

function item(id, label = id) {
  return { id, label, badge: id === 'pedidos' ? 3 : 0 };
}

const fuentes = [
  ['fuente.js', 'fuente.js'],
  ['source-recovery/fuente-recuperado.js', 'source-recovery/fuente-recuperado.js'],
];
const resultados = [];

for (const [nombre, ruta] of fuentes) {
  const texto = fs.readFileSync(ruta, 'utf8');
  const { AREAS_ORBITA, ESPACIOS_ORBITA, crearModeloEspaciosOrbita, resolverDestinoModuloOrbita, resolverUbicacionOrbita } = extraerModelo(texto, nombre);
  assert.deepEqual(ESPACIOS_ORBITA.map((espacio) => [espacio.id, espacio.areaIds]), [
    ['operacion', ['servicio', 'caja_fiscalidad', 'compras', 'inventario']],
    ['gestion', ['equipo', 'calidad', 'informes', 'organizacion']],
  ], `${nombre}: los espacios deben conservar el orden del plan`);

  const grupos = [
    { id: 'inicio', titulo: null, items: [item('dashboard'), item('direccion')] },
    { id: 'ventas', titulo: 'Ventas', items: [item('venta'), item('clientes')] },
    { id: 'caja', titulo: 'Caja', items: [item('caja'), item('devoluciones')] },
    { id: 'compras', titulo: 'Compras', devolucionProveedor: true, items: [item('proveedores'), item('pedidos')] },
    { id: 'almacen', titulo: 'Almacén', items: [item('productos')] },
    { id: 'personal', titulo: 'Personal', items: [item('personal')] },
    { id: 'sistema', titulo: 'Sistema', items: [item('auditoria')] },
    { id: 'organizacion', titulo: 'Organización', items: [item('configuracion')] },
    { id: 'nuevo', titulo: 'Nuevo', items: [item('pantalla_futura')] },
  ];
  const antes = JSON.stringify(grupos);
  const modelo = crearModeloEspaciosOrbita(grupos, { mostrarEnlaceDevolucionProveedor: true });
  assert.equal(JSON.stringify(grupos), antes, `${nombre}: el modelo no debe mutar los grupos filtrados`);
  assert.deepEqual(modelo.globales.map((modulo) => modulo.id), ['inicio', 'sistema'], `${nombre}: Global conserva Inicio y Sistema permitidos`);
  assert.deepEqual(modelo.espacios.map((espacio) => [espacio.id, espacio.modulos.map((modulo) => modulo.id)]), [
    ['operacion', ['servicio', 'caja_fiscalidad', 'compras', 'inventario']],
    ['gestion', ['equipo', 'organizacion']],
  ], `${nombre}: se omiten módulos vacíos, pero se conserva el orden`);
  const compras = modelo.espacios.find((espacio) => espacio.id === 'operacion').modulos.find((modulo) => modulo.id === 'compras');
  assert.deepEqual(compras.pantallas.map((pantalla) => pantalla.id), ['proveedores', 'pedidos', 'devolucion_proveedor'], `${nombre}: Compras conserva la acción especial al final`);
  assert.equal(compras.pantallas.at(-1).accion, 'devolucionProveedor', `${nombre}: la acción especial no contiene un callback ni una ruta inventada`);
  assert.equal(resolverDestinoModuloOrbita(compras).id, 'pedidos', `${nombre}: usa el destino preferido cuando está permitido`);
  const caja = modelo.espacios.find((espacio) => espacio.id === 'operacion').modulos.find((modulo) => modulo.id === 'caja_fiscalidad');
  assert.equal(resolverDestinoModuloOrbita({ ...caja, destino: 'pantalla_prohibida' }).id, 'caja', `${nombre}: cae en la primera pantalla permitida`);
  assert.equal(modelo.todosLosModulos.find((modulo) => modulo.id === 'otros').pantallas[0].id, 'pantalla_futura', `${nombre}: Otros conserva una pantalla desconocida permitida`);
  assert.deepEqual(resolverUbicacionOrbita(modelo, 'venta'), { espacioId: 'operacion', moduloId: 'servicio', pantallaId: 'venta' }, `${nombre}: resuelve una ruta de Operación`);
  assert.deepEqual(resolverUbicacionOrbita(modelo, 'auditoria'), { espacioId: 'global', moduloId: 'sistema', pantallaId: 'auditoria' }, `${nombre}: resuelve Sistema como global`);
  assert.deepEqual(resolverUbicacionOrbita(modelo, 'devoluciones'), { espacioId: 'operacion', moduloId: 'caja_fiscalidad', pantallaId: 'devoluciones' }, `${nombre}: Devoluciones de cliente queda en Caja`);
  assert.deepEqual(resolverUbicacionOrbita(modelo, 'devoluciones', 'proveedor'), { espacioId: 'operacion', moduloId: 'compras', pantallaId: 'devolucion_proveedor' }, `${nombre}: Devoluciones de proveedor queda en Compras`);
  assert.equal(resolverUbicacionOrbita(modelo, 'cocina'), null, `${nombre}: no inventa ubicación para una pantalla no permitida`);
  assert.equal(AREAS_ORBITA.length, 10, `${nombre}: el mapa existente no cambia`);
  resultados.push(JSON.stringify({ globales: modelo.globales.map((modulo) => modulo.id), espacios: modelo.espacios.map((espacio) => [espacio.id, espacio.modulos.map((modulo) => modulo.id)]) }));
}

assert.equal(resultados[0], resultados[1], 'fuente.js y fuente-recuperado.js deben construir el mismo modelo');
console.log('REDISENO_ORBITA_ESPACIOS_MODELO=OK');
