  /* ==========================================================
     ALMACENAMIENTO: PRIMERO LOCAL, NUBE OPCIONAL
     ----------------------------------------------------------
     El programa guarda SIEMPRE en el propio dispositivo. Así
     funciona sin internet y en cualquier país, sin depender de
     que un servicio extranjero esté accesible.

     Si además hay nube configurada y se puede llegar a ella, se
     sincroniza en segundo plano para poder trabajar desde varios
     dispositivos. Si la nube falla, se bloquea o no hay conexión,
     el programa sigue funcionando igual: nada se pierde, y lo
     pendiente se sube solo en cuanto vuelva a haber acceso.
     ========================================================== */

  var NUBE_URL = "https://flqercbgpgmmfaakrwkc.supabase.co";
  var NUBE_CLAVE = "sb_publishable_dDpJoqnVG8Axmk2QqCCX1g_4h5keXWJ";
  var ESPERA_NUBE_MS = 6000; // si tarda más que esto, se trabaja en local
  // Expuestas en window para que fuente.jsx (que ahora lleva el SDK de
  // Supabase empaquetado dentro, sin depender de esm.sh) pueda leerlas y
  // conectar por sí mismo — ver conectarNube más abajo.
  window.NUBE_URL = NUBE_URL;
  window.NUBE_CLAVE = NUBE_CLAVE;
  window.ESPERA_NUBE_MS = ESPERA_NUBE_MS;
  if (window.__modoPruebasQA) {
    // Deploy Preview: usar exclusivamente el proyecto Supabase de QA.
    window.NUBE_URL = window.__qaNubeUrl || "";
    window.NUBE_CLAVE = window.__qaNubeClave || "";
  } else if (window.__modoPruebasLocal) {
    // Modo de pruebas sin backend remoto, conservado como salvaguarda.
    window.NUBE_URL = "";
    window.NUBE_CLAVE = "";
  }

  window.__nubeActiva = false;   // ¿se pudo contactar con la nube?
  window.__nubeCliente = null;

  function conTiempoLimite(promesa, ms) {
    return Promise.race([
      promesa,
      new Promise(function (_, rechazar) {
        setTimeout(function () { rechazar(new Error("La nube tarda demasiado en responder")); }, ms);
      })
    ]);
  }

  // INV-16 (fase 4, entrega 3, paso 5): el catálogo que no cabe en el equipo. localStorage tiene
  // un tope de unos 5 millones de caracteres por web; cada producto ocupa unos 460 y, al guardar,
  // el catálogo se copia hasta tres veces (copia normal, base de comparación y cola). Con unos
  // 4.000-5.000 productos el equipo se llenaba: guardar fallaba entero y la carga devolvía la copia
  // vieja del equipo. Ahora, si una de estas copias no cabe, se retira la vieja del equipo, se guarda
  // la nueva solo en la memoria de esta sesión y se avisa una vez («copia-equipo-sin-espacio»). La
  // nube sigue mandando. Solo para el catálogo; las demás claves se comportan como antes.
  // Contrato: tests/inventario/inv16e-catalogo-grande-equipo-runtime.mjs
  var CLAVES_MEMORIA_SIN_ESPACIO_INV16 = {
    "almacen:productos": true,
    "almacen__productos_base_pendiente_p3c": true,
    "almacen__productos_venta_pendiente_p3c": true
  };
  var memoriaSinEspacioINV16 = {};
  var avisadoSinEspacioINV16 = false;
  function esErrorCuotaINV16(e) {
    return !!e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014);
  }
  // Aviso rojo (prueba del paso 5 en QA-A2): el error de «no cabe» dice cuál de los tres casos es,
  // para que la pantalla no diga «comprueba tu conexión» cuando el problema es el espacio.
  //   confirmado: el servidor ya tiene el cambio; solo falta la copia del equipo.
  //   soloEnPagina: el cambio sigue en la memoria de esta página y se subirá al volver la conexión.
  //   ninguno: no cabe en el equipo ni llegó al servidor; se pierde si se cierra la página.
  // Contrato: tests/rediseno/aviso-guardado-sin-espacio-runtime.mjs
  function marcarErrorSinEspacioINV16(error, confirmado, soloEnPagina) {
    if (!error || typeof error !== "object") return error;
    try { error.sinEspacioEquipo = true; error.confirmadoServidor = !!confirmado; error.soloEnPagina = !!soloEnPagina; } catch (e) {}
    return error;
  }
  // Claves solo del equipo, libros del servidor y «modo local»: nada se sube después, así que el
  // cambio que no cabe nunca está «pendiente de subir»; se pierde al cerrar la página.
  function falloLocalParaLanzarINV16(error, soloEnPagina) {
    return esErrorCuotaINV16(error) ? marcarErrorSinEspacioINV16(error, false, soloEnPagina) : error;
  }
  function avisarSinEspacioINV16() {
    if (avisadoSinEspacioINV16) return;
    avisadoSinEspacioINV16 = true;
    try { console.warn("[INV-16] El catálogo no cabe en el almacenamiento de este equipo: se usa el de la nube y no queda copia para abrirlo sin conexión."); } catch (e) {}
    try {
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("copia-equipo-sin-espacio", { detail: { key: "productos" } }));
      }
    } catch (e) {}
  }
  function leerEquipoINV16(clave) {
    var v = localStorage.getItem(clave);
    if (v === null && CLAVES_MEMORIA_SIN_ESPACIO_INV16[clave] && Object.prototype.hasOwnProperty.call(memoriaSinEspacioINV16, clave)) {
      return memoriaSinEspacioINV16[clave];
    }
    return v;
  }
  // Devuelve false si solo cupo en la memoria de esta sesión.
  function escribirEquipoINV16(clave, valor) {
    if (!CLAVES_MEMORIA_SIN_ESPACIO_INV16[clave]) { localStorage.setItem(clave, valor); return true; }
    try {
      localStorage.setItem(clave, valor);
      delete memoriaSinEspacioINV16[clave];
      return true;
    } catch (e) {
      if (!esErrorCuotaINV16(e)) throw e;
    }
    // Sin la copia vieja puede que quepa; si no, la nueva queda en memoria y la vieja no se usa.
    try { localStorage.removeItem(clave); } catch (e) {}
    try {
      localStorage.setItem(clave, valor);
      delete memoriaSinEspacioINV16[clave];
      return true;
    } catch (e) {
      if (!esErrorCuotaINV16(e)) throw e;
    }
    memoriaSinEspacioINV16[clave] = valor;
    avisarSinEspacioINV16();
    return false;
  }
  function borrarEquipoINV16(clave) {
    delete memoriaSinEspacioINV16[clave];
    localStorage.removeItem(clave);
  }

  // --- Guardado en el propio dispositivo (no necesita red) ---
  var LOCAL = {
    get: function (key) {
      var v = leerEquipoINV16("almacen:" + key);
      if (v === null) throw new Error("no existe");
      return v;
    },
    // Devuelve false si el catálogo solo cupo en la memoria de esta sesión (INV-16 paso 5).
    set: function (key, value) { return escribirEquipoINV16("almacen:" + key, value); },
    delete: function (key) { borrarEquipoINV16("almacen:" + key); },
    list: function () {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("almacen:") === 0) keys.push(k.slice(8));
      }
      Object.keys(memoriaSinEspacioINV16).forEach(function (k) {
        if (k.indexOf("almacen:") === 0 && keys.indexOf(k.slice(8)) === -1) keys.push(k.slice(8));
      });
      return keys;
    }
  };

  // El historial de respaldos contiene snapshots completos y puede superar
  // con facilidad el límite de localStorage. Se mantiene local al dispositivo,
  // pero se guarda en IndexedDB para no competir con la caché operativa. La
  // migración es conservadora: primero escribe y verifica IndexedDB, y solo
  // después retira la copia antigua de localStorage.
  var HISTORIAL_RESPALDOS_IDB = "la_suite_respaldos_v1";
  function abrirIndexedDbRespaldos() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("indexedDB_no_disponible"));
        return;
      }
      var solicitud;
      try { solicitud = window.indexedDB.open(HISTORIAL_RESPALDOS_IDB, 1); }
      catch (e) { reject(e); return; }
      solicitud.onupgradeneeded = function () {
        var db = solicitud.result;
        if (!db.objectStoreNames.contains("estado")) db.createObjectStore("estado");
      };
      solicitud.onsuccess = function () { resolve(solicitud.result); };
      solicitud.onerror = function () { reject(solicitud.error || new Error("indexedDB_error")); };
      solicitud.onblocked = function () { reject(new Error("indexedDB_bloqueada")); };
    });
  }
  function leerHistorialRespaldosIndexedDb() {
    return abrirIndexedDbRespaldos().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction("estado", "readonly");
        var req = tx.objectStore("estado").get("historial");
        req.onsuccess = function () { resolve(req.result == null ? null : String(req.result)); };
        req.onerror = function () { reject(req.error || new Error("indexedDB_lectura_error")); };
        tx.oncomplete = function () { try { db.close(); } catch (e) {} };
        tx.onerror = function () { reject(tx.error || new Error("indexedDB_transaccion_error")); };
      });
    });
  }
  function guardarHistorialRespaldosIndexedDb(value) {
    return abrirIndexedDbRespaldos().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction("estado", "readwrite");
        tx.objectStore("estado").put(String(value), "historial");
        tx.oncomplete = function () { try { db.close(); } catch (e) {} resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error("indexedDB_escritura_error")); };
        tx.onabort = function () { reject(tx.error || new Error("indexedDB_abortada")); };
      });
    });
  }
  function borrarHistorialRespaldosIndexedDb() {
    return abrirIndexedDbRespaldos().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction("estado", "readwrite");
        tx.objectStore("estado").delete("historial");
        tx.oncomplete = function () { try { db.close(); } catch (e) {} resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error("indexedDB_borrado_error")); };
        tx.onabort = function () { reject(tx.error || new Error("indexedDB_abortada")); };
      });
    });
  }

  // La marca de solo-local de productos procede de una versión anterior que
  // no enviaba empresa/local a la RPC. Se invalida una sola vez al instalar la
  // corrección PM10; no se borra ningún producto ni se toca la nube.
  try {
    var VERSION_REINTENTO_PRODUCTOS = "pm10-recepcion-20261028";
    var versionAnteriorProductos = localStorage.getItem("almacen__productos_reintento_version");
    if (versionAnteriorProductos !== VERSION_REINTENTO_PRODUCTOS) {
      quitarDenegado("productos");
      localStorage.setItem("almacen__productos_reintento_version", VERSION_REINTENTO_PRODUCTOS);
    }
  } catch (e) {}

  // Una clave que todavía no existe es un estado normal de primer arranque.
  // Solo se normaliza ese sentinel exacto; SecurityError/cuota/etc. se propagan.
  function leerLocalOpcional(key) {
    try { return LOCAL.get(key); }
    catch (e) {
      if (e && e.message === "no existe") return null;
      throw e;
    }
  }

  // --- Cola de lo que falta subir a la nube ---
  function pendientes() {
    try { return JSON.parse(localStorage.getItem("almacen__pendientes") || "[]"); }
    catch (e) { return []; }
  }
  function pendientesContexto() {
    try {
      var lista = JSON.parse(localStorage.getItem("almacen__pendientes_contexto") || "[]");
      return Array.isArray(lista) ? lista : [];
    } catch (e) { return []; }
  }
  function contextoPendienteActual() {
    var contexto = typeof contextoKvActual === "function" ? contextoKvActual() : {};
    return { empresaId: contexto.empresaId || null, localId: contexto.localId || null };
  }
  function pendienteEsDelContexto(key) {
    var entradas = pendientesContexto().filter(function (entrada) { return entrada && entrada.key === key; });
    // Las colas antiguas no tenían contexto; se conservan reintentables para
    // no perder una escritura histórica, pero toda escritura nueva queda
    // etiquetada y no puede cruzar empresa/local.
    if (!entradas.length) return true;
    var actual = contextoPendienteActual();
    return entradas.some(function (guardado) { return guardado.empresaId === actual.empresaId && guardado.localId === actual.localId; });
  }
  function entradaPendienteActual(key) {
    var actual = contextoPendienteActual();
    return pendientesContexto().find(function (entrada) {
      return entrada && entrada.key === key && entrada.empresaId === actual.empresaId && entrada.localId === actual.localId;
    }) || null;
  }
  /* ----------------------------------------------------------
     INV-16 paso 5c (24/12/2026): tope de los movimientos en el equipo
     ------------------------------------------------------------
     Los movimientos ocupan mucho (unos 744 caracteres cada uno) y se
     copiaban enteros al equipo: los del local activo (la lectura del
     servidor ya trae como mucho 2.000) más los de cada local visitado en
     la sesión. Sin conexión, la cola guardaba además OTRA copia entera.
     Con unos 4.400 movimientos, equipo + cola llenaban el navegador.

     Ahora, solo en la copia del equipo (la lista de la pantalla no cambia):
     - los que no están confirmados en el servidor se guardan siempre,
       porque pueden estar pendientes de subir;
     - de los confirmados en el servidor (_pm07Servidor) quedan como mucho
       2.000: primero los del local activo, después los más recientes;
     - la cola guarda solo lo que falta por subir (los no confirmados):
       la subida de movimientos_registro no envía los del servidor.
     Nada de esto borra en el servidor: «movimientos» está en NUNCA_BORRAR.
     Contrato: tests/inventario/inv16f-movimientos-equipo-runtime.mjs
     ---------------------------------------------------------- */
  // La lectura de movimientos_stock trae como mucho 1.000 del local activo (TOPE_LECTURA_MOVIMIENTOS del motor);
  // con 2.000 caben los del local activo y otros tantos de los locales visitados en la sesión.
  var TOPE_MOVIMIENTOS_SERVIDOR_EQUIPO = 2000;
  function esMovimientoServidor5c(m) { return !!m && m._pm07Servidor === true; }
  // Si el valor no es una lista legible se guarda tal cual: el tope nunca puede perder datos.
  function copiaEquipoMovimientos5c(texto) {
    if (typeof texto !== "string") return texto;
    var lista;
    try { lista = JSON.parse(texto); } catch (e) { return texto; }
    if (!Array.isArray(lista)) return texto;
    var delServidor = [];
    lista.forEach(function (m, i) { if (esMovimientoServidor5c(m)) delServidor.push(i); });
    if (delServidor.length <= TOPE_MOVIMIENTOS_SERVIDOR_EQUIPO) return texto;
    var contexto = contextoKvActual();
    function delLocalActivo(m) {
      return !!contexto.localId && m.localId === contexto.localId && (!contexto.empresaId || !m.empresaId || m.empresaId === contexto.empresaId);
    }
    function momento(m) { var t = Date.parse(m.creadoEn || ""); return isNaN(t) ? 0 : t; }
    var orden = delServidor.slice().sort(function (a, b) {
      var activoA = delLocalActivo(lista[a]) ? 0 : 1, activoB = delLocalActivo(lista[b]) ? 0 : 1;
      if (activoA !== activoB) return activoA - activoB;
      var dif = momento(lista[b]) - momento(lista[a]);
      return dif !== 0 ? dif : a - b;
    });
    var quedan = {};
    orden.slice(0, TOPE_MOVIMIENTOS_SERVIDOR_EQUIPO).forEach(function (i) { quedan[i] = true; });
    return JSON.stringify(lista.filter(function (m, i) { return !esMovimientoServidor5c(m) || quedan[i] === true; }));
  }
  function pendienteMovimientos5c(texto) {
    if (typeof texto !== "string") return texto;
    var lista;
    try { lista = JSON.parse(texto); } catch (e) { return texto; }
    if (!Array.isArray(lista)) return texto;
    return JSON.stringify(lista.filter(function (m) { return !esMovimientoServidor5c(m); }));
  }

  function marcarPendiente(key, valor, cacheKey) {
    if (key === "movimientos") valor = pendienteMovimientos5c(valor);
    var lista = pendientes();
    if (lista.indexOf(key) === -1) {
      lista.push(key);
      localStorage.setItem("almacen__pendientes", JSON.stringify(lista));
    }
    var contexto = contextoPendienteActual();
    var entradas = pendientesContexto().filter(function (entrada) {
      return !(entrada && entrada.key === key && entrada.empresaId === contexto.empresaId && entrada.localId === contexto.localId);
    });
    entradas.push({ key: key, empresaId: contexto.empresaId, localId: contexto.localId, cacheKey: cacheKey || key, valor: valor });
    try { localStorage.setItem("almacen__pendientes_contexto", JSON.stringify(entradas)); } catch (e) {
      // INV-16 paso 5: si el valor no cabe, la entrada se guarda sin él y el reintento lee la copia
      // actual (del equipo o de la memoria de esta sesión). Antes se quedaba la entrada vieja, con
      // una versión anterior, y era esa la que se subía al volver la conexión.
      entradas[entradas.length - 1] = { key: key, empresaId: contexto.empresaId, localId: contexto.localId, cacheKey: cacheKey || key };
      try { localStorage.setItem("almacen__pendientes_contexto", JSON.stringify(entradas)); } catch (e2) {}
    }
    actualizarIndicador();
  }
  function quitarPendiente(key) {
    var contexto = contextoPendienteActual();
    var entradas = pendientesContexto().filter(function (entrada) {
      return !(entrada && entrada.key === key && entrada.empresaId === contexto.empresaId && entrada.localId === contexto.localId);
    });
    var conservaOtra = entradas.some(function (entrada) { return entrada && entrada.key === key; });
    var lista = pendientes().filter(function (k) { return k !== key || conservaOtra; });
    localStorage.setItem("almacen__pendientes", JSON.stringify(lista));
    try { localStorage.setItem("almacen__pendientes_contexto", JSON.stringify(entradas)); } catch (e) {}
    actualizarIndicador();
  }

  /* ----------------------------------------------------------
     D-19 · CAMBIOS HECHOS EN «MODO LOCAL» (20/12/2026)
     ------------------------------------------------------------
     «Trabajar solo en este equipo, sin sincronizar» no tiene
     sesión ni empresa. Lo que se cambia ahí no se sube solo a
     ninguna empresa y tampoco se pierde en silencio: se apunta
     aparte (con una copia del valor) y, al entrar con sesión, la
     pantalla pregunta si se sube a la empresa, se descarta o se
     decide más tarde. Mientras no se decida, si la empresa no
     tiene esa lista en la nube no se adopta la del equipo (esa
     era la vía por la que acababa subiéndose sin preguntar).
     ---------------------------------------------------------- */
  var CLAVE_CAMBIOS_MODO_LOCAL = "almacen__modo_local_cambios";
  function cambiosModoLocal() {
    try {
      var lista = JSON.parse(localStorage.getItem(CLAVE_CAMBIOS_MODO_LOCAL) || "[]");
      return Array.isArray(lista) ? lista.filter(function (e) { return e && typeof e.key === "string" && e.key; }) : [];
    } catch (e) { return []; }
  }
  function avisarCambiosModoLocal() {
    try {
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("cambios-modo-local", { detail: { total: cambiosModoLocal().length } }));
      }
    } catch (e) {}
  }
  function guardarCambiosModoLocal(lista) {
    if (!lista.length) localStorage.removeItem(CLAVE_CAMBIOS_MODO_LOCAL);
    else localStorage.setItem(CLAVE_CAMBIOS_MODO_LOCAL, JSON.stringify(lista));
    avisarCambiosModoLocal();
  }
  function hayCambioModoLocal(key) {
    return cambiosModoLocal().some(function (e) { return e.key === key; });
  }
  function valorVacioModoLocal(valor) {
    var t = String(valor == null ? "" : valor).trim();
    return t === "" || t === "[]" || t === "{}" || t === "null" || t === "\"\"";
  }
  function anotarCambioModoLocal(key, valor, anterior) {
    if (valor === anterior) return;
    // Un primer arranque en modo local escribe listas vacías por defecto: eso no es un cambio de nadie.
    if ((anterior === null || anterior === undefined) && valorVacioModoLocal(valor)) return;
    // INV-16 paso 5c: de los movimientos solo se guarda aparte lo que falta por subir (los no confirmados
    // en el servidor); los confirmados ya están allí y la subida no los envía. Si no queda nada, no hay
    // nada que preguntar al entrar con sesión.
    if (key === "movimientos") {
      valor = pendienteMovimientos5c(valor);
      if (valorVacioModoLocal(valor)) { quitarCambioModoLocal(key); return; }
    }
    var fecha = new Date(Date.now()).toISOString();
    var resto = cambiosModoLocal().filter(function (e) { return e.key !== key; });
    try {
      guardarCambiosModoLocal(resto.concat([{ key: key, fecha: fecha, valor: valor }]));
    } catch (e) {
      // Sin espacio para la copia: se apunta igual, para que la pantalla avise, pero no se podrá subir.
      try { guardarCambiosModoLocal(resto.concat([{ key: key, fecha: fecha, valor: null, sinCopia: true }])); } catch (e2) {}
    }
  }
  function quitarCambioModoLocal(key) {
    guardarCambiosModoLocal(cambiosModoLocal().filter(function (e) { return e.key !== key; }));
  }
  window.__cambiosModoLocal = function () {
    return cambiosModoLocal().map(function (e) {
      return { key: e.key, fecha: e.fecha || null, sinCopia: e.sinCopia === true || e.valor === null || e.valor === undefined };
    });
  };
  window.__descartarCambiosModoLocal = function () {
    guardarCambiosModoLocal([]);
    return { ok: true };
  };
  window.__subirCambiosModoLocal = async function () {
    if (window.__modoPruebasLocal === true) return { ok: false, error: "modo_local_activo", subidas: [], fallidas: [] };
    if (window.__instalacionSyncPermitida !== true || !window.__nubeActiva || !window.__nubeCliente) {
      return { ok: false, error: "sin_conexion", subidas: [], fallidas: [] };
    }
    var contexto = contextoKvActual();
    if (!contexto.empresaId || !contexto.localId) return { ok: false, error: "sin_empresa", subidas: [], fallidas: [] };
    var subidas = [];
    var fallidas = [];
    var lista = cambiosModoLocal();
    for (var i = 0; i < lista.length; i++) {
      var entrada = lista[i];
      if (entrada.valor === null || entrada.valor === undefined) { fallidas.push({ key: entrada.key, error: "sin_copia" }); continue; }
      try {
        var r = await window.storage.set(entrada.key, entrada.valor, false);
        if (r && (r.confirmadoServidor === true || r.pendienteSincronizacion === true)) {
          subidas.push(entrada.key);
          quitarCambioModoLocal(entrada.key);
        } else {
          fallidas.push({ key: entrada.key, error: "rechazado" });
        }
      } catch (e) {
        fallidas.push({ key: entrada.key, error: e && e.message ? e.message : String(e) });
      }
    }
    return { ok: fallidas.length === 0, subidas: subidas, fallidas: fallidas };
  };

  /* ----------------------------------------------------------
     CLAVES QUE EL SERVIDOR RECHAZA POR PERMISOS
     ------------------------------------------------------------
     Un fallo de red o de tiempo se arregla reintentando, así que
     la clave queda en la cola de pendientes. Un rechazo por
     permisos (RLS, código 42501) no se arregla reintentando: el
     servidor seguirá diciendo que no hasta que cambien sus reglas.
     Si esa clave se dejara en la cola, el aviso "Subiendo N…" no
     desaparecería nunca y cada carga repetiría la misma subida
     rechazada.

     Por eso, ante un rechazo por permisos la clave se anota aparte
     (almacen__denegados): sigue guardándose y leyéndose en este
     equipo, deja de reintentarse durante unas horas y el aviso lo
     dice con claridad en lugar de aparentar que está subiendo.
     Pasado el plazo se vuelve a intentar una vez, por si las
     reglas del servidor han cambiado. En cuanto una subida
     funciona, la marca se retira. Mientras la marca exista, la
     clave se lee de este equipo y no de la nube, igual que las
     pendientes: así una copia antigua de la nube no pisa lo que
     aquí no se ha podido subir.

     No depende de qué claves sean: si el servidor las acepta
     (como hace producción hoy), nada de esto se activa.
     ---------------------------------------------------------- */
  var VIGENCIA_DENEGADO_MS = 6 * 60 * 60 * 1000;
  function denegados() {
    try {
      var o = JSON.parse(localStorage.getItem("almacen__denegados") || "{}");
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
  }
  function tieneMarcaDenegado(key) {
    return Object.prototype.hasOwnProperty.call(denegados(), key);
  }
  function denegadoVigente(key) {
    var t = denegados()[key];
    return typeof t === "number" && (Date.now() - t) < VIGENCIA_DENEGADO_MS;
  }
  function clavesDenegadasVigentes() {
    return Object.keys(denegados()).filter(function (k) { return denegadoVigente(k); });
  }
  function quitarDenegado(key) {
    var o = denegados();
    if (!Object.prototype.hasOwnProperty.call(o, key)) return;
    delete o[key];
    try { localStorage.setItem("almacen__denegados", JSON.stringify(o)); } catch (e) {}
    actualizarIndicador();
  }
  function esRechazoPorPermisos(e) {
    if (!e) return false;
    if (e.code === "42501") return true;
    return /row-level security|permission denied/i.test(String(e.message || ""));
  }
  function marcarDenegado(key, error) {
    var yaVigente = denegadoVigente(key);
    var o = denegados();
    o[key] = Date.now();
    try { localStorage.setItem("almacen__denegados", JSON.stringify(o)); } catch (e) {}
    quitarPendiente(key);
    if (!yaVigente) {
      try {
        console.warn("[almacén] El servidor no permite guardar «" + key + "» en la nube; se conserva solo en este equipo.", error && error.message);
      } catch (e) {}
      try {
        if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
          window.dispatchEvent(new CustomEvent("clave-solo-local", { detail: { key: key, mensaje: error && error.message } }));
          window.dispatchEvent(new CustomEvent("fallo-guardado", { detail: {
            key: key,
            soloLocal: true,
            mensaje: "Guardado en este equipo; el servidor no permite confirmar este cambio. Puedes reintentarlo ahora."
          } }));
        }
      } catch (e) {}
    }
  }
  window.__clavesSoloLocal = clavesDenegadasVigentes;

  /* ----------------------------------------------------------
     REGISTRO DE BORRADOS DE ESTE DISPOSITIVO
     ------------------------------------------------------------
     Antes, para saber qué borrar en la nube se comparaba la lista
     de este equipo contra la de la nube: lo que no estuviera aquí,
     se borraba allí. Eso da por hecho que este equipo tiene el
     histórico completo, y no siempre es verdad — si el móvil ha
     apuntado ventas mientras el ordenador estaba abierto, el
     ordenador no las tiene, y al guardar las borraba de la nube.

     Ahora se anota explícitamente lo que ESTE equipo ha quitado.
     Solo se borra eso. Lo que este equipo nunca llegó a ver, no
     se toca: si el otro dispositivo lo añadió, ahí sigue.
     ---------------------------------------------------------- */
  // La auditoría solo crece: nunca se borra nada desde el programa. Además,
  // en el equipo se conservan únicamente los 500 apuntes más recientes, así
  // que "lo que ya no está en local" NO significa "borrado" — significa
  // "más antiguo de 500". Si se tratara como borrado, cada apunte nuevo
  // iría eliminando el histórico de la nube. Por eso se excluye.
  var NUNCA_BORRAR = { auditoria: true, movimientos: true };

  function borradosDe(key) {
    if (NUNCA_BORRAR[key]) return [];
    try { return JSON.parse(localStorage.getItem("almacen__borrados:" + key) || "[]"); }
    catch (e) { return []; }
  }
  function guardarBorrados(key, ids) {
    try { localStorage.setItem("almacen__borrados:" + key, JSON.stringify(ids)); }
    catch (e) { /* si no cabe, se reintenta en el próximo guardado */ }
  }
  // Compara lo que había guardado en este equipo con lo que se va a guardar
  // ahora, y apunta los identificadores que han desaparecido.
  function anotarBorradosLocales(key, textoAnterior, textoNuevo) {
    if (NUNCA_BORRAR[key]) return;
    var antes, ahora;
    try { antes = JSON.parse(textoAnterior || "[]"); } catch (e) { return; }
    try { ahora = JSON.parse(textoNuevo || "[]"); } catch (e) { return; }
    if (!Array.isArray(antes) || !Array.isArray(ahora)) return;
    var vivos = {};
    ahora.forEach(function (x) { if (x && x.id) vivos[x.id] = true; });
    var lista = borradosDe(key);
    var cambia = false;
    antes.forEach(function (x) {
      if (x && x.id && !vivos[x.id] && lista.indexOf(x.id) === -1) { lista.push(x.id); cambia = true; }
    });
    if (cambia) guardarBorrados(key, lista);
  }

  // --- Aviso discreto del estado (sin molestar) ---
  function actualizarIndicador() {
    var el = document.getElementById("estado-guardado");
    if (!el) {
      el = document.createElement("div");
      el.id = "estado-guardado";
      el.style.cssText = "position:fixed;bottom:8px;right:8px;padding:5px 11px;border-radius:14px;font-family:sans-serif;font-size:12px;z-index:9998;pointer-events:none;opacity:0.9;";
      document.body.appendChild(el);
    }
    var sinSubir = pendientes().filter(pendienteEsDelContexto).length;
    var soloLocal = clavesDenegadasVigentes().length;
    if (window.__nubeActiva && sinSubir === 0 && soloLocal === 0) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    var equipoReclamado = false;
    try {
      equipoReclamado = window.__modoPruebasLocal === true && typeof window.__modoLocalEquipoReclamado === "function" && window.__modoLocalEquipoReclamado() === true;
    } catch (e) {}
    if (!window.__nubeActiva && equipoReclamado) {
      // D-19 (21/12/2026): en un equipo donde ya entró una cuenta, el modo local no guarda los datos de la empresa.
      el.style.background = "#7A5A12"; // QAF: el ámbar #B08228 daba 2,99:1 con la transparencia; este da 5:1
      el.style.color = "#fff";
      el.textContent = "Sin sesión · los datos de la empresa no se guardan";
    } else if (!window.__nubeActiva) {
      el.style.background = "#4B5A54";
      el.style.color = "#fff";
      el.textContent = sinSubir > 0
        ? "Guardado en este equipo · " + sinSubir + " sin subir"
        : "Guardado en este equipo";
    } else if (sinSubir > 0) {
      el.style.background = "#7A5A12"; // QAF: el ámbar #B08228 daba 2,99:1 con la transparencia; este da 5:1
      el.style.color = "#fff";
      el.textContent = "Subiendo " + sinSubir + "…" +
        (soloLocal > 0 ? " · " + soloLocal + " solo en este equipo" : "");
    } else {
      el.style.background = "#4B5A54";
      el.style.color = "#fff";
      el.textContent = soloLocal === 1
        ? "1 colección solo en este equipo (el servidor no permite guardarla)"
        : soloLocal + " colecciones solo en este equipo (el servidor no permite guardarlas)";
    }
  }
  window.actualizarIndicador = actualizarIndicador;

  // conectarNube y getSupabaseClient ahora viven en fuente.jsx (que lleva
  // el SDK de Supabase empaquetado dentro) — antes vivían aquí, importando
  // el SDK dinámicamente desde esm.sh en cada conexión. Esta es la
  // corrección de un fallo real encontrado el 26 de agosto de 2026:
  // "window.getSupabaseClient" se llamaba desde fuente.jsx pero nunca se
  // había definido en ningún sitio — el camino atómico de venta (con
  // bloqueo de fila real en la base de datos) nunca se había ejecutado en
  // producción, aunque el programa seguía funcionando por el camino local.

  // --- Subir a la nube lo que quedó pendiente ---
  async function pasarColaPendientes() {
    // Tras un reset, ninguna cola local puede llegar al servidor hasta que la
    // sesión haya validado la generación autoritativa de la instalación.
    // El valor solo lo habilita __prepararSesionPostReset() después de limpiar
    // una copia anterior o confirmar que pertenece a la generación vigente.
    if (window.__instalacionSyncPermitida !== true) return;
    if (!window.__nubeActiva || !window.__nubeCliente) return;
    var lista = pendientes();
    for (var i = 0; i < lista.length; i++) {
      var key = lista[i];
      if (esClaveSoloDispositivo(key)) {
        quitarPendiente(key);
        quitarDenegado(key);
        continue;
      }
      if (!pendienteEsDelContexto(key)) continue;
      var entrada = entradaPendienteActual(key);
      // El servidor rechazó esta clave por permisos hace poco: reintentar solo
      // repetiría la misma subida rechazada. Se retira de la cola.
      if (denegadoVigente(key)) { quitarPendiente(key); continue; }
      try {
        var cacheKey = entrada && entrada.cacheKey ? entrada.cacheKey : await claveCacheLocal(key);
        var valor = entrada && entrada.valor !== void 0 ? entrada.valor : LOCAL.get(cacheKey);
        var tablaEmpresa = TABLAS_EMPRESA[key];
        var tablaEmpresaLocal = TABLAS_EMPRESA_LOCAL[key];
        var tablaEspecial = TABLAS_POR_FILA[key];
        if (LEDGERS_RPC[key]) {
          quitarPendiente(key);
          continue;
        } else if (tablaEmpresa) {
          await encolarPorClave(key, function () { return sincronizarColeccionEmpresa(tablaEmpresa, JSON.parse(valor)); });
        } else if (tablaEmpresaLocal) {
          await encolarPorClave(key, function () { return sincronizarColeccionEmpresaLocal(tablaEmpresaLocal, JSON.parse(valor), key); });
        } else if (tablaEspecial) {
          await encolarPorClave(key, function () { return sincronizarColeccionPorFila(tablaEspecial, JSON.parse(valor), key); });
        } else {
          // Sin referencia de "lo que había antes" no se puede saber qué quitó
          // este equipo, así que no se borra nada: solo se añade y se corrige.
          await encolarKv(key, function () {
            return conTiempoLimite(encolarPorClave(key, function () { return guardarBloque(key, null, valor); }), ESPERA_NUBE_MS);
          });
        }
        quitarPendiente(key);
        quitarDenegado(key);
        // Aviso rojo: el reintento subió el cambio; la pantalla quita el aviso de esta clave.
        try {
          if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
            window.dispatchEvent(new CustomEvent("guardado-confirmado", { detail: { key: key, reintento: true } }));
          }
        } catch (eAviso) {}
      } catch (e) {
        // Rechazo por permisos: no se arregla reintentando (ver arriba).
        // Cualquier otro fallo (red, tiempo) se reintenta la próxima vez.
        if (esRechazoPorPermisos(e)) marcarDenegado(key, e);
      }
    }
    actualizarIndicador();
  }

  // Una sola pasada a la vez: varias partes de la página piden subir la cola
  // (arranque, inicio de sesión, contexto publicado). Dos pasadas a la vez
  // leerían la misma cola y subirían dos veces el mismo pendiente. Si se pide
  // otra durante una pasada, se hace una más al terminar.
  var colaEnCurso = null;
  var colaRepetir = false;
  window.subirPendientes = async function () {
    if (colaEnCurso) { colaRepetir = true; return colaEnCurso; }
    colaEnCurso = (async function () {
      try {
        do { colaRepetir = false; await pasarColaPendientes(); } while (colaRepetir);
      } finally {
        colaEnCurso = null;
      }
    })();
    return colaEnCurso;
  };

  // --- Reintentar la cola cuando se conoce el local ---
  // Tras iniciar sesión (o caducar por inactividad, que olvida el local),
  // subirPendientes() se llama antes de que fuente.js publique la empresa y
  // el local. Cada pendiente va etiquetado con su contexto, así que entonces
  // se salta y no volvía a intentarse hasta recargar la página (13/12, la
  // lista de productos de producción). Al publicarse un contexto completo con
  // pendientes suyos, se vuelve a pasar la cola una vez. subirPendientes()
  // conserva todas sus barreras (instalación validada, nube activa, permisos).
  var reintentoContextoProgramado = false;
  function reintentarPendientesDelContexto() {
    if (reintentoContextoProgramado) return;
    var contexto = contextoPendienteActual();
    if (!contexto.empresaId || !contexto.localId) return;
    var hay = pendientes().some(function (key) {
      return !esClaveSoloDispositivo(key) && pendienteEsDelContexto(key);
    });
    if (!hay) return;
    reintentoContextoProgramado = true;
    setTimeout(function () {
      reintentoContextoProgramado = false;
      if (typeof window.subirPendientes !== "function") return;
      Promise.resolve()
        .then(function () { return window.subirPendientes(); })
        .catch(function (e) {
          try { console.warn("[almacén] No se pudo reintentar lo pendiente al cargar el local.", e && e.message); } catch (e2) {}
        });
    }, 0);
  }
  ["__empresaActivaIdParaContexto", "__localActivoIdParaContexto"].forEach(function (nombre) {
    var valor = window[nombre];
    try {
      Object.defineProperty(window, nombre, {
        configurable: true,
        enumerable: true,
        get: function () { return valor; },
        set: function (nuevo) {
          var cambia = nuevo !== valor;
          valor = nuevo;
          if (cambia) reintentarPendientesDelContexto();
        }
      });
    } catch (e) {}
  });
  window.__reintentarPendientesDelContexto = reintentarPendientesDelContexto;

  // Permite recuperar un navegador que quedó marcado como solo local sin
  // esperar seis horas: vuelve a encolar el valor local y usa el mismo camino
  // de sincronización que un guardado normal.
  window.reintentarSincronizacion = async function (key) {
    var claves = key ? [key] : clavesDenegadasVigentes();
    for (var i = 0; i < claves.length; i++) {
      var clave = claves[i];
      quitarDenegado(clave);
      try {
        var cacheKey = await claveCacheLocal(clave);
        var valor = LOCAL.get(cacheKey);
        marcarPendiente(clave, valor, cacheKey);
      } catch (e) {
        console.warn("[almacén] No se pudo preparar el reintento de «" + clave + "».", e && e.message);
      }
    }
    await window.subirPendientes();
    actualizarIndicador();
  };

  /* ----------------------------------------------------------
     MOVIMIENTOS, FICHAJES Y AUDITORÍA: una fila por registro
     ------------------------------------------------------------
     Estas tres colecciones crecen sin parar (cada venta, cada
     fichaje, cada acción registrada) — guardarlas como un bloque
     único significaba reescribir el historial entero en cada
     guardado. Aquí cada registro es su propia fila: se añade o
     se corrige solo lo que cambió, nunca todo.

     El resto de colecciones (productos, proveedores, clientes...)
     siguen exactamente igual que antes — son pequeñas y cambian
     poco, así que no ganan nada con este cambio y no se tocan.
     ---------------------------------------------------------- */
  var TABLAS_POR_FILA = {
    movimientos: "movimientos_registro",
    fichajes: "fichajes_registro",
    auditoria: "auditoria_registro",
  };
  // PM-05: proveedores y clientes dejan de compartir un bloque global.
  // Cada registro conserva empresa_id en una tabla con RLS real.
  var TABLAS_EMPRESA = {
    proveedores: "proveedores_empresa",
    clientes: "clientes_empresa",
  };
  // PM-06: documentos financieros con empresa/local explícitos y RLS.
  var TABLAS_EMPRESA_LOCAL = {
    albaranes: "albaranes_empresa",
    facturasDirectas: "facturas_directas_empresa",
    gastosGenerales: "gastos_empresa",
  };
  // PM-06/PM-08: estos historiales críticos son ledgers del servidor. React
  // mantiene una caché local para pintar sin saltos, pero cada alta, reverso o
  // anulación se escribe exclusivamente mediante una RPC transaccional. Nunca
  // deben duplicarse como bloques editables en almacen_kv.
  var LEDGERS_RPC = {
    pagosFacturas: true,
    arqueos: true,
    movimientosCaja: true,
    devoluciones: true,
  };
  var CLAVES_CACHE_POR_USUARIO = {
    proveedores: true, clientes: true, auditoria: true,
    albaranes: true, facturasDirectas: true, gastosGenerales: true, pagosFacturas: true,
    arqueos: true, movimientosCaja: true, devoluciones: true
  };
  // Preferencias de interfaz del dispositivo. No contienen datos de negocio
  // ni deben viajar a Supabase: sincronizarlas provoca avisos al cambiar de
  // usuario en una sesión abierta, aunque el cambio local se haya guardado.
  // El historial de respaldos también: sus instantáneas son del equipo (se guardan en IndexedDB) y,
  // si IndexedDB falla, el respaldo en localStorage no puede acabar en la empresa de quien tenga la
  // sesión (hallazgo H-19 de la auditoría del TPV, 26/11/2026).
  var CLAVES_SOLO_DISPOSITIVO = {
    modoEmpleado: true,
    usuarioActivoId: true,
    historialRespaldos: true
  };
  function esClaveSoloDispositivo(key) {
    return !!CLAVES_SOLO_DISPOSITIVO[key];
  }

  async function claveCacheLocal(key) {
    if (!CLAVES_CACHE_POR_USUARIO[key] || !window.__nubeCliente) return key;
    try {
      var ses = await window.__nubeCliente.auth.getSession();
      var uid = ses && ses.data && ses.data.session && ses.data.session.user && ses.data.session.user.id;
      if (uid) return key + "::usuario:" + uid;
    } catch (e) {}
    return key + "::sin-sesion";
  }

  async function leerColeccionEmpresa(tabla) {
    // clientes_empresa y proveedores_empresa son tablas legacy con solo
    // id/empresa_id/datos. No se puede ordenar por updated_at porque esa
    // columna no existe en QA y PostgREST devuelve un error; en ese caso el
    // bootstrap caía a la caché local vacía y ocultaba registros válidos.
    var consulta = window.__nubeCliente.from(tabla).select("id,empresa_id,datos");
    if (tabla !== "clientes_empresa" && tabla !== "proveedores_empresa") {
      consulta = consulta.order("updated_at", { ascending: true });
    }
    var r = await consulta;
    if (r.error) throw r.error;
    return (r.data || []).map(function (fila) {
      var d = fila.datos || {};
      if (!d.empresaId) d = Object.assign({}, d, { empresaId: fila.empresa_id });
      return d;
    });
  }

  async function sincronizarColeccionEmpresa(tabla, listaLocal) {
    if (!Array.isArray(listaLocal)) throw new Error("La colección empresarial debe ser una lista");
    var invalidos = listaLocal.filter(function (x) { return !x || !x.id || !x.empresaId; });
    if (invalidos.length) throw new Error("Hay registros sin id/empresaId; se bloquea la sincronización para evitar mezcla entre empresas");
    var rLee = await window.__nubeCliente.from(tabla).select("id,empresa_id,datos");
    if (rLee.error) throw rLee.error;
    var remotos = rLee.data || [];
    var porId = {}; remotos.forEach(function (r) { porId[r.id] = r; });
    var filas = listaLocal.map(function (x) {
      var fila = { id: x.id, empresa_id: x.empresaId, datos: x };
      if (tabla !== "clientes_empresa" && tabla !== "proveedores_empresa") fila.updated_at = new Date().toISOString();
      return fila;
    });
    if (filas.length) {
      var rUp = await window.__nubeCliente.from(tabla).upsert(filas);
      if (rUp.error) throw rUp.error;
    }
    var vivos = {}; listaLocal.forEach(function (x) { vivos[x.id]=true; });
    var borrar = remotos.filter(function (r) { return !vivos[r.id]; }).map(function (r) { return r.id; });
    var protegidos = [];
    if (borrar.length) {
      var rDel = await window.__nubeCliente.from(tabla).delete().in("id", borrar);
      if (rDel.error && rDel.error.code === "23503") {
        // INV-30 (paso 4c): la base no deja borrar un proveedor con albaranes o facturas. Se borran los
        // demás uno a uno y el protegido se queda: así la subida no falla entera ni se reintenta sin fin.
        for (var i = 0; i < borrar.length; i++) {
          var rUno = await window.__nubeCliente.from(tabla).delete().in("id", [borrar[i]]);
          if (rUno.error && rUno.error.code === "23503") protegidos.push(borrar[i]);
          else if (rUno.error) throw rUno.error;
        }
        console.warn("[INV-30] No se borran en el servidor porque tienen albaranes o facturas: " + protegidos.join(", "));
      } else if (rDel.error) throw rDel.error;
    }
    return { protegidos: protegidos };
  }


  async function leerColeccionEmpresaLocal(tabla) {
    var r = await window.__nubeCliente.from(tabla).select("id,empresa_id,local_id,datos").order("updated_at", { ascending: true });
    if (r.error) throw r.error;
    return (r.data || []).map(function (fila) {
      var d = fila.datos || {};
      return Object.assign({}, d, {
        id: d.id || fila.id,
        empresaId: d.empresaId || fila.empresa_id,
        localId: d.localId || fila.local_id
      });
    });
  }

  async function sincronizarColeccionEmpresaLocal(tabla, listaLocal, key) {
    if (!Array.isArray(listaLocal)) throw new Error("La colección financiera debe ser una lista");
    var invalidos = listaLocal.filter(function (x) { return !x || !x.id || !x.empresaId || !x.localId; });
    if (invalidos.length) throw new Error("Hay documentos sin id/empresaId/localId; se bloquea la sincronización financiera");
    var rLee = await window.__nubeCliente.from(tabla).select("id,empresa_id,local_id,datos");
    if (rLee.error) throw rLee.error;
    var remotos = rLee.data || [];
    var filas = listaLocal.map(function (x) {
      var f = { id: x.id, empresa_id: x.empresaId, local_id: x.localId, datos: x, updated_at: new Date().toISOString() };
      if (tabla === "albaranes_empresa" || tabla === "facturas_directas_empresa") f.proveedor_id = x.proveedorId || null;
      if (tabla === "gastos_empresa") f.factura_directa_id = x.facturaDirectaId || null;
      return f;
    });
    if (filas.length) {
      var rUp = await window.__nubeCliente.from(tabla).upsert(filas);
      if (rUp.error) throw rUp.error;
    }
    // Una factura directa confirmada no se borra físicamente: se anula en su propio registro.
    if (key !== "facturasDirectas") {
      var vivos = {}; listaLocal.forEach(function (x) { vivos[x.id] = true; });
      var borrar = remotos.filter(function (r) { return !vivos[r.id]; }).map(function (r) { return r.id; });
      if (borrar.length) {
        var rDel = await window.__nubeCliente.from(tabla).delete().in("id", borrar);
        if (rDel.error) throw rDel.error;
      }
    }
  }

  async function leerPagosFactura() {
    var r = await window.__nubeCliente.from("pagos_factura")
      .select("id,operation_id,factura_id,origen_factura,empresa_id,local_id,importe,fecha,estado,revierte_pago_id,medio_pago,datos,actor_user_id,created_at")
      .order("created_at", { ascending: true });
    if (r.error) throw r.error;
    return (r.data || []).map(function (p) {
      return {
        id: p.id, operationId: p.operation_id, facturaId: p.factura_id, origenFactura: p.origen_factura,
        empresaId: p.empresa_id, localId: p.local_id, importe: Number(p.importe) || 0, fecha: p.fecha,
        estado: p.estado, reviertePagoId: p.revierte_pago_id || null, medioPago: p.medio_pago || "",
        datos: p.datos || {}, actorUserId: p.actor_user_id || null, createdAt: p.created_at || null
      };
    });
  }
  var LIMITE_LECTURA = { auditoria: 500 }; // truncamiento DELIBERADO: la auditoría solo se consulta, no alimenta cálculos
  var PAGINA_LECTURA = 1000; // tamaño de página de PostgREST

  // PostgREST devuelve como máximo 1000 filas por consulta y NO avisa de que
  // ha cortado: simplemente llegan menos datos. Como movimientos y fichajes
  // alimentan cálculos que necesitan el histórico completo (coste, margen,
  // saldos, ABC, rotación), un corte silencioso daría cifras incorrectas sin
  // ninguna señal de error. Por eso se pide por páginas hasta agotar la tabla.
  //
  // LIMITACIÓN CONOCIDA: esto elimina el límite artificial de PostgREST, pero
  // los cálculos siguen ejecutándose en el navegador sobre la lista completa
  // en memoria. Existe por tanto un límite práctico del dispositivo (memoria
  // y tiempo), no de la consulta. Para volúmenes muy grandes haría falta mover
  // las agregaciones al servidor, que es un rediseño de arquitectura, no un
  // ajuste de esta función.
  async function leerColeccionPorFila(tabla, key) {
    if (LIMITE_LECTURA[key]) {
      var rLim = await window.__nubeCliente.from(tabla).select("datos")
        .order("creado_en", { ascending: false }).limit(LIMITE_LECTURA[key]);
      if (rLim.error) throw rLim.error;
      return (rLim.data || []).map(function (fila) { return fila.datos; });
    }
    var todas = [];
    var desde = 0;
    for (;;) {
      var r = await window.__nubeCliente.from(tabla).select("datos")
        .order("creado_en", { ascending: false })
        .range(desde, desde + PAGINA_LECTURA - 1);
      if (r.error) throw r.error;
      var lote = r.data || [];
      todas = todas.concat(lote.map(function (fila) { return fila.datos; }));
      // Última página: ha venido incompleta, así que ya no queda nada más.
      if (lote.length < PAGINA_LECTURA) break;
      desde += PAGINA_LECTURA;
    }
    return todas;
  }

  // Lee la tabla entera POR PÁGINAS. Antes esta consulta no paginaba, y
  // PostgREST devuelve como mucho 1000 filas sin avisar: a partir del
  // movimiento 1001 el programa creía que la nube estaba medio vacía, así
  // que resubía miles de filas en cada guardado (lento, y se pasaba del
  // tiempo límite) y daba por inexistente lo que sí estaba.
  async function leerFilasCompletas(tabla, incluirContextoMovimiento) {
    var todas = [];
    var desde = 0;
    for (;;) {
      var columnas = incluirContextoMovimiento ? "id, datos, empresa_id, local_id" : "id, datos";
      var r = await window.__nubeCliente.from(tabla).select(columnas)
        .order("creado_en", { ascending: false })
        .range(desde, desde + PAGINA_LECTURA - 1);
      if (r.error) throw r.error;
      var lote = r.data || [];
      todas = todas.concat(lote);
      if (lote.length < PAGINA_LECTURA) break;
      desde += PAGINA_LECTURA;
    }
    return todas;
  }

  // Las filas que llegan de los servicios de stock llevan marcas de control
  // locales. No forman parte del contenido del movimiento y no deben hacer
  // que una fila ya confirmada parezca nueva en cada guardado.
  var CAMPOS_SINCRONIZACION_SOLO_LOCAL = {
    _pm07Servidor: true,
    _pm07BajoMinimo: true,
    _pm07LocalOperable: true,
    _pm08Servidor: true,
    _pm12Servidor: true,
  };
  function contenidoSinMarcasLocales(valor) {
    if (Array.isArray(valor)) return valor.map(contenidoSinMarcasLocales);
    if (!valor || typeof valor !== "object") return valor;
    var salida = {};
    Object.keys(valor).sort().forEach(function (clave) {
      if (CAMPOS_SINCRONIZACION_SOLO_LOCAL[clave]) return;
      salida[clave] = contenidoSinMarcasLocales(valor[clave]);
    });
    return salida;
  }
  function contenidoFilaIgual(a, b) {
    return JSON.stringify(contenidoSinMarcasLocales(a)) === JSON.stringify(contenidoSinMarcasLocales(b));
  }
  function textoContextoMovimiento(valor) {
    return typeof valor === "string" ? valor.trim() : "";
  }
  function contextoMovimientoHistoricoIgual(filaRemota, datosLocales) {
    var datosRemotos = filaRemota && filaRemota.datos && typeof filaRemota.datos === "object"
      ? filaRemota.datos : {};
    var empresaSql = textoContextoMovimiento(filaRemota && filaRemota.empresa_id);
    var localSql = textoContextoMovimiento(filaRemota && filaRemota.local_id);
    var empresaRemota = textoContextoMovimiento(datosRemotos.empresaId);
    var localRemoto = textoContextoMovimiento(datosRemotos.localId);
    var empresaLocal = textoContextoMovimiento(datosLocales && datosLocales.empresaId);
    var localLocal = textoContextoMovimiento(datosLocales && datosLocales.localId);

    // La pareja SQL es la autoridad de aislamiento. Si existe en la fila,
    // una caché de otro tenant/local no puede considerarse un replay válido.
    if (empresaSql && empresaLocal && empresaSql !== empresaLocal) return false;
    if (localSql && localLocal && localSql !== localLocal) return false;
    // Detectar también una fila histórica internamente incoherente entre sus
    // columnas SQL y su JSON, sin reparar ni sobrescribir desde el cliente.
    if (empresaSql && empresaRemota && empresaSql !== empresaRemota) return false;
    if (localSql && localRemoto && localSql !== localRemoto) return false;
    // Cuando ambos JSON contienen contexto explícito, debe ser el mismo.
    if (empresaRemota && empresaLocal && empresaRemota !== empresaLocal) return false;
    if (localRemoto && localLocal && localRemoto !== localLocal) return false;

    // Los registros anteriores a PM21 pueden no tener empresaId/localId en
    // datos aunque la aplicación los infiera al arrancar. Esos dos campos no
    // son contenido operativo del movimiento histórico y no deben convertir
    // un replay inmutable en una falsa divergencia. Nunca se escribe la fila.
    var remotoComparable = Object.assign({}, datosRemotos);
    var localComparable = Object.assign({}, datosLocales || {});
    delete remotoComparable.empresaId;
    delete remotoComparable.localId;
    delete localComparable.empresaId;
    delete localComparable.localId;
    return contenidoFilaIgual(remotoComparable, localComparable);
  }
  function datosFilaParaServidor(valor, claveColeccion) {
    if (!valor || typeof valor !== "object") return valor;
    // Estos movimientos ya viven en movimientos_stock y solo se hidratan en
    // la colección local como referencia autoritativa. No se duplican en la
    // tabla histórica heredada movimientos_registro.
    if (claveColeccion === "movimientos" && valor._pm07Servidor) return null;
    return contenidoSinMarcasLocales(valor);
  }

  function registrarRechazoMovimiento(rechazados, fila, error) {
    rechazados.push({
      id: fila && fila.id ? fila.id : null,
      code: error && error.code ? error.code : "MOVIMIENTO_HISTORICO_RECHAZADO",
      mensaje: error && error.message ? error.message : "movimiento_historico_rechazado"
    });
  }
  function notificarResultadoParcialMovimientos(claveColeccion, rechazados, confirmadas) {
    if (typeof window === "undefined" || typeof window.dispatchEvent !== "function" || typeof CustomEvent !== "function") return;
    var resumen = rechazados.map(function (fila) {
      return (fila.id || "sin-id") + " (" + fila.mensaje + ")";
    }).join(", ");
    window.dispatchEvent(new CustomEvent("movimientos-sync-parcial", { detail: {
      key: claveColeccion,
      filasRechazadas: rechazados,
      filasConfirmadas: confirmadas
    } }));
    window.dispatchEvent(new CustomEvent("fallo-guardado", { detail: {
      key: claveColeccion,
      pendiente: true,
      parcial: true,
      filasRechazadas: rechazados,
      filasConfirmadas: confirmadas,
      mensaje: "Hay movimientos pendientes de contexto o revisión (" + resumen + "); los demás se han confirmado sin sobrescribir el histórico."
    } }));
  }

  // Sube a la nube lo que ha cambiado en este equipo, y borra únicamente lo
  // que este equipo ha quitado a propósito (una venta anulada, un albarán
  // anulado). Lo que no conoce, no lo toca: puede venir del otro dispositivo.
  async function sincronizarColeccionPorFila(tabla, listaLocal, claveColeccion) {
    var esMovimientoHistorico = claveColeccion === "movimientos" && tabla === "movimientos_registro";
    if (esMovimientoHistorico && !Array.isArray(listaLocal)) throw new Error("movimientos_historicos_lista_invalida");
    var filasRemotas = await leerFilasCompletas(tabla, esMovimientoHistorico);
    var remotoPorId = {};
    filasRemotas.forEach(function (fila) {
      remotoPorId[fila.id] = esMovimientoHistorico ? fila : fila.datos;
    });

    var filasParaGuardar = [];
    var rechazados = [];
    var confirmadas = [];
    var primerError = null;
    listaLocal.forEach(function (x) {
      if (!x || !x.id) return;
      var datosServidor = datosFilaParaServidor(x, claveColeccion);
      if (datosServidor === null) return;
      var existeRemoto = Object.prototype.hasOwnProperty.call(remotoPorId, x.id);
      var enNube = remotoPorId[x.id];
      if (esMovimientoHistorico && existeRemoto) {
        // El historial confirmado es inmutable; ninguna caché desactualizada
        // puede reescribir una fila de este ledger heredado.
        if (!contextoMovimientoHistoricoIgual(enNube, datosServidor)) {
          var conflicto = new Error("movimiento_historico_divergente");
          conflicto.code = "MOVIMIENTO_HISTORICO_DIVERGENTE";
          registrarRechazoMovimiento(rechazados, x, conflicto);
          return;
        }
        confirmadas.push(x.id);
        return;
      }
      if (!existeRemoto || !contenidoFilaIgual(enNube, datosServidor)) {
        var nuevaFila = {
          id: x.id,
          fecha: datosServidor.fecha || new Date().toISOString().slice(0, 10),
          datos: datosServidor,
        };
        if (esMovimientoHistorico) {
          // No aceptar un tenant inferido silenciosamente por triggers.
          // El servidor vuelve a autorizar la pareja empresa/local mediante RLS.
          var empresaId = typeof datosServidor.empresaId === "string" ? datosServidor.empresaId.trim() : "";
          var localId = typeof datosServidor.localId === "string" ? datosServidor.localId.trim() : "";
          if (!empresaId || empresaId.toUpperCase() === "TODOS" || empresaId.toUpperCase() === "TODAS LAS EMPRESAS" ||
              !localId || localId.toUpperCase() === "TODOS" || localId.toUpperCase() === "TODOS LOS LOCALES") {
            var sinContexto = new Error("movimiento_historico_sin_empresa_local");
            sinContexto.code = "MOVIMIENTO_HISTORICO_SIN_CONTEXTO";
            registrarRechazoMovimiento(rechazados, x, sinContexto);
            return;
          }
          nuevaFila.empresa_id = empresaId;
          nuevaFila.local_id = localId;
        }
        filasParaGuardar.push(nuevaFila);
      }
    });

    // Solo se borra lo que este equipo apuntó como borrado, y solo si de
    // verdad sigue estando en la nube.
    var apuntados = claveColeccion ? borradosDe(claveColeccion) : [];
    var idsParaBorrar = apuntados.filter(function (id) {
      return Object.prototype.hasOwnProperty.call(remotoPorId, id);
    });

    if (filasParaGuardar.length > 0) {
      if (tabla === "auditoria_registro") {
        // auditoria_registro no admite escritura directa a propósito — cada
        // fila nueva tiene que pasar por la RPC controlada, una por una,
        // para que ninguna entrada pueda fabricarse sin pasar por ahí.
        for (var i = 0; i < filasParaGuardar.length; i++) {
          try {
            var d = filasParaGuardar[i].datos;
            var rRpc = await window.__nubeCliente.rpc("registrar_auditoria", {
              p_id: d.id, p_usuario: d.usuario, p_accion: d.accion, p_detalle: d.detalle,
              p_fecha: d.fecha, p_hora: d.hora, p_empresa_id: d.empresaId || null, p_local_id: d.localId || null,
            });
            if (rRpc.error) throw rRpc.error;
            confirmadas.push(filasParaGuardar[i].id);
          } catch (e) {
            if (!primerError) primerError = e;
            if (esMovimientoHistorico) registrarRechazoMovimiento(rechazados, filasParaGuardar[i], e);
          }
        }
      } else {
        // Una fila fallida no puede impedir que las demás lleguen. En el
        // siguiente intento, las ya confirmadas desaparecerán de la lista
        // gracias a la comparación canónica anterior.
        for (var j = 0; j < filasParaGuardar.length; j++) {
          try {
            // INSERT evita que el cliente haga UPDATE a movimientos ya confirmados.
            // La tabla heredada no tiene una política de UPDATE por diseño.
            var rUp = esMovimientoHistorico
              ? await window.__nubeCliente.from(tabla).insert([filasParaGuardar[j]])
              : await window.__nubeCliente.from(tabla).upsert([filasParaGuardar[j]]);
            if (rUp.error && esMovimientoHistorico && rUp.error.code === "23505") {
              // Dos equipos pueden insertar simultáneamente el mismo id.
              // Solo se considera replay válido si la fila persistida coincide.
              var comprobacion = await window.__nubeCliente.from(tabla)
                .select("id,datos,empresa_id,local_id").eq("id", filasParaGuardar[j].id).maybeSingle();
              if (!comprobacion.error && comprobacion.data &&
                  contextoMovimientoHistoricoIgual(comprobacion.data, filasParaGuardar[j].datos)) {
                confirmadas.push(filasParaGuardar[j].id);
                continue;
              }
            }
            if (rUp.error) throw rUp.error;
            confirmadas.push(filasParaGuardar[j].id);
          } catch (e2) {
            if (!primerError) primerError = e2;
            if (esMovimientoHistorico) registrarRechazoMovimiento(rechazados, filasParaGuardar[j], e2);
          }
        }
      }
    }
    if (rechazados.length > 0) {
      notificarResultadoParcialMovimientos(claveColeccion, rechazados, confirmadas);
      var parcial = new Error("movimientos_historicos_rechazados: " + rechazados.map(function (fila) {
        return (fila.id || "sin-id") + " (" + fila.mensaje + ")";
      }).join(", "));
      parcial.code = "MOVIMIENTOS_HISTORICOS_PARCIAL";
      parcial.rechazados = rechazados;
      parcial.confirmadas = confirmadas;
      throw parcial;
    }
    if (primerError) throw primerError;
    if (!esMovimientoHistorico && idsParaBorrar.length > 0) {
      var rDel = await window.__nubeCliente.from(tabla).delete().in("id", idsParaBorrar);
      if (rDel.error) throw rDel.error;
    }
    // Los borrados ya aplicados (y los que ya no estaban en la nube porque
    // otro dispositivo se adelantó) dejan de estar pendientes.
    if (claveColeccion && apuntados.length > 0) guardarBorrados(claveColeccion, []);
  }

  /* ----------------------------------------------------------
     COLECCIONES GUARDADAS EN BLOQUE (productos, clientes, ...)
     ------------------------------------------------------------
     Estas no van fila a fila: se guardan como un bloque entero.
     Antes, el último equipo en guardar machacaba el bloque: si
     tenías el programa abierto en el ordenador y dabas de alta un
     producto en el móvil, en cuanto el ordenador guardara
     cualquier otra cosa, ese producto desaparecía.

     Ahora no se sube el bloque tal cual. Se mira qué ha cambiado
     en ESTE equipo (comparando con lo que tenía guardado antes) y
     solo ese cambio se aplica sobre lo que hay en la nube. Lo que
     haya hecho el otro dispositivo se queda donde está.
     ---------------------------------------------------------- */

  // Los respaldos NO se fusionan: cada equipo guarda los suyos y son muy
  // grandes (llevan una copia entera del negocio). Juntar los de dos equipos
  // multiplicaría el tamaño sin aportar nada.
  var SIN_FUSION = { historialRespaldos: true };

  function esListaConId(v) {
    return Array.isArray(v) && v.length > 0 && v.every(function (x) {
      return x && typeof x === "object" && !Array.isArray(x) && x.id;
    });
  }
  function esMapa(v) {
    return v && typeof v === "object" && !Array.isArray(v);
  }
  function igual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function fusionarListas(enNube, antes, ahora) {
    var mapaAntes = {}, mapaAhora = {}, mapaNube = {};
    antes.forEach(function (x) { if (x && x.id) mapaAntes[x.id] = x; });
    ahora.forEach(function (x) { if (x && x.id) mapaAhora[x.id] = x; });
    enNube.forEach(function (x) { if (x && x.id) mapaNube[x.id] = x; });

    var resultado = [];
    var colocados = {};
    var conflictos = []; // los dos dispositivos cambiaron el MISMO registro, cada uno a su manera

    ahora.forEach(function (x) {
      if (!x || !x.id) { resultado.push(x); return; }
      colocados[x.id] = true;
      var previo = mapaAntes[x.id];
      var enLaNube = mapaNube[x.id];
      var yoLoCambie = !previo || !igual(previo, x);
      var elOtroTambienLoCambio = previo && enLaNube && !igual(previo, enLaNube) && !igual(enLaNube, x);
      if (yoLoCambie && elOtroTambienLoCambio) {
        conflictos.push({ id: x.id, nombre: x.nombre || x.id, mio: x, delOtro: enLaNube });
      }
      if (!previo || !igual(previo, x)) {
        resultado.push(x);                 // lo he creado o modificado yo: mando yo
      } else if (Object.prototype.hasOwnProperty.call(mapaNube, x.id)) {
        resultado.push(mapaNube[x.id]);    // no lo he tocado: manda la nube
      }
      // Si no lo he tocado y ya no está en la nube, lo borró el otro equipo:
      // se respeta ese borrado y no se repone.
    });

    // Lo que hay en la nube y este equipo no ha llegado a ver nunca: lo ha
    // dado de alta el otro dispositivo, así que se conserva.
    enNube.forEach(function (x) {
      if (!x || !x.id) return;
      if (colocados[x.id]) return;
      if (Object.prototype.hasOwnProperty.call(mapaAntes, x.id)) return; // lo borré yo
      resultado.push(x);
    });

    return { resultado: resultado, conflictos: conflictos };
  }

  function fusionarMapas(enNube, antes, ahora) {
    var res = {};
    var conflictos = [];
    Object.keys(enNube).forEach(function (k) { res[k] = enNube[k]; });
    Object.keys(ahora).forEach(function (k) {
      var previo = antes[k];
      var yoLoCambie = !(k in antes) || !igual(previo, ahora[k]);
      var elOtroTambienLoCambio = (k in antes) && (k in enNube) && !igual(previo, enNube[k]) && !igual(enNube[k], ahora[k]);
      if (yoLoCambie && elOtroTambienLoCambio) conflictos.push({ id: k, nombre: k, mio: ahora[k], delOtro: enNube[k] });
      if (yoLoCambie) res[k] = ahora[k];
    });
    Object.keys(antes).forEach(function (k) { if (!(k in ahora)) delete res[k]; });
    return { resultado: res, conflictos: conflictos };
  }

  function fusionarValor(enNube, antes, ahora) {
    if (enNube === null || enNube === undefined) return { resultado: ahora, conflictos: [] };
    if (Array.isArray(ahora) && Array.isArray(enNube) && (esListaConId(ahora) || esListaConId(enNube))) {
      return fusionarListas(enNube, Array.isArray(antes) ? antes : [], ahora);
    }
    if (esMapa(ahora) && esMapa(enNube)) {
      return fusionarMapas(enNube, esMapa(antes) ? antes : {}, ahora);
    }
    return { resultado: ahora, conflictos: [] }; // números, textos y preferencias del propio equipo
  }
  // Hallazgo de QA-A2 (25/12/2026): al arrancar, las listas se piden antes de saber la empresa y un
  // equipo nuevo se quedaba sin pedidos, conteos ni recetas. La pantalla las vuelve a pedir al conocer
  // la empresa y las junta con lo que tiene con ESTA misma regla, la de guardar.
  // Contrato: tests/inventario/lst-listas-equipo-nuevo-runtime.mjs
  window.fusionarConNubeAlmacen = function (enNube, antes, ahora) {
    return fusionarValor(enNube, antes, ahora);
  };

  function normalizarListaProductosParaRpc(lista) {
    if (!Array.isArray(lista)) return lista;
    var porId = {};
    lista.forEach(function (producto) {
      if (producto && producto.id) porId[String(producto.id)] = producto;
    });
    return Object.keys(porId).sort().map(function (id) { return porId[id]; });
  }

  // La referencia de productos se conserva hasta que el servidor confirma el
  // guardado. Si hay varios set seguidos u ocurre un corte de red, el siguiente
  // intento compara contra la última lista confirmada, no contra otro borrador
  // local. Se guarda fuera de LOCAL para que no aparezca como colección de la app.
  var BASE_PRODUCTOS_PENDIENTE = "almacen__productos_base_pendiente_p3c";
  var VENTA_PRODUCTOS_PENDIENTE = "almacen__productos_venta_pendiente_p3c";
  function leerVentaProductos() {
    try {
      var v = JSON.parse(leerEquipoINV16(VENTA_PRODUCTOS_PENDIENTE) || "{}");
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch (e) { return {}; }
  }
  function recordarVentaProductos(lista) {
    if (!Array.isArray(lista) || !lista.length) return;
    var mapa = leerVentaProductos();
    lista.forEach(function (p) { if (p && p.id) mapa[String(p.id)] = p; });
    escribirEquipoINV16(VENTA_PRODUCTOS_PENDIENTE, JSON.stringify(mapa));
  }
  function confirmarVentaProductos(enviados) {
    var mapa = leerVentaProductos();
    enviados.forEach(function (p) {
      if (p && p.id && JSON.stringify(mapa[String(p.id)]) === JSON.stringify(p)) delete mapa[String(p.id)];
    });
    if (Object.keys(mapa).length) escribirEquipoINV16(VENTA_PRODUCTOS_PENDIENTE, JSON.stringify(mapa));
    else borrarEquipoINV16(VENTA_PRODUCTOS_PENDIENTE);
  }
  function recordarBaseProductos(anterior) {
    if (leerEquipoINV16(BASE_PRODUCTOS_PENDIENTE) === null) {
      escribirEquipoINV16(BASE_PRODUCTOS_PENDIENTE, anterior === null ? "[]" : anterior);
    }
  }
  function confirmarBaseProductos(valorConfirmado) {
    var actual = null;
    try { actual = LOCAL.get("productos"); } catch (e) {}
    if (actual === valorConfirmado) borrarEquipoINV16(BASE_PRODUCTOS_PENDIENTE);
    else escribirEquipoINV16(BASE_PRODUCTOS_PENDIENTE, valorConfirmado);
  }
  function nuevaOperacionProductos() {
    var id = "";
    try { if (window.crypto && window.crypto.randomUUID) id = window.crypto.randomUUID(); } catch (e) {}
    if (!id) id = Date.now().toString(36) + "." + Math.random().toString(36).slice(2);
    return "p3c.lista." + id;
  }

  // Rechazos de la RPC que nacen de una base desfasada en este equipo (un alta
  // que otro dispositivo ya subió, un producto que ya no está, un campo que
  // cambió en los dos sitios). Sin recuperación, el equipo reenvía la misma
  // base para siempre y ningún cambio de productos vuelve a llegar a la nube.
  var CONFLICTO_BASE_PRODUCTOS = /^abc_productos_(conflicto_(alta|ausente|campo)|cambio_contexto_no_admitido|borrado_fisico_no_admitido)(:|$)/;
  function esConflictoBaseProductos(error) {
    return !!(error && typeof error.message === "string" && CONFLICTO_BASE_PRODUCTOS.test(error.message));
  }
  // Auditoría de Productos (22/12): qué producto y qué campo rechazó el servidor, para que la
  // pantalla lo diga claro en lugar de «comprueba tu conexión». Contrato:
  // tests/rediseno/productos-rechazo-aviso-contract.mjs
  var TIPOS_RECHAZO_PRODUCTOS = {
    conflicto_alta: "alta", conflicto_ausente: "ausente", conflicto_campo: "campo",
    cambio_contexto_no_admitido: "contexto", borrado_fisico_no_admitido: "borrado"
  };
  function describirRechazoProductos(error) {
    if (!esConflictoBaseProductos(error)) return null;
    var m = /^abc_productos_(conflicto_alta|conflicto_ausente|conflicto_campo|cambio_contexto_no_admitido|borrado_fisico_no_admitido)(?::([\s\S]*))?$/.exec(error.message);
    if (!m) return null;
    var resto = m[2] || "";
    var productoId = resto || null;
    var campo = null;
    if (m[1] === "conflicto_campo" && resto.lastIndexOf(":") > 0) {
      productoId = resto.slice(0, resto.lastIndexOf(":"));
      campo = resto.slice(resto.lastIndexOf(":") + 1) || null;
    }
    return { tipo: TIPOS_RECHAZO_PRODUCTOS[m[1]], productoId: productoId, campo: campo };
  }
  // «Descartar mi cambio»: vuelve a la lista que guarda el servidor y retira de este equipo el
  // cambio rechazado (cola, base e intención de venta). Si no se puede leer el servidor, no toca nada.
  window.__descartarCambiosProductos = async function () {
    if (!window.__nubeActiva || !window.__nubeCliente) return { ok: false, error: "sin_conexion" };
    var r;
    try { r = await consultaKvPorClave("productos", "value").maybeSingle(); }
    catch (e) { return { ok: false, error: "sin_conexion" }; }
    if (!r || r.error || !r.data || !Array.isArray(r.data.value)) return { ok: false, error: "sin_lista_servidor" };
    var texto = JSON.stringify(r.data.value);
    var cacheKey = await claveCacheLocal("productos");
    try { LOCAL.set(cacheKey, texto); } catch (e) { return { ok: false, error: "sin_espacio" }; }
    quitarPendiente("productos");
    try { borrarEquipoINV16(BASE_PRODUCTOS_PENDIENTE); } catch (e) {}
    try { borrarEquipoINV16(VENTA_PRODUCTOS_PENDIENTE); } catch (e) {}
    try {
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("productos-descartados", { detail: { lista: r.data.value } }));
      }
    } catch (e) {}
    return { ok: true, lista: r.data.value };
  };
  // Campos que el servidor recalcula; nunca cuentan como conflicto del usuario.
  var CAMPOS_DERIVADOS_PRODUCTO = {
    stock: 1, stockPisoVenta: 1, stockMinimo: 1, stockMinimoPisoVenta: 1,
    _pm07BajoMinimo: 1, _pm07Servidor: 1, _pm07LocalOperable: 1, deficitPendiente: 1
  };
  function igualJson(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // Rehace lo que este equipo quiere subir sobre la lista real de la nube:
  // solo viajan los campos que este equipo cambió respecto a su propia base;
  // lo que cambió otro equipo y aquí no se tocó se conserva. Si los dos
  // cambiaron el mismo campo, manda este equipo (misma regla que la fusión
  // heredada) y se avisa con "conflicto-fusion", que deja el valor del otro
  // registrado en Errores del sistema.
  function rebasarProductosContraNube(baseVieja, nuevo, nube) {
    var mapaBase = {}, mapaNube = {}, enNuevo = {};
    baseVieja.forEach(function (p) { if (p && p.id) mapaBase[String(p.id)] = p; });
    nube.forEach(function (p) { if (p && p.id) mapaNube[String(p.id)] = p; });
    var resultado = [];
    var conflictos = [];
    nuevo.forEach(function (item) {
      if (!item || !item.id) return;
      var id = String(item.id);
      enNuevo[id] = true;
      var previo = mapaBase[id];
      var remoto = mapaNube[id];
      if (!remoto) {
        // No está en la nube: alta de este equipo, o borrado en otro equipo de
        // algo que aquí no se ha tocado (se respeta el borrado).
        if (!previo || !igualJson(previo, item)) resultado.push(item);
        return;
      }
      var final = JSON.parse(JSON.stringify(remoto));
      var distintos = [];
      if (!previo) {
        // Alta que otro equipo ya subió con el mismo id: se conserva lo que
        // solo tiene la nube y manda lo de este equipo en lo demás.
        Object.keys(item).forEach(function (k) {
          if (k !== "id" && !CAMPOS_DERIVADOS_PRODUCTO[k] && Object.prototype.hasOwnProperty.call(remoto, k) &&
              !igualJson(remoto[k], item[k])) distintos.push(k);
          final[k] = item[k];
        });
      } else {
        var claves = {};
        Object.keys(previo).forEach(function (k) { claves[k] = true; });
        Object.keys(item).forEach(function (k) { claves[k] = true; });
        Object.keys(claves).sort().forEach(function (k) {
          if (k === "id" || igualJson(previo[k], item[k])) return; // este equipo no lo tocó
          if (!igualJson(remoto[k], previo[k]) && !igualJson(remoto[k], item[k]) && !CAMPOS_DERIVADOS_PRODUCTO[k]) {
            distintos.push(k); // los dos lo cambiaron: manda este equipo, se avisa
          }
          if (Object.prototype.hasOwnProperty.call(item, k)) final[k] = item[k];
          else delete final[k];
        });
      }
      if (distintos.length) {
        conflictos.push({ id: id, nombre: item.nombre || remoto.nombre || id, campos: distintos, mio: item, delOtro: remoto });
      }
      resultado.push(final);
    });
    // Lo que otro equipo dio de alta y este no ha visto se conserva tal cual.
    nube.forEach(function (p) {
      if (p && p.id && !enNuevo[String(p.id)]) resultado.push(p);
    });
    return {
      base: normalizarListaProductosParaRpc(nube),
      nuevo: normalizarListaProductosParaRpc(resultado),
      conflictos: conflictos
    };
  }
  // Una intención comercial solo puede viajar si coincide con el producto que
  // se envía (la RPC lo exige); si no coincide, esa intención se retira.
  var CAMPOS_VENTA_PRODUCTO = ["nombre", "unidad", "fraccionable", "precisionCantidad", "precioVenta", "ivaVenta", "activo", "tipo", "localId"];
  function ventaCompatible(venta, lista) {
    var porId = {};
    lista.forEach(function (p) { if (p && p.id) porId[String(p.id)] = p; });
    return venta.filter(function (v) {
      var p = v && v.id ? porId[String(v.id)] : null;
      return !!p && CAMPOS_VENTA_PRODUCTO.every(function (c) { return igualJson(v[c], p[c]); });
    });
  }

  // Las filas de almacen_kv están segregadas por empresa. El contexto lo
  // publica fuente.js cuando ya se ha resuelto el local activo; nunca se
  // inventa una empresa ni se escribe una fila global sin empresa_id.
  function contextoKvActual() {
    var empresaId = typeof window.__empresaActivaIdParaContexto === "string"
      ? window.__empresaActivaIdParaContexto.trim()
      : "";
    var localId = typeof window.__localActivoIdParaContexto === "string"
      ? window.__localActivoIdParaContexto.trim()
      : "";
    return { empresaId: empresaId || null, localId: localId || null };
  }

  function consultaKvPorClave(key, columnas) {
    var consulta = window.__nubeCliente.from("almacen_kv")
      .select(columnas)
      .eq("key", key);
    var contexto = contextoKvActual();
    if (contexto.empresaId) consulta = consulta.eq("empresa_id", contexto.empresaId);
    else consulta = consulta.eq("empresa_id", "__contexto_empresa_pendiente__");
    return consulta;
  }

  // INV-16 (fase 4, entrega 3, paso 3a): el catálogo se carga con inv16_catalogo_leer, que lo da de
  // la lista o, si el interruptor de este local está encendido, de la tabla catalogo_productos (con
  // el mismo contenido). Si la función no existe (producción hoy), falla o responde algo inesperado,
  // se lee la lista como siempre. Contrato: tests/inventario/inv16c-lectura-tabla-cliente-runtime.mjs
  var catalogoLeerNoDisponibleINV16 = false;
  async function leerListaProductosDirectaINV16() {
    var r = await consultaKvPorClave("productos", "value").maybeSingle();
    if (r.error) throw r.error;
    window.__catalogoFuenteINV16 = "lista-directa";
    if (!r.data) {
      var sinDatos = new Error("sin datos en la nube para productos");
      sinDatos.code = "NUBE_SIN_DATOS";
      throw sinDatos;
    }
    return r.data.value;
  }
  function puedeUsarCatalogoLeerINV16() {
    return !catalogoLeerNoDisponibleINV16 && !!contextoKvActual().empresaId
      && !!window.__nubeCliente && typeof window.__nubeCliente.rpc === "function";
  }
  async function leerProductosNubeINV16() {
    var contexto = contextoKvActual();
    if (puedeUsarCatalogoLeerINV16()) {
      var rCat = null;
      try {
        rCat = await window.__nubeCliente.rpc("inv16_catalogo_leer", { p_empresa_id: contexto.empresaId, p_local_id: contexto.localId });
      } catch (e) { rCat = null; }
      if (rCat && rCat.error) {
        var msg = String(rCat.error.message || "") + " " + String(rCat.error.code || "");
        if (/PGRST202|Could not find the function|does not exist/i.test(msg)) catalogoLeerNoDisponibleINV16 = true;
      } else if (rCat && rCat.data && rCat.data.ok === true && (rCat.data.fuente === "tabla" || rCat.data.fuente === "lista")
          && (Array.isArray(rCat.data.productos) || rCat.data.productos === null)) {
        if (rCat.data.productos === null) {
          var sinLista = new Error("sin datos en la nube para productos");
          sinLista.code = "NUBE_SIN_DATOS";
          window.__catalogoFuenteINV16 = rCat.data.fuente;
          throw sinLista;
        }
        window.__catalogoFuenteINV16 = rCat.data.fuente;
        return rCat.data.productos;
      }
    }
    return leerListaProductosDirectaINV16();
  }

  // INV-16 (fase 4, entrega 3, paso 3b): el guardado del catálogo envía solo los productos que
  // cambiaron, con su versión anterior, no la lista entera. El servidor (abc_productos_guardar_lista,
  // ya en QA y producción) fusiona producto a producto y deja intactos los que no vienen, así que el
  // resultado es el mismo, pero sin el límite de 2.000 productos por envío y con mucho menos peso.
  // Viajan: los productos nuevos o distintos de su versión anterior, los que tienen un permiso de
  // venta pendiente y los que faltan en la lista nueva (el servidor los rechaza, como antes).
  // Contrato: tests/inventario/inv16d-guardado-parcial-cliente-runtime.mjs
  function reducirEnvioProductosINV16(base, nuevo, venta) {
    var porIdBase = {};
    (base || []).forEach(function (p) { if (p && p.id) porIdBase[String(p.id)] = p; });
    var conVenta = {};
    (venta || []).forEach(function (p) { if (p && p.id) conVenta[String(p.id)] = true; });
    var enNuevo = {};
    var nuevoParcial = [];
    var incluidos = {};
    (nuevo || []).forEach(function (p) {
      if (!p || !p.id) return;
      var id = String(p.id);
      enNuevo[id] = true;
      var previo = porIdBase[id];
      if (!previo || conVenta[id] || JSON.stringify(previo) !== JSON.stringify(p)) {
        nuevoParcial.push(p);
        incluidos[id] = true;
      }
    });
    var baseParcial = (base || []).filter(function (p) {
      if (!p || !p.id) return false;
      var id = String(p.id);
      return incluidos[id] || !enNuevo[id];
    });
    return { base: baseParcial, nuevo: nuevoParcial };
  }

  async function guardarBloque(key, textoAnterior, textoNuevo) {
    var nuevo = JSON.parse(textoNuevo);
    if (key === "productos") nuevo = normalizarListaProductosParaRpc(nuevo);
    var aSubir = nuevo;
    var contexto = contextoKvActual();
    if (!contexto.empresaId) throw new Error("No hay empresa activa para guardar " + key + " en la nube");

    if (key === "productos") {
      var textoBase = leerEquipoINV16(BASE_PRODUCTOS_PENDIENTE);
      if (textoBase === null) textoBase = textoAnterior;
      var base = textoBase === null ? [] : JSON.parse(textoBase);
      base = normalizarListaProductosParaRpc(base);
      // Recupera una base antigua que quedó vacía tras un corte o una
      // primera carga incompleta. Sin esta lectura, la RPC interpreta todos
      // los productos ya existentes como altas nuevas y rechaza el reintento.
      if (Array.isArray(base) && base.length === 0 && nuevo.length > 0 &&
          (textoBase === null || textoBase === "[]")) {
        var rBaseActual = await consultaKvPorClave("productos", "value").maybeSingle();
        if (rBaseActual.error) throw rBaseActual.error;
        if (rBaseActual.data && Array.isArray(rBaseActual.data.value)) {
          base = normalizarListaProductosParaRpc(rBaseActual.data.value);
        }
      }
      var mapaVenta = leerVentaProductos();
      var idsNuevo = {};
      nuevo.forEach(function (producto) { if (producto && producto.id) idsNuevo[String(producto.id)] = true; });
      var ventaPendiente = Object.keys(mapaVenta).sort().map(function (id) { return mapaVenta[id]; }).filter(function (producto) {
        return producto && producto.id && idsNuevo[String(producto.id)];
      });
      var ventaEnviada = ventaPendiente;
      var envio = reducirEnvioProductosINV16(base, nuevo, ventaPendiente);
      var rProductos = await window.__nubeCliente.rpc("abc_productos_guardar_lista", {
        p_operation_id: nuevaOperacionProductos(), p_base: envio.base, p_nuevo: envio.nuevo,
        p_venta: ventaPendiente, p_empresa_id: contexto.empresaId,
        p_local_id: contexto.localId
      });
      // Base desfasada: se relee la nube, se rehace el envío con solo lo que
      // cambió este equipo y se reintenta UNA vez. Si vuelve a fallar, el
      // guardado queda pendiente como antes (sin bucles ni subida directa).
      if (rProductos.error && esConflictoBaseProductos(rProductos.error)) {
        var rNube = await consultaKvPorClave("productos", "value").maybeSingle();
        if (rNube.error) throw rNube.error;
        var listaNube = rNube.data && Array.isArray(rNube.data.value) ? rNube.data.value : null;
        if (listaNube) {
          var rehecho = rebasarProductosContraNube(base, nuevo, listaNube);
          ventaEnviada = ventaCompatible(ventaPendiente, rehecho.nuevo);
          var envioRehecho = reducirEnvioProductosINV16(rehecho.base, rehecho.nuevo, ventaEnviada);
          rProductos = await window.__nubeCliente.rpc("abc_productos_guardar_lista", {
            p_operation_id: nuevaOperacionProductos(), p_base: envioRehecho.base, p_nuevo: envioRehecho.nuevo,
            p_venta: ventaEnviada, p_empresa_id: contexto.empresaId,
            p_local_id: contexto.localId
          });
          if (!rProductos.error && rehecho.conflictos.length && typeof window.dispatchEvent === "function") {
            try {
              window.dispatchEvent(new CustomEvent("conflicto-fusion", { detail: { key: "productos", conflictos: rehecho.conflictos } }));
            } catch (e) {}
          }
        }
      }
      if (!rProductos.error) {
        if (!rProductos.data || rProductos.data.ok !== true) throw new Error("Respuesta inesperada al guardar productos");
        var listaConfirmada = rProductos.data.lista_confirmada;
        if (!Array.isArray(listaConfirmada)) {
          // Compatibilidad con instalaciones que aún tengan la primera RPC:
          // una lectura posterior al COMMIT obtiene la lista final en nube.
          var rConfirmada = await consultaKvPorClave("productos", "value").maybeSingle();
          if (rConfirmada.error) throw rConfirmada.error;
          listaConfirmada = rConfirmada.data && rConfirmada.data.value;
        }
        if (!Array.isArray(listaConfirmada)) throw new Error("Lista confirmada de productos no disponible");
        var textoConfirmado = JSON.stringify(listaConfirmada);
        var actualProductos = LOCAL.get("productos");
        var productosConfirmados = actualProductos === textoNuevo;
        if (productosConfirmados) {
          LOCAL.set("productos", textoConfirmado);
          confirmarBaseProductos(textoConfirmado);
          try {
            window.dispatchEvent(new CustomEvent("productos-servidor-confirmados", {
              detail: { enviados: nuevo, confirmados: listaConfirmada }
            }));
          } catch (e) {}
        }
        // Si hay un borrador más reciente, conserva su base original. La
        // siguiente subida compara contra ella y detecta conflictos reales.
        confirmarVentaProductos(ventaPendiente);
        return {
          catalogoYaSincronizado: rProductos.data.catalogo_ya_sincronizado === true,
          productosConfirmados: productosConfirmados,
          listaConfirmada: productosConfirmados ? listaConfirmada : null
        };
      }
      // Antes de desplegar P3c, producción sigue por el camino heredado.
      // Un rechazo real de la RPC no debe acabar en un upsert inseguro.
      if (rProductos.error.code !== "PGRST202" && rProductos.error.code !== "42883") throw rProductos.error;
    }

    if (!SIN_FUSION[key]) {
      var rLee = await consultaKvPorClave(key, "value").maybeSingle();
      if (rLee.error) throw rLee.error;
      var enNube = rLee.data ? rLee.data.value : null;
      var antes = null;
      try { antes = textoAnterior === null ? null : JSON.parse(textoAnterior); } catch (e) { antes = null; }
      var fusion = fusionarValor(enNube, antes, nuevo);
      aSubir = fusion.resultado;
      // Conflicto real: los dos dispositivos cambiaron el MISMO registro de
      // forma distinta mientras el otro no lo veía. La fusión ya decidió
      // (gana lo de este equipo, por ser la corrección más reciente que se
      // conoce), pero esto avisa de que el cambio del otro dispositivo se
      // ha perdido — para que se pueda revisar, no para bloquear el guardado.
      if (fusion.conflictos && fusion.conflictos.length > 0 && typeof window !== "undefined" && window.dispatchEvent) {
        window.dispatchEvent(new CustomEvent("conflicto-fusion", { detail: { key: key, conflictos: fusion.conflictos } }));
      }
    }

    var rSube = await window.__nubeCliente.from("almacen_kv").upsert({
      empresa_id: contexto.empresaId,
      key: key,
      value: aSubir,
      local_id: null
    });
    if (rSube.error) throw rSube.error;
    if (key === "productos") {
      confirmarBaseProductos(textoNuevo);
      borrarEquipoINV16(VENTA_PRODUCTOS_PENDIENTE);
    }
  }

  // --- Cola de subidas por clave ---
  // Dos guardados seguidos de la misma clave (ej. ajustar dos productos
  // sin esperar entre uno y otro) lanzaban dos subidas A LA VEZ. Si la
  // segunda empezaba a leer la nube antes de que la primera terminara de
  // escribir, la segunda no veía el cambio de la primera todavía — y como
  // para ella ese dato "no lo he tocado yo en esta subida", dejaba mandar
  // a la nube... que en ese instante seguía teniendo el valor viejo. El
  // primer ajuste se perdía, incluso en el mismo equipo tras recargar.
  //
  // Esto pone las subidas de una misma clave en fila: la segunda siempre
  // espera a que la primera termine de verdad (leer, combinar y escribir)
  // antes de empezar la suya. El guardado en el equipo sigue siendo
  // instantáneo — esto solo ordena las subidas a la nube.
  var colaSubidaPorClave = {};
  function encolarPorClave(key, tarea) {
    var anterior = colaSubidaPorClave[key] || Promise.resolve();
    var actual = anterior.then(tarea, tarea); // se ejecuta pase lo que pase con la anterior
    colaSubidaPorClave[key] = actual.catch(function () {}); // un fallo no debe atascar la cola futura
    return actual;
  }

  // Las escrituras de almacen_kv comparten una misma tabla y sus políticas
  // RLS/triggers. Durante el arranque había un saveKey por cada estado de
  // React, todos a la vez; esa ráfaga dejaba el upsert de localActivoId
  // esperando hasta que conTiempoLimite lo cancelaba. Se mantiene la cola
  // por clave para fusionar cambios consecutivos, pero las claves KV se
  // sirven además por una cola global: localActivoId tiene prioridad y cada
  // tarea lleva su propio límite para que un fallo no bloquee las siguientes.
  var colaSubidaKv = [];
  var subiendoKv = false;
  var drenajeKvProgramado = false;
  function drenarColaKv() {
    if (subiendoKv) return;
    subiendoKv = true;
    (async function () {
      while (colaSubidaKv.length) {
        var item = colaSubidaKv.shift();
        try {
          item.resolve(await item.tarea());
        } catch (e) {
          item.reject(e);
        }
      }
      subiendoKv = false;
    })();
  }
  function programarDrenajeKv() {
    if (drenajeKvProgramado) return;
    drenajeKvProgramado = true;
    setTimeout(function () {
      drenajeKvProgramado = false;
      drenarColaKv();
    }, 0);
  }
  function encolarKv(key, tarea) {
    return new Promise(function (resolve, reject) {
      var item = { key: key, tarea: tarea, resolve: resolve, reject: reject };
      if (key === "localActivoId") colaSubidaKv.unshift(item);
      else colaSubidaKv.push(item);
      programarDrenajeKv();
    });
  }

  window.storage = {
    // Leer: si hay nube, se prefiere (trae lo que hayan hecho en otro
    // dispositivo) y se deja copia local. Si no, se lee de local.
    async get(key) {
      if (key === "historialRespaldos") {
        try {
          // IndexedDB puede quedarse en estado `blocked` si otra pestaña
          // conserva una conexión antigua. El historial es auxiliar y nunca
          // debe impedir la hidratación del resto de la suite: acotamos esta
          // lectura y volvemos a la copia local si no responde rápido.
          var historialIndexedDb = await conTiempoLimite(leerHistorialRespaldosIndexedDb(), 1200);
          if (historialIndexedDb !== null) {
            try { localStorage.removeItem("almacen:" + key); } catch (e) {}
            return { key: key, value: historialIndexedDb, shared: false };
          }
          var historialLocal = leerLocalOpcional(key);
          if (historialLocal !== null) {
            await guardarHistorialRespaldosIndexedDb(historialLocal);
            try { localStorage.removeItem("almacen:" + key); } catch (e) {}
          }
          return { key: key, value: historialLocal, shared: false };
        } catch (e) {
          // Navegadores sin IndexedDB siguen usando el mecanismo anterior.
          // El error de cuota se tratará como antes y no se oculta.
        }
      }
      var tablaEmpresa = TABLAS_EMPRESA[key];
      var tablaEmpresaLocal = TABLAS_EMPRESA_LOCAL[key];
      var tablaEspecial = TABLAS_POR_FILA[key];
      var esPagosFactura = key === "pagosFacturas";
      var esLedgerRpc = !!LEDGERS_RPC[key];
      var cacheKey = await claveCacheLocal(key);
      var falloNube = null;
      // Los ledgers PM-08 se hidratan con consultas RLS desde fuente.js cuando
      // ya existe sesión. Aquí solo se devuelve la última copia segregada del
      // usuario para no leer el antiguo bloque global de almacen_kv.
      if (esLedgerRpc && !esPagosFactura) {
        return { key: key, value: leerLocalOpcional(cacheKey), shared: false };
      }
      var pendienteActual = pendientes().indexOf(key) !== -1 && pendienteEsDelContexto(key);
      if (window.__nubeActiva && window.__nubeCliente && !pendienteActual && !tieneMarcaDenegado(key) && !esClaveSoloDispositivo(key)) {
        try {
          var lista;
          if (esPagosFactura) {
            lista = await conTiempoLimite(leerPagosFactura(), ESPERA_NUBE_MS);
          } else if (tablaEmpresa) {
            lista = await conTiempoLimite(leerColeccionEmpresa(tablaEmpresa), ESPERA_NUBE_MS);
          } else if (tablaEmpresaLocal) {
            lista = await conTiempoLimite(leerColeccionEmpresaLocal(tablaEmpresaLocal), ESPERA_NUBE_MS);
          } else if (tablaEspecial) {
            lista = await conTiempoLimite(leerColeccionPorFila(tablaEspecial, key), ESPERA_NUBE_MS);
          } else if (key === "productos" && puedeUsarCatalogoLeerINV16()) {
            lista = await conTiempoLimite(leerProductosNubeINV16(), ESPERA_NUBE_MS);
          } else {
            var r = await conTiempoLimite(
              consultaKvPorClave(key, "value").maybeSingle(),
              ESPERA_NUBE_MS
            );
            if (r.error) throw r.error;
            if (!r.data) {
              var sinDatos = new Error("sin datos en la nube para " + key);
              sinDatos.code = "NUBE_SIN_DATOS";
              throw sinDatos;
            }
            lista = r.data.value;
            if (key === "productos") window.__catalogoFuenteINV16 = "lista-directa";
          }
          var texto = JSON.stringify(lista);
          LOCAL.set(cacheKey, texto);
          return { key: key, value: texto, shared: false };
        } catch (e) {
          // La ausencia remota es normal en un first-run. Cualquier otro error
          // se conserva: si tampoco existe caché local, loadKey debe avisarlo.
          if (!(e && e.code === "NUBE_SIN_DATOS")) falloNube = e;
          // D-19: la empresa no tiene esta lista y la del equipo salió del «modo local»: no se adopta sin preguntar.
          else if (hayCambioModoLocal(key)) return { key: key, value: null, shared: false, cambioModoLocalPendiente: true };
        }
      }
      var valorLocal = leerLocalOpcional(cacheKey);
      if (valorLocal === null && falloNube) throw falloNube;
      return { key: key, value: valorLocal, shared: false };
    },

    // Guardar: primero en el dispositivo (instantáneo y sin fallo posible),
    // y después se intenta subir. Si no sube, queda en la cola de pendientes.
    async set(key, value, _shared, opcionesP3c) {
      if (key === "historialRespaldos") {
        try {
          await guardarHistorialRespaldosIndexedDb(value);
          try { localStorage.removeItem("almacen:" + key); } catch (e) {}
          // Una versión anterior podía dejar esta clave en la cola después
          // de agotar la cuota de localStorage. IndexedDB ya la confirmó en
          // este equipo, así que retirar la marca evita que reaparezca el
          // aviso antiguo en cada recarga.
          quitarPendiente(key);
          quitarDenegado(key);
          return { key: key, value: value, shared: false, confirmadoServidor: false, pendienteSincronizacion: false };
        } catch (e) {
          // Se continúa con localStorage como fallback explícito.
        }
      }
      var tablaEmpresa = TABLAS_EMPRESA[key];
      var tablaEmpresaLocal = TABLAS_EMPRESA_LOCAL[key];
      var tablaEspecial = TABLAS_POR_FILA[key];
      var esLedgerRpc = !!LEDGERS_RPC[key];
      var cacheKey = await claveCacheLocal(key);
      var confirmadoServidor = false;
      var pendienteSincronizacion = false;

      // Qué había guardado antes en este equipo. Sirve para saber qué se ha
      // quitado y para poder dejarlo como estaba si el guardado no cabe.
      var anterior = null;
      try { anterior = LOCAL.get(cacheKey); } catch (e) { anterior = null; }

      if (key === "productos" && anterior !== value) recordarBaseProductos(anterior);
      if (key === "productos" && opcionesP3c && opcionesP3c.venta) recordarVentaProductos(opcionesP3c.venta);

      // El almacenamiento del navegador tiene un tope (unos 5 MB en total).
      // Antes se daba por hecho que guardar en local "no puede fallar"; si
      // se llenaba, saltaba el error aquí mismo y ni se guardaba ni se
      // apuntaba para subir: el cambio se perdía entero.
      var falloLocal = null;
      var soloEnMemoriaINV16 = false;
      try {
        soloEnMemoriaINV16 = LOCAL.set(cacheKey, key === "movimientos" ? copiaEquipoMovimientos5c(value) : value) === false;
      } catch (e) {
        falloLocal = e;
        try { if (anterior !== null) LOCAL.set(cacheKey, anterior); } catch (e2) {}
      }
      // INV-16 paso 5: el catálogo que solo cupo en la memoria de esta sesión se sube igual. Solo se
      // avisa con error si además no llega al servidor, porque se perdería al cerrar la página.
      if (soloEnMemoriaINV16 && (esClaveSoloDispositivo(key) || esLedgerRpc || window.__modoPruebasLocal === true)) {
        falloLocal = new Error("sin espacio en el equipo");
        falloLocal.name = "QuotaExceededError";
      }

      if (tablaEspecial && !falloLocal) anotarBorradosLocales(key, anterior, value);

      // Estas preferencias solo viven en este navegador. Se limpian también
      // de colas antiguas para que una versión previa no vuelva a intentar
      // subirlas ni muestre un aviso de sincronización pendiente.
      if (esClaveSoloDispositivo(key)) {
        quitarPendiente(key);
        quitarDenegado(key);
        if (falloLocal) throw falloLocalParaLanzarINV16(falloLocal, false);
        return { key: key, value: value, shared: false, confirmadoServidor: false, pendienteSincronizacion: false };
      }

      // Los ledgers remotos solo se escriben mediante RPC transaccional. El set
      // reactivo conserva la copia local; nunca hace upsert directo ni fallback.
      if (esLedgerRpc) {
        quitarPendiente(key);
        if (falloLocal) throw falloLocalParaLanzarINV16(falloLocal, false);
        return { key: key, value: value, shared: false, confirmadoServidor: false, pendienteSincronizacion: false };
      }

      // D-19: en «modo local» nada va a la nube ni a la cola; se apunta aparte para preguntar al entrar con sesión.
      if (window.__modoPruebasLocal === true) {
        if (!falloLocal) anotarCambioModoLocal(key, value, anterior);
        if (falloLocal) throw falloLocalParaLanzarINV16(falloLocal, false);
        return { key: key, value: value, shared: false, confirmadoServidor: false, pendienteSincronizacion: false, cambioModoLocal: true };
      }

      if (key === "productos" && opcionesP3c && opcionesP3c.forzarReintento) quitarDenegado(key);
      if (window.__nubeActiva && window.__nubeCliente) {
        var resultadoProductos = null;
        var catalogoBloqueado = false;
        var rechazoProductos = null;
        // Si el servidor rechazó esta clave por permisos hace poco no se insiste:
        // queda guardada en este equipo y se reintenta pasado el plazo.
        if (key === "productos" && denegadoVigente(key)) catalogoBloqueado = true;
        if (!denegadoVigente(key)) {
          try {
            if (tablaEmpresa) {
              await conTiempoLimite(
                encolarPorClave(key, function () { return sincronizarColeccionEmpresa(tablaEmpresa, JSON.parse(value)); }),
                ESPERA_NUBE_MS
              );
            } else if (tablaEmpresaLocal) {
              await conTiempoLimite(
                encolarPorClave(key, function () { return sincronizarColeccionEmpresaLocal(tablaEmpresaLocal, JSON.parse(value), key); }),
                ESPERA_NUBE_MS
              );
            } else if (tablaEspecial) {
              await conTiempoLimite(
                encolarPorClave(key, function () { return sincronizarColeccionPorFila(tablaEspecial, JSON.parse(value), key); }),
                ESPERA_NUBE_MS
              );
            } else {
              resultadoProductos = await encolarKv(key, function () {
                return conTiempoLimite(encolarPorClave(key, function () { return guardarBloque(key, anterior, value); }), ESPERA_NUBE_MS);
              });
            }
            quitarPendiente(key);
            quitarDenegado(key);
            confirmadoServidor = true;
          } catch (e) {
            if (key === "productos") { catalogoBloqueado = true; rechazoProductos = describirRechazoProductos(e); }
            if (esRechazoPorPermisos(e)) marcarDenegado(key, e);
            else { marcarPendiente(key, value, cacheKey); pendienteSincronizacion = true; }
          }
        }
      } else if (!window.__modoPruebasLocal) {
        marcarPendiente(key, value, cacheKey);
        pendienteSincronizacion = true;
      }

      // Si no cupo en el equipo, se avisa AHORA — pero después de haber
      // intentado subirlo, para no perderlo por partida doble.
      if (falloLocal) {
        var errorNoCabe = new Error(
          "No cabe en el almacenamiento de este equipo (" + key + "). " +
          "Suele significar que hay algo muy grande guardado, como una foto."
        );
        throw esErrorCuotaINV16(falloLocal) ? marcarErrorSinEspacioINV16(errorNoCabe, confirmadoServidor, false) : errorNoCabe;
      }
      if (soloEnMemoriaINV16 && !confirmadoServidor) {
        throw marcarErrorSinEspacioINV16(new Error(
          "No cabe en el almacenamiento de este equipo (" + key + "): el catálogo es demasiado grande para " +
          "guardarlo aquí sin conexión. El cambio sigue en esta pantalla y se subirá al volver la conexión; " +
          "no cierres la página hasta entonces."
        ), false, true);
      }
      return {
        key: key, value: value, shared: false,
        confirmadoServidor: confirmadoServidor,
        pendienteSincronizacion: pendienteSincronizacion || (pendientes().indexOf(key) !== -1 && pendienteEsDelContexto(key)),
        catalogoYaSincronizado: !!(resultadoProductos && resultadoProductos.catalogoYaSincronizado),
        catalogoBloqueado: !!catalogoBloqueado,
        rechazoProductos: rechazoProductos || null,
        productosConfirmados: !!(resultadoProductos && resultadoProductos.productosConfirmados),
        listaConfirmada: resultadoProductos && resultadoProductos.listaConfirmada,
        sinCopiaEquipo: soloEnMemoriaINV16
      };
    },

    async delete(key) {
      if (key === "historialRespaldos") {
        try { await borrarHistorialRespaldosIndexedDb(); } catch (e) {}
        try { localStorage.removeItem("almacen:" + key); } catch (e) {}
        return { key: key, deleted: true, shared: false };
      }
      var cacheKey = await claveCacheLocal(key);
      LOCAL.delete(cacheKey);
      if (window.__nubeActiva && window.__nubeCliente) {
        try {
          var tablaEmpresa = TABLAS_EMPRESA[key];
          var tablaEmpresaLocal = TABLAS_EMPRESA_LOCAL[key];
          var tablaEspecial = TABLAS_POR_FILA[key];
          if (LEDGERS_RPC[key]) {
            return { key: key, deleted: true, shared: false };
          } else if (tablaEmpresa) {
            var rEmpDel = await conTiempoLimite(window.__nubeCliente.from(tablaEmpresa).delete().neq("id", ""), ESPERA_NUBE_MS);
            if (rEmpDel.error) throw rEmpDel.error;
          } else if (tablaEmpresaLocal) {
            var rFinDel = await conTiempoLimite(window.__nubeCliente.from(tablaEmpresaLocal).delete().neq("id", ""), ESPERA_NUBE_MS);
            if (rFinDel.error) throw rFinDel.error;
          } else if (tablaEspecial && key === "movimientos") {
            // Limpiar la caché local nunca borra el historial remoto.
          } else if (tablaEspecial) {
            await conTiempoLimite(window.__nubeCliente.from(tablaEspecial).delete().neq("id", ""), ESPERA_NUBE_MS);
          } else {
            var contextoBorrado = contextoKvActual();
            if (contextoBorrado.empresaId) {
              await conTiempoLimite(
                window.__nubeCliente.from("almacen_kv")
                  .delete().eq("empresa_id", contextoBorrado.empresaId).eq("key", key),
                ESPERA_NUBE_MS
              );
            }
          }
        } catch (e) { /* el borrado local ya está hecho */ }
      }
      return { key: key, deleted: true, shared: false };
    },

    async list() {
      return { keys: LOCAL.list(), shared: false };
    }
  };
