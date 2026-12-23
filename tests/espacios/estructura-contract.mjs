import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261217065626_espacios_locales_estructura.sql"), "utf8");
const adminHardening = fs.readFileSync(path.join(root, "supabase/migrations/20261217180000_espacios_locales_admin_hardening.sql"), "utf8");
const stockNucleus = fs.readFileSync(path.join(root, "supabase/migrations/20261217230000_espacios_locales_stock_nucleo.sql"), "utf8");
const writerAdapters = fs.readFileSync(path.join(root, "supabase/migrations/20261218100000_espacios_locales_writer_adapters.sql"), "utf8");
const compatibility = fs.readFileSync(path.join(root, "supabase/migrations/20261218130000_espacios_locales_cubeta_compatibilidad.sql"), "utf8");
const transferProjection = fs.readFileSync(path.join(root, "supabase/migrations/20261218150000_espacios_locales_traspaso_proyeccion.sql"), "utf8");
const inventoryPm12 = fs.readFileSync(path.join(root, "supabase/migrations/20261218170000_espacios_locales_inventario_pm12.sql"), "utf8");
const inventoryCancelPm12 = fs.readFileSync(path.join(root, "supabase/migrations/20261218180000_espacios_locales_cancelacion_pm12.sql"), "utf8");
const source = fs.readFileSync(path.join(root, "source-recovery/fuente-recuperado.js"), "utf8");
const appSource = fs.readFileSync(path.join(root, "fuente.js"), "utf8");
const preflight = fs.readFileSync(path.join(root, "docs/plan-abc/ESPACIOS_LOCAL_QA_PREFLIGHT_IGUALDAD_2026-12-17.sql"), "utf8");
const qaSeed = fs.readFileSync(path.join(root, "supabase/qa-only/espacios-locales/01_cargar_compatibilidad_qa_a2.sql"), "utf8");
const safePlantDeletion = fs.readFileSync(path.join(root, "supabase/migrations/20261221110000_espacios_locales_eliminar_planta_segura.sql"), "utf8");
const safePlantDeletionAuthGuard = fs.readFileSync(path.join(root, "supabase/migrations/20261221120000_espacios_locales_eliminar_planta_auth_guard.sql"), "utf8");
const historyReconciliation = JSON.parse(fs.readFileSync(path.join(root, "docs/plan-abc/ESPACIOS_LOCAL_HISTORIAL_CONCILIACION_2026-12-20.json"), "utf8"));

for (const token of [
  "create table if not exists public.local_plantas",
  "create table if not exists public.local_espacios",
  "create table if not exists public.stock_espacio_saldo",
  "local_plantas_local_fk",
  "local_espacios_local_fk",
  "local_espacios_planta_scope_fk",
  "stock_espacio_saldo_espacio_scope_fk",
  "alter table public.local_plantas enable row level security",
  "alter table public.local_espacios enable row level security",
  "alter table public.stock_espacio_saldo enable row level security",
  "with (security_invoker = true)",
  "private.espacios_puede_gestionar",
  "public.crear_planta_local",
  "public.crear_espacio_local"
]) assert.ok(migration.includes(token), `Falta en la migración: ${token}`);

for (const token of [
  "planta_con_espacios_activos",
  "v_planta_id := nullif(btrim(coalesce(p_planta_id, '')), '')",
  "delete from public.stock_espacio_saldo",
  "public.actualizar_planta_local",
  "public.actualizar_espacio_local",
  "public.eliminar_espacio_local"
]) assert.ok(adminHardening.includes(token), `Falta en el endurecimiento administrativo: ${token}`);

assert.ok(!adminHardening.includes("from public.stock_ubicacion"), "El endurecimiento administrativo no puede copiar stock heredado");
assert.ok(!adminHardening.includes("insert into public.stock_espacio_saldo"), "El endurecimiento administrativo no puede sembrar saldos");

for (const token of [
  "stock_espacio_movimientos",
  "stock_espacio_operacion_detalle",
  "stock_producto_espacios",
  "stock_espacio_activacion",
  "stock_espacio_mov_operation_fk",
  "pg_advisory_xact_lock",
  "stock_espacio_no_activo",
  "public.configurar_espacio_producto",
  "public.registrar_movimiento_stock_espacio",
  "public.trasladar_stock_espacio",
  "public.revertir_operacion_stock_espacio",
  "ref_operation_id",
  "movimiento_stock_id"
]) assert.ok(stockNucleus.includes(token), `Falta en el núcleo transaccional: ${token}`);

for (const token of [
  "public.registrar_entrada_stock_espacio",
  "public.registrar_salida_stock_espacio",
  "stock_espacio_no_activo",
  "movimiento_stock_id",
  "stock_espacio_operacion_detalle"
]) assert.ok(writerAdapters.includes(token), `Falta en los adaptadores de escritores: ${token}`);

for (const token of [
  "stock_espacio_cubeta_compatibilidad",
  "stock_espacio_cubeta_active_uq",
  "PREPARACION",
  "public.configurar_espacio_cubeta",
  "espacio_cubeta_no_autorizado"
]) assert.ok(compatibility.includes(token), `Falta en la compatibilidad de cubetas: ${token}`);

for (const token of [
  "public.trasladar_stock_espacio",
  "public.stock_ubicacion",
  "public.movimientos_stock",
  "stock_insuficiente_proyeccion",
  "traslado_proyeccion_ambigua",
  "movimiento_stock_id",
  "cubeta_origen",
  "cubeta_destino"
]) assert.ok(transferProjection.includes(token), `Falta en la proyección heredada del traspaso: ${token}`);

for (const token of [
  "public.pm12_confirmar_ajuste_stock_espacios",
  "modeloStock",
  "espaciosIds",
  "stock_espacio_activacion",
  "stock_base_obsoleto",
  "stock_revision_obsoleta",
  "stock_insuficiente_proyeccion",
  "stock_espacio_operacion_detalle",
  "stock_espacio_movimientos",
  "movimiento_stock_id",
  "INVENTARIO_PM12",
  "pm12-ajuste-conteo:"
]) assert.ok(inventoryPm12.includes(token), `Falta en el contrato de inventario espacial PM12: ${token}`);

for (const token of [
  "public.pm12_cancelar_conteo_stock_espacios",
  "conteo_espacial_no_procesado",
  "reverso_sin_cobertura",
  "movimiento_ya_revertido",
  "movimiento_original_id",
  "stock_espacio_operacion_detalle",
  "stock_espacio_movimientos",
  "pm12-cancelar-conteo:"
]) assert.ok(inventoryCancelPm12.includes(token), `Falta en la cancelación espacial PM12: ${token}`);

assert.ok(!stockNucleus.includes("create or replace function public.registrar_venta_stock("), "El núcleo no debe reemplazar ventas todavía");
assert.ok(!stockNucleus.includes("from public.stock_ubicacion"), "El núcleo no puede leer el saldo heredado como autoridad");

for (const token of [
  "estructuraEspaciosIniciales",
  "crearLogicaEspaciosLocales",
  "GestionEspaciosLocal",
  "plantasLocales",
  "espaciosLocales",
  "Almacén general",
  "Piso de venta",
  "+ Crear espacio",
  "+ Crear planta",
  "permisosEspacios",
  "espaciosConsultar",
  "espaciosDesactivar",
  "espaciosReactivar",
  "espaciosEliminar",
  "leerStockEspacialActivoPM17",
  "registrar_entrada_stock_espacio",
  // INV-28 (fase 3): la salida espacial la llama el servidor desde inv28_registrar_merma.
  "inv28_registrar_merma",
  "trasladar_stock_espacio",
  "local_espacios",
  "stock_espacio_activacion"
]) assert.ok(source.includes(token), `Falta en la fuente: ${token}`);
// 21/12/2026 · prueba en QA-A2 con el local en ACTIVO: la consulta de cubetas solo trae
// espacio_id y cubeta; usar .id enviaba null a trasladar_stock_espacio y el traspaso fallaba.
assert.ok(source.includes("p_espacio_origen_id: origen.espacio_id, p_espacio_destino_id: destino.espacio_id"),
  "El traspaso espacial debe enviar el espacio_id de cada cubeta");
assert.ok(!source.includes("p_espacio_origen_id: origen.id"), "El traspaso espacial no puede enviar origen.id");

for (const token of [
  "tuvo_espacios boolean not null default true",
  "private.pm12_marcar_planta_usada",
  "public.eliminar_planta_local",
  "planta_activa_debe_desactivarse",
  "planta_con_historial",
  "planta_con_espacios",
  "PM12_ESPACIOS_ELIMINAR",
  "private.pm11_registrar_auditoria"
]) assert.ok(safePlantDeletion.includes(token), `Falta en la eliminación segura de plantas: ${token}`);
for (const token of [
  "auth.uid() is null",
  "private.la_usuario_activo()",
  "is not true",
  "using errcode = '42501'",
  "revoke all on function public.eliminar_planta_local(text) from anon"
]) assert.ok(safePlantDeletionAuthGuard.includes(token), `Falta en la guardia autenticada de eliminación de plantas: ${token}`);
for (const token of [
  "eliminarPlantaLocal",
]) assert.ok(source.includes(token), `Falta en la UI de eliminación de plantas: ${token}`);
for (const token of [
  "Solo se pueden eliminar plantas nuevas nunca utilizadas.",
  "Planta eliminada."
]) assert.ok(appSource.includes(token), `Falta en la UI de eliminación de plantas: ${token}`);

assert.ok(!migration.includes("grant insert on public.local_plantas to authenticated"));
assert.ok(!migration.includes("grant update on public.local_espacios to authenticated"));
assert.ok(!migration.includes("select distinct 'legacy:'"), "La migración estructural no debe sembrar espacios heredados");
assert.ok(!migration.includes("from public.stock_ubicacion s"), "La migración estructural no debe copiar saldos heredados");
assert.ok(!migration.includes("on conflict (empresa_id,local_id,espacio_id,producto_id) do update"), "La migración estructural no debe sobrescribir saldos");

for (const token of [
  "set transaction read only",
  "public.stock_ubicacion",
  "public.stock_espacio_saldo",
  "cantidad_legado",
  "cantidad_espacio",
  "precision_legado",
  "precision_espacio",
  "rollback;"
]) assert.ok(preflight.includes(token), `Falta en el preflight: ${token}`);

assert.ok(!/\b(insert|update|delete|truncate|alter|drop)\s+(into\s+)?public\./i.test(preflight), "El preflight no puede escribir en tablas públicas");

for (const token of [
  "QA-EMP-A",
  "QA-A2",
  "and id = 'QA-A2'",
  "and activo",
  "Almacén general",
  "Piso de venta",
  "legacy:QA-EMP-A:QA-A2:almacen-general",
  "legacy:QA-EMP-A:QA-A2:piso-venta",
  "on conflict (empresa_id, local_id, espacio_id, producto_id) do nothing",
  "where s.empresa_id = 'QA-EMP-A'",
  "and s.local_id = 'QA-A2'"
]) assert.ok(qaSeed.includes(token), `Falta en la carga QA acotada: ${token}`);

assert.ok(!/on conflict[\s\S]*do update/i.test(qaSeed), "La carga QA no puede sobrescribir saldos existentes");

assert.equal(historyReconciliation.schema, "la-suite-espacios-historial-conciliacion-v1");
assert.equal(historyReconciliation.repository_migrations.length, 23, "La conciliación debe cubrir las 23 migraciones del paquete espacial");
for (const entry of historyReconciliation.repository_migrations) {
  const migrationPath = path.join(root, "supabase/migrations", entry.file);
  assert.ok(fs.existsSync(migrationPath), `Falta la migración registrada en la conciliación: ${entry.file}`);
  const actualHash = (await import("node:crypto")).createHash("sha256").update(fs.readFileSync(migrationPath)).digest("hex");
  assert.equal(actualHash, entry.sha256, `La huella de la migración no coincide: ${entry.file}`);
  assert.ok(entry.qa_versions.length > 0, `Falta la versión real de QA: ${entry.file}`);
}
console.log("estructura de espacios: contrato estático correcto");
