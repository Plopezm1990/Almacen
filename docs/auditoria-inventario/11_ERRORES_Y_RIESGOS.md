# 11 · Errores y riesgos

36 hallazgos: 6 🔴 P0, 11 🟠 P1, 14 🟡 P2, 4 🟢 P3, 1 🔵 P4. «Simulación Sxx» remite a [14_PLAN_DE_PRUEBAS.md](14_PLAN_DE_PRUEBAS.md) y a [simulacion/](simulacion/).

Las horas son una referencia de trabajo de un programador con experiencia, sin contar esperas de autorización ni revisión del propietario. Margen de error: ±40 %.

Los hallazgos marcados «código» se han deducido leyendo el programa y no se han visto fallar.

| Id | Prioridad | Hallazgo | Fase |
|---|---|---|---|
| [INV-01](#inv-01) | 🔴 P0 | La producción no llega al servidor: ingredientes y elaborados vuelven a la cifra anterior | 1 |
| [INV-02](#inv-02) | 🔴 P0 | No se pueden registrar cantidades con decimales (kg, litros) | 1 |
| [INV-03](#inv-03) | 🔴 P0 | Anular, eliminar o corregir un albarán no quita la mercancía del stock | 1 |
| [INV-04](#inv-04) | 🔴 P0 | «Recibir sin albarán» marca el pedido como recibido, pero la mercancía no entra | 1 |
| [INV-05](#inv-05) | 🔴 P0 | Entregar un encargo no descuenta el stock | 1 |
| [INV-06](#inv-06) | 🔴 P0 | Aplicar un conteo borra las ventas hechas después de contar | 1 |
| [INV-07](#inv-07) | 🟠 P1 | El cambio y el relleno de aceite no descuentan stock | 2 |
| [INV-08](#inv-08) | 🟠 P1 | El ajuste entre productos se deshace, pero deja un gasto creado | 2 |
| [INV-09](#inv-09) | 🟠 P1 | La reconciliación siempre dice que todo está bien | 2 |
| [INV-10](#inv-10) | 🟠 P1 | El stock inicial no deja movimiento | 2 |
| [INV-11](#inv-11) | 🟠 P1 | Si falla la conexión, el coste del producto cambia aunque la entrada no se confirme | 2 |
| [INV-12](#inv-12) | 🟠 P1 | Cambiar el stock mínimo no sirve: vuelve al anterior | 2 |
| [INV-13](#inv-13) | 🟠 P1 | Vender no descuenta los ingredientes de la receta | 4 |
| [INV-14](#inv-14) | 🟠 P1 | Lotes y caducidades sin consumo real ni retirada de producto | 4 |
| [INV-15](#inv-15) | 🟠 P1 | Permisos demasiado amplios en datos de compras y catálogo | 1 |
| [INV-16](#inv-16) | 🟠 P1 | El catálogo es una única lista que se reescribe entera (máximo 2.000 productos) | 4 |
| [INV-17](#inv-17) | 🟠 P1 | Las estadísticas usan solo los últimos 2.000 movimientos | 2 |
| [INV-18](#inv-18) | 🟡 P2 | Coste ausente mostrado como «€0,00» y salidas a 0 | 3 |
| [INV-19](#inv-19) | 🟡 P2 | Las mermas de cocina no aparecen en Mermas | 3 |
| [INV-20](#inv-20) | 🟡 P2 | Horas y fechas de movimientos en horario UTC | 3 |
| [INV-21](#inv-21) | 🟡 P2 | Códigos internos a la vista | 5 |
| [INV-22](#inv-22) | 🟡 P2 | Formularios largos y sin orden de uso | 5 |
| [INV-23](#inv-23) | 🟡 P2 | Texto demasiado pequeño y KPI apilados en móvil | 5 |
| [INV-24](#inv-24) | 🟡 P2 | Nombres distintos para lo mismo | 5 |
| [INV-25](#inv-25) | 🟡 P2 | Sin importación ni exportación masiva de productos | 4 |
| [INV-26](#inv-26) | 🟡 P2 | Reposición simple: sin máximo, seguridad configurable ni cantidad ya pedida | 6 |
| [INV-27](#inv-27) | 🟡 P2 | No hay comparador de proveedores | 4 |
| [INV-28](#inv-28) | 🟡 P2 | Merma sin responsable visible, sin autorización y con dos entradas | 3 |
| [INV-29](#inv-29) | 🟡 P2 | Sin conexión: comportamiento desigual | 2 |
| [INV-30](#inv-30) | 🟡 P2 | Relaciones sin proteger en la base de datos | 4 |
| [INV-31](#inv-31) | 🟡 P2 | Toda la aplicación en un archivo de 140.640 líneas | 4 |
| [INV-32](#inv-32) | 🟢 P3 | Detalles visuales | 5 |
| [INV-33](#inv-33) | 🟢 P3 | Selector de producto sin buscador y unidad en texto libre | 5 |
| [INV-34](#inv-34) | 🟢 P3 | Lectura de códigos dependiente del navegador | 6 |
| [INV-35](#inv-35) | 🟢 P3 | Sin variantes ni fusión de duplicados | 4 |
| [INV-36](#inv-36) | 🔵 P4 | Inteligencia: previsión, desviaciones y pedido automático | 7 |

## INV-01

**🔴 P0 · La producción no llega al servidor: ingredientes y elaborados vuelven a la cifra anterior**

- **Categoría:** Integridad de stock
- **Ubicación (archivo, componente, tabla o pantalla):** Producción → «Registrar producción» · `fuente.js:113388` (`crearLogicaProduccion`)
- **Evidencia:** Simulación S05 y S06. El servidor no admite ningún tipo de movimiento de producción (`movimientos_stock_tipo_check`) y ninguna de sus funciones lee las fichas ni las órdenes.
- **Descripción:** `producir` y `anularProduccion` cambian el stock solo en el dispositivo. La siguiente sincronización lo sustituye por el del servidor. La orden sí queda guardada, así que parece hecha.
- **Cómo reproducirlo:** Producir 190 churros con 10 kg de harina y recargar: harina 90 → 100, churros 190 → 0.
- **Impacto operativo:** Los elaborados quedan a 0 y el TPV puede rechazar su venta. Hay que rehacer el stock con un conteo.
- **Impacto económico:** La harina consumida sigue contada como existencia: inventario inflado y coste de ventas falso.
- **Solución:** Función de servidor `registrar_produccion` (y su anulación) que descuente ingredientes y sume el elaborado en una sola operación, con identificador único.
- **Alternativas:** Provisional: avisar en la pantalla de que la producción no mueve stock y corregir con un conteo.
- **Complejidad:** Alta
- **Dependencias:** INV-02 (gramos y decimales)
- **Riesgo de la solución:** Medio: toca el núcleo de stock; se hace con función nueva sin cambiar las actuales
- **Esfuerzo (h):** 24–32
- **Criterios de aceptación:** Tras recargar y en otro dispositivo se ven −10 kg y +190; repetir el envío no duplica; anular devuelve ambos.
- **Pruebas:** Contrato PGlite, S05/S06 en verde, prueba en QA con dos navegadores

## INV-02

**🔴 P0 · No se pueden registrar cantidades con decimales (kg, litros)**

- **Categoría:** Integridad de datos
- **Ubicación (archivo, componente, tabla o pantalla):** Ficha de producto; recepción; mermas; conteos · `fuente.js:119423`, `private.pm07_validar_cantidad`
- **Evidencia:** S03 y S04. En QA, 97 de 99 productos están marcados «sin decimales»; en producción, los 11. El formulario no tiene el campo.
- **Descripción:** Cada producto lleva dos datos internos, «fraccionable» y «número de decimales». La pantalla nunca los pregunta y se quedan en «no» y 0, aunque la unidad sea kg.
- **Cómo reproducirlo:** Crear un producto en «kg» y confirmar un albarán de 12,5 kg: «precision_cantidad_excedida».
- **Impacto operativo:** Bloquea recepciones, mermas y conteos de harina, chocolate, leche o aceite. El mensaje es técnico.
- **Impacto económico:** Obliga a redondear o a no registrar: diferencias constantes en las materias primas, que son el mayor coste.
- **Solución:** Pedir en la ficha «¿Se cuenta con decimales?» (activado y con 3 decimales si la unidad es kg o litro) y función de servidor que lo cambie en los productos existentes.
- **Alternativas:** Trabajar en gramos enteros: funciona hoy, pero el coste por gramo es incómodo y propenso a error.
- **Complejidad:** Media
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo: pasar de enteros a decimales no invalida datos
- **Esfuerzo (h):** 10–14
- **Criterios de aceptación:** 12,5 kg entra; 0,25 kg sale; «ud» sigue sin admitir 1,5; mensaje claro.
- **Pruebas:** S03/S04 en verde; conteo de 3,250 kg

## INV-03

**🔴 P0 · Anular, eliminar o corregir un albarán no quita la mercancía del stock**

- **Categoría:** Integridad de stock
- **Ubicación (archivo, componente, tabla o pantalla):** Compras → Albaranes · `fuente.js:119165` (`eliminarAlbaran`), `:119559` (`anularAlbaran`), `:118954`
- **Evidencia:** S11, S12, S13 y S14.
- **Descripción:** La anulación se hace solo en el dispositivo. Además, al corregir y volver a confirmar el mismo albarán se rechaza por «contenido distinto». El usuario acaba creando otro y la mercancía entra dos veces.
- **Cómo reproducirlo:** Confirmar 48 aguas, anular, corregir a 24: error. Crear otro de 24: quedan 48 unidades de más.
- **Impacto operativo:** No existe forma correcta de arreglar un albarán mal metido.
- **Impacto económico:** Existencias que no existen (en la prueba, 48 uds). El coste medio tampoco se recalcula al anular.
- **Solución:** Función de servidor `anular_entrada_stock` con reverso enlazado al original; cada corrección, con nueva versión e identificador; prohibir borrar un albarán confirmado.
- **Alternativas:** Provisional: ocultar «Eliminar» y «Anular» en los confirmados e indicar la devolución a proveedor o el conteo.
- **Complejidad:** Alta
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Medio: ¿qué hacer si ya se vendió parte? Debe rechazarse o pedir ajuste
- **Esfuerzo (h):** 20–28
- **Criterios de aceptación:** Anular deja el stock anterior; corregir 48→24 deja 24; un albarán confirmado no desaparece.
- **Pruebas:** S11–S14 en verde; anulación con venta intermedia

## INV-04

**🔴 P0 · «Recibir sin albarán» marca el pedido como recibido, pero la mercancía no entra**

- **Categoría:** Integridad de stock
- **Ubicación (archivo, componente, tabla o pantalla):** Compras → Recepción · `fuente.js:112721` (`recibirPedido`), botón en `:123213–123220`
- **Evidencia:** S10: 0 llamadas al servidor; pedido «Recibido».
- **Descripción:** Este camino usa el motor local y no llama a `registrar_entrada_stock`, a diferencia del camino con albarán.
- **Cómo reproducirlo:** Pedido de 24 aguas → «Recibir sin albarán» → recargar: vuelve a 47 en lugar de 71.
- **Impacto operativo:** El pedido se cierra y nadie reclama ni reintenta.
- **Impacto económico:** Mercancía pagada que no figura; se vuelve a pedir lo que ya se tiene.
- **Solución:** Enviar esta recepción por la misma función de servidor que el albarán y cerrar el pedido solo si responde bien.
- **Alternativas:** Retirar el botón y dejar únicamente «Recibir con albarán».
- **Complejidad:** Baja
- **Dependencias:** INV-02 para kg
- **Riesgo de la solución:** Bajo: la función de servidor ya existe
- **Esfuerzo (h):** 6–10
- **Criterios de aceptación:** 71 tras recargar; si falla, el pedido sigue pendiente.
- **Pruebas:** S10 en verde; corte de red; doble pulsación

## INV-05

**🔴 P0 · Entregar un encargo no descuenta el stock**

- **Categoría:** Integridad de stock
- **Ubicación (archivo, componente, tabla o pantalla):** Ventas → Encargos · `fuente.js:113734` (`entregarEncargo`), `:114399` (`venderLote`)
- **Evidencia:** S25. La función `registrar_encargo` de QA no toca el stock (consulta del 22/12/2026).
- **Descripción:** La entrega vende con el motor local; el servidor solo guarda el documento.
- **Cómo reproducirlo:** Entregar 8 uds y recargar: el stock vuelve a la cifra previa.
- **Impacto operativo:** Los encargos salen del almacén sin dejar rastro en el stock.
- **Impacto económico:** El stock queda inflado y falta el movimiento de venta en el historial del servidor.
- **Solución:** Que la entrega llame al servidor en una sola operación: venta, stock y estado.
- **Alternativas:** Provisional: cobrar los encargos desde el TPV.
- **Complejidad:** Media
- **Dependencias:** INV-01 comparte patrón
- **Riesgo de la solución:** Medio: no duplicar con la señal cobrada
- **Esfuerzo (h):** 12–18
- **Criterios de aceptación:** La entrega resta una sola vez; la devolución repone.
- **Pruebas:** S25 en verde; entrega repetida; devolución

## INV-06

**🔴 P0 · Aplicar un conteo borra las ventas hechas después de contar**

- **Categoría:** Concurrencia
- **Ubicación (archivo, componente, tabla o pantalla):** Inventario ciego → «Aplicar ajustes» · `fuente.js:113212`; servidor `pm12_confirmar_ajuste_stock`
- **Evidencia:** S24: contado 157 (correcto), se venden 5, al aplicar se envía +5 y queda en 157 en vez de 152.
- **Descripción:** El ajuste compara lo contado con el stock de ahora, no con el que había al contar. La comprobación del servidor solo detecta pantallas sin actualizar.
- **Cómo reproducirlo:** Contar, vender y aplicar.
- **Impacto operativo:** El conteo, que debería corregir, introduce el error. Pasa siempre que se cuenta con el local abierto.
- **Impacto económico:** El stock sube en lo vendido entretanto y oculta pérdidas reales.
- **Solución:** Guardar por línea el momento y el stock teórico al contar; ajuste = contado − teórico de ese momento. El servidor suma los movimientos posteriores.
- **Alternativas:** Bloquear el TPV mientras se cuenta: seguro, pero impide vender.
- **Complejidad:** Media
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Medio: exige migración y conservar los conteos antiguos
- **Esfuerzo (h):** 14–20
- **Criterios de aceptación:** S24 da 152; el resultado no depende de cuándo se aplique.
- **Pruebas:** Ventas antes, durante y después; dos personas contando

## INV-07

**🟠 P1 · El cambio y el relleno de aceite no descuentan stock**

- **Categoría:** Integridad de stock
- **Ubicación (archivo, componente, tabla o pantalla):** Calidad → Aceite de freidoras · `fuente.js:119968`
- **Evidencia:** S08.
- **Descripción:** Mismo patrón que INV-01: motor local.
- **Cómo reproducirlo:** Registrar un cambio de 25 L y recargar: de 5 vuelve a 6 garrafas.
- **Impacto operativo:** El aceite nunca baja; no hay aviso de reposición.
- **Impacto económico:** Consumo de una materia prima cara fuera del coste.
- **Solución:** Nuevo tipo de movimiento de consumo interno en servidor.
- **Alternativas:** Registrar la garrafa como salida manual.
- **Complejidad:** Media
- **Dependencias:** INV-01, INV-02
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 8–12
- **Criterios de aceptación:** S08 en verde y eliminación del registro reponiendo.
- **Pruebas:** S08

## INV-08

**🟠 P1 · El ajuste entre productos se deshace, pero deja un gasto creado**

- **Categoría:** Integridad y dinero
- **Ubicación (archivo, componente, tabla o pantalla):** Productos → «Ajuste entre productos» · `fuente.js:112233`
- **Evidencia:** S09: stock restaurado, gasto de 2 € creado.
- **Descripción:** Dos movimientos locales separados y un gasto. Al sincronizar se pierde el stock y se conserva el gasto.
- **Cómo reproducirlo:** Pasar 5 de harina a 10 de agua y recargar.
- **Impacto operativo:** El usuario repite el ajuste y se acumulan gastos.
- **Impacto económico:** Resultados falseados por gastos sin movimiento real.
- **Solución:** Una operación de servidor que mueva los dos productos y registre el gasto a la vez.
- **Alternativas:** Retirar el botón: es poco habitual.
- **Complejidad:** Media
- **Dependencias:** INV-01
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 8–12
- **Criterios de aceptación:** Todo o nada; tras recargar se mantiene.
- **Pruebas:** S09

## INV-09

**🟠 P1 · La reconciliación siempre dice que todo está bien**

- **Categoría:** Control
- **Ubicación (archivo, componente, tabla o pantalla):** Almacén → Reconciliación; Resumen → «Descuadres de stock» · `fuente.js:111993`
- **Evidencia:** S23: con un movimiento discordante inyectado responde «OK, diferencia 0».
- **Descripción:** Para productos del servidor compara el stock consigo mismo. No puede encontrar ningún descuadre.
- **Cómo reproducirlo:** Cualquier producto sincronizado.
- **Impacto operativo:** Da una confianza falsa: tapa INV-01 a INV-08.
- **Impacto económico:** Las pérdidas no se ven.
- **Solución:** Calcular en servidor: stock = saldo inicial + suma de movimientos, por producto.
- **Alternativas:** Ocultar la pantalla y el indicador hasta que calculen de verdad.
- **Complejidad:** Media
- **Dependencias:** INV-10
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 8–12
- **Criterios de aceptación:** Un descuadre provocado aparece con su importe.
- **Pruebas:** S23

## INV-10

**🟠 P1 · El stock inicial no deja movimiento**

- **Categoría:** Trazabilidad
- **Ubicación (archivo, componente, tabla o pantalla):** Alta de producto · trigger `pm07_inicializar_stock_desde_productos_kv`
- **Evidencia:** S22: movimientos 0, stock 6.
- **Descripción:** El saldo de partida se escribe directamente, sin asiento.
- **Cómo reproducirlo:** Crear un producto con stock 6 y sumar sus movimientos.
- **Impacto operativo:** El historial nunca cuadra con la cifra.
- **Impacto económico:** No se puede demostrar de dónde sale una existencia.
- **Solución:** Tipo de movimiento «saldo inicial» y asiento de apertura para lo existente.
- **Alternativas:** Ninguna razonable
- **Complejidad:** Media
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 8–10
- **Criterios de aceptación:** Suma de movimientos = stock en todos los productos.
- **Pruebas:** S22; consulta global

## INV-11

**🟠 P1 · Si falla la conexión, el coste del producto cambia aunque la entrada no se confirme**

- **Categoría:** Dinero
- **Ubicación (archivo, componente, tabla o pantalla):** Albaranes · `fuente.js:119478–119505` (`confirmarAlbaran`)
- **Evidencia:** S15: coste 0,25 → 1,5075 con la recepción rechazada; tras sincronizar sigue en 1,5075.
- **Descripción:** El stock y el coste medio se aplican en el dispositivo antes de preguntar al servidor y no se deshacen. El coste medio lo calcula el navegador.
- **Cómo reproducirlo:** Cortar la red y confirmar con un precio distinto.
- **Impacto operativo:** Márgenes y precios recomendados sobre un coste irreal.
- **Impacto económico:** Decisiones de precio equivocadas. Reintentar tras recargar volvería a mezclar el precio (inferido, no ejecutado).
- **Solución:** Aplicar el coste solo tras la respuesta y calcularlo en el servidor junto con la entrada.
- **Alternativas:** Guardar el valor anterior y restaurarlo si falla.
- **Complejidad:** Media
- **Dependencias:** INV-03
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 10–16
- **Criterios de aceptación:** Sin confirmación no cambia nada.
- **Pruebas:** S15/S16

## INV-12

**🟠 P1 · Cambiar el stock mínimo no sirve: vuelve al anterior**

- **Categoría:** Configuración
- **Ubicación (archivo, componente, tabla o pantalla):** Productos → Editar · `fuente.js:102254`; `stock_ubicacion.minimo`
- **Evidencia:** S21: 30 → 0. Solo `configurar_espacio_producto` escribe el mínimo en servidor (QA y producción).
- **Descripción:** El mínimo se guarda en el catálogo, pero manda el del servidor, que solo se fija al crear el producto.
- **Cómo reproducirlo:** Poner mínimo 30 y recargar.
- **Impacto operativo:** Los avisos de stock bajo no reflejan lo que el dueño configuró.
- **Impacto económico:** Roturas de stock o compras de más.
- **Solución:** Función de servidor para mínimo (junto a INV-02).
- **Alternativas:** Ninguna
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 4–6
- **Criterios de aceptación:** El mínimo se conserva y dispara el aviso.
- **Pruebas:** S21

## INV-13

**🟠 P1 · Vender no descuenta los ingredientes de la receta**

- **Categoría:** Funcional hostelería
- **Ubicación (archivo, componente, tabla o pantalla):** TPV + Fichas · `private.abc_stock_consumir_linea`
- **Evidencia:** S07 y lectura del código: el servidor solo descuenta el producto vendido. (Las fichas no se consultan en ninguna función.)
- **Descripción:** Un desayuno o un chocolate descuentan «1 desayuno», no leche, café y pan. Solo «Producción» consume ingredientes, y hoy se pierde (INV-01).
- **Cómo reproducirlo:** Vender un producto con ficha.
- **Impacto operativo:** El stock de materias primas solo se conoce contando.
- **Impacto económico:** No hay consumo teórico; por tanto no se detecta desperdicio, exceso de ración ni robo.
- **Solución:** Por producto: «se fabrica antes» (producción) o «se prepara al momento» (descuenta receta). Copia de la receta en la venta y descuento en servidor.
- **Alternativas:** Consumo teórico diario por lotes, sin tiempo real: más barato y no frena la caja.
- **Complejidad:** Alta
- **Dependencias:** INV-01, INV-02, fichas en servidor
- **Riesgo de la solución:** Alto: afecta a la caja; no debe impedir cobrar
- **Esfuerzo (h):** 40–60
- **Criterios de aceptación:** Vender 1 desayuno baja sus ingredientes una vez; anular los repone; nunca se descuenta dos veces lo fabricado.
- **Pruebas:** Ventas simultáneas, anulación, receta modificada

## INV-14

**🟠 P1 · Lotes y caducidades sin consumo real ni retirada de producto**

- **Categoría:** Seguridad alimentaria
- **Ubicación (archivo, componente, tabla o pantalla):** Albaranes (lote, caducidad), Inicio y Mermas · `fuente.js:108055–108085`
- **Evidencia:** Lectura del código. No existe ninguna pantalla ni función de retirada.
- **Descripción:** Se guarda lote y caducidad al recibir. Lo que queda de cada lote se estima suponiendo que sale antes lo que antes caduca. El movimiento de venta no lleva lote.
- **Cómo reproducirlo:** Buscar en qué se usó un lote: no es posible.
- **Impacto operativo:** Ante una alerta, búsqueda manual en albaranes.
- **Impacto económico:** Tirar de más o servir producto afectado.
- **Solución:** Saldo por lote en servidor, salida FEFO, consulta «este lote: de quién, cuánto queda, en qué producciones» y bloqueo.
- **Alternativas:** Fase intermedia: buscador de lotes sobre albaranes.
- **Complejidad:** Alta
- **Dependencias:** INV-01
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 40–56
- **Criterios de aceptación:** Dado un lote: proveedor, fecha, saldo y destino en menos de 1 minuto.
- **Pruebas:** Simulacro de retirada

## INV-15

**🟠 P1 · Permisos demasiado amplios en datos de compras y catálogo**

- **Categoría:** Seguridad
- **Ubicación (archivo, componente, tabla o pantalla):** Reglas de acceso de compras y catálogo (detalle reservado al propietario)
- **Evidencia:** Lectura de las reglas de QA y producción. No se ha intentado explotar.
- **Descripción:** Algunas escrituras exigen pertenecer a la empresa, pero no un cargo concreto. La pantalla lo oculta; el servidor debería impedirlo. El detalle se entrega al propietario por separado.
- **Cómo reproducirlo:** No se publica.
- **Impacto operativo:** Un empleado podría alterar datos que no le corresponden.
- **Impacto económico:** Riesgo de manipulación.
- **Solución:** Exigir cargo en las reglas del servidor y ocultar costes a quien no los necesita.
- **Alternativas:** Ninguna
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 6–10
- **Criterios de aceptación:** Un cajero recibe rechazo del servidor.
- **Pruebas:** Prueba por cargo en PGlite

## INV-16

**🟠 P1 · El catálogo es una única lista que se reescribe entera (máximo 2.000 productos)**

- **Categoría:** Arquitectura / escala
- **Ubicación (archivo, componente, tabla o pantalla):** `almacen_kv` clave `productos`; `abc_productos_guardar_lista`
- **Evidencia:** La función rechaza listas de más de 2.000 elementos. Los productos son por local, así que se suman todos los de la empresa.
- **Descripción:** Cada cambio envía y bloquea la lista completa de la empresa.
- **Cómo reproducirlo:** 10 locales × 200 productos = 2.000.
- **Impacto operativo:** Una cadena mediana no cabe; las ediciones simultáneas compiten.
- **Impacto económico:** Limita a qué clientes se puede vender.
- **Solución:** Tabla de productos de empresa + tabla por local (precio, mínimo), con migración gradual y lectura doble.
- **Alternativas:** Subir el límite: solo aplaza.
- **Complejidad:** Muy alta
- **Dependencias:** Fases 1 y 2
- **Riesgo de la solución:** Alto
- **Esfuerzo (h):** 80–120
- **Criterios de aceptación:** 5.000 productos; guardar uno no toca los demás.
- **Pruebas:** Carga y edición simultánea

## INV-17

**🟠 P1 · Las estadísticas usan solo los últimos 2.000 movimientos**

- **Categoría:** Informes
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js:102255` (`limit(2e3)`)
- **Evidencia:** Código. Un local de QA ya tiene 1.588 movimientos.
- **Descripción:** ABC, rotación, «salidas 12 meses» y sugerencias de compra se calculan con lo descargado. No se avisa del corte.
- **Cómo reproducirlo:** Con 150 líneas al día, el tope llega en unos 13 días.
- **Impacto operativo:** «12 meses» acaba siendo dos semanas.
- **Impacto económico:** Compras y clasificación ABC equivocadas.
- **Solución:** Resumen de consumo por producto y día calculado en servidor.
- **Alternativas:** Paginar la descarga: más lento.
- **Complejidad:** Media
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 12–16
- **Criterios de aceptación:** El consumo de 12 meses coincide con la suma del servidor.
- **Pruebas:** 10.000 movimientos ficticios

## INV-18

**🟡 P2 · Coste ausente mostrado como «€0,00» y salidas a 0**

- **Categoría:** Informes
- **Ubicación (archivo, componente, tabla o pantalla):** Saldo, Mapa, ABC · `fuente.js:107866–107875`
- **Evidencia:** Pantallas de QA: 15 productos sin coste. Código: si el valor total es 0, también pone a 0 las unidades.
- **Descripción:** Un dato que falta se presenta como cero.
- **Cómo reproducirlo:** Catálogo sin costes: «Salidas 12M: 0» con ventas.
- **Impacto operativo:** Se interpreta como «no se vende».
- **Impacto económico:** Valor de inventario infravalorado.
- **Solución:** Mostrar «Sin coste», contador y acceso directo para completarlo; separar unidades de valor.
- **Alternativas:** —
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 4–6
- **Criterios de aceptación:** Nunca aparece 0 € si falta el coste.
- **Pruebas:** Catálogo con y sin costes

## INV-19

**🟡 P2 · Las mermas de cocina no aparecen en Mermas**

- **Categoría:** Informes
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js:101824` (`esMerma`)
- **Evidencia:** Código: solo cuenta el tipo «MERMA»; la cocina registra «MERMA_COMANDA». No reproducido en pantalla.
- **Descripción:** Dos circuitos de merma que no se suman.
- **Cómo reproducirlo:** Marcar merma en una comanda y abrir Mermas.
- **Impacto operativo:** Informe incompleto.
- **Impacto económico:** Pérdida infravalorada.
- **Solución:** Incluir ambos tipos con su origen.
- **Alternativas:** —
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 3–5
- **Criterios de aceptación:** La merma de cocina suma en el informe.
- **Pruebas:** Una de cada tipo

## INV-20

**🟡 P2 · Horas y fechas de movimientos en horario UTC**

- **Categoría:** Datos
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js:102462` y `created_at.slice(0,10)`
- **Evidencia:** Código: recorta el texto de la fecha del servidor sin convertirla.
- **Descripción:** En España aparece 1 h (invierno) o 2 h (verano) antes. Entre las 00:00 y las 02:00 cambia el día.
- **Cómo reproducirlo:** Vender a las 00:30 y ver el historial.
- **Impacto operativo:** Difícil casar una venta con una cámara o un turno.
- **Impacto económico:** Ventas de madrugada en otro día.
- **Solución:** Convertir a la zona horaria del local.
- **Alternativas:** —
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 3–5
- **Criterios de aceptación:** 00:30 local se muestra 00:30 y en su día.
- **Pruebas:** Invierno, verano y cambio de hora

## INV-21

**🟡 P2 · Códigos internos a la vista**

- **Categoría:** Textos
- **Ubicación (archivo, componente, tabla o pantalla):** Resumen de almacén, movimientos
- **Evidencia:** Captura: «INICIO_PREPARACION», «CONFIRMACION_VENTA».
- **Descripción:** El historial sí los traduce; el resumen no.
- **Cómo reproducirlo:** Abrir Resumen.
- **Impacto operativo:** Parece un programa sin terminar.
- **Impacto económico:** —
- **Solución:** Reutilizar el traductor del historial.
- **Alternativas:** —
- **Complejidad:** Muy baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 1–2
- **Criterios de aceptación:** Ningún texto en mayúsculas con guion bajo.
- **Pruebas:** Barrido de pantallas

## INV-22

**🟡 P2 · Formularios largos y sin orden de uso**

- **Categoría:** UX
- **Ubicación (archivo, componente, tabla o pantalla):** Nuevo/Editar producto, Nuevo albarán, Nueva ficha
- **Evidencia:** Medido: 23, 24, 25 y 16 campos; 1.500–1.850 px. En Editar la barra fija tapa contenido.
- **Descripción:** Todo se pide a la vez, sin separar lo imprescindible.
- **Cómo reproducirlo:** Abrir cada formulario.
- **Impacto operativo:** Alta lenta y campos importantes vacíos.
- **Impacto económico:** Costes sin rellenar.
- **Solución:** Alta rápida de 5 datos y resto en secciones; barra de guardar fija sin tapar.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-02
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 16–24
- **Criterios de aceptación:** Alta en menos de 40 s.
- **Pruebas:** Prueba con 3 personas

## INV-23

**🟡 P2 · Texto demasiado pequeño y KPI apilados en móvil**

- **Categoría:** Accesibilidad
- **Ubicación (archivo, componente, tabla o pantalla):** Productos 66/219, Conteo 52/71 textos < 12 px
- **Evidencia:** Medición automática en 3 tamaños.
- **Descripción:** Se usa en cocina, de pie y con prisa.
- **Cómo reproducirlo:** Abrir en móvil.
- **Impacto operativo:** Errores de lectura.
- **Impacto económico:** —
- **Solución:** Mínimo 12 px, 14 px en cifras; dos KPI por fila.
- **Alternativas:** —
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 6–10
- **Criterios de aceptación:** 0 textos < 12 px.
- **Pruebas:** Medición

## INV-24

**🟡 P2 · Nombres distintos para lo mismo**

- **Categoría:** Textos
- **Ubicación (archivo, componente, tabla o pantalla):** Menú y títulos
- **Evidencia:** Capturas: coste/costo; Pedidos a proveedor/Pedidos de compra; Fichas de coste y recetas/Fichas de costo; Albaranes/Entrada de albaranes.
- **Descripción:** El menú y el título no coinciden.
- **Cómo reproducirlo:** Recorrer el menú.
- **Impacto operativo:** Cuesta aprender y dar soporte.
- **Impacto económico:** —
- **Solución:** Glosario único.
- **Alternativas:** —
- **Complejidad:** Muy baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 2–4
- **Criterios de aceptación:** Menú = título; siempre «coste».
- **Pruebas:** Barrido de textos

## INV-25

**🟡 P2 · Sin importación ni exportación masiva de productos**

- **Categoría:** Funcional
- **Ubicación (archivo, componente, tabla o pantalla):** Productos
- **Evidencia:** Búsqueda en el código: el único CSV es el fiscal.
- **Descripción:** Un cliente nuevo debe crear cada producto a mano (o por albarán con foto).
- **Cómo reproducirlo:** —
- **Impacto operativo:** Alta de un local en horas o días.
- **Impacto económico:** Frena la venta del programa.
- **Solución:** Importar CSV/Excel con vista previa, duplicados y errores por fila; exportar.
- **Alternativas:** Servicio de carga inicial.
- **Complejidad:** Media
- **Dependencias:** INV-02
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 20–28
- **Criterios de aceptación:** 300 productos en menos de 10 min, repetible sin duplicar.
- **Pruebas:** Fichero con errores

## INV-26

**🟡 P2 · Reposición simple: sin máximo, seguridad configurable ni cantidad ya pedida**

- **Categoría:** Funcional
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js:108011–108022`
- **Evidencia:** Código: 7 días de margen fijos; excluye el producto si tiene cualquier pedido abierto; media simple.
- **Descripción:** Un pedido de 1 caja anula la sugerencia aunque falten 10. No distingue días de la semana.
- **Cómo reproducirlo:** Pedido pequeño pendiente.
- **Impacto operativo:** La sugerencia desaparece cuando más se necesita.
- **Impacto económico:** Roturas o exceso.
- **Solución:** Necesidad = consumo previsto + seguridad − (stock − reservado) − pendiente de recibir; redondeo a caja.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-12, INV-17
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 16–24
- **Criterios de aceptación:** Resta lo pendiente y explica el cálculo.
- **Pruebas:** Casos con pedido parcial

## INV-27

**🟡 P2 · No hay comparador de proveedores**

- **Categoría:** Funcional
- **Ubicación (archivo, componente, tabla o pantalla):** Compras; `catalogoProv`
- **Evidencia:** Código: se guardan referencias por proveedor al recibir; no hay pantalla que compare.
- **Descripción:** El dato existe a medias, sin explotarse.
- **Cómo reproducirlo:** —
- **Impacto operativo:** Se compra por costumbre.
- **Impacto económico:** Ahorro no capturado.
- **Solución:** Tabla «producto–proveedor–precio–fecha» y vista comparada por unidad útil.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-16 recomendable
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 16–24
- **Criterios de aceptación:** Dos proveedores comparados en €/kg.
- **Pruebas:** Cajas y kilos distintos

## INV-28

**🟡 P2 · Merma sin responsable visible, sin autorización y con dos entradas**

- **Categoría:** Control
- **Ubicación (archivo, componente, tabla o pantalla):** Productos → Registrar salida; Mermas
- **Evidencia:** Capturas: dos formularios con listas de motivos distintas.
- **Descripción:** El servidor guarda quién lo hizo, pero no se muestra.
- **Cómo reproducirlo:** Registrar una merma por cada sitio.
- **Impacto operativo:** No se pueden revisar por persona.
- **Impacto económico:** Riesgo de ocultar pérdidas.
- **Solución:** Un formulario único, responsable visible y aprobación a partir de un importe.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-19
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 12–18
- **Criterios de aceptación:** Merma > límite queda pendiente de aprobar.
- **Pruebas:** Por cargo

## INV-29

**🟡 P2 · Sin conexión: comportamiento desigual**

- **Categoría:** Fiabilidad
- **Ubicación (archivo, componente, tabla o pantalla):** Todo el módulo
- **Evidencia:** Unas acciones exigen conexión (salidas, conteo, albarán), otras aceptan y se pierden (INV-01, 04, 05, 07, 08).
- **Descripción:** El usuario no sabe cuándo su acción vale.
- **Cómo reproducirlo:** Cortar la red en cada pantalla.
- **Impacto operativo:** Trabajo repetido.
- **Impacto económico:** Pérdida de registros.
- **Solución:** Regla única: o queda en cola visible con su identificador, o se rechaza con claridad.
- **Alternativas:** Exigir conexión en todo el inventario (recomendado a corto plazo).
- **Complejidad:** Alta
- **Dependencias:** Fases 1 y 2
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 12–16 (rechazo claro); 60–80 (cola completa)
- **Criterios de aceptación:** Ninguna acción dice «hecho» sin confirmación.
- **Pruebas:** Corte en cada operación

## INV-30

**🟡 P2 · Relaciones sin proteger en la base de datos**

- **Categoría:** Base de datos
- **Ubicación (archivo, componente, tabla o pantalla):** `stock_ubicacion`, `albaranes_empresa`, `proveedores_empresa`
- **Evidencia:** 0 claves foráneas en esas tablas. 193 claves foráneas sin índice en todo el proyecto; afectan a 16 entradas de inventario (asesor de Supabase, 22/12/2026).
- **Descripción:** Podría haber stock de un producto inexistente.
- **Cómo reproducirlo:** Consulta del esquema.
- **Impacto operativo:** Datos huérfanos.
- **Impacto económico:** —
- **Solución:** Tras INV-16, claves foráneas; índices solo donde las consultas lo pidan.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-16
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 8–12
- **Criterios de aceptación:** Sin huérfanos; consultas medidas.
- **Pruebas:** Consulta de huérfanos

## INV-31

**🟡 P2 · Toda la aplicación en un archivo de 140.640 líneas**

- **Categoría:** Deuda técnica
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js` y su copia `source-recovery/fuente-recuperado.js`
- **Evidencia:** Recuento.
- **Descripción:** Incluye bibliotecas y código propio; las funciones tienen miles de líneas (GestionAlmacen 3.063; crearLogicaVenta 4.296).
- **Cómo reproducirlo:** —
- **Impacto operativo:** Cada cambio cuesta más y arriesga más.
- **Impacto económico:** Coste de mantenimiento.
- **Solución:** Extraer por módulos al tocarlos, empezando por stock.
- **Alternativas:** Reescribir: no recomendado.
- **Complejidad:** Alta
- **Dependencias:** Continuo
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 40–60 (solo stock)
- **Criterios de aceptación:** El motor de stock vive en su archivo con pruebas.
- **Pruebas:** Batería completa

## INV-32

**🟢 P3 · Detalles visuales**

- **Categoría:** Diseño
- **Ubicación (archivo, componente, tabla o pantalla):** Traspasos, Reconciliación, vacíos, Etiquetas
- **Evidencia:** Capturas: cabecera de Traspasos distinta; «Correctos» en rojo; vacíos en caja marrón que parece error; casillas blancas; +1 y −1 con el mismo icono.
- **Descripción:** Incoherencias de estilo.
- **Cómo reproducirlo:** Recorrer las pantallas.
- **Impacto operativo:** Menos confianza.
- **Impacto económico:** —
- **Solución:** Aplicar los componentes comunes.
- **Alternativas:** —
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 8–12
- **Criterios de aceptación:** Verde = bien, rojo = problema.
- **Pruebas:** Comparación visual

## INV-33

**🟢 P3 · Selector de producto sin buscador y unidad en texto libre**

- **Categoría:** UX
- **Ubicación (archivo, componente, tabla o pantalla):** Mermas, traspasos, pedidos, fichas; campo Unidad
- **Evidencia:** Capturas.
- **Descripción:** Con 200 productos la lista es inmanejable; «ud», «unidad» y «uds» conviven (87 y 8 en QA).
- **Cómo reproducirlo:** Abrir un selector.
- **Impacto operativo:** Lento.
- **Impacto económico:** —
- **Solución:** Selector único con búsqueda y escáner; lista cerrada de unidades.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-02
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 12–16
- **Criterios de aceptación:** Encontrar un producto en ≤ 3 s.
- **Pruebas:** 200 productos

## INV-34

**🟢 P3 · Lectura de códigos dependiente del navegador**

- **Categoría:** Funcional
- **Ubicación (archivo, componente, tabla o pantalla):** `fuente.js:131090`
- **Evidencia:** Usa BarcodeDetector; si falta, avisa. No probado en móviles reales.
- **Descripción:** Hay navegadores sin esa función.
- **Cómo reproducirlo:** Abrir el escáner en un navegador sin soporte.
- **Impacto operativo:** No se puede escanear.
- **Impacto económico:** —
- **Solución:** Biblioteca de lectura de respaldo.
- **Alternativas:** Lector USB o Bluetooth.
- **Complejidad:** Baja
- **Dependencias:** Ninguna
- **Riesgo de la solución:** Bajo
- **Esfuerzo (h):** 6–8
- **Criterios de aceptación:** Lee EAN-13 en iPhone y Android.
- **Pruebas:** Dispositivos reales

## INV-35

**🟢 P3 · Sin variantes ni fusión de duplicados**

- **Categoría:** Funcional
- **Ubicación (archivo, componente, tabla o pantalla):** Productos
- **Evidencia:** Búsqueda en el código: sin variantes ni aviso de producto repetido al crear.
- **Descripción:** «Coca-Cola» puede existir dos veces.
- **Cómo reproducirlo:** Crear dos iguales.
- **Impacto operativo:** Stock partido.
- **Impacto económico:** —
- **Solución:** Aviso por nombre o EAN; fusión con historial. Variantes solo si hay demanda.
- **Alternativas:** —
- **Complejidad:** Media
- **Dependencias:** INV-16
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 16–24
- **Criterios de aceptación:** Aviso al crear un duplicado.
- **Pruebas:** Mismo EAN

## INV-36

**🔵 P4 · Inteligencia: previsión, desviaciones y pedido automático**

- **Categoría:** Innovación
- **Ubicación (archivo, componente, tabla o pantalla):** —
- **Evidencia:** No existe hoy.
- **Descripción:** Ver documento 09.
- **Cómo reproducirlo:** —
- **Impacto operativo:** —
- **Impacto económico:** —
- **Solución:** Después de las fases 1 a 4: sin datos fiables, la IA multiplica el error.
- **Alternativas:** —
- **Complejidad:** Alta
- **Dependencias:** Fases 1–4
- **Riesgo de la solución:** Medio
- **Esfuerzo (h):** 60–100
- **Criterios de aceptación:** Error de previsión medido y publicado.
- **Pruebas:** Comparar con media simple
