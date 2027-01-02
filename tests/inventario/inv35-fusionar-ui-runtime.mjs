// INV-35 (fase 4, entrega 3, paso 4b-2): «Fusionar» en la pantalla de Productos.
// Ejecuta las funciones REALES de fuente.js (con un servidor falso) y comprueba que el espejo es idéntico.
//
//   node tests/inventario/inv35-fusionar-ui-runtime.mjs
import { readFileSync } from "node:fs";

const fuente = readFileSync(new URL("../../fuente.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const espejo = readFileSync(new URL("../../source-recovery/fuente-recuperado.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let fallos = 0;
function check(nombre, ok, detalle = "") {
  if (!ok) fallos++;
  console.log(`${ok ? "[OK]  " : "[FAIL]"} ${nombre}${!ok && detalle ? " — " + detalle : ""}`);
}
const trozo = (t, ini, fin) => { const i = t.indexOf(ini); const j = t.indexOf(fin, i + 1); return i >= 0 && j > i ? t.slice(i, j + fin.length) : null; };
const msgF = trozo(fuente, "function mensajeErrorFusionINV35(", "\n}\n");
const msgE = trozo(espejo, "function mensajeErrorFusionINV35(", "\n}\n");
const srvF = trozo(fuente, "async function fusionarProductosServidorINV35(", "\n}\n");
const srvE = trozo(espejo, "async function fusionarProductosServidorINV35(", "\n}\n");
// Paquete de la entrega 4: producción aún no tiene la migración de INV-35 (entrega 3).
const banderaDecl = "var fusionNoDisponibleINV35 = false;";
check("0. las funciones existen y el espejo es idéntico", !!msgF && msgF === msgE && !!srvF && srvF === srvE);
check("0b. la marca «fusionar no disponible» existe en fuente y espejo", fuente.includes(banderaDecl) && espejo.includes(banderaDecl));
if (!msgF || !srvF) { console.log("\nINV35_FUSIONAR_UI=FAIL"); process.exit(1); }

const productos = [
  { id: "A", nombre: "Coca-Cola 33 cl", stock: 7, localId: "L1" },
  { id: "B", nombre: "Coca Cola 33cl", stock: 3, localId: "L1" },
  { id: "C", nombre: "Agua", stock: 1, localId: "L1" }
];
const crear = (window, sincronizar) => new Function("window", "sincronizarStockPm07", "todayISO",
  `const avisoSinConexionINV29 = (e, t) => t;\n${fuente.includes(banderaDecl) ? banderaDecl : "var fusionNoDisponibleINV35;"}\n${msgF}\n${srvF}\nreturn { msg: mensajeErrorFusionINV35, srv: fusionarProductosServidorINV35, noDisponible: () => fusionNoDisponibleINV35 };`)(window, sincronizar, () => "2026-12-23");
const { msg } = crear({}, async () => {});
const t = (m) => msg({ message: m }, productos).error;
check("1. en uso: dice dónde", /Antes de fusionar, cambia «Coca Cola 33cl» por el que se queda en: recetas y pedidos pendientes\./.test(msg({ message: "producto_en_uso:recetas,pedidos" }, productos, "B").error), msg({ message: "producto_en_uso:recetas,pedidos" }, productos, "B").error);
check("2. unidades distintas", /misma unidad/.test(t("unidades_distintas")));
check("2b. el que se queda no admite decimales: dice qué hacer (INV-33)", /no admite decimales/.test(t("destino_sin_decimales")) && /¿Se cuenta con decimales\?/.test(t("destino_sin_decimales")), t("destino_sin_decimales"));
check("3. sin permiso", /Propietario o el Encargado/.test(t("fusion_no_autorizada")));
check("4. local con espacios", /por espacios/.test(t("stock_espacial_no_soportado")));
check("5. ya eliminado", /ya está eliminado/.test(t("producto_eliminado:B")));
check("6. otro error: no ha cambiado nada", /No ha cambiado nada/.test(t("algo_raro")));

// Servidor falso
let llamada = null, sincronizado = 0, estado = productos.map((p) => ({ ...p }));
const setProductos = (f) => { estado = f(estado); };
const ventana = (respuesta) => ({ __nubeActiva: true, getSupabaseClient: async () => ({ rpc: async (nombre, args) => { llamada = { nombre, args }; return respuesta; } }) });
let { srv } = crear(ventana({ data: { ok: true, cantidad: 3, replayed: false }, error: null }), async () => { sincronizado++; });
let r = await srv({ empresaId: "E1", localId: "L1", operationId: "inv35-fusion:x1", origenId: "B", destinoId: "A", motivo: "Repetido", productos, setProductos, setMovimientos: () => {} });
check("7. llama al servidor con los datos", llamada?.nombre === "inv35_fusionar_productos" && llamada.args.p_origen_id === "B" && llamada.args.p_destino_id === "A"
  && llamada.args.p_empresa_id === "E1" && llamada.args.p_local_id === "L1" && llamada.args.p_operation_id === "inv35-fusion:x1" && llamada.args.p_motivo === "Repetido", JSON.stringify(llamada));
const b = estado.find((p) => p.id === "B");
check("8. al confirmar, el origen queda eliminado y apunta al destino en la pantalla", r.ok === true && b.activo === false && b.fusionadoEn === "A" && b.eliminadoEn === "2026-12-23" && b.stock === 0, JSON.stringify(b));
check("9. y se vuelve a leer el stock del servidor", sincronizado === 1);
estado = productos.map((p) => ({ ...p })); sincronizado = 0;
({ srv } = crear(ventana({ data: null, error: { message: "producto_en_uso:recetas" } }), async () => { sincronizado++; }));
r = await srv({ empresaId: "E1", localId: "L1", operationId: "inv35-fusion:x2", origenId: "B", destinoId: "A", motivo: "", productos, setProductos, setMovimientos: () => {} });
check("10. si el servidor dice que no, no cambia nada", r.ok === false && /recetas/.test(r.error) && estado.every((p) => p.activo !== false) && sincronizado === 0, JSON.stringify(r));
({ srv } = crear({}, async () => {}));
r = await srv({ empresaId: "E1", localId: "L1", operationId: "inv35-fusion:x3", origenId: "B", destinoId: "A", productos, setProductos, setMovimientos: () => {} });
check("11. sin conexión: no se intenta", r.ok === false && /Conéctate/.test(r.error));

// Sin la función en el servidor (producción hasta publicar la entrega 3): decirlo y no volver a ofrecerla.
const sinFuncion = { code: "PGRST202", message: "Could not find the function public.inv35_fusionar_productos(p_destino_id, p_empresa_id, p_local_id, p_motivo, p_operation_id, p_origen_id) in the schema cache" };
check("15. función no disponible: lo dice claro y sin «vuelve a intentarlo»", msg(sinFuncion, productos).codigo === "no_disponible"
  && /todavía no está disponible/.test(msg(sinFuncion, productos).error) && /No ha cambiado nada/.test(msg(sinFuncion, productos).error)
  && !/vuelve a intentarlo/.test(msg(sinFuncion, productos).error), JSON.stringify(msg(sinFuncion, productos)));
check("16. también con el código de Postgres (42883)", msg({ code: "42883", message: "function public.inv35_fusionar_productos does not exist" }, productos).codigo === "no_disponible");
estado = productos.map((p) => ({ ...p })); sincronizado = 0;
let creado = crear(ventana({ data: null, error: sinFuncion }), async () => { sincronizado++; });
check("17a. antes de intentarlo, «Fusionar» se ofrece", creado.noDisponible() === false);
r = await creado.srv({ empresaId: "E1", localId: "L1", operationId: "inv35-fusion:x4", origenId: "B", destinoId: "A", motivo: "", productos, setProductos, setMovimientos: () => {} });
check("17b. al intentarlo sin la función, no cambia nada y deja de ofrecerse", r.ok === false && r.codigo === "no_disponible" && creado.noDisponible() === true
  && estado.every((p) => p.activo !== false) && sincronizado === 0, JSON.stringify(r));
creado = crear(ventana({ data: null, error: { message: "producto_en_uso:recetas" } }), async () => {});
await creado.srv({ empresaId: "E1", localId: "L1", operationId: "inv35-fusion:x5", origenId: "B", destinoId: "A", motivo: "", productos, setProductos, setMovimientos: () => {} });
check("17c. otros rechazos no la ocultan", creado.noDisponible() === false);
check("18. «Fusionar con otro…» solo se ofrece mientras no se sepa que falta (fuente y espejo)",
  fuente.includes('typeof fusionarProductos === "function" && !fusionNoDisponibleINV35 && import_react4.default.createElement(Btn, { variant: "ghost", onClick: () => { const id22 = editFor; setEditFor(null); abrirFusionINV35(id22); } }, "Fusionar con otro\\u2026")')
  && espejo.includes('typeof fusionarProductos === "function" && !fusionNoDisponibleINV35 && import_react4.default.createElement(Btn, { variant: "ghost", onClick: () => { const id22 = editFor; setEditFor(null); abrirFusionINV35(id22); } }, "Fusionar con otro\\u2026")'));
const indexHtml = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
check("19. index.html pide la versión de fuente.js con este cambio (inv13p8 o posterior)", /fuente\.js\?v=(inv13p8-20261224|inv33p1-20261225|inv24p1-20261225|inv33s1-20261225|inv22f1-20261225|inv14l1-20261225|f5e5h1-20261225|f5e6h1-20261225|lst1-20261226|inv27-20261226|apar1-20261226|apar2-20261226|apar3-20261226|apar4-20261226|apar5-20261226|ap1a-20261226|ap1b-20261226|ap2a-20261226|ap2b-20261226|ap2c-20261226|ap2d-20261226|ap2d2-20261226|ap56-20261226|ap2e-20261226|ap2f-20261226|ap3a-20261226|ap3b-20261226|ap3c-20261226|ap3d-20261226|ap4a-20261227|ap4b-20261227|ap4c-20261227|ap4d-20261227|ap4e-20261227|ap5a-20261231|ap5b-20261231|ap5c-20261231|ap5d-20261231|ap5e-20270101|qaf-20270101|q18-20270101|q19-20270101|q22-20270101|q23-20270101|q24-20270101|q31-20270101|f6e1-20270101|f6e2-20270101|f6e3-20270101|f4fix-20270102)/.test(indexHtml), (indexHtml.match(/fuente\.js\?v=[^"]+/) || [""])[0]);

// Pantalla
check("12. Productos recibe fusionarProductos y la App se la pasa", /function Productos\(\{[^)]*fusionarProductos = null/.test(fuente) && fuente.includes("fusionarProductos: (datos) => fusionarProductosServidorINV35({"));
check("13. «Fusionar con otro…» en Editar producto", fuente.includes('"Fusionar con otro\\u2026"') && fuente.includes('title: "Fusionar productos repetidos"'));
check("14. el kardex junta el historial de los fusionados", fuente.includes("const idsKardexINV35 = [kardexId, ...productos.filter((x3) => x3.fusionadoEn === kardexId).map((x3) => x3.id)];")
  && fuente.includes("movimientos.filter((m22) => idsKardexINV35.includes(m22.productoId))"));

console.log(fallos ? `\nINV35_FUSIONAR_UI=FAIL (${fallos})` : "\nINV35_FUSIONAR_UI=PASS");
process.exit(fallos ? 1 : 0);
