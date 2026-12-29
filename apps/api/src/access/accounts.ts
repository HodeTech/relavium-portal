import {
  accountView,
  type CustomerAction,
  customerAction,
  issuer,
  type Language,
  mailbox,
} from "@portal/contracts";
import { personalMail } from "@portal/contracts/access";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { activity } from "../ledger/activity.ts";
import { history, personalView, spending } from "../ledger/desks.ts";
import { Denied } from "../ledger/model.ts";
import { codeAttempts, codeMinutes, portal } from "./auth.ts";
import {
  type Auth,
  claim,
  type DB,
  IdentityConflict,
  InactiveMember,
  type LocalServices,
  refuse,
  reply,
} from "./common.ts";
import { connected, decide, expireDevices } from "./devices.ts";
import { conversation } from "./support.ts";

const assertion = z.strictObject({
  issuer,
  subject: z.string().regex(/^[\w-]{1,96}$/),
  email: mailbox,
  verified: z.literal(true),
  audience: z.literal(portal),
  nonce: z.uuid(),
  event: z.uuid(),
  expires: z.int(),
});
type Action<A> = Extract<CustomerAction, { action: A }>;

async function serialize(db: DB, email: string) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email},0))`);
}
async function enroll(db: DB, principal: string, language: Language) {
  // Avoid even running the provisioning trigger on a returning account.
  await db.execute(sql`insert into identity.member(principal,language)
 select ${principal},${language} where not exists(select from identity.member where principal=${principal})`);
  const [row] = await db.execute(
    sql`select active from identity.member where principal=${principal} for update`,
  );
  if (!row?.active) throw new InactiveMember();
}
async function emailAccess(db: DB, auth: Auth, input: Action<"send" | "verify">) {
  const { email, recovery } = input;
  await serialize(db, email);
  if (input.action === "send") {
    const sent =
      await db.execute(sql`insert into identity.challenge(email,recovery,sent) values(${email},${recovery},clock_timestamp())
   on conflict(email,recovery) do update set sent=excluded.sent,invalidated=false
   where identity.challenge.sent<=clock_timestamp()-interval '30 seconds'`);
    if (!sent.count) return refuse("wait", 429);
    await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    return reply({ sent: true });
  }
  const [current] = await db.execute(
    sql`select recovery from identity.challenge where email=${email} and recovery=${recovery}
      and not invalidated and sent>clock_timestamp()-make_interval(mins=>${codeMinutes}::int)`,
  );
  if (current?.recovery !== recovery) return refuse("code", 400);
  if (
    recovery &&
    !(await db.execute(sql`select id from identity.principal where email=${email}`)).length
  )
    return refuse("code", 400);
  // Commit failed attempt counts, but never expose a library response or its token.
  const result = await auth.api.signInEmailOTP({
    body: { email, otp: input.otp },
    asResponse: true,
  });
  if (result.status === 400 || result.status === 401 || result.status === 403) {
    await db.execute(
      sql`update identity.challenge set failures=failures+1,invalidated=failures+1>=${codeAttempts} where email=${email} and recovery=${recovery}`,
    );
    return refuse("code", 400);
  }
  if (!result.ok) throw new Error("unavailable");
  const { user, token } = z
    .object({ user: z.object({ id: z.string(), email: mailbox }), token: z.string() })
    .parse(await result.json());
  if (user.email !== email) throw new Error("unavailable");
  await enroll(db, user.id, input.language);
  await db.execute(
    sql`update identity.challenge set invalidated=true where email=${email} and recovery=${recovery}`,
  );
  if (recovery) {
    await db.execute(
      sql`update identity.challenge set invalidated=true where email=${email} and not recovery`,
    );
    await db.execute(
      sql`update identity.member set revision=revision+1,recoveries=recoveries+1 where principal=${user.id}`,
    );
    await db.execute(
      sql`delete from identity.session where "userId"=${user.id} and token<>${token}`,
    );
    await db.execute(
      sql`update identity.account set active=false,"updatedAt"=now() where "userId"=${user.id} and active`,
    );
  }
  return reply({ signedIn: true }, 200, result);
}

async function bindIdentity(
  db: DB,
  id: string,
  a: z.infer<typeof assertion>,
  bound: Record<string, unknown> | undefined,
  owner?: string,
) {
  if (bound && !bound.active) {
    if (
      !owner ||
      (
        await db.execute(
          sql`select id from identity.account where "userId"=${id} and "providerId"=${a.issuer} and active`,
        )
      ).length
    )
      return refuse("conflict", 409);
    await db.execute(
      sql`update identity.account set active=true,"updatedAt"=now() where "userId"=${id} and "providerId"=${a.issuer} and "accountId"=${a.subject}`,
    );
  } else if (!bound) {
    const added =
      await db.execute(sql`insert into identity.account(id,"userId","providerId","accountId")
   values(gen_random_uuid(),${id},${a.issuer},${a.subject}) on conflict do nothing`);
    if (!added.count) {
      if (!owner) throw new IdentityConflict();
      return refuse("conflict", 409);
    }
  }
}
async function verifyAssertion(db: DB, input: Action<"link" | "login">, services: LocalServices) {
  const nonce = crypto.randomUUID();
  const parsed = assertion.safeParse(services.identify(input.issuer, nonce));
  if (!parsed.success) return;
  const a = parsed.data;
  if (
    a.issuer !== input.issuer ||
    a.nonce !== nonce ||
    a.expires <= Date.now() ||
    a.expires > Date.now() + 60000 ||
    !(await claim(db, a.event))
  )
    return;
  return a;
}
async function social(
  db: DB,
  auth: Auth,
  input: Action<"link" | "login">,
  services: LocalServices,
  owner?: string,
) {
  const a = await verifyAssertion(db, input, services);
  if (!a) return refuse();
  if (!owner) await serialize(db, a.email);
  const adapter = (await auth.$context).internalAdapter;
  const existing = await adapter.findUserByEmail(a.email);
  const [bound] = await db.execute(
    sql`select "userId",active from identity.account where "providerId"=${a.issuer} and "accountId"=${a.subject}`,
  );
  if (bound && bound.userId !== existing?.user.id) return refuse();
  if (owner) {
    if (existing?.user.id !== owner) return refuse();
  } else if (existing && !bound?.active) return refuse("link", 409);
  const id =
    existing?.user.id ??
    (
      await adapter.createUser(
        { email: a.email, emailVerified: true, name: "" },
        { method: "test" },
      )
    ).id;
  const denied = await bindIdentity(db, id, a, bound, owner);
  if (denied) return denied;
  if (input.action === "link") {
    if (bound?.active) return reply({ linked: true });
    await db.execute(sql`update identity.member set revision=revision+1 where principal=${id}`);
    return reply({ linked: true });
  }
  await enroll(db, id, input.language);
  const result = await auth.api.issueVerified({ body: { principal: id }, asResponse: true });
  if (!result.ok) throw new Error("unavailable");
  return reply({ signedIn: true }, 200, result);
}

export async function customer(
  db: DB,
  auth: Auth,
  headers: Headers,
  body: unknown,
  services: LocalServices,
  inventory?: unknown,
) {
  const parsed = customerAction.safeParse(body);
  if (!parsed.success) return refuse("invalid", 400);
  const input = parsed.data;
  if (input.action === "signout") {
    const result = await auth.api.signOut({ headers, asResponse: true });
    if (!result.ok) throw new Error("unavailable");
    return reply({ signedOut: true }, 200, result);
  }
  const login = await auth.api.getSession({ headers });
  if (!login) {
    if (input.action === "send" || input.action === "verify") return emailAccess(db, auth, input);
    if (input.action === "login") return social(db, auth, input, services);
    return refuse("session", 401);
  }
  const id = login.user.id;
  // The scoped checkout service takes the member lock itself. It rechecks
  // this exact browser session under that lock, including for documents.
  if (input.action === "checkout") {
    return checkoutRequest(db, headers, services, input, id, login.session.id);
  }
  const readMember = () =>
    db.execute(sql`select scope,plan,language,currency,chosen_currency,revision,sharing,warned_at is not null as acknowledged,first_success is not null as success
   from identity.member where principal=${id} and active for update`);
  let [member] = await readMember();
  if (member && (await expireDevices(db, id))) [member] = await readMember();
  if (
    !member ||
    !(
      await db.execute(
        sql`select id from identity.session where id=${login.session.id} and "userId"=${id} and "expiresAt">clock_timestamp() for share`,
      )
    ).length
  )
    return refuse("session", 401);
  if (input.action === "view") {
    const view = async () => {
      const account = services.ledger
        ? await personalView(db, id, z.uuid().parse(member.scope), login.session.id)
        : undefined;
      const links = await db.execute(
        sql`select "providerId" from identity.account where "userId"=${id} and active order by 1`,
      );
      const usage = account?.usage;
      const { chosen_currency, ...identity } = member;
      const plan = usage?.plan ?? String(member.plan);
      const active = usage?.active ?? true;
      const enabled = !!usage && !!services.checkout?.(String(member.scope));
      // Pre-checkout account readers only understand Free inventory.
      const showCatalog = active && (enabled || plan === "Free");
      let data: z.infer<typeof accountView.shape.inventory>;
      if (showCatalog) {
        const available =
          typeof inventory === "function" ? inventory(plan.toLowerCase()) : inventory;
        data = accountView.shape.inventory.safeParse(available).data;
      }
      return reply(
        accountView.parse({
          ...identity,
          success: identity.success || !!account?.success,
          ...(enabled
            ? { checkoutEnabled: true, followCountry: !chosen_currency, period: account?.period }
            : {}),
          usage,
          plan,
          catalogEnabled: services.catalog && showCatalog ? true : undefined,
          inventory: data?.plan === plan.toLowerCase() ? data : undefined,
          ...(await connected(db, id)),
          expires: login.session.expiresAt.getTime(),
          email: login.user.email,
          linked: links.map((row) => row.providerId),
        }),
      );
    };
    return view();
  }
  const change = async () => {
    if (!("scope" in input) || input.scope !== member.scope) return refuse("conflict", 409);
    if (input.action === "spending" || input.action === "preview-spending")
      return services.ledger
        ? spending(db, id, login.session.id, z.int().parse(member.revision), input)
        : refuse();
    if (input.revision !== member.revision) return refuse("conflict", 409);
    if (input.action === "notices") {
      return readMail(db, login.session.id, input.scope);
    }
    if (input.action === "support") return conversation(db, input, login.session.id);
    if (input.action === "activity") return readActivity(db, input, login.session.id, services);
    if (input.action === "devices") return reply(await connected(db, id, input.after));
    if (input.action === "decide" && input.approve && member.sharing === "verify") return refuse();
    if (input.action === "link") {
      if (login.session.createdAt.getTime() + 300000 <= Date.now()) return refuse("recent", 403);
      return social(db, auth, input, services, id);
    }
    if (input.action !== "preferences") return decide(db, auth, headers, id, input);
    await db.execute(
      sql`update identity.member set language=${input.language},
    currency=case when ${input.display === "keep"} then currency else ${input.currency} end,
    chosen_currency=case when ${input.display === "keep"} or (${input.display === undefined} and currency=${input.currency}) then chosen_currency else ${input.display !== "country"} end,revision=revision+1 where principal=${id}`,
    );
    return reply({ saved: true });
  };
  return change();
}

async function readActivity(
  db: DB,
  input: Action<"activity">,
  session: string,
  services: LocalServices,
) {
  if (!services.ledger) return refuse();
  const { book } = await history(db, input.scope, session);
  if (book.seq !== input.sequence) return refuse("conflict", 409);
  try {
    return reply(activity(book, input));
  } catch (e) {
    if (e instanceof Denied && e.message === "stale") return refuse("conflict", 409);
    if (e instanceof Denied) return refuse();
    throw e;
  }
}

async function readMail(db: DB, session: string, scope: string) {
  const [row] = await db.execute(sql`select mail.summary(${session},${scope}) as items`);
  return row?.items ? reply(personalMail.parse({ scope, rows: row.items })) : refuse();
}
async function checkoutRequest(
  db: DB,
  headers: Headers,
  services: LocalServices,
  input: Action<"checkout">,
  id: string,
  session: string,
) {
  const desk = services.ledger && services.checkout?.(input.scope);
  if (!desk) return refuse();
  const pdf = headers.get("accept") === "application/pdf";
  const audit = async (order: string | null) => {
    if (input.command.kind !== "document") return;
    const [owner] = await db.execute(
      sql`select 1 from identity.member where principal=${id} and scope=${input.scope}`,
    );
    if (owner) await desk.recordDocument(input.scope, id, order, pdf ? "pdf" : "record");
  };
  try {
    if (pdf) {
      if (input.command.kind !== "document" || desk.routed?.scope !== input.scope) {
        await audit(null);
        return refuse();
      }
      const bytes = await desk.routed.invoice(session, input.command.order);
      await audit(input.command.order);
      return new Response(new Uint8Array(bytes), {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": "attachment; filename=invoice.pdf",
          "x-content-type-options": "nosniff",
          "cache-control": "private, no-store",
          "content-security-policy": "sandbox",
        },
      });
    }
    const result = await desk.customer(session, input);
    if (input.command.kind === "document") await audit(input.command.order);
    return reply(result);
  } catch (error) {
    await audit(null);
    return checkoutFailure(error, input.command.kind);
  }
}
function checkoutFailure(error: unknown, kind: Action<"checkout">["command"]["kind"]) {
  if (!(error instanceof Denied)) throw error;
  if (error.message === "session") return refuse("session", 401);
  if (kind === "return" && ["order", "ineligible"].includes(error.message))
    return refuse("ineligible", 409);
  if (
    ["stale", "price", "pending", "recipient", "ineligible", "cap", "method", "operation"].includes(
      error.message,
    )
  )
    return refuse(error.message, 409);
  return ["owner", "order", "document"].includes(error.message)
    ? refuse()
    : refuse("conflict", 409);
}
