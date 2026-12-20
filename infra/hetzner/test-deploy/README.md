# Helsinki test receiver

This directory belongs to the Portal repository and holds the shared operator configuration.
Application workflows cannot update it. The [test runbook](../../../docs/runbooks/helsinki-preview.md#publish-to-helsinki-test)
covers the manual GitHub release and operator rollback. No release is triggered by a push.
Each repository has an independent GitHub environment named `helsinki-test`, restricted
to the `development` branch. The workflow checks the initiating and rerunning maintainer.

| Repository | SSH identity | Release parent under `/opt/relavium-previews/` | Authorized content |
| --- | --- | --- | --- |
| HodeTech/Relavium | `test-website` | `website` | Static website validated by the installed website unpacker |
| HodeTech/relavium-catalog | `test-catalog` | `catalog` | Public browser projection and matching assets under `catalog/` |
| HodeTech/relavium-portal | `test-portal` | `portal` | One pair of HTML, JS and CSS builds with an operator-supplied Caddyfile |
| HodeTech/UptimeFinch | `test-uptimefinch` | `uptimefinch` | Standalone synthetic reader, public fixture files and clock |

## UptimeFinch cutover

Use the [UptimeFinch operations guide](../../../../UptimeFinch/docs/runbooks/helsinki-preview.md#prepare-the-brand-cutover) and [shared host plan](../../../docs/architecture/helsinki-test.md) with dispatch paused. Check the actual installed receiver before changing it. The reader now uses loopback 18792 and the three dedicated test names under `uptimefinch.com`. Verify the synthetic marker, restricted probe, three HTTPS challenges and commercial sign-in pages before resuming. The separate Relavium status address is outside this release. Keep prior configuration and release pointers available for rollback. Never overwrite a newer operator installation from a source tree alone.

## Provision or recover

1. Start with the verified operator-installed test releases, TLS, separate browser logins and loopback services in place. On first install each `current` must point to a local baseline directory. Check that TCP 2224 and all four account names are free. Never use production receiver keys or accounts.
2. Under a private operator-only staging directory on the VM, place [install.sh](install.sh), [receive.py](receive.py), [sshd.conf](sshd.conf), [the listener unit](test-deploy-sshd.service), [the restart rule](test-uptimefinch.sudoers), [the reader restrictions](uptimefinch-sandbox.conf) and a copy of [the private Caddyfile](../Caddyfile). Add reviewed copies of `Relavium/infra/hetzner/website-deploy.py` and `relavium-catalog/infra/hetzner/catalog-deploy.py` from the sibling repositories. Keep these copies pinned alongside the receiver. The test path calls only their archive validation functions. Review and test format changes before deploying new bundles.
3. Generate one dedicated Ed25519 key per row in a private temporary directory on the operator workstation. Put each public line, prefixed by `restrict `, in `keys/<identity>.keys` in the staging directory. Use an alphanumeric or hyphenated comment. Keep all private halves off the VM. Obtain the server Ed25519 public key over the authenticated operator connection and create a pinned known-hosts line with `[2.29.222.99]:2224`.
4. Inspect the staging directory and run `bash install.sh` there as root. The script provisions the isolated accounts, configuration, sudo rule and listener. It preserves each resolved release. The reader drop-in takes effect on its next restart. For an existing listener, check the SSH configuration with `sshd -t -f /etc/ssh/test-deploy/sshd.conf` before restarting only `test-deploy-sshd`. Allow TCP 2224 in the host firewall for the restricted receiver. Leave the operator and production listener rules intact.
5. In each GitHub repository set environment variables `TEST_DEPLOY_HOST` and `TEST_KNOWN_HOSTS` and environment secret `TEST_DEPLOY_KEY` using that row's private key via standard input. Allow only the `development` branch. Use the probe below before removing temporary private key files. Repeat for each identity. A probe does not stage a release or restart an application.

```sh
# Set identity, key and known to the matching account and private file paths.
ssh -F /dev/null -T -p 2224 -i "$key" -o BatchMode=yes -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" \
  "$identity@2.29.222.99" probe
```

For rotation replace just the affected public key in `/etc/ssh/test-deploy/`, probe the
new key, then replace the matching environment secret. Pause dispatch during the change.
To disable one identity remove its public key from the listener's key directory. Stop
`test-deploy-sshd` and remove the 2224 firewall rule to suspend all test uploads.
Neither action changes the application pointers.

## Activation and failure handling

- The listener accepts key-only connections. It forces a time-limited receiver without a terminal or forwarding. The local Unix account selects the only writable release area. The remote command can request a probe or a publication identified by a commit and archive SHA-256.
- The receiver locks the target, checks the transfer digest, limits the raw tar to 16 MiB, validates allowed paths and types in a fresh directory and atomically replaces `ci/active`. The original release stays reachable through the operator's `baseline` link. The two most recent pointers and the three newest release directories are retained.
- A failed server-side activation check restores both pointers. Portal compares all six files through loopback and skips identical releases without replacing the rollback target. UptimeFinch restarts its restricted unit and checks the synthetic marker, binding, banner, JSON revision, history, bulletin and denied staff access. Static releases check file permissions and nonempty content. All hosts must keep HTTPS authentication, no-store and noindex. GitHub separately verifies anonymous HTTPS. Only the operator workstation runs the authenticated external checks.
- The only privileged command allowed to a publication account is the exact UptimeFinch preview unit restart for `test-uptimefinch`. Keep application and edge configuration, service definitions, secret files and all production pointers outside writable release directories. A workflow cannot request rollback through SSH.
- After a canceled or ambiguous run check the release pointers and endpoints before a manual reversal. Compare the commit in the directory name with the run. Leave the outer `current` link in place.

## Evidence

Before the rename on 2026-12-20 all four restricted SSH probes passed, all original releases stayed selected
and both application service PIDs remained unchanged. Repeat the probe for the new identity after cutover. The receiver tests exercise a
successful switch, manual reversal, interruption, failed HTTPS guard, invalid archives
and wrong digest in temporary directories. Run `python3 -B -m unittest` in this directory.
A full GitHub-hosted dispatch and an activation on the VM remain untested until the
first separately requested publication.
