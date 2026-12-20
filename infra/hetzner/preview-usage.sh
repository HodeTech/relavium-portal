#!/bin/sh
# Run on the Helsinki host through the pinned operator connection. No files are changed.
set -eu
test "$(hostname -s)" = catalog-prod-01 || { echo 'Unexpected host' >&2; exit 1; }
date -u
nproc
free -m
df -h / /opt/relavium-previews
systemctl show previews.slice -p ActiveState -p CPUQuotaPerSecUSec -p MemoryCurrent \
  -p MemoryPeak -p MemoryHigh -p MemoryMax -p TasksCurrent -p TasksMax
for unit in caddy.service /sys/fs/cgroup/previews.slice/*.service; do
  if [ "$unit" != caddy.service ] && [ ! -d "$unit" ]; then
    echo 'No preview unit accounting found' >&2
    exit 1
  fi
  systemctl show "${unit##*/}" -p Id -p ActiveState -p Slice -p MemoryCurrent \
    -p MemoryMax -p CPUQuotaPerSecUSec -p TasksCurrent -p TasksMax
done
# Include any other preview units in the aggregate, without listing command lines.
for metric in cpu.stat memory.events pids.current pids.events; do
  report="/sys/fs/cgroup/previews.slice/$metric"
  if [ -r "$report" ]; then
    printf '%s\n' "$metric"
    cat "$report"
  fi
done
for app in website catalog portal uptimefinch uptimefinch-commercial; do
  root="/opt/relavium-previews/$app"
  if [ -d "$root" ]; then
    du -skx "$root"
  fi
done
