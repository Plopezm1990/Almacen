import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261217065626_espacios_locales_estructura.sql"), "utf8");
const source = fs.readFileSync(path.join(root, "source-recovery/fuente-recuperado.js"), "utf8");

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
  "public.crear_espacio_local",
  "almacen-general",
  "piso-venta",
  "Almacén general",
  "Piso de venta"
]) assert.ok(migration.includes(token), `Falta en la migración: ${token}`);

for (const token of [
  "estructuraEspaciosIniciales",
  "crearLogicaEspaciosLocales",
  "GestionEspaciosLocal",
  "plantasLocales",
  "espaciosLocales",
  "Almacén general",
  "Piso de venta",
  "+ Crear espacio",
  "+ Crear planta"
]) assert.ok(source.includes(token), `Falta en la fuente: ${token}`);

assert.ok(!migration.includes("grant insert on public.local_plantas to authenticated"));
assert.ok(!migration.includes("grant update on public.local_espacios to authenticated"));
console.log("estructura de espacios: contrato estático correcto");
