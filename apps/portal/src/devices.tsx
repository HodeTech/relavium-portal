import { type AccountView, devicePage, reference, review } from "@portal/contracts/access";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";

type Props = Readonly<{
  user: AccountView;
  busy: boolean;
  refresh: (body?: unknown, message?: string, read?: boolean) => Promise<unknown>;
}>;
export function Warning({ user, busy, refresh }: Props) {
  const tr = user.language === "tr";
  if (user.sharing === "clear") return null;
  const verify = user.sharing === "verify";
  return (
    <section role="alert">
      <h2>
        {verify
          ? tr
            ? "Hesabınızı doğrulayın"
            : "Verify your account"
          : tr
            ? "Cihazlarınızı kontrol edin"
            : "Review your devices"}
      </h2>
      <p>
        {verify
          ? tr
            ? "Paylaşım belirtileri devam ediyor. Çıkış yapıp e-posta ile hesabı kurtarın. CLI erişimi doğrulamaya kadar durduruldu."
            : "Signs of account sharing continued. Sign out and recover by email. CLI access is paused until verification."
          : tr
            ? "Bu hesap tek kişiliktir. Tanımadığınız cihazların bağlantısını kesin. Paylaşım sürerse doğrulama isteyeceğiz."
            : "This account is for one person. Disconnect unfamiliar devices. Continued sharing will require verification."}
      </p>
      {!verify && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void refresh(
              { action: "acknowledge", scope: user.scope, revision: user.revision },
              tr ? "Uyarıyı gördüğünüz kaydedildi." : "Warning acknowledged.",
            )
          }
        >
          {tr ? "Anladım" : "I understand"}
        </button>
      )}
    </section>
  );
}
export function Devices({ user, busy, refresh, offline = false }: Props & { offline?: boolean }) {
  const [pending, setPending] = useState<ReturnType<typeof review.parse>>();
  const [expired, setExpired] = useState(false);
  const deny = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusCode = useRef(false);
  useLayoutEffect(() => {
    if (pending) deny.current?.focus();
    else if (!busy && (expired || focusCode.current)) {
      focusCode.current = false;
      input.current?.focus();
    }
  }, [pending, expired, busy]);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(
      () => {
        setPending(undefined);
        setExpired(true);
      },
      Math.max(0, pending.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pending]);
  const tr = user.language === "tr";
  const owned = { scope: user.scope, revision: user.revision };
  const format = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "long" });
  async function inspect(raw: FormDataEntryValue | null) {
    if (typeof raw !== "string") return;
    const result = review.safeParse(
      await refresh({ action: "review", ...owned, code: raw.trim().replace("-", "") }, "", false),
    );
    if (result.success) {
      setExpired(false);
      setPending(result.data);
    }
  }
  async function decide(approve: boolean) {
    if (!pending) return;
    const message = approve
      ? tr
        ? "Onaylandı. Bağlantıyı terminalden tamamlayın."
        : "Approved. Finish connecting in your terminal."
      : tr
        ? "Bağlantı reddedildi."
        : "Connection denied.";
    focusCode.current = true;
    setPending(undefined);
    await refresh({ action: "decide", ...owned, challenge: pending.challenge, approve }, message);
  }
  return (
    <div className="stack">
      {expired && (
        <p role="alert">
          {tr
            ? "İsteğin süresi doldu. CLI üzerinden yeniden başlatın."
            : "Request expired. Start again in the CLI."}
        </p>
      )}
      <section className="panel pairing">
        {pending ? (
          <fieldset>
            <legend>{tr ? "Bağlantı isteği" : "Connection request"}</legend>
            <div id="request-details">
              <strong>{pending.label}</strong>
              <p>
                {user.email} · {user.plan}
              </p>
              <p>
                {tr ? "Son onay zamanı" : "Expires"} · {format.format(pending.expires)}
              </p>
              <p>
                {tr
                  ? "Yalnızca kendi başlattığınız isteği onaylayın. Bağlantı model seçmez veya ücretli kullanımı açmaz."
                  : "Approve only a request you started. Connecting does not select a model or enable paid usage."}
              </p>
            </div>
            {user.sharing === "verify" && (
              <p>
                {tr
                  ? "Onay için önce e-posta ile hesabınızı kurtarın."
                  : "Recover your account by email before approving."}
              </p>
            )}
            <div className="actions">
              <button
                aria-describedby="request-details"
                ref={deny}
                type="button"
                disabled={busy}
                onClick={() => void decide(false)}
              >
                {tr ? "Reddet" : "Deny"}
              </button>
              <button
                className="primary"
                aria-describedby="request-details"
                type="button"
                disabled={busy || user.sharing === "verify"}
                onClick={() => void decide(true)}
              >
                {tr ? "Bağlantıyı onayla" : "Approve connection"}
              </button>
            </div>
          </fieldset>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void inspect(new FormData(e.currentTarget).get("code"));
            }}
          >
            <h2>
              <Icon name="devices" /> {tr ? "Yeni cihaz bağla" : "Connect a device"}
            </h2>
            <label>
              {tr ? "CLI cihaz kodu" : "CLI device code"}
              <input
                name="code"
                autoCapitalize="characters"
                autoCorrect="off"
                ref={input}
                disabled={busy || offline}
                required
                minLength={8}
                maxLength={9}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="hint"
              />
            </label>
            <p id="hint">
              {offline
                ? tr
                  ? "Çevrimdışı önizlemede cihaz kodu girilemez."
                  : "Device codes are disabled in the offline preview."
                : tr
                  ? "Terminalinizde görünen 8 karakteri girin. E-posta giriş kodunu burada kullanmayın."
                  : "Enter the 8 characters from your terminal. Your email sign-in code is separate."}
            </p>
            <button disabled={busy || offline} type="submit" className="primary">
              {tr ? "Cihazı incele" : "Review device"}
            </button>
          </form>
        )}
      </section>
      <Connections user={user} busy={busy} refresh={refresh} clear={() => setPending(undefined)} />
    </div>
  );
}
function Connections({ user, busy, refresh, clear }: Props & { clear: () => void }) {
  const tr = user.language === "tr";
  const [revoke, setRevoke] = useState<string>();
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState<{
    source: AccountView;
    data: ReturnType<typeof devicePage.parse>;
    cursors: string[];
  }>();
  const current = page?.source === user ? page : undefined;
  const { devices, next } = current?.data ?? user;
  const owned = { scope: user.scope, revision: user.revision };
  const format = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "long" });
  const describe = (item: AccountView["devices"][number]) =>
    `${item.label} · ${reference(item.device)}`;
  const last = (item: AccountView["devices"][number]) =>
    `${tr ? "Son etkinlik" : "Last active"} · ${format.format(item.activity)}`;
  const selected = devices.find((item) => item.device === revoke);
  const all = revoke === "all";
  useLayoutEffect(() => {
    if (revoke) cancel.current?.focus();
  }, [revoke]);
  function ask(id: string, button: HTMLButtonElement) {
    trigger.current = button;
    setRevoke(id);
  }
  async function navigate(cursors: string[]) {
    setRevoke(undefined);
    const after = cursors.at(-1);
    if (!after) setPage(undefined);
    else {
      const result = devicePage.safeParse(
        await refresh({ action: "devices", ...owned, after }, "", false),
      );
      if (result.success) setPage({ source: user, data: result.data, cursors });
    }
    title.current?.focus();
  }
  async function disconnect() {
    if (all) clear();
    await refresh(
      { action: "revoke", device: revoke, ...owned },
      tr ? "Bağlantı kesildi." : "Disconnected.",
    );
    setRevoke(undefined);
    title.current?.focus();
  }
  return (
    <section className="panel sessions">
      <div className="row between">
        <h2 tabIndex={-1} ref={title}>
          {tr ? "Bağlı cihazlar" : "Connected devices"}
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setRevoke(undefined);
            void refresh();
          }}
        >
          <Icon name="refresh" size={16} />
          {tr ? "Yenile" : "Refresh"}
        </button>
      </div>
      <p>
        {tr
          ? "Tüm cihazlar aynı kullanım limitini paylaşır."
          : "All devices share one account allowance."}
      </p>
      {devices.length === 0 ? (
        <p>{tr ? "Bağlı cihaz yok." : "No connected devices."}</p>
      ) : (
        <ul className="device-list">
          {devices.map((item) => (
            <li key={item.device}>
              <span className="tile">
                <Icon name="terminal" />
              </span>
              <div>
                <strong>{describe(item)}</strong>
                <p>{last(item)}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`${tr ? "Bağlantıyı kes" : "Disconnect"} · ${describe(item)}`}
                onClick={(e) => ask(item.device, e.currentTarget)}
              >
                {tr ? "Bağlantıyı kes" : "Disconnect"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        {current && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void navigate(current.cursors.slice(0, -1))}
          >
            {tr ? "Önceki" : "Previous"}
          </button>
        )}
        {next && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void navigate([...(current?.cursors ?? []), next])}
          >
            {tr ? "Sonraki" : "Next"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={(e) => ask("all", e.currentTarget)}>
          {tr ? "Tüm bağlantıları kes" : "Disconnect all"}
        </button>
      </div>
      {(all || selected) && (
        <fieldset>
          <legend>
            {selected ? describe(selected) : tr ? "Tüm CLI cihazları" : "All CLI devices"}
          </legend>
          {selected && <p>{last(selected)}</p>}
          {all && (
            <p>
              {tr
                ? "Bu hesaba bağlı bekleyen onaylar da iptal edilir."
                : "Pending approvals for this account will also be cancelled."}
            </p>
          )}
          <p>
            {tr
              ? "CLI üzerinden hesap erişimi sona erer. Yerel dosyalar ve kişisel anahtarlar korunur."
              : "This ends CLI access. Local files and personal keys stay on the device."}
          </p>
          <div className="actions">
            <button
              ref={cancel}
              type="button"
              disabled={busy}
              onClick={() => {
                setRevoke(undefined);
                trigger.current?.focus();
              }}
            >
              {tr ? "Vazgeç" : "Cancel"}
            </button>
            <button
              type="button"
              className="warn"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              {tr ? "Bağlantıyı kesmeyi onayla" : "Confirm disconnect"}
            </button>
          </div>
        </fieldset>
      )}
    </section>
  );
}
