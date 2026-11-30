(function () {
  "use strict";

  // Puerta única de arranque (H-56, 30/11/2026). Se carga la PRIMERA, antes que cualquier otro script.
  //
  // Guarda como dato qué RPC de solo lectura puede llamar el arranque antes de que se valide la instalación. La barrera temprana
  // de reset-pruebas-preview.js la consulta; si este archivo no carga, la barrera no deja pasar ningún RPC (falla cerrado).
  //
  // Por qué existe: el 29-30/11/2026 la barrera llevaba la lista escrita en una expresión regular y bloqueó mfa_politica_leer,
  // que la comprobación del segundo factor necesitaba al abrir (H-54). Añadir una lectura al arranque obliga ahora a declararla
  // aquí, y el contrato tests/rediseno/h55-arranque-contrato.mjs exige que toda llamada del arranque esté clasificada.
  //
  // Solo lecturas: un RPC que escribe NUNCA se registra aquí; espera a instalacionValidada().
  if (typeof window === "undefined" || window.LaArranque) return;

  var NOMBRE_VALIDO = /^[a-z][a-z0-9_]*$/;
  var RUTA_RPC = /^\/rest\/v1\/rpc\/([A-Za-z0-9_]+)\/?$/;
  var permitidas = Object.create(null);

  function registrarLecturaPermitida(nombre) {
    if (typeof nombre !== "string" || !NOMBRE_VALIDO.test(nombre)) throw new Error("RPC_NO_VALIDO");
    permitidas[nombre] = true;
  }

  function rpcLecturaPermitido(pathname) {
    var m = RUTA_RPC.exec(String(pathname || ""));
    return !!(m && permitidas[m[1].toLowerCase()] === true);
  }

  function instalacionValidada() {
    return window.__instalacionSyncPermitida === true;
  }

  // Lecturas que el arranque necesita antes de validar la instalación.
  registrarLecturaPermitida("obtener_generacion_instalacion");
  registrarLecturaPermitida("obtener_contexto_operativo");
  registrarLecturaPermitida("mfa_politica_leer");
  // H-58: respaldo de ui-context-bridge.js cuando la validación tarda más de 10 s y no hay copia local. Antes la barrera lo
  // rechazaba siempre y el respaldo nunca llegaba al servidor. Solo lee (comprobado en producción el 30/11/2026: ni esta función
  // ni obtener_estado_instalacion, a la que llama, escriben); la respuesta no se guarda en localStorage hasta validar.
  registrarLecturaPermitida("obtener_contexto_instalacion_ui");

  var api = Object.freeze({
    registrarLecturaPermitida: registrarLecturaPermitida,
    rpcLecturaPermitido: rpcLecturaPermitido,
    instalacionValidada: instalacionValidada
  });
  try {
    Object.defineProperty(window, "LaArranque", { value: api, writable: false, configurable: false, enumerable: true });
  } catch (e) {
    window.LaArranque = api;
  }
})();
