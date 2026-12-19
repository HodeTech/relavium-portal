# Can Catalog list Relavium as a provider?

**2026-12-19 · Product Phase 2 · Build Phase 5 · Compatibility review**

Yes, with a dedicated path for the official provider. The present v1
reader rejects the proposed identity. Keep the reserved namespace intact
and introduce support for Relavium separately. The [design proposal](architecture/catalog-portal-sync.md)
covers only the Relavium provider and its Managed offers.

## Findings

| Evidence | Consequence |
| --- | --- |
| [Provider identities](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/packages/shared/src/constants.ts#L455-L474) reserve `relavium` and every ID beginning with `relavium-`. The four built-in adapter IDs do not include Relavium. | A normal provider definition cannot use the official ID. The names `relavium-portal` and `relavium-managed` have the same restriction. |
| [Provider definitions](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/packages/shared/src/provider-definition.ts#L17-L75) validate the identity and recognize four wire protocols. | A generic bearer header describes transport. It does not implement device approval, account selection, session renewal or Managed billing. |
| The [public directory reader](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/apps/cli/src/engine/signed-catalog/public-directory.ts) validates the complete array. The [v1 signed bundle](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/packages/shared/src/signed-catalog.ts#L108-L120) also validates every provider. | Adding a reserved ID to either legacy feed can invalidate the entire update for existing readers. Preserve both feeds. |
| The [agent provider schema](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/packages/shared/src/agent.ts#L45-L51) applies the same restriction. | A UI entry cannot by itself make `provider: relavium` a valid saved workflow. Review the persistence and resume contract separately. |
| The [provider menu](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/reference/cli/provider-and-model-management.md#catalog-directory-and-manual-connection) already lets users select built-in providers through Catalog and follow native setup. | Reuse that user experience. Selecting Relavium should start the existing planned account connection flow and allow the user to skip model selection. |
| [ADR-0012](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/decisions/0012-managed-inference-dual-mode.md) and the [provider reference](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/reference/shared-core/llm-provider-seam.md) plan a dedicated `ManagedGatewayProvider`. | A customer can see one Relavium provider while the gateway handles upstream execution. The existing provider interface and local engine remain valid. |

## Checks performed

The read-only check used the existing compiled shared schemas in the
Relavium checkout at `2da827ecc546d6e6d3dc16d1cb1dda7141a2a734`.
The identity, definition, bundle and agent source files and public directory
reader matched the linked `24d861616` revision. A synthetic provider with a
reserved example domain was used only for local parsing. No request went
to that domain.

| Candidate ID | Identity | Provider definition | Agent and qualified model reference | v1 bundle with a valid companion |
| --- | --- | --- | --- | --- |
| Ordinary test ID | Accepted | Accepted | Accepted | Accepted |
| `relavium` | Rejected | Rejected | Rejected | Rejected |
| `relavium-portal` | Rejected | Rejected | Rejected | Rejected |
| `relavium-managed` | Rejected | Rejected | Rejected | Rejected |

With the ordinary ID, an invented Managed protocol or device auth mode
also failed v1 validation. The directory finding follows from the reader
source and identity-array checks. No modified feed was published or
installed in a user's CLI.

The [live public directory](https://catalog.relavium.ai/catalog/providers.json)
and [signed setup manifest](https://catalog.relavium.ai/v1/stable/manifest.json)
were read on 2026-12-19 in Istanbul. The signed files matched
[release 1/4](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/releases/stable/README.md).
The [browser](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/docs/reference/catalog-browser.md) and
[setup package](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/decisions/0229-publish-signed-setup-metadata-on-request.md)
have distinct publication paths. Neither delivered an official Relavium
connection. Other providers' inventories have no bearing on which models
Relavium should sell.

## Compatibility boundary

A new, versioned official entry can live in the same catalog repository
and appear in the same browser. Older clients keep their present directory
and signed setup. Compatible clients can recognize the official identity
without relaxing validation of ordinary provider definitions. The
[client-owned contract](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/reference/shared-core/signed-model-catalog.md)
and [publisher](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/docs/architecture/publication-flow.md) will need coordinated
review before this becomes executable. This assessment changed no runtime,
credentials or publication.
