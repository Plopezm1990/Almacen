# 46 · Prueba en QA de Q34

Fecha: 01/01/2027. Dónde: QA-A2, con la cuenta de pruebas como Propietario y el programa de la rama
`claude/determined-noether-ezmebw` servido en este equipo. No se tocó QA-A1 ni producción. No se publicó nada.

El arreglo está en [45 Arreglo Q34](45_ARREGLO_Q34_ENCARGO.md).

## En una frase

Al crear un encargo con señal, el programa registra el encargo una sola vez y después cobra la señal. Ya no sale el
error 409.

## Qué se hizo

1. Foto de partida de QA.
2. Se reactivó la cuenta de pruebas como Propietario, con una contraseña nueva al azar que solo estuvo en este equipo.
3. Se creó el encargo de prueba «CLAUDE-Q34»: 2 porciones de tarta de QA (7,00 €) y una señal de 5,00 € por
   transferencia. Así no hacía falta abrir la caja.
4. Se anotaron las llamadas al servidor.
5. Para dejar QA como los encargos de pruebas anteriores, el encargo se canceló y la señal se devolvió.
6. La cuenta se desactivó otra vez: bloqueada, contraseña cambiada al azar, perfil y membresía inactivos y sin
   sesiones. La contraseña y la sesión del navegador se borraron de este equipo.
7. Foto final y comparación.

## Resultado

| Paso | Llamadas al servidor | Resultado |
|---|---|---|
| Crear el encargo con señal | Un registro del encargo y, después, un cobro de la señal | Bien: los dos con respuesta correcta |
| Cancelar el encargo | Un registro del encargo (estado «Cancelado») | Bien |
| Devolver la señal | Una devolución de 5,00 € | Bien |

Antes del arreglo, al crear el encargo salían dos registros a la vez y el segundo daba error 409.

En la pantalla, el encargo salió con «Señal cobrada 5,00 € · pendiente 2,00 €». No hubo errores de página ni
llamadas a producción.

## Cómo quedó QA

Todo igual que en la foto de partida, salvo lo que deja la prueba:

- Un encargo nuevo de prueba en QA-A2, «CLAUDE-Q34», cancelado.
- Dos apuntes de su señal: el cobro de 5,00 € y su devolución de 5,00 €.
- La lista de encargos guardada de la empresa, que recoge ese encargo.

Sin cambios: stock y movimientos de QA-A1 y QA-A2, pagos, caja, arqueos y fichajes. Ninguna sesión de caja abierta.
La cuenta de pruebas está desactivada y sin sesiones.

## Lo que queda (necesita tu permiso)

- Publicar el programa y llevar a producción las migraciones de Cocina, Q18, Q19, Q22 y Q29.
