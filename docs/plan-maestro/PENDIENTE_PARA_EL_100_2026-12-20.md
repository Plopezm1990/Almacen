# Lo que falta para el 100 % (20/12/2026)

Lista hecha a partir de la [matriz de estado del TPV](../rediseno/auditoria-tpv/MATRIZ_ESTADO_TPV_2026-12-12.md) y de los documentos de D6. Regla del propietario: **ningún negocio real se factura hasta que el programa esté completo**.

Cada punto dice quién lo tiene que hacer:

- **Claude**: programa y prueba.
- **Propietario**: decide, autoriza o hace algo que solo puede hacer él.
- **Codex**: revisa y prueba en QA.

## A. Antes del primer negocio real (VERI*FACTU)

| # | Qué | Quién | Estado |
|---|---|---|---|
| A1 | Datos fiscales reales de la entidad: razón social y NIF, y marcarla como real (paso 6d, parte 7) | Claude | Hecho en la rama y aplicado en QA el 20/12. Migración aplicada y **publicado en producción** el 20/12 (`release` `c861ee0e`). **Hecho** |
| A2 | Ensayo completo en QA con una entidad marcada como real con datos ficticios: ticket con la razón social y el NIF nuevos, QR y envío a la AEAT de pruebas | Claude, y Codex lo revisa | En curso. Primer hallazgo (20-12): la cabecera del ticket saca la razón social y el NIF de la configuración de la empresa, no de la entidad fiscal; el QR sí usa el NIF del registro. Un negocio podría imprimir un NIF arriba y otro en el QR. Hay que corregirlo antes del ensayo |
| A3 | Permiso del titular del negocio por escrito | Propietario | Pendiente (decisión 3) |
| A4 | Certificado del negocio guardado como secreto en producción (opción A) o apoderamiento ante la AEAT | Propietario, con el titular | Pendiente |
| A5 | Firmar la declaración responsable de producción | Propietario, en la consola | Pendiente |
| A6 | Guardar los datos fiscales reales, activar el negocio y encender el envío real | Propietario, en la consola, cada paso con su autorización | Pendiente |
| A7 | Dejar de facturar con el programa anterior desde un día acordado con el titular | Propietario, con el titular | Pendiente |

## B. Seguridad de las cuentas

| # | Qué | Quién | Estado |
|---|---|---|---|
| B1 | Política de segundo factor en producción (P-03 / D3). Hoy producción no tiene ninguna y el único Propietario no tiene factor inscrito | Propietario decide; Claude la aplica con autorización | **Decisión pendiente** |
| B2 | Contraseña inicial de las cuentas existentes (D5): adoptada el 28/11, falta ejecutarla o confirmarla | Propietario confirma; Claude la aplica | Pendiente |
| B3 | Migración `20261130190000_abc_f5_c04_final_hardening`: excluida de `release` porque hay que corregir sus permisos | Claude | Pendiente |

## C. Pruebas que faltan con aparatos reales

| # | Qué | Quién | Estado |
|---|---|---|---|
| C1 | Impresora de tickets y pantalla de cocina (KDS) físicas. Hasta ahora solo se ha probado la entrega a un archivo de ensayo | Propietario o Codex con el aparato; Claude prepara la prueba | Pendiente |

## D. Decisiones de producto abiertas

| # | Pregunta | Recomendación escrita |
|---|---|---|
| D-47 | ¿Exigir también en el servidor el permiso para deshacer un reparto? | Sí, si deshacer debe estar más restringido que repartir |
| D-05 | Devolución parcial del anticipo; señales en efectivo en el arqueo | Primero llevar al arqueo la señal y su reverso |
| D-06 | Vale regalo, ticket por correo y tipo de negocio: ¿a migraciones reales? | Solo si van a producción |
| D-19 | Datos del «modo local» al entrar con sesión | Pedir confirmación antes de subirlos |
| D-28 | Pantalla para resolver una a una las cuentas con pedido sin cobrar | Sí: cobrar o anular desde una lista |

## E. Detalles menores

| # | Qué | Quién |
|---|---|---|
| E1 | H-15: el aviso «Piso por reponer» no se apaga al reponer | Claude |
| E2 | En la consola del administrador, el navegador muestra avisos «El almacenamiento no respondió a tiempo». Vienen de la aplicación del negocio, que intenta cargar en segundo plano. No afectan a nada, pero ensucian la consola | Claude |
| E3 | Limpieza de QA: cuentas de prueba, cuentas abiertas, ventas sin documento y stock del agua. No se toca QA-A1 sin autorización | Propietario decide qué se limpia |
| E4 | F1-02: el terminal sembrado de QA-A2 no tiene un identificador estándar (solo datos de QA) | Claude, con E3 |
| E5 | H-07: la maqueta externa (fuera de este repositorio) sigue con la disposición antigua. Solo afecta a la documentación | — |

## Orden recomendado

1. **A1 y A2**: llevar a producción los datos fiscales reales y hacer el ensayo completo en QA.
2. **B1, B2 y B3**: la seguridad de las cuentas antes de que entre un negocio de verdad.
3. **C1**: probar la impresora y la pantalla de cocina reales en el local.
4. **Sección D**: decisiones; cada una puede añadir trabajo.
5. **Sección E**: detalles menores y limpieza.
6. **A3 a A7**: con todo lo anterior hecho, el primer negocio real (decisión 3).
