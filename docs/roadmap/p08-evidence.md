# P08 evidence

**2026-12-27 · Portal engineering · Isolated development** under [P00-08](entry-review.md#isolated-development). See the [task register](tracking.md#p08) for external dependencies. All input, identity, delivery and financial records are synthetic.

## HodeConnect M4f

The [delivery matrix](hodeconnect-delivery.md#m4f-delivery-matrix) identifies the producer, verified digests, isolated credentials, approval boundaries and rollback. Keep three applications. The support simulator has no M4f sender. No real delivery, private route, production configuration or CLI acceptance is implied.

| Local check | Evidence | Verdict |
| --- | --- | --- |
| Portal development based on `3ad3bb8` · targeted verification | Lint and types, the ledger including restore and scoped summary checks, and isolated account/browser exercises exited 0. | PASS |
| [Paired fixture](../../tests/fixtures/hodeconnect-lab.mjs) · working changes | Seven synthetic tests passed. The [business test](../../tests/fixtures/hodeconnect-job.mjs) issued a code, lost the acceptance response, recovered by key, joined the early event and verified one submission and one sink message. | PASS |
