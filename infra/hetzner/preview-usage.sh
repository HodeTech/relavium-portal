#!/bin/sh
# Read-only. Run through the pinned operator session on the Helsinki host.
set -eu
test "$(hostname -s)" = catalog-prod-01 || { echo 'Unexpected host' >&2; exit 1; }
date -u
nproc
free -m
df -h / /opt/relavium-previews /var/lib
systemctl show previews.slice -p ActiveState -p CPUQuotaPerSecUSec -p MemoryCurrent \
  -p MemoryPeak -p MemoryHigh -p MemoryMax -p TasksCurrent -p TasksMax

missing=0
counters() {
  for metric in cpu.stat memory.events memory.pressure pids.current pids.events; do
    report="$1/$metric"
    printf '%s\n' "$report"
    if [ -r "$report" ]; then
      cat "$report"
    else
      echo 'Counter unavailable' >&2
      missing=1
    fi
  done
}
slice=/sys/fs/cgroup/previews.slice
counters "$slice"
for expected in relavium-portal-preview uptimefinch-preview uptimefinch-test-management uptimefinch-test-workforce; do
  if [ ! -d "$slice/$expected.service" ]; then
    printf 'Missing preview accounting for %s\n' "$expected" >&2
    missing=1
  fi
done
for unit in caddy.service "$slice"/*.service; do
  if [ "$unit" != caddy.service ] && [ ! -d "$unit" ]; then
    echo 'No preview unit accounting found' >&2
    missing=1
    continue
  fi
  systemctl show "${unit##*/}" -p Id -p ActiveState -p Slice -p MemoryCurrent \
    -p MemoryMax -p CPUQuotaPerSecUSec -p TasksCurrent -p TasksMax
  if [ "$unit" != caddy.service ]; then counters "$unit"; fi
done

# Include retained releases, the earlier reader if present, and persistent commercial state.
for root in /opt/relavium-previews/website /opt/relavium-previews/catalog \
  /opt/relavium-previews/portal /opt/relavium-previews/uptimefinch \
  /opt/relavium-previews/uptimefinch-commercial /opt/relavium-previews/statustide \
  /var/lib/uptimefinch-helsinki /var/lib/uptimefinch-helsinki-workforce; do
  if [ -d "$root" ]; then
    du -skx "$root"
  else
    printf 'No directory at %s\n' "$root"
    case "$root" in
      */statustide|*/website|*/catalog) ;; # Optional snapshots and earlier reader.
      *) missing=1 ;;
    esac
  fi
done
exit "$missing"
