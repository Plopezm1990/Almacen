-- Comprobación previa de Q29 (solo lectura). Todas las columnas deben salir a true.
select
  to_regprocedure('public.abc_revertir_pago_encargo_caja(text,text,text,text,uuid)') is not null
    as d05_aplicada,
  to_regprocedure('private.d05_sesion_caja_terminal(text,text,uuid)') is not null
    as d05_auxiliar_de_caja_presente,
  to_regprocedure('private.pm06_puede_gestionar_finanzas()') is not null
    and to_regprocedure('private.pm08_validar_dinero(numeric,boolean,boolean)') is not null
    and to_regprocedure('private.pm08_bloquear_operation_id(text)') is not null
    as auxiliares_pm_presentes,
  to_regclass('private.g1_operation_ids_global') is not null
    as registro_global_de_operaciones_presente,
  to_regprocedure('public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid)') is null
    as q29_no_aplicada;
