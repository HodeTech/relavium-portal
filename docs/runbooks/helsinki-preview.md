# Open and maintain the Helsinki test environment

**2026-12-20 · P01-05 · Isolated UI previews.** The owner authorized two private static builds on the existing Helsinki CX33. The website and Catalog remain live. Use only synthetic account states. There is no persistent account API, gateway, worker or PostgreSQL deployment. Use [local checks](development-environment.md) for these modules and disposable PostgreSQL. Real integration remains subject to [P00-07](../roadmap/tracking.md#p00).

## Scope of authority

**2026-12-20 · Product owner · Existing Helsinki CX33.** The separate instruction to use the existing test machine for ready services covers the protected Portal and Admin synthetic UI pair. [ADR-0007](../decisions/0007-isolated-development.md) alone covers local development. This test scope does not authorize provisioning, opening an SSH listener, installing host configuration, publishing another product, live data, connected staging or production. Require the infrastructure owner to approve each host change, firewall boundary and rollback before installation. No new dispatch or installation took place in this review.

| Actor | Permitted effect | Required separation |
| --- | --- | --- |
| Reviewer | Read the assigned synthetic site | Separate browser challenges, no application session or deployment rights |
| PR runner | Build and validate | No publication secrets, server changes or remote integration |
| Approved manual dispatch | Publish just the six files as one pair after the checks below | Dedicated environment and test identity, no service configuration |
| Infrastructure operator | Inspect the host and reverse a release within the approved change | Independent identity and pinned host key. Preserve live website, Catalog and UptimeFinch |

## Open the previews

Each test name follows `test-<service>.<domain>`. Use the operator inventory for the current address and DNS settings. Use HTTPS in a browser. Enter `preview` and the password for that host. The file column points to the corresponding file under `~/.config/relavium-test/` on the operator workstation.

| Test address | File | After authentication |
| --- | --- | --- |
| [test-portal.relavium.ai](https://test-portal.relavium.ai/) | `portal.netrc` | Customer UI, offline usage examples and EN/TR controls on port 18788 |
| [test-admin.relavium.ai](https://test-admin.relavium.ai/) | `admin.netrc` | Staff UI on port 18789. No account authority |
| `test-api.relavium.ai` | `api.netrc` | 503 pending account API deployment |
| `test-gateway.relavium.ai` | `gateway.netrc` | 503 pending metered gateway deployment |
| [test-status.relavium.ai](https://test-status.relavium.ai/?lang=tr) | `status.netrc` | Earlier synthetic Relavium reader. Keep separate from the dedicated UptimeFinch deployment |
| [test-www.relavium.ai](https://test-www.relavium.ai/) | `www.netrc` | [Website snapshot](../architecture/helsinki-test.md#static-previews) |
| [test-catalog.relavium.ai/catalog/](https://test-catalog.relavium.ai/catalog/) | `catalog.netrc` | [Catalog browser snapshot](../architecture/helsinki-test.md#static-previews) |

There is one test name per service. Use `test-api.relavium.ai` consistently. No `test.api.relavium.ai` alias exists. The worker and databases have no browser address. Future cloud UI naming is undecided. The production names in the [product plan](../analysis/private/product-decisions.md#deployment-and-architecture-context) remain separate.

The [UptimeFinch operations guide](../../../UptimeFinch/docs/runbooks/helsinki-preview.md) covers `test-status.uptimefinch.com`, `test-management.uptimefinch.com` and `test-admin.uptimefinch.com`. All three are active. The last two present distinct workforce and customer staff roles. Use the customer management host for customer staff and the admin host for UptimeFinch operators. See the [shared host plan](../architecture/helsinki-test.md) for capacity, manual static reviews and separate reader ownership.

## HTTPS and SSH

System Caddy loads [portal-test.caddy](../../infra/hetzner/portal-test.caddy) from `/etc/caddy/relavium-sites/`. It terminates TLS, challenges each host separately, strips cookies and credentials and pins each upstream Host. Only the two UI routes have upstreams. API and gateway stop at Caddy on every path. Replace each 503 only after a separately reviewed service is available. The preview password grants no application identity.

Keep one unique password per host. The workstation directory is mode 0700 and the netrc files are 0600. For each of `portal`, `admin`, `api` and `gateway`, keep only the username and bcrypt hash in `/etc/caddy/private/<name>-test.users` (root:caddy, 0640). For rotation use `caddy hash-password --algorithm bcrypt` on standard input. Keep secrets out of Git, URLs, logs and shell arguments.

Before an edge change save the previous snippet outside the import directory. Validate the complete configuration with `caddy validate --config /etc/caddy/Caddyfile` and run `systemctl reload caddy`. Run [the HTTPS check](../../infra/hetzner/check-preview.sh) with `sh infra/hetzner/check-preview.sh` on the workstation. Set `RELAVIUM_PREVIEW_CREDENTIALS` to use a different protected directory. Check the live website and Catalog too. On failure restore the saved snippet or withdraw the affected test host, validate and reload. Leave unrelated hosts active.

**SSH fallback.** Set `RELAVIUM_PREVIEW_OPERATOR` and the absolute paths `RELAVIUM_PREVIEW_IDENTITY` and `RELAVIUM_PREVIEW_KNOWN_HOSTS` from the protected operator inventory. Run [`sh infra/hetzner/portal.command`](../../infra/hetzner/portal.command) from this checkout with the pinned operator credentials. Keep the terminal open. Visit [Portal](http://portal.localhost:18788/) or [Admin](http://admin.localhost:18789/). These connections use SSH authorization and go directly to the private web server. Preserve the hostname and port. Press Control-C to disconnect.

## Service and replacement

The [private Caddy configuration](../../infra/hetzner/Caddyfile) runs in [relavium-portal-preview.service](../../infra/hetzner/relavium-portal-preview.service) with its admin API disabled. It reads `/opt/relavium-previews/portal/current/{portal,admin}`. This Caddy process has a 256 MiB and half-CPU limit. The [shared slice](../../infra/hetzner/previews.slice) caps all its members together at two CPUs and 3 GiB, including UptimeFinch reader, management and workforce units. Production Caddy is outside the slice. The disk and host are shared. Keep builds off this VM.

Keep the operator-managed [receiver](../../infra/hetzner/test-deploy/README.md) separate from these web builds. It checks the six files via the two loopback hosts during activation. The private service follows the shared pointer without restarting. The unit loads `/etc/relavium-portal-preview/Caddyfile` under root ownership. For an authorized configuration change, preserve the previous file, validate and restart only the private preview service, then check both tunnel URLs. Revert the file and restart on failure. A UI rollback cannot revert this configuration. CI never installs system units or edits the gateway configuration.

## Publish to Helsinki test

**Before dispatch.** Require a clean full build, successful local preview verification and a successful `sh infra/hetzner/check-preview.sh` health check. Then run `sh infra/hetzner/check-preview.sh --compare`. A new UI build may intentionally differ from the served release. A comparison exit of 0 is not required to dispatch.

| Comparison | Action |
| --- | --- |
| 0 · All six files match | Leave the current release selected. Skip dispatch. |
| 1 · Different bytes | Confirm the change matches the reviewed revision. Only an expected difference can proceed to the independent dispatch checks. Investigate unexpected differences first. |
| 2 or any other error · Inconclusive | Stop. Resolve the failed check and rerun both checks. |

After publication the comparison **must** exit 0 against that same revision. Verify both live sites separately. If the branch moved during publication, inspect both pointers and the served content before any retry or reversal.

**Manual only.** The [workflow](../../.github/workflows/helsinki-test.yml) validates PRs without deployment credentials. A push never publishes a preview. [GitHub dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) requires the workflow on the default branch. The owner deferred branch protection for this private Portal repository on 2026-12-20. Require the private repository, the exact `development` branch and the same authorized maintainer for initial dispatch and reruns. Revisit this policy before changing visibility or granting additional write access.

**Dispatch on hold · 2026-12-20.** At review, the workflow was absent from `Master`. The `helsinki-test` environment restricts deployments to `development` but has no required reviewers and allows administrator bypass. Before dispatch, require the workflow on the default branch and [environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) with an independent required reviewer, self-review disabled and administrator bypass disabled. Missing settings stop the workflow. If unavailable on this plan, keep dispatch disabled and document a separately approved equivalent before changing this gate. Workflow checks cannot replace repository settings. The [host inspection](../roadmap/p01-evidence.md#helsinki-console-inspection) also found a different receiver digest and no previous release. Have the operator reconcile the installed version, verify the listener and approved source restrictions, and confirm recovery from the known baseline before dispatch.

1. Confirm the desired revision on GitHub. As the authorized maintainer, open [Actions](https://github.com/HodeTech/relavium-portal/actions/workflows/helsinki-test.yml), select **Helsinki test · Portal and Admin**, click **Run workflow**, choose **development** and confirm. The same identity is required for reruns.
2. Follow validation, packaging and the `helsinki-test` deployment in that run. For the CLI equivalent, run the following once instead of using the button.

```sh
gh workflow run helsinki-test.yml --repo HodeTech/relavium-portal --ref development
gh run list --repo HodeTech/relavium-portal --workflow helsinki-test.yml --event workflow_dispatch --limit 3
```

The workflow runs `pnpm run ci` on Node 22.23.1 with the frozen lock, Bun, [sandboxed Chrome](development-environment.md#reproduce-locally) and disposable PostgreSQL. The [preview check](../../tools/preview.mjs) runs through `pnpm run check:preview` and verifies both UI manifests, revision, input fingerprint, lock digest and all six file hashes. Portal and Admin move together. The private Caddyfile stays under operator control. Neither the worker nor API, gateway, database or test credentials enter the bundle. API and gateway keep their authenticated 503 responses. Before enabling either endpoint, qualify its separate runtime, identity, data isolation, health check and rollback under P00-07. Never copy a Bun service into a static UI root.

The deployment job downloads the checked archive, verifies SHA-256, rejects stale commits and uses `test-portal` on TCP 2224. Only the GitHub environment holds `TEST_DEPLOY_KEY`. Its variables are `TEST_DEPLOY_HOST` and `TEST_KNOWN_HOSTS`. Never use operator keys or browser passwords in Actions. The archive expires after seven days. The runner verifies the expected anonymous HTTPS 401. Run `sh infra/hetzner/check-preview.sh` on the operator workstation to confirm authenticated behavior.

**Recovery.** The receiver restores the previous pointer on a failed activation check. A runner network failure after activation can leave the new release active. Inspect `ci/active` and `ci/previous` before deciding. The following commands are for the operator on the VM. Run the last line only to reverse a completed publication with a known previous release.

```sh
cd /opt/relavium-previews/portal
readlink ci/active
readlink ci/previous
sudo -u test-portal env -i /usr/bin/python3 -I /usr/local/libexec/test-deploy/receive.py rollback
```

Recheck the test URL and both live sites. Keep `current -> ci/active` and the root-owned `baseline` link intact. Before the first successful test publication, `ci/previous` is absent. A rollback requires an intact distinct previous target. If only the active directory disappeared, recovery still works and removes the dangling previous pointer. Otherwise it swaps the two releases. If neither is usable, stop dispatch and have the operator verify the root-owned baseline and the six UI files, restore that pair under the original link layout, recheck the private origins and HTTPS, then reconcile both pointers. Ordinary publication still requires an intact active pair.

## Initial evidence

See the [later console and HTTPS verification](../roadmap/p01-evidence.md#helsinki-console-inspection) for the current pointers, measured resources and receiver mismatch.

**Operator report · 2026-12-20 · Unverified in this session.** On 2026-12-20, the two web builds from clean source `1143552054da3b0e5b539e6826d892f816603524` and contract `pilot-1` matched the six installed files through SSH. Wrong-host reads and `/artifact.json` returned 404. Both ports were bound to 127.0.0.1. The [existing environment plan](private-environments.md) still governs future staging. **NOT RUN · real integration.** No provider, live identity, payment, external status integration, load or site-loss qualification was attempted.

**Review focus.** Recheck the separate host and password for each origin, the fixed upstream Host headers and the absence of an API or gateway upstream. Reproduce the HTTPS results below and verify the SSH fallback independently.

The private service configuration is recorded in `8bdbaa3`. The follow-up workstation run of `pnpm run ci` passed all five builds, offline EN/TR, simulator, rollback, disposable PostgreSQL and restore checks. Generated files from that documentation worktree were not used to replace the installed clean web artifacts.

**PASS · HTTPS · 2026-12-20.** Both protected UIs returned 401 anonymously, 200 after sign-in and 404 for the private manifest. The six HTML, CSS and JavaScript hashes matched through HTTPS. **BLOCKED · independent SSH check.** The later connection timed out before login. See [host evidence](../roadmap/p01-evidence.md#shared-cx33-verification). The API and gateway returned 401 anonymously and 503 on both tested paths after sign-in. P01-05 remains in progress.
