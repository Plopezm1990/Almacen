B=/usr/lib/postgresql/17/bin
mkdir -p /tmp/audpg && chown postgres /tmp/audpg
su postgres -c "[ -d /tmp/audpg/d ] || $B/initdb -D /tmp/audpg/d -A trust >/dev/null; $B/pg_ctl -D /tmp/audpg/d -o '-p 5499 -k /tmp/audpg -c listen_addresses=' -l /tmp/audpg/log -w start >/dev/null"
P="psql -h /tmp/audpg -p 5499 -U postgres -qAt"
$P -c "drop database if exists s" -c "create database s"
$P -d s -f base.sql >/dev/null 2>err.txt; head -3 err.txt
U="set sim.uid='00000000-0000-4000-8000-000000000001';"
$P -d s -c "insert into stock_ubicacion(empresa_id,local_id,producto_id,piso) values('E1','L1','X',30)"
for i in $(seq 1 50); do $P -d s -c "$U select 'ok' from (select registrar_venta_stock('c$i','E1','L1','X',1,'{}')) q" > c$i.out 2>&1 & done; wait
echo "50 ventas a la vez con 30 en stock: ok=$(cat c*.out | grep -c '^ok') rechazadas=$(cat c*.out | grep -c stock_insuf) stock=$($P -d s -c 'select piso+almacen from stock_ubicacion') movimientos=$($P -d s -c 'select count(*),sum(delta_total) from movimientos_stock')"
$P -d s -c "update stock_ubicacion set piso=30"
for i in $(seq 1 20); do $P -d s -c "$U select 'ok' from (select registrar_venta_stock('misma','E1','L1','X',1,'{}')) q" > d$i.out 2>&1 & done; wait
echo "la misma venta 20 veces a la vez: respuestas ok=$(cat d*.out | grep -c '^ok') stock=$($P -d s -c 'select piso+almacen from stock_ubicacion')"
su postgres -c "$B/pg_ctl -D /tmp/audpg/d -m fast stop >/dev/null"
