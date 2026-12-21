# Open and maintain the Helsinki test environment

**2026-12-21 · P01-05 · Isolated UI previews.** The owner authorized two private static builds on the existing Helsinki CX33. The website and Catalog remain live. Use only synthetic account states. There is no persistent account API, gateway, worker or PostgreSQL deployment. Use [local checks](development-environment.md) for these modules and disposable PostgreSQL. Real integration remains subject to [P00-07](../roadmap/tracking.md#p00).

## Scope of authority

**2026-12-21 · Product owner · Existing Helsinki CX33.** The owner authorized deployment and firewall preparation, retirement of the legacy StatusTide test reader and [single-owner test approval](../decisions/0011-portal-test-delivery.md). Preserve operator recovery, the website, Catalog, UptimeFinch and live traffic. Only the owner can approve publication of the synthetic Portal and Admin pair. [ADR-0007](../decisions/0007-isolated-development.md) covers local work. Provisioning, other products' releases, real integrations, connected staging and production remain outside this change.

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
| [test-www.relavium.ai](https://test-www.relavium.ai/) | `www.netrc` | [Website snapshot](../architecture/helsinki-test.md#static-previews) |
| [test-catalog.relavium.ai/catalog/](https://test-catalog.relavium.ai/catalog/) | `catalog.netrc` | [Catalog browser snapshot](../architecture/helsinki-test.md#static-previews) |

There is one test name per service. Use `test-api.relavium.ai` consistently. No `test.api.relavium.ai` alias exists. The worker and databases have no browser address. Future cloud UI naming is undecided. The production names in the [product plan](../analysis/private/product-decisions.md#deployment-and-architecture-context) remain separate.

The [UptimeFinch operations guide](../../../UptimeFinch/docs/runbooks/helsinki-preview.md) covers `test-status.uptimefinch.com`, `test-management.uptimefinch.com` and `test-admin.uptimefinch.com`. All three are active. The [previous test reader was removed](../roadmap/p01-evidence.md#cx33-retirement-and-test-approval). The last two present distinct workforce and customer staff roles. Use the customer management host for customer staff and the admin host for UptimeFinch operators. See the [shared host plan](../architecture/helsinki-test.md) for capacity, manual static reviews and separate reader ownership.

## HTTPS and SSH

System Caddy loads [portal-test.caddy](../../infra/hetzner/portal-test.caddy) from `/etc/caddy/relavium-sites/`. It terminates TLS, challenges each host separately, strips cookies and credentials and pins each upstream Host. Only the two UI routes have upstreams. API and gateway stop at Caddy on every path. Replace each 503 only after a separately reviewed service is available. The preview password grants no application identity.

Keep one unique password per host. The workstation directory is mode 0700 and the netrc files are 0600. For each of `portal`, `admin`, `api` and `gateway`, keep only the username and bcrypt hash in `/etc/caddy/private/<name>-test.users` (root:caddy, 0640). For rotation use `caddy hash-password --algorithm bcrypt` on standard input. Keep secrets out of Git, URLs, logs and shell arguments.

Before an edge change save the previous snippet outside the import directory. Validate the complete configuration with `caddy validate --config /etc/caddy/Caddyfile` and run `systemctl reload caddy`. Run [the HTTPS check](../../infra/hetzner/check-preview.sh) with `sh infra/hetzner/check-preview.sh` on the workstation. Set `RELAVIUM_PREVIEW_CREDENTIALS` to use a different protected directory. Check the live website and Catalog too. On failure restore the saved snippet or withdraw the affected test host, validate and reload. Leave unrelated hosts active.

**SSH fallback.** Set `RELAVIUM_PREVIEW_OPERATOR` and the absolute paths `RELAVIUM_PREVIEW_IDENTITY` and `RELAVIUM_PREVIEW_KNOWN_HOSTS` from the protected operator inventory. Run [`sh infra/hetzner/portal.command`](../../infra/hetzner/portal.command) from this checkout with the pinned operator credentials. Keep the terminal open. Visit [Portal](http://portal.localhost:18788/) or [Admin](http://admin.localhost:18789/). These connections use SSH authorization and go directly to the private web server. Preserve the hostname and port. Press Control-C to disconnect.

## Service and replacement

The [private Caddy configuration](../../infra/hetzner/Caddyfile) runs in [relavium-portal-preview.service](../../infra/hetzner/relavium-portal-preview.service) with its admin API disabled. It reads `/opt/relavium-previews/portal/current/{portal,admin}`. This Caddy process has a 256 MiB and half-CPU limit. The [shared slice](../../infra/hetzner/previews.slice) caps all its members together at two CPUs and 3 GiB, including UptimeFinch reader, management and workforce units. Production Caddy is outside the slice. The disk and host are shared. Keep builds off this VM.

Keep the operator-managed [receiver](../../infra/hetzner/test-deploy/README.md) separate from these web builds. It checks the six files via the two loopback hosts during activation. The private service follows the shared pointer without restarting. The unit loads `/etc/relavium-portal-preview/Caddyfile` under root ownership. For an authorized configuration change, preserve the previous file, validate and restart only the private preview service, then check both tunnel URLs. Revert the file and restart on failure. A UI rollback cannot revert this configuration. CI never installs system units or edits the gateway configuration.

## Publish to Helsinki test

**Before dispatch.** Require a clean full build, successful local preview verification and a successful `sh infra/hetzner/check-preview.sh` health check. Then run `sh infra/hetzner/check-preview.sh --compare`. A new UI build may intentionally differ from the served release. The comparison stops on the first difference. For the complete local inventory, run `python3 -B infra/hetzner/test-deploy/package_preview.py "$output"` with a new private archive path outside the checkout after verification. Compare all six hashes and the normalized archive digest with the workflow summary. A comparison exit of 0 is not required to dispatch.

| Comparison | Action |
| --- | --- |
| 0 · All six files match | Leave the current release selected. Skip publication. An access-only probe is still permitted. |
| 1 · Different bytes | Confirm the change matches the reviewed revision. Only an expected difference can proceed to the owner approval checks. Investigate unexpected differences first. |
| 2 or any other error · Inconclusive | Stop. Resolve the failed check and rerun both checks. |

After publication the comparison **must** exit 0 against that same revision. Verify both live sites separately. If the branch moved during publication, inspect both pointers and the served content before any retry or reversal.

**Owner approval.** The [workflow](../../.github/workflows/helsinki-test.yml) validates PRs and pushes to `Master` without deployment credentials. A merge runs checks only. [Manual dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) becomes available after the workflow reaches the default branch. Keep the repository private with the owner as sole writer and `helsinki-test` restricted to the single branch `Master`. The owner deferred branch protection. Reassess [ADR-0011](../decisions/0011-portal-test-delivery.md) before changing visibility or writers.

1. Review and merge the same-repository `development` PR into `Master`. Require successful PR checks including SonarCloud, then the successful Master push run. Use the resulting full 40-character commit on Master for the build and comparison above. A direct push is ineligible.
2. Before first use, follow the [receiver instructions](../../infra/hetzner/test-deploy/README.md) to verify host configuration, source restriction, baseline and recovery. Keep environment variable `HELSINKI_TEST_READY` set to `false` until these checks pass. Set it to `probe` for the initial access check, then to `true` only after a successful owner-dispatched GitHub Actions probe. Require the [updated receiver](../../infra/hetzner/test-deploy/README.md#portal-private-transport) and evidence of both origins and both pointers. A legacy probe warning or workstation probe alone cannot qualify the runner. Reset it to `false` on drift. A probe checks connectivity without publishing or changing pointers. It may run even if the current files match.
3. As `cemililik`, open [Actions](https://github.com/HodeTech/relavium-portal/actions/workflows/helsinki-test.yml), select **Helsinki test · Portal and Admin → Run workflow → Master**, enter the exact reviewed commit and choose **probe** for the initial access check. Verify the probe result. Only for a reviewed change, use a fresh run with **publish**. That submission grants approval for that commit and attempt. Never rerun a failed job. Inspect the live state before making a new decision. A changed Master head needs fresh checks.
4. Record the PR, revision, archive digest, all six hashes from `pnpm run check:preview`, result and active pointer. A probe leaves deployment history unchanged. For the CLI equivalent, set `approved_sha` manually from the review and choose one operation per invocation. The example checks access only.

```sh
gh workflow run helsinki-test.yml --repo HodeTech/relavium-portal --ref Master \
  -f approved_sha="$approved_sha" -f operation=probe
gh run list --repo HodeTech/relavium-portal --workflow helsinki-test.yml --event workflow_dispatch --limit 3
```

The workflow runs `pnpm run ci` on Node 22.23.1 with the frozen lock, Bun, [sandboxed Chrome](development-environment.md#reproduce-locally) and disposable PostgreSQL. The [preview check](../../tools/preview.mjs) runs through `pnpm run check:preview` and verifies both UI manifests, revision, input fingerprint, lock digest and all six file hashes. Portal and Admin move together. The private Caddyfile stays under operator control. Neither the worker nor API, gateway, database or test credentials enter the bundle. API and gateway keep their authenticated 503 responses. Before enabling either endpoint, qualify its separate runtime, identity, data isolation, health check and rollback under P00-07. Never copy a Bun service into a static UI root.

The deployment job downloads the checked archive, verifies SHA-256, rejects stale commits and uses `test-portal` on TCP 2225 through [the private link](../../infra/hetzner/test-deploy/README.md#portal-private-transport). Keep the separate SSH and tunnel secrets in the Portal test environment. Never use operator keys or browser passwords in Actions. The archive expires after seven days. The runner verifies the expected anonymous HTTPS 401. Run `sh infra/hetzner/check-preview.sh` on the operator workstation to confirm authenticated behavior.

**Recovery.** The receiver restores the previous pointer on a failed activation check. A runner network failure after activation can leave the new release active. Inspect `ci/active` and `ci/previous` before deciding. The following commands are for the operator on the VM. Run the last line only to reverse a completed publication with a known previous release.

```sh
cd /opt/relavium-previews/portal
readlink ci/active
readlink ci/previous
sudo -u test-portal env -i /usr/bin/python3 -I /usr/local/libexec/test-deploy/portal/receive.py rollback
```

Recheck the test URL and both live sites. Keep `current -> ci/active` and the root-owned `baseline` link intact. Before the first successful test publication, `ci/previous` is absent. A rollback requires an intact distinct previous target. If the active directory disappeared or its six files fail structural validation, successful recovery clears the unusable reverse target. Inspect any damaged files before the next publication. Verify that a fresh probe reports the restored pair and `previous=none`. When both releases are intact the operation swaps them. If neither is usable, stop dispatch and have the operator verify the root-owned baseline and the six UI files, restore that pair under the original link layout, recheck the private origins and HTTPS, then reconcile both pointers. Ordinary publication still requires an intact active pair.

## Initial evidence

The [console inspection](../roadmap/p01-evidence.md#helsinki-console-inspection) identified the shared receiver mismatch. The [2026-12-21 operator checks](../roadmap/p01-evidence.md#cx33-retirement-and-test-approval) cover the dedicated Portal receiver and the current release. The first GitHub Actions probe still requires the reviewed merge.

**Operator report · 2026-12-20 · Unverified in this session.** On 2026-12-20, the two web builds from clean source `1143552054da3b0e5b539e6826d892f816603524` and contract `pilot-1` matched the six installed files through SSH. Wrong-host reads and `/artifact.json` returned 404. Both ports were bound to 127.0.0.1. The [existing environment plan](private-environments.md) still governs future staging. **NOT RUN · real integration.** No provider, live identity, payment, external status integration, load or site-loss qualification was attempted.

**Review focus.** Recheck the separate host and password for each origin, the fixed upstream Host headers and the absence of an API or gateway upstream. Repeat the HTTPS checks before publication. Verify the operator-only SSH fallback within an authorized maintenance window.

The initial private service configuration was recorded in `8bdbaa3`. The [installed unit](../../infra/hetzner/relavium-portal-preview.service) was revised in `5ea9ee9` and verified on the host from `3a64211` on 2026-12-21. The follow-up workstation run of `pnpm run ci` passed all five builds, offline EN/TR, simulator, rollback, disposable PostgreSQL and restore checks. Generated files from that documentation worktree were not used to replace the installed clean web artifacts.

**PASS · HTTPS · 2026-12-20.** Both protected UIs returned 401 anonymously, 200 after sign-in and 404 for the private manifest. The six HTML, CSS and JavaScript hashes matched through HTTPS. **BLOCKED · operator SSH · 2026-12-20.** That connection timed out before login. On 2026-12-21 the operator verified the private receiver through WireGuard, then confirmed it remained reachable after the temporary administrative rule was removed. See the [subsequent checks](../roadmap/p01-evidence.md#cx33-retirement-and-test-approval). See [host evidence](../roadmap/p01-evidence.md#shared-cx33-verification). The API and gateway returned 401 anonymously and 503 on both tested paths after sign-in. P01-05 remains in progress.
