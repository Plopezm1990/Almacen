// Lectura de funciones SQL en las migraciones, sin base de datos (INV-13, fase 4, entrega 4).
// La usan las pruebas PGlite de recetas (a través de tests/helpers/inv13-venta-andamio.mjs) y la prueba
// del paquete de producción (tests/inventario/inv13-paquete-produccion-contract.mjs), que corre sin PGlite.

// Sentencia «create … function» completa de la última definición en un archivo, y su cuerpo.
export function definicion(texto, nombre) {
  const re = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${nombre.replace('.', '\\.')}\\s*\\(`, 'gi');
  let m, ini = -1;
  while ((m = re.exec(texto))) ini = m.index;
  if (ini < 0) throw new Error('no encontrada: ' + nombre);
  const mm = /\bas\s+(\$[a-zA-Z_]*\$)/i.exec(texto.slice(ini));
  const a = ini + mm.index + mm[0].length;
  const b = texto.indexOf(mm[1], a);
  const fin = texto.indexOf(';', b + mm[1].length);
  return { sentencia: texto.slice(ini, fin + 1), cuerpo: texto.slice(a, b) };
}
