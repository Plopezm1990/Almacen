# Esquemas oficiales VERI*FACTU (AEAT) — fuentes

Copias exactas descargadas el 17/12/2026 desde la sede de la AEAT y el W3C. No se editan a mano.
La prueba `tests/fiscal/verifactu-esquemas-contract.mjs` comprueba que el sha256 de cada fichero
coincide con esta tabla. `.gitattributes` los guarda sin normalizar los finales de línea.

| Fichero | Origen | sha256 del fichero guardado |
|---|---|---|
| `SuministroLR.xsd` | https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroLR.xsd | cbdac8d427cc5ab5d77ca48974cab0f35d6bb819c4c66db361681e3710aeba36 |
| `SuministroInformacion.xsd` | https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SuministroInformacion.xsd | 34ef72b3f5ba2c6c5cd2d9a7c3b5b7b226b59d754e569c5c74a04d1c27762989 |
| `RespuestaSuministro.xsd` | https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/RespuestaSuministro.xsd | 82acf80f785643caac13087aae66808ed721a13f08ca5218cf8ae81b695549ef |
| `SistemaFacturacion.wsdl` | https://www2.agenciatributaria.gob.es/static_files/common/internet/dep/aplicaciones/es/aeat/tike/cont/ws/SistemaFacturacion.wsdl | 05919120708ff7650612fa6683c9336eaf919335d9a4db10e86759190af48602 |
| `xmldsig-core-schema.xsd` | https://www.w3.org/TR/xmldsig-core/xmldsig-core-schema.xsd | d102ad3df7664c307e0c2c776ba4a90513b1969974d8a940bae1a77f9f21e15d |

## Único cambio respecto al original

En `SuministroInformacion.xsd`, línea 3, el `schemaLocation` del import de xmldsig apunta a la copia local
para validar sin red:

- original: `schemaLocation="http://www.w3.org/TR/xmldsig-core/xmldsig-core-schema.xsd"`
- guardado: `schemaLocation="xmldsig-core-schema.xsd"`

El sha256 del original descargado era `ee4c1655175644de44c4c25055ffeb8e5f4bb4bc3834ce8254d4222ef18c8aa1`.

Otra fuente oficial usada (no se guarda en el repositorio): «Especificaciones técnicas para la generación
de la huella o hash de los registros», versión 0.1.2,
https://www.agenciatributaria.es/static_files/AEAT_Desarrolladores/EEDD/IVA/VERI-FACTU/Veri-Factu_especificaciones_huella_hash_registros.pdf
