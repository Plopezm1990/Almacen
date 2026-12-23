# 09 · Automatización e IA

**Condición previa:** cerrar las fases 1 y 2. Con existencias falsas, la previsión recomendaría mal.

Viabilidad: Alta = se puede hacer con lo que hay tras la fase 2. Los costes son cualitativos; no se han pedido presupuestos.

| Propuesta | ¿Necesita IA? | Datos | Coste | Riesgo | Beneficio | Viabilidad |
|---|---|---|---|---|---|---|
| Lectura de albaranes (existe) | Sí | Foto | Por documento | Leer mal una cantidad: revisión obligatoria | Menos tecleo | Mejorar: medir aciertos por campo |
| Pedido sugerido | No, basta cálculo | Consumo, plazo, pendiente | Bajo | Mínimo mal puesto | Menos roturas | Alta |
| Avisos agrupados una vez al día | No | Stock y caducidad | Bajo | Exceso de avisos | Actuar a tiempo | Alta |
| Desviación teórico–real | No | Recetas, ventas, conteos | Medio | Recetas desactualizadas | Detecta desperdicio | Media (fase 4) |
| Subidas de precio y efecto en el margen | No | Albaranes y fichas | Bajo | Formatos distintos | Revisar precios | Alta |
| Previsión por día y hora | Estadística primero | 8–12 semanas de ventas | Medio | Festivos, obras, tiempo | Producir lo justo | Media (fase 7) |
| Plan de producción de churros y masa | Previsión + receta | Lo anterior | Medio | Quedarse corto | Menos sobrante | Media (fase 7) |
| Mermas anómalas | Reglas y estadística | Mermas con responsable | Bajo | Acusar sin motivo: mostrar como «revisar» | Control | Media |
| Preguntas en lenguaje normal | Sí | Consultas con permisos | Por uso | Respuesta inventada: siempre con enlace al dato | Comodidad | Baja prioridad |
| Contar con una foto | Sí | Imágenes propias | Alto | Error alto con cajas tapadas | Dudoso | No recomendada ahora |
| Pedido enviado sin confirmación | No | Lo anterior | Bajo | Comprar de más | Ahorro pequeño | No recomendada al principio |

## Reglas

1. La IA propone; una persona confirma todo lo que mueve dinero o stock.
2. Toda recomendación explica su cálculo.
3. La previsión se compara con «la media de los mismos días de la semana». Si no la mejora, se usa la media.
4. No se envían datos de empleados ni clientes a servicios externos de IA.
