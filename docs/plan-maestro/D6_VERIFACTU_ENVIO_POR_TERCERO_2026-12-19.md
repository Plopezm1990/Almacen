# D6 · VERI*FACTU: enviar los registros en nombre de los negocios (investigación, 19/12/2026)

> Pregunta: además de la opción A (cada negocio con su certificado), ¿puede el propietario de la plataforma, que es persona física, enviar los registros de todos los negocios con **un solo certificado**? Investigado en las páginas oficiales de la AEAT (FAQ actualizadas el 27/11 y el 10/12/2026). No es asesoramiento jurídico: antes del primer negocio real conviene confirmarlo con la AEAT o con un asesor fiscal.

## 1. Lo que dice la AEAT

**No hace falta el certificado del negocio.** La FAQ de sistemas VERI*FACTU dice que para remitir los registros se puede usar «cualquiera de las vías actuales de identificación admitidas por la AEAT», «incluyendo la representación, el apoderamiento y la colaboración social», «haciendo uso de un certificado cualificado por parte del tercero» que tenga esa condición.

Hay tres vías:

| Vía | Quién puede | Qué hace falta | Encaje para una persona física |
|---|---|---|---|
| **Apoderamiento** | Cualquier persona con certificado cualificado | Cada negocio da un poder al tercero, general o **específico para enviar los registros de VERI*FACTU**. El poder se inscribe en el registro de apoderamientos de la AEAT; la vía más fácil es darlo por internet, desde la sede, en «Alta de poder para trámites tributarios específicos». | **Sí.** No exige ser empresa ni firmar ningún acuerdo con la AEAT. |
| **Colaboración social** | La FAQ habla de «empresas desarrolladoras de software» (tipo 017, suministro de registros de facturación). La ficha general habla de «personas o entidades que realicen actividades económicas». | Firmar un acuerdo con la AEAT. Para software se pide escribiendo a la dirección que indica la FAQ de colaboración social. Además, cada negocio firma una autorización según el modelo oficial (Resolución de 18/12/2024, anexo I). La autorización la guarda el colaborador y no se entrega a la AEAT salvo que la pida. | **Sin confirmar.** Ninguna página dice que un autónomo pueda firmar el acuerdo, ni tampoco lo excluye. Hay que preguntarlo a la AEAT. |
| **Representación** | Representante legal del negocio | — | Solo si el propietario fuera representante del negocio, que no es el caso general. |

**Campo «Representante» del envío.** El XSD oficial dice que se rellena «solo en caso de que los registros de facturación remitidos hayan sido generados por un representante/asesor». En nuestro caso, los registros los genera el TPV del propio negocio y la plataforma solo los envía. El campo no se usa.

## 2. Qué supone para el programa

**No hay que cambiar nada.** El motor ya lo permite:

- Cada negocio activado guarda una **referencia** de certificado, no el certificado.
- La misma referencia puede servir para varios negocios: la base de datos no exige que sea única.
- Con el apoderamiento, todos los negocios se activarían con la misma referencia (por ejemplo `PLATAFORMA`), y el propietario guardaría una sola vez su certificado como secreto: `VERIFACTU_PROD_CERT_PEM_PLATAFORMA` y `VERIFACTU_PROD_KEY_PEM_PLATAFORMA`.
- La AEAT comprueba en cada envío que el titular del certificado tiene poder del negocio. Si no lo tiene, rechaza el envío; el registro queda pendiente y la pantalla lo muestra.

## 3. Recomendación

1. **Para el primer negocio, apoderamiento.** Es la vía más sencilla para una persona física: el negocio da el poder por internet, desde la sede de la AEAT, y la plataforma envía con el certificado del propietario. Evita pedir y custodiar el certificado de cada negocio, que es lo más delicado de la opción A.
2. **La opción A queda como alternativa,** para el negocio que prefiera enviar con su propio certificado. Los dos caminos conviven: cada negocio lleva su referencia.
3. **Colaboración social, solo si se confirma.** Antes de planteársela, preguntar a la AEAT si un desarrollador persona física puede firmar el acuerdo de tipo 017. Si en el futuro el propietario crea una sociedad, la FAQ sí la contempla para empresas de software.
4. **Antes del primer negocio real,** confirmar con la AEAT o con un asesor que el apoderamiento cubre el envío del caso concreto, y hacer una prueba con el primer negocio en cuanto tenga dado el poder.

## 4. Fuentes

- [FAQ Sistemas VERI*FACTU](https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu/preguntas-frecuentes/sistemas-verifactu.html): uso del certificado de un tercero.
- [FAQ Cuestiones generales: cumplimiento y delegación](https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu/preguntas-frecuentes/cuestiones-generales-cumplimiento-delegacion.html): apoderamiento y formas de darlo.
- [FAQ Colaboración social](https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu/preguntas-frecuentes/colaboracion-social.html): empresas de software, tipo 017 y modelos de autorización.
- [Procedimiento ZC01, colaboración social](https://sede.agenciatributaria.gob.es/Sede/procedimientos/ZC01.shtml).
- [Registro de apoderamientos](https://sede.agenciatributaria.gob.es/Sede/colaborar-agencia-tributaria/registro-apoderamientos.html).
- XSD oficial `SuministroInformacion.xsd` (guardado en `fiscal/verifactu/aeat/`): campo `Representante`.
