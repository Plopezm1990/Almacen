"""Arma APLICAR_VERIFACTU_PRODUCCION.sql: las 15 migraciones VERI*FACTU (fase 2 a paso 6d-5) en una sola
transacción para la base de producción, con estos cambios respecto a QA:

  * fase 4: sin la dirección del trabajador de QA (la función devuelve null), sin token de QA en Vault
    y sin el barrido de pruebas de cada minuto;
  * al final: solo_produccion = verdadero (nada va a pruebas; un negocio sin activar no genera registros
    ni QR VERI*FACTU) y comprobaciones de que todo queda apagado.

Uso: python3 armar_paquete.py <huella_antes> <huella_despues>
Las huellas son md5 de las funciones de public y private, tomadas en el ensayo (ver el LEEME)."""
import pathlib, sys, re

RAIZ = pathlib.Path(__file__).resolve().parents[3]
MIG = RAIZ / 'supabase' / 'migrations'
SALIDA = pathlib.Path(__file__).resolve().parent / 'APLICAR_VERIFACTU_PRODUCCION.sql'
ARCHIVOS = [
    '20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql',
    '20261219120000_abc_verifactu_f3_cola_envio_qa.sql',
    '20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql',
    '20261219140000_abc_verifactu_f3c_panel_qa.sql',
    '20261219150000_abc_verifactu_f4_envio_automatico_qa.sql',
    '20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql',
    '20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql',
    '20261219180000_abc_verifactu_f6a_qr_ticket_qa.sql',
    '20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql',
    '20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql',
    '20261219210000_abc_verifactu_f6d_produccion_barreras.sql',
    '20261219220000_abc_verifactu_f6d2_produccion_panel.sql',
    '20261219230000_abc_verifactu_f6d3_qr_auto_produccion.sql',
    '20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql',
    '20261219236000_abc_verifactu_f6d5_exportar_produccion.sql',
]

HUELLA = """(select pg_catalog.md5(pg_catalog.string_agg(pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)), ',' order by p.oid::regprocedure::text collate "C"))
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p'))"""


def reemplazar(texto, viejo, nuevo, archivo):
    if texto.count(viejo) != 1:
        sys.exit(f'{archivo}: el texto a cambiar no aparece una sola vez: {viejo[:60]!r}')
    return texto.replace(viejo, nuevo)


def variante(nombre, texto):
    if 'f4_envio_automatico' in nombre:
        texto = reemplazar(texto,
            "as $$ select 'https://qjqorixtkilwsndqayyx.supabase.co/functions/v1/verifactu-worker-qa'::text $$;",
            "as $$ select null::text $$; -- producción: no hay trabajador de pruebas", nombre)
        a = texto.index("do $$\nbegin\n  if not exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_qa_auto_token')")
        b = texto.index('end $$;', a) + len('end $$;')
        texto = texto[:a] + '-- producción: sin token del envío automático de pruebas.' + texto[b:]
        texto = reemplazar(texto,
            "select cron.schedule('verifactu-qa-barrido', '* * * * *', 'select private.abc_verifactu_qa_barrido()');",
            "-- producción: sin barrido de pruebas.", nombre)
    if re.search(r'qjqorixtkilwsndqayyx|verifactu-worker-qa', re.sub(r'--[^\n]*', '', texto)):
        sys.exit(f'{nombre}: queda una referencia a QA fuera de los comentarios')
    return texto


def main():
    if len(sys.argv) != 3 or not all(re.fullmatch(r'[0-9a-f]{32}', h) for h in sys.argv[1:]):
        sys.exit(__doc__)
    antes, despues = sys.argv[1:]
    partes = [f"""-- D6 · VERI*FACTU propio · llevar el motor a producción con todo apagado (paso 6d-3 del plan).
-- Generado por armar_paquete.py a partir de las migraciones del repositorio; no editar a mano.
-- Una sola transacción: si cualquier comprobación falla, no se aplica nada.
-- No envía nada a la AEAT, no activa ningún negocio, no enciende el interruptor y no guarda
-- certificados ni datos de ningún negocio.

begin;

do $$
begin
  -- Candado: solo se aplica una vez y sobre la producción ensayada.
  if pg_catalog.to_regclass('public.abc_verifactu_registros') is not null then
    raise exception 'VERIFACTU_PRODUCCION: ya aplicado (existe public.abc_verifactu_registros)';
  end if;
  if {HUELLA} is distinct from '{antes}' then
    raise exception 'VERIFACTU_PRODUCCION: las funciones de producción han cambiado desde el ensayo; repetir el ensayo';
  end if;
end $$;
"""]
    for nombre in ARCHIVOS:
        texto = (MIG / nombre).read_text()
        partes.append(f'\n-- ===== {nombre} =====\n' + variante(nombre, texto))
    partes.append(f"""
-- ===== Cierre: base solo de producción y comprobaciones =====
update private.abc_verifactu_produccion set solo_produccion = true where id;

do $$
begin
  if not coalesce((select p.solo_produccion and not p.activo from private.abc_verifactu_produccion p where p.id), false)
     or exists (select 1 from private.abc_verifactu_obligados_produccion)
     or exists (select 1 from public.abc_verifactu_registros)
     or exists (select 1 from vault.decrypted_secrets s where s.name in ('verifactu_qa_auto_token', 'verifactu_prod_url_trabajador', 'verifactu_prod_clave_publica'))
     or not exists (select 1 from vault.decrypted_secrets s where s.name = 'verifactu_prod_auto_token')
     or private.abc_verifactu_qa_url_trabajador() is not null
     or private.abc_verifactu_prod_auto_configurado() then
    raise exception 'VERIFACTU_PRODUCCION: el estado final no es el esperado (todo apagado y sin configurar)';
  end if;
  if {HUELLA} is distinct from '{despues}' then
    raise exception 'VERIFACTU_PRODUCCION: las funciones no quedan como en el ensayo';
  end if;
end $$;

commit;
""")
    SALIDA.write_text(''.join(partes))
    print(SALIDA, sum(len(p) for p in partes), 'caracteres')


main()
