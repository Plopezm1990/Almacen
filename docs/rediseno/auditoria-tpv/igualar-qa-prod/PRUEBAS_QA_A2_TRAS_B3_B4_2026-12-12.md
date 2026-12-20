# Pruebas en QA-A2 después de aplicar B3 y B4 (2026-12-12)

## Cómo se hicieron

- Base de datos de QA, local QA-A2, empresa QA-EMP-A.
- Todo se ejecutó dentro de **una sola transacción que se deshace al final**. No queda ningún rastro: ni ventas, ni movimientos, ni encargos, ni cambios de permisos.
- Se actuó como dos usuarios de prueba:
  - Cajero/a (`operator.a1`): se le pasó a QA-A2 solo durante la prueba.
  - Encargado/a (`operator.a2`).
- No se tocaron contraseñas ni cuentas de Propietario.
- Comprobado después:
  - 0 restos;
  - las membresías siguen como estaban (2 inactiva en QA-A1, 3 inactiva en QA-A2);
  - la sesión de caja sigue en CIERRE_PROVISIONAL;
  - el stock sigue igual (44 / 110);
  - la función de entrada de stock no cambió.
- QA-A1 no se tocó.

## Resultados

| # | Prueba | Resultado |
|---|---|---|
| 1-3 | Encargado/a: ve su empresa y QA-A2; **no** ve QA-A1 | ✅ |
| 10-11 | Cajero/a: ve QA-A2; **no** ve QA-A1 | ✅ |
| 13 | Cajero/a: venta de 1 unidad | ✅ |
| 14 | Repetir la misma venta no la duplica | ✅ |
| 15 + 21 | Segunda venta y anulación por Encargado/a | ✅ |
| A6-A7 | Venta con precio y devolución con reembolso de 1,50 € en efectivo | ✅ (crea el movimiento de stock y el de caja) |
| A8 | Devolver otra vez lo mismo | ✅ lo rechaza (`devolucion_supera_cantidad_pendiente`) |
| 07 | Encargado/a: traslado almacén → piso | ✅ |
| 08 | Encargado/a: entrada de stock en QA-A1 | ✅ lo rechaza (`contexto_no_autorizado`) |
| 09 | Registro de auditoría (versión de 8 datos) | ✅ |
| 17 | Cajero/a: entrada de stock | ✅ lo rechaza (no tiene permiso) |
| 19-20 + 22 | Encargo de 20 €, señal de 5 € y anulación de la señal | ✅ |
| 12, 18 | Cajero/a: reabrir un cierre provisional | ✅ lo rechaza |
| 04-05 | Encargado/a **sin** permiso dado: reabrir cierre | Lo rechaza. Es lo esperado: por defecto solo el Propietario puede, igual que en producción |
| A1-A2 | Encargado/a **con** el permiso «reabrir cierre» dado por el Propietario | ✅ reabre la caja (queda ABIERTA) |
| 06 / A3 | **Entrada de mercancía (recepción de stock)** | ❌ **falla**: `column reference "elem" is ambiguous` |

## Fallo encontrado: la entrada de mercancía

- La función `registrar_entrada_stock` de **producción** tiene un fallo.
  - Declara 5 variables que no usa (`elem`, `minimo`, `fraccionable`, `precision_cantidad`, `unidad`).
  - Esas variables se llaman igual que columnas de su propia consulta, y PostgreSQL se niega a ejecutarla.
- El fallo viene de la migración `20261028170000_pm10_recepcion_stock_atomica.sql`.
- QA tenía una versión ya corregida. Al igualar QA con producción en B3 (decisión «gana producción»), QA recibió también el fallo.
- En producción **nunca** se ha registrado una recepción de stock por esta vía: hay 0 operaciones de recepción. Esto encaja con el fallo.
- La app sí usa esta función (`fuente.js`, botón de recepción de mercancía).

### Arreglo preparado (sin aplicar)

- Archivo: `B8_arreglo_entrada_stock.sql`.
- Quita solo esas 5 líneas de declaración. Lo demás queda igual que en producción. Los permisos se mantienen.
- Comprobado en QA dentro de la transacción deshecha: con el arreglo, la entrada de stock funciona (✅ A5).
- Comprobado en la copia local de producción: se aplica sin errores y conserva los permisos.
- Hay que aplicarlo en QA **y** en producción, cada uno con autorización.

## Qué no se ha repetido

- Las pruebas de pantalla (navegador) de la Fase 1 no se han repetido. Para hacerlas habría que activar otra vez las cuentas de prueba y ponerles contraseñas temporales.
- `abc_catalogo_guardar_productos` (guardar catálogo) no se ha probado en esta batería.

## B8 aplicado en QA (2026-12-12, autorizado por el dueño)

- Antes de aplicar se comprobó que la función de QA era exactamente la esperada. El cambio se aplicó dentro de un bloque que se habría deshecho solo si el resultado no coincidía con el ensayado.
- Resultado: la función coincide con el ensayo (md5 `c14425e73599ee422a73b96f1ec8a4a7`) y los permisos siguen iguales.
- Prueba posterior en QA-A2 (se deshizo sola y no dejó rastro):
  - Encargado/a mete 3 unidades: ✅ (almacén de 110 a 113 dentro de la prueba).
  - Repetir la misma entrada no la duplica: ✅
  - Entrada en QA-A1: rechazada ✅
  - Cajero/a: rechazada ✅
- Comprobado después: 0 restos, stock 44/110 como antes, membresías como estaban.
- **Pendiente:** aplicar B8 en producción, con autorización. Mientras tanto esta función es la única diferencia nueva entre QA y producción.

## B8 aplicado en producción (2026-12-12, autorizado por el dueño)

- Mismo método que en QA:
  - antes de aplicar se comprobó que la función era la esperada (md5 `26917f9a…`);
  - el cambio se habría deshecho solo si el resultado no coincidía con el ensayado.
- Resultado: md5 `c14425e73599ee422a73b96f1ec8a4a7`, igual que QA. Los permisos no cambian (`authenticated` puede ejecutarla).
- Solo se cambió esta función. No se tocaron datos.
- No se ha hecho ninguna prueba con usuarios reales de producción. La primera recepción de mercancía real confirmará el arreglo, igual que ya se comprobó en QA.
- La migración `supabase/migrations/20261212130000_b8_arreglo_registrar_entrada_stock.sql` deja este arreglo en el repositorio (autorizado por el dueño). Probada en una copia de producción: aplicada dos veces, queda con el mismo md5 y los mismos permisos.

## B5 aplicado en QA (2026-12-12, autorizado por el dueño)

B5 iguala los permisos de 29 tablas y 37 funciones: cada rol se queda solo con lo que tiene en los dos entornos.

- **Antes de aplicar:** los permisos de QA, objeto por objeto (66), eran exactamente los de la copia ensayada (QA + B3 + B4 + B8). Huella: `herramientas/huella_permisos_b5.sql`.
- **Aplicación:** en una sola transacción, con una comprobación al final. Si algún objeto no quedaba como en el ensayo, todo se deshacía. El resultado coincidió en los 66 objetos.
- **Ensayo previo:** después de B5, la copia de QA y la copia de producción con B5 tienen la misma huella de permisos. Aplicarlo dos veces no da problemas.
- **Prueba posterior en QA-A2** (se deshizo sola y no dejó rastro):
  - Encargado/a: entrada de mercancía ✅, traslado ✅, auditoría ✅.
  - Encargado/a ve el stock de QA-A2 (16 productos) y **no** el de QA-A1 (0).
  - Cajero/a: venta ✅, devolución con reembolso ✅, encargo ✅ y señal ✅. Ve sus movimientos.
  - Cajero/a: escribir en el stock directamente, sin pasar por la app → **rechazado** («permission denied»). Es lo correcto: todo pasa por las funciones del servidor.
  - Encargado/a anula la señal ✅.
- Comprobado después: 0 restos, stock 44/110, membresías como estaban.

### Observación (no la causa B5)

- La app escribe directamente en `prefiltros_candidatos` (alta y baja).
- En QA, `authenticated` ya solo podía leer esa tabla **antes** de B5, y B5 no lo ha cambiado.
- Si esa pantalla se usa en QA, la escritura fallará. Queda anotado para revisarlo aparte.
