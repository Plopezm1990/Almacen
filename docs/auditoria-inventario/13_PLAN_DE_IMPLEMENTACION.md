# 13 · Plan de implementación

**Nada de esto está empezado ni autorizado.** Cada fase necesita permiso, y cada paso a producción, otro distinto.

Horas de un programador con experiencia, con ±40 % de margen. No incluyen esperas, revisión del propietario ni autorizaciones.

```mermaid
flowchart LR
  F1[1 Críticos] --> F2[2 Integridad] --> F3[3 Procesos]
  F2 --> F4[4 Funciones]
  F2 --> F5[5 Rediseño]
  F2 --> F6[6 Automatización]
  F4 --> F7[7 Inteligencia]
  F3 --> F8[8 Pruebas y venta]
  F4 --> F8
  F5 --> F8
```

| Fase | Horas |
|---|---:|
| 1. Problemas críticos | 92–132 |
| 2. Integridad de la información | 70–100 |
| 3. Mejora de procesos | 22–34 |
| 4. Completar funcionalidades | 260–384 |
| 5. Rediseño de la interfaz | 45–68 (hallazgos); la portada y las pantallas nuevas añaden 40–60 |
| 6. Automatización | 22–32 (los avisos diarios añaden 10–14) |
| 7. Inteligencia | 60–100 |
| 8. Pruebas y preparación comercial | 40–60, más las semanas de piloto |
| **Total** | **661–984** |

El total incluye los añadidos indicados en las fases 5 y 6. Para empezar a usarlo en un local de forma controlada bastan las fases 1 y 2: **162–232 h**.

## Fase 1 · Problemas críticos

- **Objetivo:** Que toda operación confirmada se conserve.
- **Tareas:** INV-04, INV-02, INV-15, INV-06, INV-03, INV-01, INV-05.
- **Archivos:** `fuente.js`, copia espejo, migraciones nuevas, `pm12-*.js`.
- **Dependencias:** Autorización del propietario.
- **Orden:** Permisos → recepción → decimales → conteo → albaranes → producción → encargos.
- **Horas:** 92–132.
- **Dificultad:** Alta.
- **Beneficio:** Se puede confiar en las cantidades.
- **Riesgos:** Tocar el núcleo de stock.
- **Pruebas:** S03–S06, S10–S14, S24 y S25 en verde; concurrencia; batería completa.
- **Marcha atrás:** Funciones nuevas sin borrar las antiguas; volver a la versión anterior de la pantalla. Lo ya registrado se corrige con reversos, nunca borrando.

## Fase 2 · Integridad de la información

- **Objetivo:** Que cada cifra se pueda explicar.
- **Tareas:** INV-12, INV-10, INV-09, INV-11, INV-07, INV-08, INV-17, INV-29.
- **Archivos:** `fuente.js`, migraciones.
- **Dependencias:** Fase 1.
- **Orden:** Mínimo → saldo inicial → reconciliación → coste en servidor → aceite → ajuste → resumen de consumo → regla sin conexión.
- **Horas:** 70–100.
- **Dificultad:** Alta.
- **Beneficio:** Pérdidas visibles y costes fiables.
- **Riesgos:** Asientos de apertura mal calculados.
- **Pruebas:** Suma de movimientos = stock en todos los productos; S08, S09, S15, S21–S23 en verde.
- **Marcha atrás:** Los asientos de apertura van marcados y se pueden revertir. Copia previa.

## Fase 3 · Mejora de procesos

- **Objetivo:** Menos dudas y menos repeticiones.
- **Tareas:** INV-18, INV-19, INV-20, INV-28.
- **Archivos:** `fuente.js`.
- **Dependencias:** Fase 2.
- **Orden:** Hora → coste ausente → mermas de cocina → registro único.
- **Horas:** 22–34.
- **Dificultad:** Media.
- **Beneficio:** Informes creíbles.
- **Riesgos:** Cambiar cifras que alguien ya usaba: avisar.
- **Pruebas:** Cambio de hora; merma por cada origen.
- **Marcha atrás:** Volver a la versión anterior de la pantalla.

## Fase 4 · Completar funcionalidades

- **Objetivo:** Lo que un restaurante espera.
- **Tareas:** INV-25, INV-30, INV-31, INV-16, INV-13, INV-14, INV-27, INV-35.
- **Archivos:** `fuente.js` por módulos, migraciones, TPV.
- **Dependencias:** Fases 1 y 2; fichas correctas.
- **Orden:** Importación → separar motor de stock → catálogo nuevo → recetas al vender → lotes → proveedores.
- **Horas:** 260–384.
- **Dificultad:** Muy alta.
- **Beneficio:** Consumo teórico, trazabilidad, más locales.
- **Riesgos:** El mayor del plan. Dividir en 6 entregas.
- **Pruebas:** S07; retirada simulada; 5.000 productos; caja sin perder velocidad.
- **Marcha atrás:** Interruptor por local; doble lectura del catálogo hasta comprobar igualdad.

## Fase 5 · Rediseño de la interfaz

- **Objetivo:** Tareas cortas y claras.
- **Tareas:** INV-21, INV-24, INV-23, INV-32, INV-33, INV-22, documentos 04 y 12.
- **Archivos:** `fuente.js`, estilos.
- **Dependencias:** Fases 1 y 2. Los textos se pueden adelantar.
- **Orden:** Textos → tamaños → selector → formularios → portada.
- **Horas:** 45–68 (hallazgos); la portada y las pantallas nuevas añaden 40–60.
- **Dificultad:** Media.
- **Beneficio:** Menos formación y soporte.
- **Riesgos:** Resistencia al cambio.
- **Pruebas:** Medición automática y 5 usuarios.
- **Marcha atrás:** Interruptor «vista anterior» durante un mes.

## Fase 6 · Automatización

- **Objetivo:** Que avise y prepare.
- **Tareas:** INV-26, INV-34, avisos diarios.
- **Archivos:** `fuente.js`, tareas programadas, `enviar-notificacion`.
- **Dependencias:** INV-12, INV-17.
- **Orden:** Reposición → avisos → escáner.
- **Horas:** 22–32 (los avisos diarios añaden 10–14).
- **Dificultad:** Media.
- **Beneficio:** Menos roturas de stock.
- **Riesgos:** Exceso de avisos.
- **Pruebas:** Comparar sugerencia con pedido real 4 semanas.
- **Marcha atrás:** Desactivar por local.

## Fase 7 · Inteligencia

- **Objetivo:** Anticiparse.
- **Tareas:** INV-36.
- **Archivos:** Servicio de cálculo, panel.
- **Dependencias:** Fase 4 y 8–12 semanas de datos.
- **Orden:** Desviación → previsión → plan de producción.
- **Horas:** 60–100.
- **Dificultad:** Alta.
- **Beneficio:** Menos sobrante.
- **Riesgos:** Dar por buena una previsión mala.
- **Pruebas:** Error frente a la media simple.
- **Marcha atrás:** Volver a la media simple.

## Fase 8 · Pruebas y preparación comercial

- **Objetivo:** Demostrar que funciona.
- **Tareas:** Documento 14, manual, piloto en 3 locales durante 8 semanas.
- **Archivos:** Pruebas, documentación.
- **Dependencias:** Fases 1 a 5.
- **Orden:** Carga → piloto → ajustes → venta.
- **Horas:** 40–60, más las semanas de piloto.
- **Dificultad:** Media.
- **Beneficio:** Se puede vender con garantías.
- **Riesgos:** Encontrar fallos tarde: empezar el piloto cuanto antes.
- **Pruebas:** Criterios de salida del documento 14.
- **Marcha atrás:** No se amplía a más locales hasta cumplirlos.

## Reglas de trabajo en cada entrega

1. Primero la prueba que falla; después el arreglo.
2. Migración nueva, nunca editar una ya aplicada.
3. QA → comprobación → autorización → producción.
4. Un hallazgo por entrega siempre que sea posible.
5. Después de cada publicación, comprobar que suma de movimientos y stock coinciden.

Las 10 mejoras con mejor relación beneficio/esfuerzo están en el [documento 15](15_BACKLOG_PRIORIZADO.md).
