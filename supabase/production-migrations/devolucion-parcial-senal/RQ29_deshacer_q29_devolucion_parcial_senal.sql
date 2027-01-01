-- Deshacer Q29 (devolución parcial de la señal). Quita solo la función nueva.
-- Los reversos parciales ya apuntados en pagos_encargo y caja_operaciones NO se borran: son dinero que ya salió.
drop function if exists public.abc_devolver_parte_pago_encargo_caja(text,text,text,numeric,text,uuid);
