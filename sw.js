// sw.js — Service worker de L&A Suite.
// 1) Avisos push: recibe el aviso del servidor y lo muestra, aunque la app esté cerrada.
// 2) Arranque sin red (AP-5E, AP-91): guarda una copia de los archivos de la propia app para que la
//    app instalada abra aunque no haya conexión.
//    · Al navegar (abrir la app): primero la red; sin red, la copia guardada de la página.
//    · Archivos con versión (?v=…): salen de la copia; si no están, se descargan y se guardan.
//      Cada publicación cambia la versión, así que nunca se sirve un archivo viejo.
//    · Resto de archivos de la app: primero la red; sin red, la última copia.
//    · Primera visita: la página se cargó antes de que este trabajador mandara, así que le pasa la
//      lista de archivos que cargó (mensaje «guardar-archivos-5e») y aquí se guardan.
//    · Nunca se tocan otras webs (Supabase incluido) ni lo que no sea GET: los datos van siempre
//      a la red y la copia solo lleva el programa, no datos del negocio.
// Contrato: tests/rediseno/ap5e-partir-fuente-contract.mjs y tests/rediseno/ap5e-documentos-runtime.mjs

const COPIA_SIN_RED = "la-suite-sin-red-ap5e-20270101";
const PAGINA_ENTRADA = "/index.html";

self.addEventListener("install", function (evento) {
  evento.waitUntil(
    caches.open(COPIA_SIN_RED)
      .then(function (copia) { return copia.add(PAGINA_ENTRADA); })
      .catch(function () { /* sin red al instalar: se guardará en la primera visita */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (evento) {
  evento.waitUntil(
    caches.keys()
      .then(function (nombres) {
        return Promise.all(nombres
          .filter(function (nombre) { return nombre.indexOf("la-suite-sin-red-") === 0 && nombre !== COPIA_SIN_RED; })
          .map(function (nombre) { return caches.delete(nombre); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function guardable(respuesta) {
  return !!respuesta && respuesta.ok && respuesta.type === "basic";
}

// Quita de la copia las otras versiones del mismo archivo (mismo camino, otro ?v=).
function borrarVersionesViejas(copia, url) {
  return copia.keys().then(function (peticiones) {
    return Promise.all(peticiones
      .filter(function (p) { const otra = new URL(p.url); return otra.pathname === url.pathname && otra.search !== url.search; })
      .map(function (p) { return copia.delete(p); }));
  });
}

function guardar(peticion, respuesta, url) {
  if (!guardable(respuesta)) return Promise.resolve();
  const copiaRespuesta = respuesta.clone();
  return caches.open(COPIA_SIN_RED).then(function (copia) {
    const previo = url.searchParams.has("v") ? borrarVersionesViejas(copia, url) : Promise.resolve();
    return previo.then(function () { return copia.put(peticion, copiaRespuesta); });
  }).catch(function () { /* copia llena o no disponible: la app sigue con la red */ });
}

// Solo archivos de la propia app: mismo origen, sin funciones de Netlify.
function esDeLaApp(url) {
  return url.origin === self.location.origin && url.pathname.indexOf("/.netlify/") !== 0;
}

self.addEventListener("message", function (evento) {
  const datos = evento.data || {};
  if (datos.tipo !== "guardar-archivos-5e" || !Array.isArray(datos.urls)) return;
  const urls = datos.urls.slice(0, 300).map(function (u) {
    try { return new URL(u, self.location.origin); } catch (e) { return null; }
  }).filter(function (url) { return url && esDeLaApp(url); });
  evento.waitUntil(caches.open(COPIA_SIN_RED).then(function (copia) {
    return Promise.all(urls.map(function (url) {
      return copia.match(url.href).then(function (ya) {
        if (ya) return undefined;
        const peticion = new Request(url.href);
        return fetch(peticion).then(function (respuesta) { return guardar(peticion, respuesta, url); }).catch(function () {});
      });
    }));
  }).catch(function () {}));
});

function redPrimero(peticion, url, evento, respaldo) {
  return fetch(peticion).then(function (respuesta) {
    evento.waitUntil(guardar(peticion, respuesta, url));
    return respuesta;
  }).catch(function (error) {
    return caches.open(COPIA_SIN_RED)
      .then(function (copia) { return copia.match(peticion).then(function (r) { return r || (respaldo ? copia.match(respaldo) : undefined); }); })
      .then(function (r) { if (r) return r; throw error; });
  });
}

function copiaPrimero(peticion, url, evento) {
  return caches.open(COPIA_SIN_RED).then(function (copia) {
    return copia.match(peticion).then(function (guardada) {
      if (guardada) return guardada;
      return fetch(peticion).then(function (respuesta) {
        evento.waitUntil(guardar(peticion, respuesta, url));
        return respuesta;
      });
    });
  });
}

self.addEventListener("fetch", function (evento) {
  const peticion = evento.request;
  if (peticion.method !== "GET") return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/.netlify/") === 0) return;
  if (peticion.mode === "navigate") {
    evento.respondWith(redPrimero(peticion, url, evento, PAGINA_ENTRADA));
    return;
  }
  if (url.searchParams.has("v")) {
    evento.respondWith(copiaPrimero(peticion, url, evento));
    return;
  }
  evento.respondWith(redPrimero(peticion, url, evento));
});

self.addEventListener("push", function (evento) {
  let datos = { titulo: "L&A Suite", cuerpo: "Tienes una notificación nueva.", url: "/" };
  try {
    if (evento.data) datos = { ...datos, ...evento.data.json() };
  } catch (e) {
    // Si el payload no viene en JSON válido, se muestra el mensaje genérico de arriba.
  }

  evento.waitUntil(
    self.registration.showNotification(datos.titulo, {
      body: datos.cuerpo,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: datos.url || "/" },
    })
  );
});

// Al tocar la notificación, se abre (o se enfoca, si ya estaba abierta) la app.
self.addEventListener("notificationclick", function (evento) {
  evento.notification.close();
  const url = (evento.notification.data && evento.notification.data.url) || "/";
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (listaClientes) {
      for (const cliente of listaClientes) {
        if (cliente.url.includes(self.location.origin) && "focus" in cliente) {
          return cliente.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
