# D6 · VERI*FACTU propio: fase 6, diseño del paso a producción (18/12/2026)

**Estado:** diseño para revisar. No se ha cambiado código, ni QA, ni producción. Cada paso que toque producción necesita una autorización expresa.

Antecedentes: [fase 5b](D6_VERIFACTU_PROPIO_FASE5B_2026-12-18.md).

## 1. Qué falta para facturar de verdad

Las fases 1 a 5b dejan el motor completo en el entorno de pruebas de la AEAT: cadena, envío, envío automático, subsanación, anulación, incidencias y exportación. Para usarlo con un negocio real faltan cinco cosas:

1. **El QR del ticket ligado al registro VERI*FACTU.** El QR que existe hoy (C07-D) es un simulador limitado a QA-A1. Usa la serie `TPV`, que no es la del registro enviado (`VF-PRUEBAS-…`), así que el cotejo de la AEAT no encontraría la factura. Además va al final del ticket y la AEAT lo exige al principio.
2. **La declaración responsable** del sistema, dentro de la propia aplicación.
3. **La identidad del productor** en el bloque `SistemaInformatico` de cada registro. Hoy lleva marcadores («PENDIENTE FABRICANTE», NIF `00000000T`) que bloquean producción.
4. **Quién firma los envíos en producción**: con qué certificado y con qué representación.
5. **El trabajador de producción** y su activación empresa por empresa, con doble confirmación.

## 2. Fuentes

- Orden HAC/1177/2024 (BOE-A-2024-22138, texto consolidado):
  - **Art. 15, declaración responsable.** Empieza por «DECLARACIÓN RESPONSABLE DEL SISTEMA INFORMÁTICO DE FACTURACIÓN» y contiene, en este orden, los apartados a) a l):
    - a) nombre del sistema; b) código identificador; c) versión completa; d) componentes y funciones;
    - e) si solo funciona como VERI*FACTU; f) si admite varios obligados; g) tipos de firma cuando no se usa como VERI*FACTU;
    - h) nombre o razón social del productor; i) su NIF; j) su dirección postal;
    - k) la declaración de cumplimiento (art. 29.2.j LGT, RD 1007/2023 y esta orden);
    - l) fecha y lugar de la firma.
    - El apartado 2 añade, como anexo recomendado, otros contactos, direcciones de internet y cómo se cumplen las especificaciones.
    - Debe estar «disponible de manera legible e individualizada dentro del propio sistema informático» y ser accesible de forma rápida y fácil. También hay que facilitarla al comprador del sistema, en papel o en un formato electrónico libre. Se hace una por versión.
  - **Art. 17, inicio y renuncia.** VERI*FACTU puede empezar en cualquier momento y se mantiene hasta el 31 de diciembre del año. La renuncia se comunica en el campo previsto de los envíos, antes de terminar el año.
  - **Art. 20, representación gráfica.** El ticket lleva un QR y la frase «Factura verificable en la sede electrónica de la AEAT» o «VERI*FACTU», con un tipo y tamaño de letra similares al resto de la factura.
  - **Art. 21, el QR.** Mide entre 30×30 y 40×40 mm, sigue la ISO/IEC 18004:2015 y usa el nivel M de corrección. Contiene la URL de cotejo con el NIF del emisor, la serie y el número, la fecha de expedición y el importe total.
- AEAT, «Detalle de las especificaciones técnicas del código QR…», versión 0.5.0 (10/12/2025):
  - URL de producción: `https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR`. URL de pruebas: `https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR`.
  - Exactamente cuatro parámetros: `nif`, `numserie` (hasta 60 caracteres ASCII 32-126), `fecha` (DD-MM-AAAA) e `importe` (punto decimal). Van codificados como URL en UTF-8. Los parámetros `formato` e `idioma` no pueden ir en el QR.
  - Margen en blanco de al menos 2 mm (6 mm recomendados) y buen contraste.
  - El QR va al principio de la factura, arriba y preferiblemente centrado, y una sola vez. Encima lleva «QR tributario:» y debajo la frase VERI*FACTU, con una letra igual o mayor que la del resto de la factura.
- AEAT, «Ejemplos de declaraciones responsables», versión 0.5.1. Trae un modelo completo. Para una persona productora, se cambia «razón social de la entidad productora» por «nombre y apellidos de la persona productora».
- AEAT, preguntas frecuentes (actualizadas a 27/11/2026):
  - Puede enviar el propio obligado o un tercero que lo represente. El tercero necesita un apoderamiento inscrito en el registro de apoderamientos (trámite «Sistemas Informáticos de Facturación y VERI*FACTU»), o ser colaborador social.
  - La colaboración social para empresas de software se pide en `comunicacion.sepri@correo.aeat.es` (acuerdo tipo 017).
  - El cliente autoriza con los modelos de la Resolución de 18/12/2024 de la AEAT. Para plataformas en la nube se usa el anexo I. La autorización la guarda el colaborador y no se entrega a la AEAT salvo requerimiento. No vale aceptar unas condiciones del servicio.
  - Delegar el cumplimiento no quita la responsabilidad al obligado.
- Plazos:
  - El Real Decreto-ley 43/2026 (BOE de 25/11/2026, pendiente de convalidación, según Cuatrecasas) aplaza la obligación de los usuarios al 6/10/2028, ligada a la factura electrónica B2B.
  - Para los productores no cambia nada: sus sistemas debían estar adaptados desde el 29/07/2025.
  - Conclusión: no hay prisa legal para los negocios, pero si L&A Suite se ofrece a terceros, el programa ya debe cumplir.

## 3. Decisiones que necesita tomar el propietario

1. **Quién es el productor:** el propietario como persona física o una empresa. Su nombre, NIF y dirección van en la declaración responsable y en cada registro enviado. Se guardan en la base de datos de producción como configuración, nunca en el código ni en los documentos.
2. **Cómo se firma en producción.** Recomendación: **B**, empezando con **A** si el primer negocio es del propio propietario:
   - **A. Certificado de cada negocio.** El negocio sube su propio certificado. Es lo más directo, pero hay que custodiar certificados ajenos y renovarlos.
   - **B. Colaborador social.** El productor firma el acuerdo con la AEAT y envía con su propio certificado. Cada cliente firma la autorización del anexo I, que se guarda. Hay un solo certificado que custodiar. Es lo que hacen los programas comerciales.
   - **C. Apoderamiento caso a caso** en el registro de apoderamientos. Sirve para pocos clientes, pero cada uno tiene que hacer el trámite.
3. **El primer negocio real:** cuál será y cuándo. No se activa nada sin su indicación.

## 4. Plan por pasos

Cada paso se prueba antes del siguiente. Los pasos 6a a 6c no tocan producción.

**Avance:** el paso 6a está hecho y probado en QA el 18/12 ([paso 6a](D6_VERIFACTU_PROPIO_FASE6A_2026-12-18.md)). El QR de producción queda bloqueado hasta el paso 6d.

El paso 6b está hecho y probado en QA el 18/12 con datos ficticios ([paso 6b](D6_VERIFACTU_PROPIO_FASE6B_2026-12-18.md)). La declaración de producción espera a la decisión 1.

Decisión 1 tomada el 18/12: el productor es persona física. El paso 6c está hecho, aplicado en QA y probado con la AEAT de pruebas el 18/12 ([paso 6c](D6_VERIFACTU_PROPIO_FASE6C_2026-12-18.md)). En producción la identidad saldrá de la declaración de producción, que se firmará con el paso 6d.

Decisión 2 tomada el 19/12: se empieza con la opción A (certificado de cada negocio) y queda preparado el paso a la B. Parte 1 del paso 6d hecha y probada en QA el 19/12: barreras de producción (interruptor apagado, negocios activados uno a uno con su NIF) y trabajador de producción sin desplegar ([paso 6d](D6_VERIFACTU_PROPIO_FASE6D_2026-12-19.md)). Se ha visto que producción no tiene todavía el motor VERI*FACTU. Llevarlo, con todo apagado, necesita autorización. Parte 2 (pantalla del administrador de producción, que solo él ve) hecha y probada en QA el 19/12. Parte 3 (QR de producción y envío automático de producción, obligatorio y sin configurar en QA) hecha y probada en QA el 19/12. Parte 4 (en una base solo de producción, solo encadenan los negocios activados) y parte 5 (exportación de los registros de producción) hechas y probadas en QA el 19/12. El plan para llevar el motor a producción está preparado y ensayado en una copia local de producción; aplicarlo necesita autorización. Investigado el envío por un tercero: con el apoderamiento, el propietario puede enviar por todos los negocios con su certificado, sin cambios en el programa ([envío por un tercero](D6_VERIFACTU_ENVIO_POR_TERCERO_2026-12-19.md)).

| Paso | Qué | Dónde | Necesita |
|---|---|---|---|
| **6a** | QR y leyenda del ticket a partir del registro VERI*FACTU: misma serie, número, fecha e importe que lo enviado; URL de pruebas o de producción según el entorno; al principio del ticket; 30-40 mm al imprimir; «QR tributario:» encima y «VERI*FACTU» debajo. Prueba real: escanear el QR y que el cotejo de la AEAT de pruebas encuentre la factura | Código, QA y AEAT de pruebas | Nada nuevo |
| **6b** | Declaración responsable: tabla versionada (una por versión del sistema), pantalla «Declaración responsable» en Fiscalidad y AEAT, descarga en PDF, texto según el art. 15 y el modelo de la AEAT, con los datos del productor leídos de la configuración. El envío a producción se bloquea si falta la declaración de la versión en uso | Código y QA (con datos ficticios) | Decisión 1 |
| **6c** | Identidad del sistema: productor real, versión y número de instalación leídos de la configuración, no del código. Se mantiene el bloqueo con los marcadores actuales | Código y QA | Decisión 1 |
| **6d** | Trabajador de producción `verifactu-worker` separado del de QA: endpoints de producción, secretos propios, activación por empresa con doble confirmación (el propietario escribe el NIF y confirma) y un interruptor general apagado por defecto | Código; migración y despliegue en producción | Decisión 2 y autorización del propietario |
| **6e** | Primer negocio: alta de su entidad y su serie, una venta real y comprobación del QR en la sede de la AEAT | Producción | Decisión 3 y autorización del propietario |

**Fuera de la fase 6:**
- La renuncia (art. 17.3): el sistema se declara «solo VERI*FACTU» (apartado 1.e), así que quien renuncie tendría que cambiar de programa. Se puede añadir más adelante.
- La factura rectificativa (cambio de importes), que sigue pendiente desde la fase 5.

## 5. Riesgos

- **Datos personales:** el NIF y el nombre del productor y de cada negocio nunca van al repositorio. En QA solo se usan los ya autorizados.
- **QR mal formado:** se prueba contra el cotejo real de la AEAT de pruebas antes de producción.
- **Producción encendida por error:** interruptor general apagado, doble confirmación por empresa y trabajador de producción separado del de QA.
- **Certificados:** nunca pasan por el chat. Los guarda el propietario como secretos del servidor, igual que en QA.
