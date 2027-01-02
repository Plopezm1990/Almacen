-- Índices para las referencias compuestas usadas en equipo, contratos y turnos.
create index if not exists cp_asignaciones_empresa_empleado
  on public.cp_asignaciones(empresa_id,empleado_id);
create index if not exists cp_asignaciones_empresa_local
  on public.cp_asignaciones(empresa_id,local_id);
create index if not exists cp_asignaciones_local
  on public.cp_asignaciones(local_id);
create index if not exists cp_asignaciones_plantilla
  on public.cp_asignaciones(plantilla_id);
create index if not exists cp_contrato_historial_contrato
  on public.cp_contrato_historial(contrato_id);
create index if not exists cp_contrato_historial_empleado
  on public.cp_contrato_historial(empresa_id,empleado_id);
create index if not exists cp_cuadrantes_local
  on public.cp_cuadrantes(local_id);
create index if not exists cp_empleado_local_empleado
  on public.cp_empleado_local(empresa_id,empleado_id);
create index if not exists cp_necesidades_local
  on public.cp_necesidades(local_id);

