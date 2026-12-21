# D-19 · Preguntar antes de subir lo hecho en «modo local»

Fecha: 20/12/2026 · Estado: **hecho en el programa, sin migración** · Pendiente: prueba visual de Codex y publicación con autorización.

## Qué pasaba

El botón «Trabajar solo en este equipo, sin sincronizar» abre el programa sin sesión. Lo que se cambiaba ahí:

- no entraba en la cola de subida;
- al entrar después con sesión, la lectura de la nube **pisaba** esos cambios sin avisar;
- si la empresa **no tenía** esa lista en la nube, el programa adoptaba la del equipo y la subía más tarde, la próxima vez que se guardara algo de esa lista. No se preguntaba nada (hallazgo H-19).

## Decisión del propietario

Preguntar antes de subir los datos del modo local.

## Qué cambia

| Dónde | Cambio |
|---|---|
| Guardar en modo local (`index-storage-bootstrap.js`) | Nada va a la nube ni a la cola. Cada lista cambiada se apunta aparte con una copia del valor y la fecha, en `almacen__modo_local_cambios` |
| Qué no cuenta como cambio | Las listas vacías del primer arranque, los valores iguales a los que ya había y las preferencias del equipo (modo empleado, usuario activo, historial de respaldos) |
| Al entrar con sesión | Si la empresa no tiene esa lista en la nube, **no** se adopta la del equipo mientras no se decida |
| Aviso en pantalla | «Cambios hechos sin sesión en este equipo» enseña qué listas y cuándo, con tres botones: **Subir a la empresa**, **Descartar** y **Decidir más tarde** |
| Subir | Pide confirmación y avisa de que cada lista de la empresa se sustituye por la del equipo. Solo funciona con sesión, conexión, empresa y local. El servidor decide los permisos: si rechaza una lista, sigue apuntada y se dice cuál |
| Descartar | Pide confirmación. Borra el apunte; la empresa se queda como está |
| Decidir más tarde | Oculta el aviso hasta la próxima vez que se abra el programa |
| Sin espacio en el equipo | Si no cabe la copia, la lista se apunta igual para avisar, pero no se puede subir, y se dice por qué |

Si el equipo cambia de cuenta, el apunte viaja con la copia local de su dueño, igual que el resto de datos del programa: otra persona no lo ve ni lo puede subir. Con una instalación nueva se borra, como todo lo demás.

## Límites conocidos

- Si al entrar con sesión la nube **no responde** (fallo de red, no «lista vacía»), el programa sigue usando la copia del equipo, como antes, para poder trabajar sin conexión.
- Subir es todo o nada por lista: no se mezclan elementos sueltos de la lista del equipo con los de la empresa.

## Pruebas

- `tests/rediseno/d19-modo-local-pregunta-contract.mjs` (nueva). Ejecuta el script real de guardado con una nube simulada: 7 bloques PASS (apuntar sin subir, no adoptar sin preguntar, subir solo si se pide, rechazo del servidor, descartar, sin espacio, pantalla).
- 23 pruebas que usan el arranque o el guardado: PASS. `netlify-publish-boundary` no se pudo ejecutar aquí: necesita las dependencias de la construcción y el repositorio no tiene `package-lock.json`. Netlify ejecuta esa misma construcción al publicar cada vista previa.
- **Navegador real** (Chromium, programa servido en local): con «Trabajar solo en este equipo» y un proveedor de prueba guardado, el cambio queda apuntado con su copia, no entra en la cola de subida y no hay errores en la página. El arranque en modo local no apuntó ningún cambio falso. La parte con sesión no se probó en el navegador: hace falta entrar con la cuenta de pruebas (lo hará Codex).
- Manifiesto de CI: 471 en total, 454 contratos activos. El validador da OK.
- Versión del script en `index.html`: `d19-modo-local-20261220`, para que el navegador no use la copia anterior.

## Cómo lo prueba Codex

1. En la vista previa, en una ventana privada, pulsar «Trabajar solo en este equipo, sin sincronizar» y cambiar algo (por ejemplo, un proveedor de prueba).
2. Recargar la página y entrar con la cuenta de pruebas en QA-A2.
3. Debe salir el aviso «Cambios hechos sin sesión en este equipo» con la lista cambiada.
4. Probar «Decidir más tarde» (desaparece hasta recargar) y «Descartar» → «Sí, descartar». **No** pulsar «Subir» con datos que no sean de prueba.
