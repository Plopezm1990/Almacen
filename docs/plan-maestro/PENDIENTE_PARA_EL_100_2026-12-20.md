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
| A2 | Ensayo completo en QA con una entidad marcada como real: ticket con la razón social y el NIF, QR y envío a la AEAT de pruebas | Claude, y Codex lo revisa | **Hecho** (QA el 20/12) (FASE6D §8d). Encontró que la cabecera del ticket no usaba los datos del registro; corregido en la rama y en QA. Migración 6d-8 aplicada en producción y pantalla publicada el 20/12, con autorización (`release` `6b2cac57`) |
| A3 | Permiso del titular del negocio por escrito | Propietario | Pendiente (decisión 3) |
| A4 | Certificado del negocio guardado como secreto en producción (opción A) o apoderamiento ante la AEAT | Propietario, con el titular | Pendiente |
| A5 | Firmar la declaración responsable de producción | Propietario, en la consola | Pendiente |
| A6 | Guardar los datos fiscales reales, activar el negocio y encender el envío real | Propietario, en la consola, cada paso con su autorización | Pendiente |
| A7 | Dejar de facturar con el programa anterior desde un día acordado con el titular | Propietario, con el titular | Pendiente |

## B. Seguridad de las cuentas

| # | Qué | Quién | Estado |
|---|---|---|---|
| B1 | Política de segundo factor en producción (P-03 / D3). Hoy producción no tiene ninguna y el único Propietario no tiene factor inscrito | Propietario decide; Claude la aplica con autorización | **Decisión pendiente**. Revisado el 20/12 (solo lectura): la política está vacía, así que no se exige a nadie; la guarda `aal2` sí está en `la_usuario_activo`; el Propietario y el Encargado activos no tienen factor verificado. Exigirlo ya bloquearía al Propietario. Orden recomendado: 1) el Propietario inscribe su segundo factor en la aplicación; 2) con su autorización, Claude da de alta «Propietario exige segundo factor» en la empresa; 3) comprobar el acceso. Encargado y Cajero/a, más adelante |
| B2 | Contraseña inicial de las cuentas existentes (D5) | Propietario confirma; Claude la aplica | **Hecho** (20/12, autorizado por el propietario). H-36 ya estaba en producción: toda cuenta de empleado nueva cambia la contraseña en su primer acceso. La única cuenta de empleado activa creada antes se ha marcado en `private.plataforma_password_pendiente` con el motivo `empleado_previo_h36_b2` (comprobado: 1 marcada, 0 Propietarios marcados). Su contraseña no se ha tocado; en su próximo acceso verá «Elige tu contraseña» y la marca se quita sola al cambiarla. Vuelta atrás: borrar esa fila por su motivo |
| B3 | Migración `20261130190000_abc_f5_c04_final_hardening`: excluida de `release` porque hay que corregir sus permisos | Claude | **Hecho** (20/12). Su contenido ya llegó a producción el 12/12 dentro de B1 (`20261212140000_b1_tpv_y_caja_igualar_produccion`), con el permiso corregido. Comprobado en producción y QA (solo lectura): función, permisos y las cinco políticas idénticos. Añadida la prueba RLS como `authenticated` que pidió Astra: `tests/rediseno/b3-lectura-caja-rls-pglite-contract.mjs` (35 comprobaciones). No hace falta ninguna migración nueva |

## C. Pruebas que faltan con aparatos reales

| # | Qué | Quién | Estado |
|---|---|---|---|
| C1 | Impresora de tickets y pantalla de cocina (KDS) físicas. Hasta ahora solo se ha probado la entrega a un archivo de ensayo | Propietario o Codex con el aparato; Claude prepara la prueba | **Prueba preparada** (20/12): [C1_PRUEBA_IMPRESORA_Y_COCINA_2026-12-20.md](C1_PRUEBA_IMPRESORA_Y_COCINA_2026-12-20.md). Falta hacerla con los aparatos. Hallazgos: el ticket declara hoja A4 (probable fallo en rollo de 80 mm); no existe ningún puente hacia una impresora de cocina; la comanda solo pasa a «RECIBIDA» desde el servidor. Decisión nueva para la sección D: cocina con tablet y botón «Recibida» o impresora de cocina |

## D. Decisiones de producto abiertas

Decididas el 20/12: el propietario acepta todas las recomendaciones (columna «Decisión»).

| # | Pregunta | Recomendación escrita | Decisión |
|---|---|---|---|
| D-47 | ¿Exigir también en el servidor el permiso para deshacer un reparto? | Sí, si deshacer debe estar más restringido que repartir | Se queda como está (mismo permiso que repartir). Sin trabajo |
| D-05 | Devolución parcial del anticipo; señales en efectivo en el arqueo | Primero llevar al arqueo la señal y su reverso | Aceptada. **Primera parte hecha en QA** (20/12): la señal y el resto en efectivo y su devolución entran en el arqueo ([D05_SENAL_ENCARGO_EN_ARQUEO_2026-12-20.md](D05_SENAL_ENCARGO_EN_ARQUEO_2026-12-20.md)). Prueba visual de Claude correcta (21/12): [PRUEBAS_VISUALES_QA_2026-12-20.md](PRUEBAS_VISUALES_QA_2026-12-20.md). Migración aplicada en producción el 21/12 con autorización (cuerpos idénticos a QA); pantalla **publicado en producción el 21/12** (`release` `3ccb1023`). Devolución parcial (Q29, [41](../auditoria-apariencia/41_ARREGLOS_Q24_A_Q30.md)): aplicada y probada en QA ([42](../auditoria-apariencia/42_PRUEBA_QA_Q19_Q22_Q29.md)), y Q29 aplicada en producción el 01/01/2027 con el programa publicado ([48](../auditoria-apariencia/48_PUBLICACION_PRODUCCION.md)). **Hecho** |
| D-06 | Vale regalo, ticket por correo y tipo de negocio: ¿a migraciones reales? | Solo si van a producción | Aceptada: siguen solo en QA (`qa-only`). Sin trabajo |
| D-19 | Datos del «modo local» al entrar con sesión | Pedir confirmación antes de subirlos | Aceptada. **Hecha en el programa** (20/12): lo hecho en «modo local» se apunta aparte y, al entrar con sesión, un aviso pregunta si se sube, se descarta o se decide más tarde ([D19_MODO_LOCAL_PREGUNTAR_2026-12-20.md](D19_MODO_LOCAL_PREGUNTAR_2026-12-20.md)). **Prueba visual de Claude (21/12): el aviso no llega a salir**. El primer inicio de sesión borra el apunte, y un navegador que ya tuvo sesión no lo guarda: [PRUEBAS_VISUALES_QA_2026-12-20.md](PRUEBAS_VISUALES_QA_2026-12-20.md). **Arreglado el 21/12** el primer caso (navegador nunca usado): el apunte ya sobrevive al primer inicio de sesión ([D19B_APUNTE_MODO_LOCAL_SOBREVIVE_2026-12-21.md](D19B_APUNTE_MODO_LOCAL_SOBREVIVE_2026-12-21.md)). **Prueba visual con sesión real correcta** (21/12): sale el aviso, «Descartar» pide confirmación y el apunte desaparece. El segundo caso (navegador que ya tuvo sesión) sigue sin guardar por seguridad, pero **ahora avisa** en el acceso, dentro y en el indicador (probado en el navegador). Publicado en producción el 21/12 (`release` `3ccb1023`) |
| D-28 | Pantalla para resolver una a una las cuentas con pedido sin cobrar | Sí: cobrar o anular desde una lista | Aceptada. **Hecha en el programa** (20/12): en «Cuentas abiertas y aparcadas», cada cuenta de un día cerrado tiene «Día cerrado · Cobrar o anular». Sin migración ([D28_CUENTAS_DIA_CERRADO_2026-12-20.md](D28_CUENTAS_DIA_CERRADO_2026-12-20.md)). Prueba visual de Claude correcta en anular (21/12); falta cobrar un pedido enviado de un día cerrado. Ya está preparada una cuenta de QA-A2 con el pedido enviado, para cobrarla pasada la medianoche del 21/12: [PRUEBAS_VISUALES_QA_2026-12-20.md](PRUEBAS_VISUALES_QA_2026-12-20.md). Publicado en producción el 21/12 (`release` `3ccb1023`) |
| D-28b | Al cobrar una cuenta de día cerrado, la cuenta no se cierra si el pedido sigue «Enviado» y la pantalla no avisa (probado el 22/12, ver PRUEBAS_VISUALES_QA) | Cerrar en el mismo paso o avisar | **Hecho en el programa** (22/12): al cobrar una cuenta de día cerrado, el pedido se da por servido con las funciones del servidor y la cuenta se cierra en el mismo paso; si algo falla, se dice qué hacer. Sin migración. **Probado en QA-A2 el 23/12**: cobro sin tocar cocina, cuenta CERRADA, pedido CERRADO, caja CERRADA_FINAL con diferencia 0 (ver PRUEBAS_VISUALES_QA). **Publicado en producción el 23/12** (PR 281) |
| D-cocina | ¿Cómo confirma la cocina que ha recibido una comanda? (sale de C1) | Tablet con botón «Recibida»; impresora de cocina cuando haya un local real | **Hecho en QA** (20/12): botón «Recibida» y función nueva en el servidor, ensayado y deshecho en QA-A2, QA-A1 intacto: [DCOCINA_BOTON_RECIBIDA_2026-12-20.md](DCOCINA_BOTON_RECIBIDA_2026-12-20.md). Prueba visual de Claude correcta (21/12), con un arreglo en la lista corta (enseñaba las 8 más antiguas): [PRUEBAS_VISUALES_QA_2026-12-20.md](PRUEBAS_VISUALES_QA_2026-12-20.md). Migración aplicada en producción el 21/12 con autorización (idéntica a QA); pantalla **publicado en producción el 21/12** (`release` `3ccb1023`) |

## E. Detalles menores

| # | Qué | Quién |
|---|---|---|
| E1 | H-15: el aviso «Piso por reponer» no se apaga al reponer | Claude. **Hecho en el programa** (20/12): ahora descuenta los traspasos al piso. Sin migración: [E1_PISO_POR_REPONER_SE_APAGA_2026-12-20.md](E1_PISO_POR_REPONER_SE_APAGA_2026-12-20.md). Prueba visual de Claude correcta (21/12): [PRUEBAS_VISUALES_QA_2026-12-20.md](PRUEBAS_VISUALES_QA_2026-12-20.md). Publicado en producción el 21/12 (`release` `3ccb1023`) |
| E2 | En la consola del administrador, el navegador muestra avisos «El almacenamiento no respondió a tiempo». Vienen de la aplicación del negocio, que intenta cargar en segundo plano. No afectan a nada, pero ensucian la consola | Claude. **Hecho en el programa** (20/12): con el panel o la pantalla de contraseña abiertos, la aplicación de detrás ya no lee ni avisa. Sin migración: [E2_CONSOLA_PLATAFORMA_SIN_AVISOS_2026-12-20.md](E2_CONSOLA_PLATAFORMA_SIN_AVISOS_2026-12-20.md). Falta mirarlo con la cuenta real del administrador. Publicado en producción el 21/12 (`release` `3ccb1023`) |
| E3 | Limpieza de QA: cuentas de prueba, cuentas abiertas, ventas sin documento y stock del agua. No se toca QA-A1 sin autorización | Propietario decide qué se limpia. **Lista preparada** (20/12, solo lectura): [E3_LISTA_LIMPIEZA_QA_2026-12-20.md](E3_LISTA_LIMPIEZA_QA_2026-12-20.md) |
| E4 | F1-02: el terminal sembrado de QA-A2 no tiene un identificador estándar (solo datos de QA) | Claude, con E3. Recomendación en la lista de E3: renombrarlo, no cambiar el identificador |
| E5 | H-07: la maqueta externa (fuera de este repositorio) sigue con la disposición antigua. Solo afecta a la documentación | — |
| E6 | La caja se abría con el día de trabajo del reloj del navegador, sin que el servidor lo comprobara (visto en QA-A2 el 21/12) | Claude. **Hecho y aplicado en QA** (21/12): el navegador pide el día al servidor y el servidor rechaza otro día. Comprobado en el navegador con el reloj desfasado: [DIA_APERTURA_CAJA_SERVIDOR_2026-12-21.md](DIA_APERTURA_CAJA_SERVIDOR_2026-12-21.md). Con autorización, **publicado en producción el 21/12** (`release` `3ccb1023`), y después la migración, idéntica a QA. **Hecho** |

## F. Revisión de lo que falta (21/12)

| # | Qué | Quién | Estado |
|---|---|---|---|
| F1 | Cobro con tarjeta con el datáfono del negocio (D20) | Claude | **Hecho y aplicado en QA** (21/12): [TARJETA_DATAFONO_INDEPENDIENTE_2026-12-21.md](TARJETA_DATAFONO_INDEPENDIENTE_2026-12-21.md). Revisado por Claude a petición del propietario. Con su autorización (21/12): migración **aplicada en producción** (idéntica a QA, mismos permisos) y PR 274 fusionado en `main`. Publicado en producción el 22/12 (PR 275) |
| F2 | Copias de seguridad automáticas de producción: el plan actual no las tiene | Propietario decide; Claude lo prepara | Pendiente |
| F3 | Funciones antiguas o de prueba que siguen en producción (unas 8) y protección de contraseñas filtradas apagada | Claude revisa; Propietario autoriza | **Revisado** (02/01/2027, solo lectura): [F3_REVISION_PRODUCCION_2027-01-02.md](F3_REVISION_PRODUCCION_2027-01-02.md). 8 funciones sin uso: siete ya cerradas (410) y una que funciona; propuesta: que el propietario las borre en el panel. Las contraseñas filtradas necesitan el plan Pro, igual que F2. F3-4 hecho (código de las 3 funciones en uso en el repositorio, y copia de la que se va a borrar). F3-3 preparado, falta aplicarlo en QA y en producción con autorización. Falta la decisión del propietario |
| F4 | Ensayo completo en QA de un día de trabajo, con tarjeta, antes del primer negocio | Claude y Codex | **Hecho en QA-A2** (02/01/2027): caja, fichar, efectivo, tarjeta, mixto, Sala y cocina, encargo con señal, devolución con tarjeta, arqueo con cuadre de tarjeta y cierre CERRADA_FINAL con diferencia 0 ([49](../auditoria-apariencia/49_ENSAYO_DIA_COMPLETO_QA.md)). Salieron siete fallos (F4-H1 a F4-H7). **Arreglados** (02/01/2027, [50](../auditoria-apariencia/50_ARREGLOS_ENSAYO_F4.md)) y **probados en QA-A2** con la migración F4-H1 aplicada en QA ([51](../auditoria-apariencia/51_PRUEBA_QA_ARREGLOS_F4.md)); al probar salió F4-H8, también arreglado. **Publicado en producción el 02/01/2027** ([52](../auditoria-apariencia/52_PREPARAR_PUBLICACION_F4.md)) |

## Orden recomendado

1. **A1 y A2**: llevar a producción los datos fiscales reales y hacer el ensayo completo en QA.
2. **B1, B2 y B3**: la seguridad de las cuentas antes de que entre un negocio de verdad.
3. **C1**: probar la impresora y la pantalla de cocina reales en el local.
4. **Sección D**: decisiones; cada una puede añadir trabajo.
5. **Sección E**: detalles menores y limpieza.
6. **A3 a A7**: con todo lo anterior hecho, el primer negocio real (decisión 3).
