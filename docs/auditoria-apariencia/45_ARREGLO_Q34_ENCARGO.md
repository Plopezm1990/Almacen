# 45 · Arreglo Q34: el encargo se enviaba dos veces

Fecha: 01/01/2027. Estado: hecho y probado en la rama `claude/determined-noether-ezmebw`. Solo cambia el programa:
no hay migraciones. No se tocó QA ni producción. Falta verlo en QA y publicarlo, y cada paso necesita permiso.

El fallo salió en la prueba de QA de Q19, Q22 y Q29 ([42 Prueba en QA](42_PRUEBA_QA_Q19_Q22_Q29.md)).

## En una frase

Al crear un encargo con señal, el programa registra el encargo en el servidor una sola vez.

## Qué pasaba

Al crear un encargo con señal, el programa enviaba el encargo al servidor dos veces seguidas. La segunda la rechazaba
el servidor (error 409). No hacía daño, porque quedaban un encargo y una señal. Pero ensuciaba el registro de errores.

## Por qué

Al guardar un encargo nuevo pasan dos cosas, casi a la vez:

1. El alta manda el encargo al servidor en segundo plano.
2. Enseguida, el cobro de la señal vuelve a mandar el encargo, para asegurarse de que existe antes de cobrar.

Las dos llegaban antes de que el encargo existiera. Las dos intentaban crearlo, y el servidor rechazaba la segunda
porque ya existía.

## Arreglo

Para cada encargo, solo va un envío a la vez:

- Si ya va un envío con los mismos datos, se espera ese y no se manda otro.
- Si los datos cambian (por ejemplo, se edita el encargo), el nuevo envío sale cuando termina el anterior.
- Si un envío falla, el siguiente intento sí vuelve a enviar.
- Los encargos distintos no se esperan entre sí.

El cobro de la señal sigue yendo después de registrar el encargo, como antes.

## Cómo se comprobó

- Prueba: `tests/rediseno/q34-encargo-un-envio-runtime.mjs`. Usa la pieza real del programa y un servidor de
  mentira que se comporta como el de verdad: dos envíos a la vez de un encargo nuevo chocan.
- Antes del arreglo fallaba: 2 registros a la vez. Después pasa entera.
- `fuente.js` y su espejo llevan el mismo cambio.
- La batería completa pasa entera: 587 de 587.

## Lo que queda (necesita tu permiso)

- Verlo en QA: crear un encargo con señal y comprobar que solo sale un registro.
- Publicar el programa y llevar a producción las migraciones de Cocina, Q18, Q19, Q22 y Q29.
