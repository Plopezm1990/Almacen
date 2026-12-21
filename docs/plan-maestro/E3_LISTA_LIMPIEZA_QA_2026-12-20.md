# E3 · Lista de lo que se puede limpiar en QA (20/12/2026)

Esta lista se ha hecho **solo leyendo**: no se ha borrado ni cambiado nada. La decisión de qué se limpia es del propietario. Todo es del proyecto QA; producción no se toca.

Reglas que se mantienen:

- QA-A1 no se toca sin autorización expresa. Su huella sigue siendo `269370974a89161a8d59534938d4bae0/98`.
- La sesión de caja de Codex `8bd9c35c` (CERRADA_FINAL) no se toca.
- La cuenta real del propietario y la del administrador no se tocan.

## 1. QA-A2 (local de trabajo diario de Claude y Codex)

| # | Qué hay | Cuántos | Fechas | Recomendación |
|---|---|---|---|---|
| A2-1 | Comandas PENDIENTE (cocina) | 18 | 12–18/12 | **Marcarlas «Recibida» desde la pantalla nueva de cocina** (D-cocina). Así se limpian y de paso se hace la prueba visual de Codex. |
| A2-2 | Avisos de cocina pendientes (`efectos_pendientes`) | 13 | 13–18/12 | Se cierran solos con A2-1. **Importante:** mientras existan, ninguna caja de QA-A2 puede hacer el cierre definitivo (bloqueo `EFECTOS_PENDIENTES`, hallazgo F2-03). |
| A2-3 | Comanda BLOQUEADA (sin estación) | 1 | 10/12 | Dejarla: sirve para ver el aviso «Sin ruta de preparación». |
| A2-4 | Cuentas abiertas de días anteriores (`e0000000-…-a2` y `…-a3`) | 2 | 25 y 26/09 | **Dejarlas**: son las cuentas de prueba de D-28 («Día cerrado · Cobrar o anular»). Si se cobran o anulan, D-28 se queda sin caso de prueba. |
| A2-5 | Agua de QA-A2 (`QA-CAT-A2-AGUA`): piso 1, almacén 110, mínimo 5 | — | — | **Reponer el piso con un traspaso desde la pantalla** (por ejemplo 10). Sirve también de prueba visual de E1: el aviso «Piso por reponer» debe bajar o apagarse. |
| A2-6 | Terminales: «QA terminal A2» (`c0000000-…-a2`, identificador no estándar) y «QA PR244 terminal válido 20261210» | 2 activos | último uso 18/12 y 20/12 | Ver E4 más abajo. |

No hay ninguna sesión de caja abierta en QA-A2.

## 2. QA-A1 (necesita autorización expresa)

| # | Qué hay | Cuántos | Fechas | Recomendación |
|---|---|---|---|---|
| A1-1 | Cuentas abiertas | 82 (81 con un pedido sin cobrar) | 03/10–26/11 | Dejarlas mientras no se autorice. Si se limpian, anular los pedidos uno a uno desde la lista de D-28 o con un bloque que use `abc_cancelar_pedido`. Al anular se devuelve el stock y se cierra la cuenta. |
| A1-2 | Comandas PENDIENTE / BLOQUEADA | 72 / 23 | 03/10–27/11 | Con autorización, las PENDIENTE se pueden marcar «Recibida». Las bloqueadas se dejan. |
| A1-3 | Avisos de cocina pendientes | 17 | 26–27/11 | Se cierran con A1-2. Bloquean el cierre definitivo de QA-A1. |
| A1-4 | Sesión de caja `42a7063b` en CIERRE_PROVISIONAL | 1 | 26/11 | Es la caja de la auditoría. Para cerrarla del todo hay que quitar antes A1-3 y A1-5. |
| A1-5 | Ventas cobradas sin documento fiscal | 17 | 03/10–25/11 | **Dejarlas.** Emitir ahora esos documentos crearía facturas de QA con fecha de hoy para ventas antiguas. Solo afectan al cierre de A1-4. |
| A1-6 | Agua de QA-A1 (`QA-CAT-A1-AGUA`): piso 0, almacén 54 | — | último movimiento 29/11 | El acta de la auditoría pedía dejarla como antes (73). Con autorización: una entrada de 19 al almacén y un traspaso al piso. |

## 3. Otros

| # | Qué hay | Cuántos | Recomendación |
|---|---|---|---|
| O-1 | «Local QA C05 Limpio» (otra empresa de pruebas): cuentas abiertas con pedido | 3 (27/10) | Anularlas. No es QA-A1 ni QA-A2, pero es dato de pruebas: decide el propietario. |
| O-2 | Membresías de cuentas de prueba (`@qa.invalid`) en QA-EMP-A | 18 inactivas, 2 activas (pm07 Propietario y una de Cajero/a) | Las inactivas ya están desactivadas: no hace falta nada. Las 2 activas se dejan, porque las usan Claude (pm07) y Codex (Cajero/a, prueba H-44). |
| O-3 | Otras membresías (no de prueba) | 1 Propietario activa y 2 inactivas | No se tocan: son cuentas de personas. |
| O-4 | Cuadernos de consulta (notebooks) de la auditoría del 25/11, solo lectura | 3 | **Borrarlos**: ya no sirven y no tienen datos. Es lo que pedía el acta (punto 4). |
| O-5 | Sesión del propietario y pendientes locales en el navegador de la auditoría | — | Están en un navegador. Lo hace quien tenga ese navegador. |

## 4. E4 · Terminal sembrado de QA-A2 (F1-02)

- «QA terminal A2» tiene el identificador `c0000000-0000-0000-0000-0000000000a2`, que no es un UUID estándar. El servidor lo acepta, pero el navegador rechaza las cuentas abiertas desde él.
- Desde la pantalla ya se usa el terminal válido «QA PR244 terminal válido 20261210».
- El terminal sembrado lo usan los ensayos por SQL, que se deshacen. También aparece en muchos documentos y pruebas.

**Recomendación:** no cambiarle el identificador, porque rompería esos ensayos y referencias. Basta con renombrarlo a «QA terminal A2 (solo ensayos SQL)» para que nadie lo elija en pantalla. Desactivarlo también es posible, pero entonces los ensayos por SQL tendrían que usar el otro terminal.

## Lo que propongo hacer, si lo autorizas

1. **Sin riesgo (QA-A2 y otros):** A2-1/A2-2 y A2-5 desde la pantalla (o que lo haga Codex como prueba visual), O-4 y el nombre del terminal de E4.
2. **QA-A1:** solo con tu autorización expresa, punto por punto (A1-1 a A1-6).
3. **O-1:** a tu elección.
