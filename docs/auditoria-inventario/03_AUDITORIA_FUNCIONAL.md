# 03 · Auditoría funcional

Estados: **Existe**, **Incompleto**, **Defectuoso**, **Falta**, **No verificado**. «Existe» significa visto en pantalla o en código; solo hay prueba de funcionamiento cuando se cita una S.

## Productos

| Función | Estado | Detalle |
|---|---|---|
| Alta, edición, archivo y reactivación | Existe | Formularios largos (INV-22) |
| Categorías y departamentos | Existe | Subcategorías: Falta |
| Materia prima, elaborado, consumible, limpieza, utillaje | Existe | Filtros propios |
| Variantes | Falta | INV-35 |
| SKU y EAN | Existe | QR de producto: no verificado |
| Foto | Existe en QA | En producción, pendiente de autorización |
| Unidad de compra y contenido (caja, bulto) | Existe | S01 y S02 correctos |
| Decimales | Defectuoso | INV-02 |
| Aviso de duplicados | Falta | INV-35 |
| Importar y exportar en masa | Falta | INV-25 |

## Existencias

| Función | Estado | Detalle |
|---|---|---|
| Actual y reservado | Existe | El servidor resta reservas en salidas y pedidos |
| Mínimo | Defectuoso | No se guarda el cambio (INV-12) |
| Máximo y seguridad | Falta | INV-26 |
| Entradas y salidas | Defectuoso en parte | Ver mapa (02) |
| Conteo ciego, parcial y completo | Existe | Bloquea ajustes parciales sin motivo |
| Conteo con ventas simultáneas | Defectuoso | INV-06 |
| Historial | Incompleto | Falta el saldo inicial (INV-10), quién, y hora correcta (INV-20) |
| Stock negativo | Existe el control | S18 |
| Reconciliación | Defectuoso | INV-09 |
| Varios locales y traspasos | Existe | S20 |

## Compras

| Función | Estado | Detalle |
|---|---|---|
| Proveedores, días de reparto, plazo | Existe | — |
| Pedido y recepción parcial con albarán | Existe | Recepción parcial: vista en código, no simulada |
| Recibir sin albarán | Defectuoso | INV-04 |
| Albarán con foto o texto | Existe | La precisión de la lectura no se ha medido |
| Corregir o anular albarán | Defectuoso | INV-03 |
| Documento duplicado | Existe | Por serie, número y proveedor |
| Aviso de variación de precio | Existe | — |
| Comparar proveedores | Incompleto | INV-27 |
| Devolución a proveedor | Existe | No simulado |
| Reposición sugerida | Incompleto | INV-26 |

## Escandallos y producción

| Función | Estado | Detalle |
|---|---|---|
| Fichas, coste por ración, margen, alérgenos | Existe | El coste usa el coste actual del producto |
| Subrecetas | Incompleto | Un elaborado puede ser ingrediente, pero no se recalcula en cadena al cambiar su materia prima (código) |
| Rendimiento y merma de cocción | Incompleto | Rendimiento sí; merma por ingrediente, no |
| Producción | Defectuoso | INV-01 |
| Descuento de receta al vender | Falta | INV-13 |
| Riesgo de doble descuento | Hoy no se da | Aparecerá con INV-13 si no se elige una sola forma por producto |

## Mermas

Existe el registro con motivo y valoración. Incompleto: responsable visible, autorización y suma con cocina (INV-19, INV-28). Falta: desviación entre consumo teórico y real.

## Lotes y caducidades

| Función | Estado |
|---|---|
| Lote y fecha al recibir | Existe, opcional |
| Aviso de caducidad próxima | Existe; saldo estimado |
| Salida FEFO | Falta |
| Seguir un lote hasta producción o venta | Falta |
| Retirada de producto | Falta |

### Normativa

Orientación, no asesoramiento jurídico. Consultado el 22/12/2026 mediante los extractos del buscador, sin leer los textos completos.

- El [Reglamento (CE) 178/2002, art. 18](https://eur-lex.europa.eu/legal-content/ES/TXT/HTML/?uri=CELEX:02002R0178-20220701) obliga a identificar a quien suministra y, salvo el consumidor final, a quien se entrega.
- La [guía de AESAN](https://www.aesan.gob.es/dam/jcr:9e7a3f5e-8b85-4ace-9885-e3a7967b9308/guia_trazabilidad.pdf) permite papel o informática y recomienda registrar lotes. Es una guía antigua; hay que confirmar si existe versión posterior.
- El [Real Decreto 1021/2022](https://www.boe.es/buscar/act.php?id=BOE-A-2022-21681) fija requisitos de temperatura, congelación y platos con huevo. Afecta a etiquetas internas y control sanitario.
- La [Ley 1/2025](https://www.boe.es/buscar/act.php?id=BOE-A-2025-6597) contra el desperdicio exige plan de prevención con excepciones por tamaño. Según las [preguntas del Ministerio](https://www.mapa.gob.es/dam/mapa/contenido/alimentacion/temas/estrategia-desperdicios/nueva-web-2022/normativa/cuestionariodepreguntasyrespuestassobrelaleydeldesperdicio.pdf), la excepción de superficie no elimina la obligación de ofrecer envase para llevar.

**Valoración:** los albaranes con proveedor y fecha ayudan a cumplir el «paso atrás». No permiten saber deprisa dónde acabó un lote.
