# 04 · Auditoría visual y de experiencia

Revisión de 19 pantallas y 11 formularios en la zona de pruebas, en ordenador (1440 px), tableta (820 px) y móvil (390 px). Las dos pantallas de facturas y pagos se tratan juntas; los formularios, dentro de su pantalla.

**Límite importante:** Fichas, Producción, Pedidos, Recepción, Albaranes y Pagos estaban vacías. Su diseño con datos no se ha visto. Las propuestas son bocetos: no están construidas ni probadas con usuarios. Las cifras de los bocetos son inventadas.

## Lo que está bien

- Ninguna pantalla se sale de ancho ni da errores en consola.
- Todos los controles medidos tienen nombre y al menos 44 px.
- El conteo es ciego: no muestra la cantidad esperada.
- Tema oscuro coherente en la mayoría de pantallas.

## Problemas generales

1. Texto menor de 12 px en Productos (66 de 219) e Inventario ciego (52 de 71).
2. Distintos nombres para lo mismo (INV-24).
3. Rojo usado para cifras normales y para «Correctos».
4. Los mensajes vacíos parecen errores.
5. Explicaciones largas donde bastaría una acción.
6. En móvil, la barra inferior no lleva a Inventario.

## 1. Resumen de almacén

- **Situación actual:** 4 indicadores, atención, traspasos sugeridos y últimos movimientos.
- **Problemas:** Códigos internos a la vista; +1 y −1 con el mismo icono rojo; sin valor, caducidad ni merma; «Descuadres 0» no es fiable (INV-09).
- **Propuesta:** Portada de decisiones (ver documento 12).
- **Nueva distribución:** Alertas arriba, cifras en medio, actividad abajo.
- **Componentes:** Tarjeta de alerta con botón, KPI, lista.
- **Acciones principales / secundarias:** Resolver alerta / ver todo.
- **Justificación:** El dueño busca qué hacer, no un registro técnico.

```text
[3 por acabarse  Pedir]  [2 caducan  Ver]
[Valor 1.240 €] [Merma 38 €] [Sin coste 15]
Últimos movimientos: Venta · Agua −1 · 10:42
```

- **Comparativa:** 4 cifras sin acción → cada cifra lleva a su solución.
- **Fase:** 1.

## 2. Productos

- **Situación actual:** Tabla con stock, coste, precio, margen y ABC; 94 controles en ordenador.
- **Problemas:** 66 textos < 12 px; 5 acciones por fila; dos filas de filtros; «Falta el coste» poco visible.
- **Propuesta:** Fila limpia, un botón principal y menú «⋯».
- **Nueva distribución:** Buscador fijo; filtros en un botón; tabla o tarjetas.
- **Componentes:** Buscador, filtro, fila, menú.
- **Acciones principales / secundarias:** Nuevo producto / escanear, importar, ajustar.
- **Justificación:** Se busca y se consulta mucho más de lo que se edita.

```text
[Buscar o escanear…]  [Filtros 1]  [+ Nuevo]
Agua 50 cl     102 ud   0,99 €  ⚠ Sin coste  ⋯
Harina         62,5 kg  —       A            ⋯
```

- **Comparativa:** 94 controles → objetivo: menos de 45.
- **Fase:** 5.

## 3. Nuevo y editar producto

- **Situación actual:** 23 y 24 campos; 1.500 y 1.849 px.
- **Problemas:** Todo a la vez; sin foto al crear; barra fija que tapa contenido; sin decimales.
- **Propuesta:** Alta rápida de 5 datos y secciones.
- **Nueva distribución:** Nombre, tipo, unidad, precio, stock inicial; después Compra, Receta, Alérgenos, Almacén.
- **Componentes:** Secciones plegables, barra fija con hueco reservado.
- **Acciones principales / secundarias:** Guardar / guardar y crear otro.
- **Justificación:** Lo básico en segundos; el resto cuando haga falta.

```text
Nombre [            ]  Tipo [Materia prima ▾]
Unidad [kg ▾]  ☑ Admite decimales (12,5)
Precio [    ]  Stock inicial [    ]
▸ Compra  ▸ Alérgenos  ▸ Almacén
[Cancelar]            [Guardar]
```

- **Comparativa:** 23 campos visibles → 5.
- **Fase:** 5.

## 4. Historial de producto

- **Situación actual:** Buscador vacío hasta elegir.
- **Problemas:** Dos accesos (Historial y Kardex); traspaso «+0,00» en rojo; sin autor; hora UTC.
- **Propuesta:** Una sola vista con saldo corrido.
- **Nueva distribución:** Resumen del producto, filtros y línea de tiempo.
- **Componentes:** Filtro por tipo, línea de tiempo.
- **Acciones principales / secundarias:** Ver documento / exportar.
- **Justificación:** Responde a «¿por qué tengo esta cantidad?».

```text
Harina · 62,5 kg
10:42 Producción  −10,0 kg  → 62,5  Ana
09:10 Albarán 123 +25,0 kg  → 72,5  Luis
```

- **Comparativa:** Lista técnica → historia con autor y saldo.
- **Fase:** 3.

## 5. Inventario ciego

- **Situación actual:** Hoja con tres alcances; historial.
- **Problemas:** 52 de 71 textos < 12 px; «histórico sin cobertura congelada»; «Eliminar» en el historial; error con ventas (INV-06).
- **Propuesta:** Contar por zonas, un producto cada vez en móvil.
- **Nueva distribución:** Progreso, producto, teclado grande, siguiente.
- **Componentes:** Teclado numérico, escáner, progreso.
- **Acciones principales / secundarias:** Siguiente / no encontrado, pausar.
- **Justificación:** Se hace de pie y con una mano.

```text
Cámara fría   12 de 30
Harina de trigo (kg)
      [ 62,5 ]
[No está]     [Siguiente ▶]
```

- **Comparativa:** Hoja larga → una cifra cada vez.
- **Fase:** 1 (cálculo) y 5 (pantalla).

## 6. Saldo de almacén

- **Situación actual:** Valor, unidades totales, ABC e impresión.
- **Problemas:** «Unidades totales 2078» suma kg y unidades; «€0,00» sin avisar de que faltan 15 costes.
- **Propuesta:** Valor conocido + productos sin coste.
- **Nueva distribución:** Valor arriba, reparto por categoría, tabla.
- **Componentes:** KPI con aviso, tabla, exportar.
- **Acciones principales / secundarias:** Exportar / completar costes.
- **Justificación:** Un total falso es peor que un total incompleto.

```text
Valor conocido 1.240 €  ⚠ 15 sin coste [Completar]
Materias 610 € · Bebidas 430 € · Otros 200 €
```

- **Comparativa:** 0 € engañoso → valor con su límite.
- **Fase:** 3.

## 7. Mapa de almacén

- **Situación actual:** Tarjetas por zona; todo «Sin asignar».
- **Problemas:** Solo lectura; para asignar hay que editar cada ficha.
- **Propuesta:** Asignar varios a la vez y contar por zona.
- **Nueva distribución:** Zonas a la izquierda, productos a la derecha.
- **Componentes:** Selección múltiple.
- **Acciones principales / secundarias:** Asignar zona / contar esta zona.
- **Justificación:** Las zonas hacen rápido el conteo.

```text
Sin asignar (15) ☑ Harina ☑ Aceite  [Mover a… ▾]
Obrador (8)  [Contar]
```

- **Comparativa:** Consulta → herramienta.
- **Fase:** 5.

## 8. Traspasos

- **Situación actual:** Dos formularios en la misma pantalla.
- **Problemas:** Estilo de cabecera distinto; selector sin buscador; mucho texto.
- **Propuesta:** Elegir primero el tipo.
- **Nueva distribución:** Dentro del local / a otro local → origen, destino, líneas.
- **Componentes:** Selector con búsqueda, líneas.
- **Acciones principales / secundarias:** Traspasar / repetir el último.
- **Justificación:** Separar dos tareas distintas.

```text
(•) Almacén → Piso   ( ) Otro local
[Buscar producto…]  Agua  [24] ud
[Traspasar]
```

- **Comparativa:** Dos formularios → uno guiado.
- **Fase:** 5.

## 9. Reconciliación

- **Situación actual:** 15 revisados, 15 correctos.
- **Problemas:** Siempre «correcto» (INV-09); «Correctos» en rojo; explicación técnica.
- **Propuesta:** Ocultar hasta que calcule; después, solo diferencias.
- **Nueva distribución:** Diferencias con importe y causa probable.
- **Componentes:** Tabla, enlace al historial.
- **Acciones principales / secundarias:** Revisar / contar de nuevo.
- **Justificación:** No dar confianza falsa.

```text
2 productos no cuadran · 14,20 €
Chocolate  sistema 8 · movimientos 10  [Ver]
```

- **Comparativa:** Falso «todo bien» → lista de trabajo.
- **Fase:** 2.

## 10. Etiquetas

- **Situación actual:** Selección con precio y alérgenos.
- **Problemas:** Casillas blancas sobre fondo oscuro; sin buscador.
- **Propuesta:** Añadir etiqueta interna de elaborado.
- **Nueva distribución:** Pestañas Vitrina, Interna, Catálogo.
- **Componentes:** Selección, vista previa.
- **Acciones principales / secundarias:** Imprimir / guardar plantilla.
- **Justificación:** Los elaborados necesitan fecha.

```text
CREMA PASTELERA
Hecha 22/12 10:30 · Usar antes 23/12 10:30
Lote P-104 · Huevo, leche
```

- **Comparativa:** Solo vitrina → también cocina.
- **Fase:** 4.

## 11. Fichas de coste y recetas

- **Situación actual:** 16 campos; 1.750 px; vacía en QA.
- **Problemas:** «Ficha de costo» suena contable; todos salen como «(no es elaborado)»; precio y coste se cambian al guardar.
- **Propuesta:** Llamarla «Receta y coste».
- **Nueva distribución:** Ingredientes a la izquierda, coste y margen siempre visibles.
- **Componentes:** Líneas en gramos, resumen fijo.
- **Acciones principales / secundarias:** Guardar / duplicar, simular precio.
- **Justificación:** Ver cómo cambia el margen al añadir.

```text
Churros · 190 ud        Coste ud 0,08 €
Harina 10 kg   7,50 €   Precio 0,45 €
Aceite 0,8 L   1,60 €   Margen 80 %
```

- **Comparativa:** Formulario → cálculo en vivo.
- **Fase:** 5.

## 12. Producción

- **Situación actual:** Vacía si no hay ficha.
- **Problemas:** No mueve stock real (INV-01); permite producir con faltantes escribiendo «CONFIRMO».
- **Propuesta:** Producción del día con botones.
- **Nueva distribución:** Lo previsto hoy, cantidad, confirmar.
- **Componentes:** Tarjeta por elaborado, − / +.
- **Acciones principales / secundarias:** Producir / anular.
- **Justificación:** En obrador se repite lo mismo cada día.

```text
Churros    [− 190 +]  gasta 10 kg harina
Chocolate  [−  12 +]  gasta 6 L leche
[Registrar]
```

- **Comparativa:** Formulario → 2 toques.
- **Fase:** 1 (dato) y 5 (pantalla).

## 13. Mermas

- **Situación actual:** Listado por fechas y valor.
- **Problemas:** Dos entradas distintas; sin responsable; no incluye cocina.
- **Propuesta:** Un solo registro rápido.
- **Nueva distribución:** Motivo con icono, producto, cantidad, foto opcional.
- **Componentes:** Botones de motivo.
- **Acciones principales / secundarias:** Registrar / ver por motivo.
- **Justificación:** Si cuesta apuntarla, no se apunta.

```text
¿Qué ha pasado?
[Caducado] [Roto] [Sobrante] [Error]
Leche  [2] L      1,80 €   [Registrar]
```

- **Comparativa:** 13 motivos en lista → 4 a 6 botones.
- **Fase:** 3.

## 14. Proveedores

- **Situación actual:** Tarjetas; aviso de alta automática.
- **Problemas:** Sin comparación ni cumplimiento.
- **Propuesta:** Añadir precio, puntualidad e incidencias.
- **Nueva distribución:** Datos, productos y precios, historial.
- **Componentes:** Ficha con pestañas.
- **Acciones principales / secundarias:** Pedir / comparar.
- **Justificación:** Negociar con datos.

```text
Harinas Sur   entrega mar y vie
Harina 0,75 €/kg (+4 %)  ·  2 incidencias
```

- **Comparativa:** Agenda → herramienta de compra.
- **Fase:** 4.

## 15. Pedidos

- **Situación actual:** Vacía en QA.
- **Problemas:** El menú y el título no coinciden; sugerencias en otra pantalla.
- **Propuesta:** Empezar por la sugerencia.
- **Nueva distribución:** Sugerido por proveedor, ajustar, enviar.
- **Componentes:** Líneas por caja, motivo.
- **Acciones principales / secundarias:** Enviar / guardar.
- **Justificación:** El pedido se hace casi solo.

```text
Harinas Sur · llega viernes
Harina  3 sacos  (quedan 4 días)  [− +]
[Enviar por WhatsApp]
```

- **Comparativa:** Vacío → propuesta lista.
- **Fase:** 6.

## 16. Recepción

- **Situación actual:** «No hay pedidos pendientes».
- **Problemas:** «Recibir sin albarán» no suma stock (INV-04).
- **Propuesta:** Lista de comprobación.
- **Nueva distribución:** Pedido frente a recibido, línea a línea.
- **Componentes:** Casillas, diferencia, foto.
- **Acciones principales / secundarias:** Confirmar / falta algo.
- **Justificación:** En la puerta se comprueba, no se teclea.

```text
Harina   pedido 3   llegan [3] ✔
Leche    pedido 6   llegan [4] faltan 2
[Confirmar entrada]
```

- **Comparativa:** Dos caminos → uno fiable.
- **Fase:** 1 (dato) y 5 (pantalla).

## 17. Albaranes

- **Situación actual:** 25 campos; foto con IA, pegar texto, a mano.
- **Problemas:** 1.522 px; anular no funciona (INV-03).
- **Propuesta:** La foto como camino principal.
- **Nueva distribución:** Foto al lado de las líneas leídas.
- **Componentes:** Comparador, dudas resaltadas.
- **Acciones principales / secundarias:** Hacer foto / a mano, pegar.
- **Justificación:** Revisar es más rápido que escribir.

```text
[foto]   Harina 4×25 kg  72,00 €  ✔
         Leche  6 ud     ¿5,40?   Revisar
[Dar entrada]
```

- **Comparativa:** Teclear → revisar dudas.
- **Fase:** 1 (dato) y 5 (pantalla).

## 18. Facturas y cuentas por pagar

- **Situación actual:** Total del mes; vencimientos.
- **Problemas:** Menú y título distintos; mucho texto.
- **Propuesta:** Unir por estado.
- **Nueva distribución:** Por pagar, pagadas, sin albarán.
- **Componentes:** Calendario de vencimientos.
- **Acciones principales / secundarias:** Registrar / pagar.
- **Justificación:** La pregunta es «¿qué pago esta semana?».

```text
Esta semana 412 €
Harinas Sur  vie 26  180 €  [Pagar]
```

- **Comparativa:** Dos pantallas → una por estado.
- **Fase:** 5.

## 19. Devoluciones a proveedor

- **Situación actual:** Comparte pantalla con las de cliente.
- **Problemas:** Mezcla dos tareas; selector largo.
- **Propuesta:** Abrir desde el albarán.
- **Nueva distribución:** Albarán → línea → cantidad y motivo.
- **Componentes:** Líneas con máximo permitido.
- **Acciones principales / secundarias:** Devolver / abono pendiente.
- **Justificación:** Ya se sabe producto, precio y proveedor.

```text
Albarán 123 · Leche  recibidas 6
Devuelvo [2]  Motivo [Mal estado ▾]
```

- **Comparativa:** Buscar en lista → desde el documento.
- **Fase:** 5.

