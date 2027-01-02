// Núcleo de la función avisos-diarios (fase 6 de inventario, entrega 2).
// No depende de Deno: index.ts le pasa la base (db) y el envío (enviar), y las pruebas le pasan unos falsos.
import { filterRecipientSubscriptions } from "../_shared/tenant-scope.js";

export const ROLES_RESUMEN = ["Propietario", "Encargado"];

function responder(status, body) {
  return { status, body };
}

async function guardar(db, token, aviso, resultado) {
  try {
    await db.rpc("inv_avisos_diarios_resultado", {
      p_token: token,
      p_empresa_id: aviso.empresa_id,
      p_local_id: aviso.local_id,
      p_fecha: aviso.fecha,
      p_resultado: resultado,
    });
  } catch {
    // Guardar el resultado es informativo: no para el resto.
  }
}

async function enviarLocal({ db, enviar, aviso, suscripciones, perfiles }) {
  if (!(await db.localActivo(aviso.empresa_id, aviso.local_id))) {
    return { enviados: 0, caducados: 0, fallidos: 0, destinatarios: 0, motivo: "LOCAL_INACTIVO" };
  }
  const ids = [...new Set(suscripciones.map((s) => s.user_id))];
  const membresias = ids.length ? await db.membresias(ids, aviso.empresa_id) : [];
  const destinatarios = filterRecipientSubscriptions({
    subscriptions: suscripciones,
    profiles: perfiles,
    memberships: membresias,
    empresaId: aviso.empresa_id,
    localId: aviso.local_id,
    allowedRoles: ROLES_RESUMEN,
  });
  const payload = JSON.stringify({ titulo: String(aviso.titulo || "Resumen del día").slice(0, 80), cuerpo: String(aviso.cuerpo || "").slice(0, 400), url: "/" });
  let enviados = 0;
  let fallidos = 0;
  const caducados = [];
  await Promise.all(destinatarios.map(async (s) => {
    try {
      await enviar(s, payload);
      enviados++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) caducados.push(s.endpoint);
      else fallidos++;
    }
  }));
  if (caducados.length) await db.borrarSuscripciones(caducados);
  return { enviados, caducados: caducados.length, fallidos, destinatarios: destinatarios.length };
}

export async function procesarAvisosDiarios({ token, db, enviar }) {
  if (typeof token !== "string" || token.length < 32) return responder(401, { ok: false, error: "Falta la clave del aviso." });
  const { data, error } = await db.rpc("inv_avisos_diarios_reclamar", { p_token: token });
  if (error) return responder(500, { ok: false, error: "No se pudieron leer los avisos." });
  if (!data || data.ok !== true) return responder(401, { ok: false, error: "Clave del aviso no válida." });
  const avisos = Array.isArray(data.avisos) ? data.avisos : [];
  if (!avisos.length) return responder(200, { ok: true, locales: 0, enviados: 0 });

  const todas = ((await db.suscripciones()) || []).filter((s) => s && s.user_id);
  const ids = [...new Set(todas.map((s) => s.user_id))];
  const perfiles = ids.length ? await db.perfiles(ids) : [];

  let enviados = 0;
  for (const aviso of avisos) {
    let resultado;
    try {
      resultado = await enviarLocal({ db, enviar, aviso, suscripciones: todas, perfiles });
    } catch {
      resultado = { enviados: 0, caducados: 0, fallidos: 0, destinatarios: 0, motivo: "ERROR" };
    }
    enviados += resultado.enviados;
    await guardar(db, token, aviso, resultado);
  }
  return responder(200, { ok: true, locales: avisos.length, enviados });
}
