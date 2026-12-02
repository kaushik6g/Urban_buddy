#!/usr/bin/env bash
# Run only against the disposable database created by the fresh-install job.
set -euo pipefail
report=$(psql -XAtc 'select gen_random_uuid()')
result=$(mktemp)
trap 'rm -f "$result"' EXIT

coproc WRITER { psql -XAtq -v ON_ERROR_STOP=1 -v report="$report"; }
writer_pid=$WRITER_PID
send_sql() { printf '%s\n' "$1" >&"${WRITER[1]}"; }
send_sql "begin;
insert into public.communities(id,name,code) values(:'report','Race test',:'report');
insert into public.users(id,name,email,password,community_id)
  values(:'report','Race test',:'report' || '@example.invalid','fixture',:'report');
insert into public.complaints(id,title,description,category,latitude,longitude,created_by)
  values(:'report','Delayed commit','Fixture','Other',0,0,:'report');
select 'inserted';"
read -rt 15 -u "${WRITER[0]}" ready
[[ "$ready" == inserted ]]
# An ordinary read sees no row while the accepted insert is still in flight.
[[ $(psql -XAtc "select count(*) from public.complaints where id='$report'") == 0 ]]
PGAPPNAME=urbanbuddy-reconcile-test PGOPTIONS='-c statement_timeout=15000' \
  psql -XAtq -v ON_ERROR_STOP=1 -c "select public.reconcile_report_write('$report')" >"$result" &
reader_pid=$!
for ((i=0; i<50; i++)); do
  waiting=$(psql -XAtc "select count(*) from pg_stat_activity where application_name='urbanbuddy-reconcile-test' and wait_event='advisory'")
  [[ "$waiting" == 1 ]] && break
  sleep 0.1
done
[[ "$waiting" == 1 ]]
send_sql 'commit;'
send_sql '\q'
wait "$writer_pid"
wait "$reader_pid"
[[ $(cat "$result") == t ]]
