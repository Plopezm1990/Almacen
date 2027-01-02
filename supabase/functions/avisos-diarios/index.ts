// Función avisos-diarios (fase 6 de inventario, entrega 2).
// La llama la tarea programada de la base (pg_cron + pg_net) con la clave de Vault en x-avisos-token.
// Se despliega sin JWT: la clave la comprueba la base en inv_avisos_diarios_reclamar.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { procesarAvisosDiarios } from "./nucleo.mjs";

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Método no permitido." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) return json(500, { ok: false, error: "Configuración del servidor incompleta." });
  if (!vapidPublic || !vapidPrivate) return json(500, { ok: false, error: "Notificaciones push no configuradas." });

  const token = req.headers.get("x-avisos-token") || "";
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails("mailto:admin@chocoloyos.local", vapidPublic, vapidPrivate);

  const db = {
    rpc: (nombre: string, args: Record<string, unknown>) => admin.rpc(nombre, args),
    async localActivo(empresaId: string, localId: string) {
      const { data } = await admin.from("locales").select("id,empresa_id,activo").eq("id", localId).maybeSingle();
      return !!data && data.activo === true && data.empresa_id === empresaId;
    },
    async suscripciones() {
      const { data, error } = await admin.from("suscripciones_push").select("endpoint,p256dh,auth,user_id");
      if (error) throw new Error("suscripciones");
      return data || [];
    },
    async perfiles(ids: string[]) {
      const { data, error } = await admin.from("perfiles").select("user_id,activo").in("user_id", ids);
      if (error) throw new Error("perfiles");
      return data || [];
    },
    async membresias(ids: string[], empresaId: string) {
      const { data, error } = await admin
        .from("membresias_usuario")
        .select("user_id,empresa_id,local_id,todos_locales,rol,activo")
        .in("user_id", ids)
        .eq("empresa_id", empresaId)
        .eq("activo", true);
      if (error) throw new Error("membresias");
      return data || [];
    },
    async borrarSuscripciones(endpoints: string[]) {
      await admin.from("suscripciones_push").delete().in("endpoint", endpoints);
    },
  };

  try {
    const r = await procesarAvisosDiarios({
      token,
      db,
      enviar: (s: any, payload: string) =>
        webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload),
    });
    return json(r.status, r.body);
  } catch {
    return json(500, { ok: false, error: "Error inesperado enviando los avisos." });
  }
});
