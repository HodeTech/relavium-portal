import {
  capability,
  type Finance,
  type FinanceStatus,
  financeReply,
  financeStatusReply,
  operationsMail,
  type StaffAction,
  type StaffChange,
  staffAction,
  staffView,
} from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { report, resolve } from "../ledger/desks.ts";
import { Denied } from "../ledger/model.ts";
import { catalogView, moderate } from "../publication/store.ts";
import { admin } from "./auth.ts";
import { campaignDesk, campaignScope, campaignUsed } from "./campaign-desk.ts";
import { type Auth, type DB, type LocalServices, refuse, reply } from "./common.ts";
import { management } from "./management.ts";
import { timelineView } from "./operations.ts";
import { conversation } from "./support.ts";

const proof = z.strictObject({
  issuer: z.literal("staff"),
  audience: z.literal(admin),
  nonce: z.uuid(),
  event: z.uuid(),
  subject: z.string().max(64),
  verified: z.literal(true),
  method: z.literal("passkey"),
  userVerified: z.literal(true),
  expires: z.int(),
});

async function signIn(db: DB, auth: Auth, services: LocalServices) {
  const nonce = crypto.randomUUID();
  const claim = proof.safeParse(services.identify("staff", nonce));
  if (!claim.success) return refuse();
  const a = claim.data;
  if (a.nonce !== nonce || a.expires <= Date.now() || a.expires > Date.now() + 60000)
    return refuse();
  if (
    !(await db.execute(sql`insert into workforce.claims values(${a.event}) on conflict do nothing`))
      .count
  )
    return refuse();
  await db.execute(sql`select revision from workforce.policy for share`);
  const [person] = await db.execute(
    sql`select id from workforce.principal where id=${a.subject} and active`,
  );
  if (!person) return refuse();
  const result = await auth.api.issueVerified({ body: { principal: a.subject }, asResponse: true });
  if (!result.ok) throw new Error("unavailable");
  return reply({ signedIn: true }, 200, result);
}
async function resources(db: DB, actor: string, owner: boolean) {
  return Array.from(
    await db.execute(sql`select r.id,r.label, coalesce(jsonb_agg(distinct p.value) filter (where p.value is not null),'[]') as permissions
 from workforce.resource r left join workforce.assignment a on a.resource=r.id and a.staff=${actor}
 left join workforce.role g on a.role=g.id left join lateral jsonb_array_elements_text(g.permissions) p on true
 group by r.id having ${owner} or count(p.value)>0 order by r.label`),
  );
}
async function authorize(
  db: DB,
  input: Exclude<StaffChange, { action: "catalog" }>,
  actor: string,
  owner: boolean,
  revision: number,
  catalogDesk: boolean,
) {
  const target = input.action === "save" ? input.role.id : input.resource;
  const operation = input.operation;
  const intent = JSON.stringify(input);
  const [prior] = await db.execute(
    sql`select intent=${intent}::jsonb as same,outcome from workforce.audit where actor=${actor} and operation=${operation}`,
  );
  // The general report grant also applies to account timelines. Only campaign.*
  // always requires the campaign desk on the global catalog resource.
  const wrongDesk =
    input.action === "exercise" &&
    input.permission.startsWith("campaign.") &&
    (!catalogDesk || input.resource !== (await campaignScope(db, actor, owner)));
  if (prior) {
    const replay = () => {
      if (!prior.same) return refuse("conflict", 409);
      // Exercises answer a current-policy question. Mutations retain historical receipts.
      if (
        input.action === "exercise" &&
        prior.outcome === "allowed" &&
        (input.revision !== revision || wrongDesk)
      )
        return refuse("conflict", 409);
      if (prior.outcome === "allowed") return reply({ recorded: true, outcome: prior.outcome });
      return prior.outcome === "conflict" ? refuse("conflict", 409) : refuse();
    };
    return replay();
  }
  const [resource] =
    input.action === "save"
      ? []
      : await db.execute(sql`select scope from workforce.resource where id=${input.resource}`);
  const action = input.action === "exercise" ? input.permission : input.action;
  let before: unknown = null;
  async function record(outcome: "allowed" | "denied" | "conflict") {
    const change = outcome === "allowed" && input.action !== "exercise";
    const next = revision + (change ? 1 : 0);
    if (change) await db.execute(sql`update workforce.policy set revision=${next}`);
    await db.execute(sql`insert into workforce.audit(actor,operation,action,target,scope,reason,outcome,prior_revision,revision,intent,before_state)
   values(${actor},${operation},${action},${target},${outcome === "allowed" ? (resource?.scope ?? null) : null},${input.reason},${outcome},${revision},${next},${intent}::jsonb,${before === null ? null : JSON.stringify(before)}::jsonb)`);
    if (outcome === "allowed") return reply({ outcome, revision: next });
    return refuse(outcome, outcome === "conflict" ? 409 : 403);
  }
  if (input.actor !== actor || (!owner && input.action !== "exercise")) return record("denied");
  if (input.revision !== revision) return record("conflict");
  if (input.action === "exercise") {
    const exercise = async () => {
      if (!resource || wrongDesk) return record("denied");
      if (!owner) {
        const [grant] =
          await db.execute(sql`select 1 from workforce.assignment a join workforce.role r on r.id=a.role
    where a.resource=${input.resource} and a.staff=${actor} and r.permissions ? ${input.permission} limit 1`);
        if (!grant) return record("denied");
      }
      return record("allowed");
    };
    return exercise();
  } else if (input.action === "save") {
    const saveRole = async () => {
      const role = input.role;
      const [duplicate] = await db.execute(
        sql`select id from workforce.role where lower(label)=lower(${role.label}) and id<>${role.id}`,
      );
      if (duplicate) return record("conflict");
      before =
        (
          await db.execute(sql`select label,permissions from workforce.role where id=${role.id}`)
        )[0] ?? null;
      await db.execute(sql`insert into workforce.role values(${role.id},${role.label},${JSON.stringify(role.permissions)}::jsonb)
   on conflict(id) do update set label=excluded.label,permissions=excluded.permissions`);
      return record("allowed");
    };
    return saveRole();
  } else {
    const assign = async () => {
      if (
        !resource ||
        !(
          await db.execute(
            sql`select id from workforce.principal where id=${input.staff} and not owner and (active or not ${input.enabled})`,
          )
        ).length ||
        !(await db.execute(sql`select id from workforce.role where id=${input.role}`)).length
      )
        return record("denied");
      const result = await db.execute(
        input.enabled
          ? sql`insert into workforce.assignment values(${input.role},${input.staff},${input.resource}) on conflict do nothing`
          : sql`delete from workforce.assignment where staff=${input.staff} and role=${input.role} and resource=${input.resource}`,
      );
      if (!result.count) return record("conflict");
      before = { enabled: !input.enabled };
      return record("allowed");
    };
    return assign();
  }
}
async function staffInquiry(
  db: DB,
  input: Extract<StaffAction, { action: "inbox" | "timeline" }>,
  session: string,
  actor: string,
  revision: number,
) {
  if (input.actor !== actor || (input.action === "timeline" && input.revision !== revision))
    return refuse("conflict", 409);
  return input.action === "inbox"
    ? conversation(db, input, session)
    : timelineView(db, input, session);
}
async function readMail(
  db: DB,
  input: Extract<StaffAction, { action: "mail-summary" }>,
  owner: boolean,
  actor: string,
  revision: number,
  session: string,
) {
  if (!owner || actor !== input.actor) return refuse();
  if (revision !== input.revision) return refuse("conflict", 409);
  const [row] = await db.execute(sql`select mail.summary(${session},null) as items`);
  return row?.items ? reply(operationsMail.parse({ actor, rows: row.items })) : refuse();
}
async function checkJournal(db: DB, actor: string, op: string, finance: boolean) {
  // The P04 authorization rehearsal also runs before expansion 018.
  const [schema] = await db.execute(
    sql`select to_regclass('workforce.finance_refusals') is not null as expanded, to_regclass('workforce.management') is not null as operations,to_regprocedure('helpdesk.used(text,uuid)') is not null as support`,
  );
  if (schema?.support) {
    const [mail] = await db.execute(sql`select helpdesk.used(${actor},${op}) as used`);
    if (mail?.used) return { error: refuse("conflict", 409) };
  }
  if (finance && !schema?.expanded) return { error: refuse() };
  const [used] = !schema?.expanded
    ? []
    : await db.execute(sql`select workforce.finance_recorded(${actor},${op}) as recorded,
 exists(select from workforce.finance_refusals where actor=${actor} and operation=${op}) as denied`);
  if (used?.denied || (!finance && used?.recorded)) return { error: refuse("conflict", 409) };
  return { schema, used };
}
async function financeScope(
  db: DB,
  actor: string,
  owner: boolean,
  resource: string,
  permission: FinanceStatus["kind"],
) {
  const [row] = await db.execute(sql`select scope from workforce.resource where id=${resource} and
(${owner} or exists(select from workforce.assignment a join workforce.role r on r.id=a.role
where a.staff=${actor} and a.resource=${resource} and r.permissions ? ${permission}))`);
  return z.uuid().safeParse(row?.scope).data;
}

async function receipt(
  db: DB,
  services: LocalServices,
  input: FinanceStatus,
  actor: string,
  revision: number,
  owner: boolean,
) {
  if (
    !services.financeStatus ||
    !services.finance ||
    services.financialResource?.(input.resource) === false ||
    input.actor !== actor ||
    input.revision !== revision
  )
    return refuse();
  const { resource, decisionId, kind } = input;
  const scope = await financeScope(db, actor, owner, resource, kind);
  if (!scope) return refuse();
  const [denied] =
    await db.execute(sql`select 1 from workforce.finance_refusals where actor=${actor}
    and operation=${decisionId} and resource=${resource} and kind=${kind}`);
  const posted = await services.financeStatus(scope, input);
  const state = posted ? "recorded" : denied ? "refused" : "unknown";
  return reply(financeStatusReply.parse({ actor, resource, decisionId, kind, state }));
}

function policyLock(input: StaffAction) {
  const reading =
    (input.action === "manage" && ["access", "terms", "subscription"].includes(input.task.kind)) ||
    (input.action === "campaign" && ["list", "review", "report"].includes(input.task.kind));
  return reading || ["view", "mail-summary", "timeline", "finance-status"].includes(input.action)
    ? sql`for share`
    : sql`for update`;
}
export async function staff(
  db: DB,
  auth: Auth,
  headers: Headers,
  body: unknown,
  services: LocalServices,
) {
  const parsed = staffAction.safeParse(body);
  if (!parsed.success) return refuse("invalid", 400);
  const input = parsed.data;
  if (input.action === "signout") {
    const current = await auth.api.getSession({ headers });
    if (current)
      await db.execute(
        sql`delete from workforce.session where id=${current.session.id} and "userId"=${current.user.id}`,
      );
    const result = await auth.api.clearStaff({ headers, asResponse: true });
    if (!result.ok) throw new Error("unavailable");
    return reply({ signedOut: true }, 200, result);
  }
  const login = await auth.api.getSession({ headers });
  if (!login)
    return input.action === "signin" ? signIn(db, auth, services) : refuse("session", 401);
  const actor = login.user.id;
  const lock = policyLock(input);
  const [policy] = await db.execute(sql`select revision from workforce.policy ${lock}`);
  const revision = z.int().parse(policy?.revision);
  const [person] =
    await db.execute(sql`select p.owner from workforce.principal p join workforce.session s on s."userId"=p.id
 where p.id=${actor} and s.id=${login.session.id} and p.active and s."expiresAt">clock_timestamp() for share of s`);
  if (!person) return refuse("session", 401);
  const owner = person.owner === true;
  if (input.action === "finance-status")
    return receipt(db, services, input, actor, revision, owner);
  if (input.action === "mail-summary") {
    return readMail(db, input, owner, actor, revision, login.session.id);
  }
  if (input.action === "inbox" && (await campaignUsed(db, actor, input.messageId)))
    return refuse("conflict", 409);
  if (input.action === "inbox" || input.action === "timeline")
    return staffInquiry(db, input, login.session.id, actor, revision);
  if (input.action === "view") {
    const view = async () => {
      const [available] = await db.execute(
        sql`select to_regprocedure('workforce.accounts(text)') is not null as ready,to_regprocedure('helpdesk.queue(text)') is not null as support`,
      );
      const accounts = available?.ready
        ? (await db.execute(sql`select workforce.accounts(${login.session.id}) as id`)).map(
            (row) => row.id,
          )
        : undefined;
      const [pending] = available?.support
        ? await db.execute(sql`select helpdesk.queue(${login.session.id}) as tasks`)
        : [];
      const list = await resources(db, actor, owner);
      const [plans] = services.catalogDesk
        ? await db.execute(sql`select c.resource from workforce.catalog_scope c
         where ${owner} or exists(select from workforce.assignment a join workforce.role r on r.id=a.role
         where a.resource=c.resource and a.staff=${actor} and r.permissions ? 'plan.edit')`)
        : [];
      return reply(
        staffView.parse({
          actor,
          accounts,
          queue: pending?.tasks,
          planResource: plans?.resource,
          campaignResource: services.catalogDesk
            ? await campaignScope(db, actor, owner)
            : undefined,
          finance: services.finance
            ? list.map((x) => String(x.id)).filter((id) => services.financialResource?.(id) ?? true)
            : [],
          owner,
          revision,
          budget: owner && services.ledger ? await report(db, login.session.id) : undefined,
          catalog: services.catalogDesk ? await catalogView(db, actor, owner, revision) : undefined,
          expires: login.session.expiresAt.getTime(),
          resources: owner
            ? list.map((item) => ({ ...item, permissions: capability.options }))
            : list,
          roles: owner
            ? Array.from(await db.execute(sql`select * from workforce.role order by label`))
            : [],
          staff: owner
            ? Array.from(
                await db.execute(
                  sql`select id,active from workforce.principal where not owner and (active or exists
                    (select from workforce.assignment where staff=id)) order by active desc,id`,
                ),
              )
            : [],
          assignments: owner
            ? Array.from(
                await db.execute(
                  sql`select * from workforce.assignment order by staff,resource,role`,
                ),
              )
            : [],
        }),
      );
    };
    return view();
  }
  type Mutation = Exclude<
    typeof parsed.data,
    {
      action:
        | "signin"
        | "view"
        | "signout"
        | "finance-status"
        | "timeline"
        | "inbox"
        | "mail-summary";
    }
  >;
  function operation(action: Mutation) {
    if (action.action === "finance" || action.action === "manage" || action.action === "campaign")
      return action.decisionId;
    if (action.action === "resolve") return action.decision;
    return action.operation;
  }
  const financeDecision = async (request: Finance, recorded: boolean) => {
    const op = request.decisionId;
    const prior =
      await db.execute(sql`select from workforce.audit where actor=${actor} and operation=${op}
union all select from workforce.reviews where actor=${actor} and operation=${op}
union all select from workforce.interventions where actor=${actor} and decision=${op}`);
    if (prior.length) return refuse("conflict", 409);
    const reject = async (reason: "authority" | "assignment" | "evidence") => {
      const denied = reason !== "evidence";
      await db.execute(sql`insert into workforce.finance_refusals(actor,operation,kind,resource,revision,outcome,reason)
select ${actor},${op},${request.task.kind},${request.resource},${revision},${denied ? "denied" : "conflict"},${reason}
where not workforce.finance_recorded(${actor},${op}) on conflict do nothing`);
      return denied ? refuse() : refuse("conflict", 409);
    };
    if (
      !services.finance ||
      services.financialResource?.(request.resource) === false ||
      request.actor !== actor ||
      (request.revision !== revision && (!recorded || request.task.kind === "inspect"))
    )
      return reject("authority");
    const permission =
      request.task.kind === "inspect" || request.task.kind === "dismiss"
        ? "refund"
        : request.task.kind;
    const scope = await financeScope(db, actor, owner, request.resource, permission);
    if (!scope) return reject("assignment");
    // Keep the live policy and session locked through the scoped decision commit.
    try {
      return reply(
        financeReply.parse(
          await services.finance(scope, {
            ...request,
            staffSession: login.session.id,
          }),
        ),
      );
    } catch (error) {
      // A failed connection or lock is retryable and must not consume the decision ID.
      if (!(error instanceof Denied)) throw error;
      return reject("evidence");
    }
  };
  const changeResource = async (
    request: Exclude<Mutation, Finance | { action: "manage" | "campaign" }>,
  ) => {
    if (request.action === "resolve") {
      if (!services.ledger) return refuse();
      if (
        (
          await db.execute(sql`select 1 from workforce.audit where actor=${actor} and operation=${request.decision}
      union all select 1 from workforce.reviews where actor=${actor} and operation=${request.decision}`)
        ).length
      )
        return refuse("conflict", 409);
      return resolve(db, actor, login.session.id, owner, revision, request);
    }
    // A staff operation has a single meaning across all journals under the policy lock.
    const other = request.action === "catalog" ? sql`workforce.audit` : sql`workforce.reviews`;
    if (
      (
        await db.execute(
          sql`select 1 from ${other} where actor=${actor} and operation=${request.operation}
        union all select 1 from workforce.interventions where actor=${actor} and decision=${request.operation}`,
        )
      ).length
    )
      return refuse("conflict", 409);
    if (request.action === "catalog")
      return services.catalogDesk ? moderate(db, request, actor, owner, revision) : refuse();
    return authorize(db, request, actor, owner, revision, !!services.catalogDesk);
  };
  const change = async () => {
    if (input.action === "signin") return refuse("conflict", 409);
    const finance = input.action === "finance";
    const op = operation(input);
    const checked = await checkJournal(db, actor, op, finance);
    if ("error" in checked) return checked.error;
    const { schema, used } = checked;
    if (input.action === "campaign")
      return services.catalogDesk
        ? campaignDesk(db, input, actor, revision, owner, login.session.id)
        : refuse();
    if (await campaignUsed(db, actor, op)) return refuse("conflict", 409);
    if (input.action === "manage") {
      if (!schema?.operations) return refuse("conflict", 409);
      return management(db, input, login.session.id);
    }
    if (
      schema?.operations &&
      (
        await db.execute(
          sql`select 1 from workforce.management where actor=${actor} and decision=${op}`,
        )
      ).length
    )
      return refuse("conflict", 409);
    if (input.action === "finance") return financeDecision(input, !!used?.recorded);
    return changeResource(input);
  };
  return change();
}
