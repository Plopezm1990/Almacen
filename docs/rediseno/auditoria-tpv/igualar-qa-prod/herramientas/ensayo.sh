#!/bin/bash
# Ensayo: copia de producción + B1,B2,B5,B6,B7 ; copia de QA + B3,B4,B5
D=/tmp/claude-0/s/355538038446/scratchpad/igual
PSQL="psql -h /tmp -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
bash $D/reset.sh ensayo_prod; bash $D/reset.sh ensayo_qa
$PSQL -d ensayo_prod -f $D/prod_build.sql > $D/e_build_p.log 2>&1 || { echo BUILD_P_FALLA; tail $D/e_build_p.log; exit 1; }
$PSQL -d ensayo_qa -f $D/qa_build.sql > $D/e_build_q.log 2>&1 || { echo BUILD_Q_FALLA; tail $D/e_build_q.log; exit 1; }
for b in B1_tpv_caja_a_produccion B2_funciones_nuevas_a_produccion B5_permisos_tablas_ambos B6_comentarios_a_produccion B7_retirar_legado_produccion; do
  $PSQL -d ensayo_prod -f $D/bloques/$b.sql > $D/e_$b.log 2>&1 && echo "OK prod $b" || { echo "FALLA prod $b"; grep -m3 -B2 ERROR $D/e_$b.log; exit 1; }
done
for b in B3_base_reforzada_a_qa B4_nombres_en_qa B5_permisos_tablas_ambos; do
  $PSQL -d ensayo_qa -f $D/bloques/$b.sql > $D/e_q_$b.log 2>&1 && echo "OK qa $b" || { echo "FALLA qa $b"; grep -m3 -B2 ERROR $D/e_q_$b.log; exit 1; }
done
bash $D/foto.sh ensayo_prod eprod; bash $D/foto.sh ensayo_qa eqa
