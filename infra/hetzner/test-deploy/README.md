# Helsinki test receiver

This directory belongs to the Portal repository and holds the shared operator configuration.
Application workflows cannot update it. The [test runbook](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test)
covers the manual GitHub release and operator rollback. No release is triggered by a push.
Use a distinct environment per repository. For Portal require the private repository,
a single `Master` branch policy on `helsinki-test` and the [owner's exact revision approval](../../../docs/decisions/0011-portal-test-delivery.md).
The owner deferred branch protection. Other repositories retain their own policies.
Verify dated host authority before installation, connection or dispatch.
P00-08 alone covers the offline tests.

| Repository | SSH identity | Release parent under `/opt/relavium-previews/` | Authorized content |
| --- | --- | --- | --- |
| HodeTech/Relavium | `test-website` | `website` | Static website validated by the installed website unpacker |
| HodeTech/relavium-catalog | `test-catalog` | `catalog` | Public browser projection and matching assets under `catalog/` |
| HodeTech/relavium-portal | `test-portal` | `portal` | One pair of HTML, JS and CSS builds, six files total |

## UptimeFinch history

The product [retired its manual preview dispatch](../../../../UptimeFinch/docs/runbooks/helsinki-preview.md#retired-publishing-route). Keep this historical receiver definition separate from active delivery. Do not re-enable it as part of Portal maintenance. For context see the [UptimeFinch operations guide](../../../../UptimeFinch/docs/runbooks/helsinki-preview.md#prepare-the-brand-cutover) and [shared host plan](../../../docs/architecture/helsinki-test.md) with dispatch paused. Check the actual installed receiver before changing it. The reader now uses loopback 18792 and the three dedicated test names under `uptimefinch.com`. Verify the synthetic marker, three HTTPS challenges and commercial sign-in pages during recovery. The separate Relavium status address is outside this release. Keep prior configuration and release pointers available for rollback. Never overwrite a newer operator installation from a source tree alone.

This receiver rejects every SSH command from `test-uptimefinch`. Its historical local rollback requires a separately authorized operator and the matching recovery set. Neither Portal installation path creates an UptimeFinch login, key or restart grant. Check the actual shared listener and retire any remaining remote grant with that product's owner.

### Reader sandbox during a coordinated rebuild

Preserve the [reader restrictions](uptimefinch-sandbox.conf) with the reader owner's configuration. During a full rebuild, have that owner stage the file separately under root control and compare it with the current base unit and any newer drop-ins. The reader unit already denies the Portal root. The drop-in repeats that exclusion and protects private configuration, other snapshots and both commercial stores. Save the prior configuration and stop on any unexpected link, owner or writable parent.

Only in the approved reader maintenance window, install the reviewed copy and verify the combined configuration before the owner restarts the reader.

```sh
dir=/etc/systemd/system/uptimefinch-preview.service.d
install -d -o root -g root -m 0755 "$dir"
install -T -o root -g root -m 0644 uptimefinch-sandbox.conf "$dir/50-test-sandbox.conf"
systemctl daemon-reload
systemctl cat uptimefinch-preview.service
systemctl show uptimefinch-preview.service -p InaccessiblePaths -p SystemCallFilter
```

Confirm the effective `connect` denial and path exclusions. After restart check both mount namespaces for isolation in both directions, then repeat the reader and neighboring HTTPS checks. Restore the saved drop-in, reload, restart and recheck if verification fails. Keep reader maintenance separate from Portal publication.

## Portal private transport

Check the [latest operator record](../../../docs/roadmap/p01-evidence.md#helsinki-receiver-and-owner-probe) before relying on it. Use the pinned operator session and a separate recovery console. Never run the shared installer to upgrade Portal alone.

### Maintain an existing dedicated listener

The dedicated installation moved from `3a64211` to Master `116c7c03` on 2026-12-21. The workflow rejects the legacy response. Compare installed files with approved source first. Skip replacement when they already match.

1. With separate host authority, set `HELSINKI_TEST_READY=false`, drain Portal jobs and receiver processes, verify the active and previous pointers and save all three installed files in root-only storage. Preserve the shared listener, service identities, keys, tunnel, firewall, Caddy and release pointers.
2. Validate the staged version. Stop only `portal-test-sshd.service`. Install the reviewed [receiver](receive.py) at `/usr/local/libexec/test-deploy/portal/receive.py`, [SSH policy](portal-sshd.conf) at `/etc/ssh/portal-test/sshd.conf` and [unit](portal-test-sshd.service) at `/etc/systemd/system/portal-test-sshd.service` together. Verify root ownership, modes and file digests. Run `sshd -t -f /etc/ssh/portal-test/sshd.conf` and `systemd-analyze verify /etc/systemd/system/portal-test-sshd.service` before reloading systemd and starting that listener.
3. Verify the effective policy, both private origins, shared slice, served hashes and protected HTTPS. A local probe as `test-portal` reports `portal ready <active> previous=<target>`, with `none` before the first deployment. Check both pointers. On success set readiness to `probe` for a separately authorized [owner access check](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test). After success leave it at `probe` until the [publication procedure](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test) calls for enabling the job.
4. On failure keep readiness disabled. For a failed installation stop the private listener, restore the saved set together, repeat validation and reload systemd before starting that listener. Verify the original pointers, origins and shared services. Reconcile an uncertain runner result before any further action.

### Provision the private transport for the first time

These steps require separate setup authority. Skip this section during routine receiver maintenance.

The [workflow](../../../.github/workflows/helsinki-test.yml) extracts the [Ubuntu Noble amd64 package](https://packages.ubuntu.com/noble/amd64/wireguard-tools/download) after checking its pinned SHA-256. It invokes only that copy of `wg`. Review the version, package path and digest together when updating the pin. A failed download or mismatch blocks both operations.

1. Set `HELSINKI_TEST_READY=false` and drain Portal jobs and receiver processes. If an approved temporary SSH exception is necessary, limit it to one operator IPv4, arrange automatic expiry and verify its removal with a fresh connection before closing the change. Verify the server, UFW defaults, existing routes, ports, peer addresses and disk. Stop on conflicts. Save an operator-only copy of the listener, keys, units, private Caddy configuration, rules, active and previous pointers and baseline. Check the locked `test-portal` identity with `prepare.check_account` and layout with `prepare.inspect_root`. Verify the six files and all shared HTTPS sites before changing anything.
2. Withdraw the old Portal public key from the shared listener, keeping it outside its authorized keys directory. Remove Portal from the shared allowlist. Validate with `sshd -t -f /etc/ssh/test-deploy/sshd.conf`. Only on success, run `systemctl kill --kill-whom=main --signal=HUP test-deploy-sshd.service`. The [shared unit](test-deploy-sshd.service) has no reload action. Confirm it remains active on its original addresses. Check `sshd -T -f /etc/ssh/test-deploy/sshd.conf` for the expected remaining users and verify the other key files are unchanged. Verify the operator listener excludes test identities. On a shared rebuild [sshd.conf](sshd.conf) also excludes Portal. Do not change live ports or disable other repositories' releases. Install [receive.py](receive.py) as `/usr/local/libexec/test-deploy/portal/receive.py`, [portal-sshd.conf](portal-sshd.conf) as `/etc/ssh/portal-test/sshd.conf` and [portal-test-sshd.service](portal-test-sshd.service) under `/etc/systemd/system/`. Use root-owned 0755 directories and 0644 files. Install only the dedicated restricted public key as `/etc/ssh/portal-test/test-portal.keys`. Validate `sshd -t -f /etc/ssh/portal-test/sshd.conf`. Check the private Portal Caddyfile and unit as in the shared procedure. Validate the configuration before restarting only that private service if it changed. Preserve all release pointers.
3. Use distribution `wireguard-tools`. Follow [WireGuard key generation](https://www.wireguard.com/quickstart/#key-generation) with separate keys at each end. Keep the host private key on the host. In root-only `/etc/wireguard/wg-portal.conf` configure address `10.203.77.1/32`, UDP 51820 and one runner peer with its public key and `AllowedIPs = 10.203.77.2/32`. No default route, NAT or forwarding. Use MTU 1380 at both ends. The host uses these [wg-quick hooks](https://man7.org/linux/man-pages/man8/wg-quick.8.html) in `[Interface]` to drop non-TCP input before UFW's early ICMP and DHCP exceptions. The peer has only a single IPv4 source.

   ```ini
   PreUp = /usr/sbin/iptables -w -t raw -C PREROUTING -i %i ! -p tcp -j DROP 2>/dev/null || /usr/sbin/iptables -w -t raw -I PREROUTING -i %i ! -p tcp -j DROP
   PostDown = /usr/sbin/iptables -w -t raw -D PREROUTING -i %i ! -p tcp -j DROP
   ```

4. Before starting, restrict inbound TCP 2225 to `wg-portal` from `10.203.77.2` to `10.203.77.1`. Reject all other input from that interface and routed traffic in both directions. Deny 2225 elsewhere, including IPv6. Allow only the WireGuard UDP endpoint on the public IPv4 interface for this change. Check rule order against existing broad accepts. Preserve operator SSH and public HTTPS. Start `wg-quick@wg-portal` and `portal-test-sshd` after a systemd reload. Confirm the binding, firewall counters and absence of alternate Portal login paths. Test the private probe and confirm that the shared listener refuses Portal and public TCP 2225 is unreachable. Enable at boot only after these checks.
5. In the Portal environment, set `TEST_DEPLOY_HOST` to the public IPv4, `TEST_TUNNEL_PUBLIC_KEY` to the server public key and `TEST_KNOWN_HOSTS` to the independently verified Ed25519 host key for `[10.203.77.1]:2225`. Supply the separate runner and SSH private keys via protected standard input as `TEST_TUNNEL_KEY` and `TEST_DEPLOY_KEY`. Never use an operator key. Check the local receiver probe as `test-portal`, private origins, protected HTTPS and unchanged pointers. Set readiness to `probe` for the [owner access check](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test) and leave it there after success until the separate publication procedure.

### Suspend or rotate the private transport

For suspension set readiness to `false`. The environment variable is read at job start. For immediate cut-off stop the private listener and tunnel, check in-flight jobs and reconcile both pointers. For planned maintenance drain jobs first. Run `systemctl disable --now portal-test-sshd.service wg-quick@wg-portal.service`, then verify the listener and interface are gone before removing only the matching tunnel rules. Check for a leftover raw table rule if interface startup failed before the shutdown hook ran. Restore the saved Portal configuration if needed, validate and repeat health checks. Keep Portal off the public listener and its approval disabled until the incident is resolved. For key rotation revoke the affected peer or restricted key, replace the matching secret and repeat verification. Reversing a UI release is a separate [operator action](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test).

## Provision or recover the shared baseline

The following procedure describes a full operator rebuild across repositories. It requires a separate coordinated window. Keep retired publishing paths disabled. The shared listener on 2224 excludes Portal. Use the private procedure above for Portal access, keys and probes.

1. Pause dispatch, drain all receiver processes and save the prior operator configuration, units, account inventory and resolved pointers. Stop and disable both `test-deploy-sshd` and `portal-test-sshd` before updates. Confirm retired keys and sudo rules are withdrawn separately. Move any obsolete keys and backups out of `/etc/ssh/test-deploy/` into operator-only recovery storage. That directory may contain only `sshd.conf`, `test-website.keys` and `test-catalog.keys`. It leaves the UptimeFinch service untouched. Preserve operator access and all production services. Start with verified test releases. On a fresh host, prepare the system Caddy service, TLS, [portal-test.caddy](../portal-test.caddy) and the four private `*-test.users` files separately. The shared installer manages only the private Caddyfile. Apply the edge configuration after the loopback checks in step 5. On first install each `current` must point to a local, root-owned baseline directory. Both `baseline` and `ci` must be absent. Check that TCP 2224, TCP 2225 and all three account names are free. Never reuse production receiver keys or accounts.
2. In a fresh root-owned mode 0700 staging directory under `/root`, place [install.sh](install.sh), [prepare.py](prepare.py), [receive.py](receive.py), [sshd.conf](sshd.conf), [the listener unit](test-deploy-sshd.service), [the shared slice](../previews.slice), [the Portal unit](../relavium-portal-preview.service) and [the private Caddyfile](../Caddyfile). Add reviewed copies of `Relavium/infra/hetzner/website-deploy.py` and `relavium-catalog/infra/hetzner/catalog-deploy.py` from the sibling repositories. Keep these copies pinned alongside the receiver. Verify the installer itself against the reviewed source before execution. The staging directory and `keys/` must be private, with root-controlled ancestors. Use nonempty, individually copied regular files owned by root, with no group or other write access. Coordinate the [reader sandbox](#reader-sandbox-during-a-coordinated-rebuild) separately. The test path calls only their archive validation functions.
3. Generate one dedicated Ed25519 key per row in a private temporary directory on the operator workstation. Put each public line, prefixed by `restrict `, in `keys/<identity>.keys` in the staging directory. The shared installer checks all three keys but omits the Portal key from that listener. Use an alphanumeric or hyphenated comment. Keep all private halves off the VM. The test listener shares the machine's existing Ed25519 host key with operator SSH. Verify it over the authenticated operator connection and pin the public key for `[<approved-host>]:2224`. The checked-in listener binds only loopback. For authorized remote use set the reviewed staging copy's single `ListenAddress` to the exact interface address. Require a verified source allowlist in the host firewall before enabling access. Leave the listener disabled if the runner has no approved network path.
4. Confirm sufficient headroom for the [shared budget](../../../docs/architecture/helsinki-test.md#shared-resource-budget) before reloading units. Verify search access on `/opt`, the preview parent, each application root and existing `ci/` for both Caddy and the receiver. Require 0755 release directories and 0644 files, or equivalent read and search access. The static operator baselines alone may use Caddy group read access on files. Do not widen access to private data. Stop and inspect incompatible baselines with the owner. Verify the effective SSH policy, including only website and Catalog access, key location and the forced receiver. Inspect the staging directory and run `bash install.sh` there as root. It checks all three operator baselines before changing pointers, including the six Portal assets and static entry points. It requires system UIDs and GIDs below 1000, matching private groups, locked passwords, the fixed empty home and `/bin/sh`. It validates and installs `/etc/relavium-portal-preview/Caddyfile` as `root:root` mode 0644 under a root-owned 0755 directory. It installs `previews.slice` as `root:root` mode 0644 and checks the loaded fragment, CPU, memory, swap and task limits after reload. Confirm the active cgroup and counters with [preview-usage.sh](../preview-usage.sh). Only the active private Portal service is restarted to apply that configuration, even when UI bytes are unchanged. An old release-local Caddyfile is ignored on publish and rollback. The listener stays disabled.
5. On a fresh host or approved rebuild with an inactive service, confirm the approved unit and loopback configuration, then run `systemctl enable --now relavium-portal-preview.service`. Require `systemctl is-active --quiet relavium-portal-preview.service` and check both loopback roots. Inspect the private service mount namespace and confirm the other preview roots, receiver code and commercial stores are inaccessible. Check the Portal process can read its private configuration and the publication account cannot modify it. Complete the [system Caddy setup and all four HTTPS checks](../../../docs/runbooks/helsinki-preview.md#https-and-ssh). Validate the listener with `sshd -t -f /etc/ssh/test-deploy/sshd.conf`, recheck the firewall and address, then enable and start only `test-deploy-sshd.service` under the approved scope. Confirm the live binding and verify access from permitted and denied sources. Recheck the operator and production listeners.
6. For each authorized shared listener identity in its own GitHub environment set variables `TEST_DEPLOY_HOST` and `TEST_KNOWN_HOSTS` and secret `TEST_DEPLOY_KEY` using that row's private key via standard input. Use the probe below before removing temporary private key files. Repeat for each identity. A probe does not stage a release or restart an application.

```sh
# Set host, identity, key and known from the approved operator record.
ssh -F /dev/null -T -p 2224 -i "$key" -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" -o GlobalKnownHostsFile=/dev/null \
  "$identity@$host" probe
```

For the separate [operator tunnel](../portal.command) set `RELAVIUM_PREVIEW_OPERATOR` to the approved `user@host`. Set `RELAVIUM_PREVIEW_IDENTITY` and `RELAVIUM_PREVIEW_KNOWN_HOSTS` to absolute paths of regular files owned by the invoking account with mode 0600 or 0400. Use a literal known-hosts path without spaces or substitutions. The tunnel uses operator SSH and forwards only the two loopback web ports.

If installation fails, keep dispatch paused and the restricted listener disabled. The initial pointer switch stages a directory and cleans it up on ordinary failures. For a partial install inspect each original release and pointer against the saved inventory. Preserve any unexpected directory, symlink or file in operator-only recovery storage. Restore the saved configuration and any affected unit, validate it and repeat the checks during recovery. Retry only with either the original first-install layout or an intact `current → ci/active` layout and verified baseline. Never delete a selected release to clear a failed preflight.

For rotation replace just the affected public key in `/etc/ssh/test-deploy/`, probe the
new key, then replace the matching environment secret. Pause dispatch during the change.
To disable one identity remove its public key from the listener's key directory. Stop
`test-deploy-sshd` and remove the 2224 firewall rule to suspend shared uploads. Suspend Portal separately.
Neither action changes the application pointers.

## Activation and failure handling

- The listener accepts key-only connections. It forces a time-limited receiver without a terminal or forwarding. The local Unix account selects the only writable release area. The remote command can request a probe or a publication identified by a commit and archive SHA-256.
- The receiver locks the target, checks the transfer digest, limits the raw tar to 16 MiB, validates allowed paths and types in a fresh directory and atomically replaces `ci/active`. The original release stays reachable through the operator's `baseline` link. The two most recent pointers and the three newest release directories are retained.
- Each activation check has a 60-second wall-clock budget across restart, origin reads and HTTPS checks. Recovery restores the pointers before checking the prior release with a fresh 60-second budget. The SSH wrapper requests cancellation at 150 seconds and allows 135 more seconds for deferred verification and recovery before forced termination. The client limits probes to 90 seconds and a publication to 310 seconds. Treat any timeout as an unknown outcome.
- A failed server-side activation check restores both pointers. Portal compares all six files through loopback and skips identical releases without replacing the rollback target. The historical UptimeFinch path in the offline tests models a restart of its restricted unit and checks the synthetic marker, binding, banner, JSON revision, history, bulletin and denied staff access. Static rollbacks verify the target before switching, including operator baselines. Confirm the receiver can inspect their directory entries and metadata. If only Caddy can traverse a snapshot, hold the switch for the shared operator. Keep login and group restrictions intact. All hosts must keep HTTPS authentication, no-store and noindex. GitHub separately verifies anonymous HTTPS. Only the operator workstation runs the authenticated external checks.
- The active publication identities have no privileged commands. Keep application and edge configuration, service definitions, secret files and all production pointers outside writable release directories. A workflow cannot request rollback or pointer repair through SSH.
- After a canceled or ambiguous run check the release pointers and endpoints before a manual reversal. Compare the commit in the directory name with the run. Leave the outer `current` link in place. If the previous target disappeared, follow the [local repair procedure](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test). For a shared static application use its own receiver account and the shared receiver path instead of the dedicated Portal copy. A successful rollback clears a structurally damaged reverse target while retaining its files for inspection.

## Evidence

Before the rename on 2026-12-20 all four restricted SSH probes passed, all original releases stayed selected
and both application service PIDs remained unchanged. Use only the active identities for new installation checks. The receiver tests exercise a
successful switch, manual reversal, interruption, failed HTTPS guard, invalid archives
and wrong digest in temporary directories. [Installer tests](test_install.py) use synthetic file trees and command substitutes. Run `python3 -B -m unittest` in this directory with Bash, jq, sha256sum and PyYAML or yq v4. From the repository root, run `actionlint .github/workflows/helsinki-test.yml` and `shellcheck infra/hetzner/*.sh infra/hetzner/portal.command infra/hetzner/test-deploy/install.sh`. Follow up on skipped native checks in CI using the approved environment with all dependencies installed. Native checks use `sshd -t` and `sshd -T` with a disposable host key, `caddy validate` on the private configuration and `systemd-analyze verify` on the units when available. Use `python3 -B -m unittest -v` to see individual skip reasons. No listeners, Linux namespaces, host firewall or actual account changes are exercised.

For an offline Linux rehearsal verify the actual Caddy binary against the [loopback configuration](../Caddyfile). Ubuntu 24.04's Caddy 2.6.2 rejected `persist_config off` in the [29 December check](../../../docs/roadmap/uat-2026-12-28/follow-up.md#linux-verification). Caddy 2.10.2 validated it. Keep the setting intact. For unit verification include the WireGuard service template alongside systemd, Caddy and OpenSSH. Run the checks without activating services.

After `pnpm run check:preview` on the clean candidate, start at the repository root. Use a new private directory outside the checkout to reproduce the deterministic USTAR bytes.

```sh
packager="$PWD/infra/hetzner/test-deploy/package_preview.py"
output=$(mktemp -d) && (cd "$output" && python3 -B "$packager")
```

The packager reads the two builds from its own checkout. It accepts no path arguments and creates `test.tar` exclusively in the working directory. The 16 MiB limit includes archive headers and padding. A failed write removes the partial output. Stop on any error. Compare the six hashes and archive digest with the workflow summary. Remove the temporary archive and its directory after the comparison. The workstation's `--compare` stops at the first difference and cannot enumerate all changes.

The [owner-dispatched Actions probe](../../../docs/roadmap/p01-evidence.md#helsinki-receiver-and-owner-probe) succeeded on Master at 116c7c03. A publication dispatch and activation on the VM remain untested.
