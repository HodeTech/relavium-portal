# Helsinki test receiver

This directory belongs to the Portal repository and holds the shared operator configuration.
Application workflows cannot update it. The [test runbook](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test)
covers the manual GitHub release and operator rollback. No release is triggered by a push.
Require a separate `helsinki-test` environment in each repository, limited to
`development` and independently reviewed deployments. The private Portal repository
defers branch protection. It requires independent environment approval with self-review
and administrator bypass disabled. Other repositories retain their own branch policies. Verify those settings and the
dated authority for this shared host before any installation, connection or dispatch.
P00-08 alone covers the offline tests.

| Repository | SSH identity | Release parent under `/opt/relavium-previews/` | Authorized content |
| --- | --- | --- | --- |
| HodeTech/Relavium | `test-website` | `website` | Static website validated by the installed website unpacker |
| HodeTech/relavium-catalog | `test-catalog` | `catalog` | Public browser projection and matching assets under `catalog/` |
| HodeTech/relavium-portal | `test-portal` | `portal` | One pair of HTML, JS and CSS builds, six files total |
| HodeTech/UptimeFinch | `test-uptimefinch` | `uptimefinch` | Standalone synthetic reader, public fixture files and clock |

## UptimeFinch cutover

Use the [UptimeFinch operations guide](../../../../UptimeFinch/docs/runbooks/helsinki-preview.md#prepare-the-brand-cutover) and [shared host plan](../../../docs/architecture/helsinki-test.md) with dispatch paused. Check the actual installed receiver before changing it. The reader now uses loopback 18792 and the three dedicated test names under `uptimefinch.com`. Verify the synthetic marker, restricted probe, three HTTPS challenges and commercial sign-in pages before resuming. The separate Relavium status address is outside this release. Keep prior configuration and release pointers available for rollback. Never overwrite a newer operator installation from a source tree alone.

## Provision or recover

1. Pause dispatch, drain all receiver processes and save the prior operator configuration, units, account inventory and resolved pointers. Stop and disable the dedicated `test-deploy-sshd` listener before updates. Preserve operator access and all production services. Start with verified test releases, TLS, separate browser logins and working loopback services. On first install each `current` must point to a local, root-owned baseline directory. Both `baseline` and `ci` must be absent. Check that TCP 2224 and all four account names are free. Never reuse production receiver keys or accounts.
2. In a private, root-owned staging directory place [install.sh](install.sh), [prepare.py](prepare.py), [receive.py](receive.py), [sshd.conf](sshd.conf), [the listener unit](test-deploy-sshd.service), [the restart rule](test-uptimefinch.sudoers), [the reader restrictions](uptimefinch-sandbox.conf), [the Portal unit](../relavium-portal-preview.service) and [the private Caddyfile](../Caddyfile). Add reviewed copies of `Relavium/infra/hetzner/website-deploy.py` and `relavium-catalog/infra/hetzner/catalog-deploy.py` from the sibling repositories. Keep these copies pinned alongside the receiver. The test path calls only their archive validation functions.
3. Generate one dedicated Ed25519 key per row in a private temporary directory on the operator workstation. Put each public line, prefixed by `restrict `, in `keys/<identity>.keys` in the staging directory. Use an alphanumeric or hyphenated comment. Keep all private halves off the VM. The test listener shares the machine's existing Ed25519 host key with operator SSH. Verify it over the authenticated operator connection and pin the public key for `[<approved-host>]:2224`. The checked-in listener binds only loopback. For authorized remote use set the reviewed staging copy's single `ListenAddress` to the exact interface address. Require a verified source allowlist in the host firewall before enabling access. Leave the listener disabled if the runner has no approved network path.
4. Inspect the staging directory and run `bash install.sh` there as root. It checks all four operator baselines before changing pointers, including the six Portal assets, reader identity and static entry points. It requires system UIDs and GIDs below 1000, matching private groups, locked passwords, the fixed empty home and `/bin/sh`. It validates and installs `/etc/relavium-portal-preview/Caddyfile` as `root:root` mode 0644 under a root-owned 0755 directory. Only the active private Portal service is restarted to apply that configuration, even when UI bytes are unchanged. An old release-local Caddyfile is ignored on publish and rollback. The listener stays disabled.
5. Verify the Portal service and both loopback roots. Apply the reader drop-in on a separately supervised reader restart. Inspect both service mount namespaces and confirm the other preview roots, receiver code and commercial stores are inaccessible. Check the Portal process can read its private configuration and the publication account cannot modify it. Validate the listener with `sshd -t -f /etc/ssh/test-deploy/sshd.conf`, recheck the firewall and address, then enable and start only `test-deploy-sshd.service` under the approved scope. Confirm the live binding and verify access from permitted and denied sources. Recheck the operator and production listeners.
6. In each authorized GitHub environment set variables `TEST_DEPLOY_HOST` and `TEST_KNOWN_HOSTS` and secret `TEST_DEPLOY_KEY` using that row's private key via standard input. Use the probe below before removing temporary private key files. Repeat for each identity. A probe does not stage a release or restart an application.

```sh
# Set host, identity, key and known from the approved operator record.
ssh -F /dev/null -T -p 2224 -i "$key" -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" -o GlobalKnownHostsFile=/dev/null \
  "$identity@$host" probe
```

For the separate [operator tunnel](../portal.command) set `RELAVIUM_PREVIEW_OPERATOR` to the approved `user@host`. Set `RELAVIUM_PREVIEW_IDENTITY` and `RELAVIUM_PREVIEW_KNOWN_HOSTS` to absolute paths of regular files owned by the invoking account with mode 0600 or 0400. Use a literal known-hosts path without spaces or substitutions. The tunnel uses operator SSH and forwards only the two loopback web ports.

If installation fails, keep dispatch paused and the restricted listener disabled. The initial pointer switch stages a directory and cleans it up on ordinary failures. For a partial install inspect each original release and pointer against the saved inventory. Preserve any unexpected directory, symlink or file in operator-only recovery storage. Restore the saved configuration and any affected unit, validate it and repeat the checks before resuming. Retry only with either the original first-install layout or an intact `current → ci/active` layout and verified baseline. Never delete a selected release to clear a failed preflight.

For rotation replace just the affected public key in `/etc/ssh/test-deploy/`, probe the
new key, then replace the matching environment secret. Pause dispatch during the change.
To disable one identity remove its public key from the listener's key directory. Stop
`test-deploy-sshd` and remove the 2224 firewall rule to suspend all test uploads.
Neither action changes the application pointers.

## Activation and failure handling

- The listener accepts key-only connections. It forces a time-limited receiver without a terminal or forwarding. The local Unix account selects the only writable release area. The remote command can request a probe or a publication identified by a commit and archive SHA-256.
- The receiver locks the target, checks the transfer digest, limits the raw tar to 16 MiB, validates allowed paths and types in a fresh directory and atomically replaces `ci/active`. The original release stays reachable through the operator's `baseline` link. The two most recent pointers and the three newest release directories are retained.
- Each activation check has a 60-second wall-clock budget across restart, origin reads and HTTPS checks. Recovery restores the pointers before checking the prior release with a fresh 60-second budget. The SSH wrapper requests cancellation at 150 seconds. A deferred cancellation can finish later while recovery completes.
- A failed server-side activation check restores both pointers. Portal compares all six files through loopback and skips identical releases without replacing the rollback target. UptimeFinch restarts its restricted unit and checks the synthetic marker, binding, banner, JSON revision, history, bulletin and denied staff access. Static releases check file permissions and nonempty content. All hosts must keep HTTPS authentication, no-store and noindex. GitHub separately verifies anonymous HTTPS. Only the operator workstation runs the authenticated external checks.
- The only privileged command allowed to a publication account is the exact UptimeFinch preview unit restart for `test-uptimefinch`. Keep application and edge configuration, service definitions, secret files and all production pointers outside writable release directories. A workflow cannot request rollback through SSH.
- After a canceled or ambiguous run check the release pointers and endpoints before a manual reversal. Compare the commit in the directory name with the run. Leave the outer `current` link in place.

## Evidence

Before the rename on 2026-12-20 all four restricted SSH probes passed, all original releases stayed selected
and both application service PIDs remained unchanged. Repeat the probe for the new identity after cutover. The receiver tests exercise a
successful switch, manual reversal, interruption, failed HTTPS guard, invalid archives
and wrong digest in temporary directories. [Installer tests](test_install.py) use synthetic file trees and command substitutes. Run `python3 -B -m unittest` in this directory. These tests do not exercise Linux namespaces, a host firewall, actual accounts, Caddy or SSH.
A full GitHub-hosted dispatch and an activation on the VM remain untested until the
first separately requested publication.
