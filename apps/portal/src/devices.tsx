import {
  type AccountView,
  type CustomerAction,
  devicePage,
  reference,
  review,
} from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./art.tsx";

type Props = Readonly<{
  user: AccountView;
  busy: boolean;
  refresh: (body?: CustomerAction, message?: string, read?: boolean) => Promise<unknown>;
}>;
export function Warning({
  user,
  busy,
  refresh,
  navigate,
}: Props & { navigate: (page: "devices") => void }) {
  const tr = user.language === "tr";
  if (user.sharing === "clear") return null;
  const verify = user.sharing === "verify";
  return (
    <section className="warning" aria-labelledby="sharing-title">
      <h2 id="sharing-title">
        {verify
          ? localize(tr, "Verify your account", "Hesabınızı doğrulayın")
          : localize(tr, "Review your devices", "Cihazlarınızı kontrol edin")}
      </h2>
      <p>
        {verify
          ? localize(
              tr,
              "Signs of account sharing continued. CLI access is paused. Sign out and recover by email. Recovery disconnects all CLI devices and cancels pending approvals. Reconnect your devices afterwards.",
              "Paylaşım belirtileri devam ediyor. CLI erişimi durduruldu. Çıkış yapıp hesabı e-posta ile kurtarın. Kurtarma tüm CLI cihazlarının bağlantısını keser ve bekleyen onayları iptal eder. Ardından cihazlarınızı yeniden bağlayın.",
            )
          : localize(
              tr,
              "This account is for one person. Disconnect unfamiliar devices. Continued sharing will require verification.",
              "Bu hesap tek kişiliktir. Tanımadığınız cihazların bağlantısını kesin. Paylaşım sürerse doğrulama isteyeceğiz.",
            )}
      </p>
      {!verify && user.acknowledged && (
        <p>{localize(tr, "You acknowledged this warning.", "Uyarıyı gördünüz.")}</p>
      )}
      <div className="actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            navigate("devices");
            requestAnimationFrame(() => document.getElementById("connected-devices")?.focus());
          }}
        >
          {localize(tr, "Review connected devices", "Bağlı cihazları incele")}
        </button>
        {!verify && !user.acknowledged && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void refresh(
                { action: "acknowledge", scope: user.scope, revision: user.revision },
                localize(tr, "Warning acknowledged.", "Uyarıyı gördüğünüz kaydedildi."),
              )
            }
          >
            {localize(tr, "I understand", "Anladım")}
          </button>
        )}
      </div>
    </section>
  );
}
export function Devices({
  user,
  busy,
  refresh,
  offline = false,
  error,
}: Props & { offline?: boolean; error: string }) {
  const [pending, setPending] = useState<ReturnType<typeof review.parse>>();
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  const issue = failed && !!error;
  const deny = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusCode = useRef(false);
  const previous = useRef(user);
  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = user;
    if (prior.revision === user.revision) return;
    // Only a single preference change can carry the same review across languages.
    if (
      prior.language !== user.language &&
      prior.revision + 1 === user.revision &&
      prior.sharing === user.sharing
    )
      return;
    setPending(undefined);
    setExpired(false);
  }, [user]);
  useLayoutEffect(() => {
    if (pending) deny.current?.focus();
    else if (!busy && (expired || issue || focusCode.current)) {
      focusCode.current = false;
      input.current?.focus();
    }
  }, [pending, expired, busy, issue]);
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
  const format = useMemo(
    () => new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "long" }),
    [user.language],
  );
  async function inspect(raw: FormDataEntryValue | null) {
    if (typeof raw !== "string") return;
    setFailed(false);
    const result = review.safeParse(
      await refresh({ action: "review", ...owned, code: raw.trim().replace("-", "") }, "", false),
    );
    if (result.success) {
      setExpired(false);
      setPending(result.data);
    } else setFailed(true);
  }
  async function decide(approve: boolean) {
    if (!pending) return;
    const message = approve
      ? localize(
          tr,
          "Approved. Finish connecting in your terminal.",
          "Onaylandı. Bağlantıyı terminalden tamamlayın.",
        )
      : localize(tr, "Connection denied.", "Bağlantı reddedildi.");
    focusCode.current = true;
    setPending(undefined);
    await refresh({ action: "decide", ...owned, challenge: pending.challenge, approve }, message);
  }
  return (
    <div className="stack device-workspace">
      {expired && (
        <p role="alert" id="expired-device">
          {localize(
            tr,
            "Request expired. Start again in the CLI.",
            "İsteğin süresi doldu. CLI üzerinden yeniden başlatın.",
          )}
        </p>
      )}
      <section className="panel pairing surface-card">
        {pending ? (
          <fieldset>
            <legend>{localize(tr, "Connection request", "Bağlantı isteği")}</legend>
            <div id="request-details">
              <strong>
                <Icon name="devices" /> {pending.label}
              </strong>
              <p>
                {user.email} · {user.plan}
              </p>
              <p>
                {localize(tr, "Request ID", "İstek numarası")} · {reference(pending.challenge)}
              </p>
              <p>
                {localize(tr, "Expires", "Son geçerlilik zamanı")} ·{" "}
                {format.format(pending.expires)}
              </p>
              <p>
                {localize(
                  tr,
                  "Approve only a request you started. Connecting does not select a model or enable paid usage.",
                  "Yalnızca kendi başlattığınız isteği onaylayın. Bağlantı model seçmez veya ücretli kullanımı açmaz.",
                )}
              </p>
            </div>
            {user.sharing === "verify" && (
              <p>
                {localize(
                  tr,
                  "Recover your account by email before approving.",
                  "Onay için önce e-posta ile hesabınızı kurtarın.",
                )}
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
                {localize(tr, "Deny", "Reddet")}
              </button>
              <button
                className="primary"
                aria-describedby="request-details"
                type="button"
                disabled={busy || user.sharing === "verify"}
                onClick={() => void decide(true)}
              >
                {localize(tr, "Approve connection", "Bağlantıyı onayla")}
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
            <div className="pairing-guide">
              <h2>
                <Icon name="devices" /> {localize(tr, "Connect a device", "Yeni cihaz bağla")}
              </h2>
              <p>
                {localize(
                  tr,
                  "Start in the CLI on the device you want to connect. Review its name and your account here before approving.",
                  "Bağlamak istediğiniz cihazda CLI üzerinden giriş başlatın. Onaylamadan önce burada cihaz adını ve hesabınızı kontrol edin.",
                )}
              </p>
            </div>
            {user.sharing === "verify" && (
              <p className="warning">
                {localize(
                  tr,
                  "You can review and deny a connection. To approve one, sign out and recover your account first.",
                  "Bağlantıyı inceleyebilir ve reddedebilirsiniz. Onaylamak için önce çıkış yapıp hesabınızı kurtarın.",
                )}
              </p>
            )}
            <div className="pairing-controls">
              <label>
                {localize(tr, "CLI device code", "CLI cihaz kodu")}
                <input
                  id="cli-device-code"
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
                  aria-invalid={expired || (issue && ["device", "invalid"].includes(error))}
                  aria-describedby={
                    issue ? "hint account-error" : expired ? "hint expired-device" : "hint"
                  }
                  onChange={() => {
                    setFailed(false);
                    setExpired(false);
                  }}
                />
              </label>
              <button disabled={busy || offline} type="submit" className="primary">
                {localize(tr, "Review device", "Cihazı incele")}
                <Icon name="arrow" size={16} />
              </button>
              <p id="hint">
                {offline
                  ? localize(
                      tr,
                      "Device codes are disabled in the offline preview.",
                      "Çevrimdışı önizlemede cihaz kodu girilemez.",
                    )
                  : localize(
                      tr,
                      "Enter the 8 characters from your terminal. Your email sign-in code is separate.",
                      "Terminalinizde görünen 8 karakteri girin. E-posta giriş kodunu burada kullanmayın.",
                    )}
              </p>
            </div>
          </form>
        )}
      </section>
      <Connections user={user} busy={busy} refresh={refresh} clear={() => setPending(undefined)} />
    </div>
  );
}
function Connections({ user, busy, refresh, clear }: Props & { clear: () => void }) {
  const tr = user.language === "tr";
  const [confirmation, setConfirmation] = useState<{ device: string; revision: number }>();
  const revoke = confirmation?.revision === user.revision ? confirmation.device : undefined;
  const cancel = useRef<HTMLButtonElement>(null);
  const afterDisconnect = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState<{
    source: AccountView;
    data: ReturnType<typeof devicePage.parse>;
    cursors: string[];
  }>();
  const current =
    page?.source.scope === user.scope &&
    page.source.revision === user.revision &&
    page.source.next === user.next
      ? page
      : undefined;
  const { devices, next } = current?.data ?? user;
  const paged = !!current || !!next;
  // A background read can reset pagination. Never apply page two's filter to page one.
  const [filter, setFilter] = useState<{ page: typeof current; value: string }>();
  const search = filter?.page === current ? (filter?.value ?? "") : "";
  const setSearch = (value: string) => setFilter(value ? { page: current, value } : undefined);
  const query = search.trim().toLowerCase();
  const canSearch = devices.length > 4;
  const owned = { scope: user.scope, revision: user.revision };
  const format = useMemo(
    () => new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "long" }),
    [user.language],
  );
  const describe = (item: AccountView["devices"][number]) =>
    `${item.label} · ${reference(item.device)}`;
  const visible =
    canSearch && query
      ? devices.filter((device) => describe(device).toLowerCase().includes(query))
      : devices;
  const last = (item: AccountView["devices"][number]) =>
    `${localize(tr, "Last active", "Son etkinlik")} · ${format.format(item.activity)}`;
  const selected = devices.find((item) => item.device === revoke);
  const all = revoke === "all";
  useLayoutEffect(() => {
    if (revoke) cancel.current?.focus();
    else if (!busy && afterDisconnect.current) {
      afterDisconnect.current = false;
      title.current?.focus();
    }
  }, [revoke, busy]);
  function ask(id: string, button: HTMLButtonElement) {
    trigger.current = button;
    setConfirmation({ device: id, revision: user.revision });
  }
  async function navigate(cursors: string[]) {
    setConfirmation(undefined);
    setSearch("");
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
    if (!revoke) return;
    if (all) clear();
    setSearch("");
    afterDisconnect.current = true;
    await refresh(
      { action: "revoke", device: revoke, ...owned },
      localize(tr, "Disconnected.", "Bağlantı kesildi."),
    );
    setConfirmation(undefined);
  }
  return (
    <section className="panel sessions surface-card">
      <div className="row between">
        <h2 id="connected-devices" tabIndex={-1} ref={title}>
          {localize(tr, "CLI sessions", "CLI oturumları")}
          {!paged && <span className="session-count">{devices.length}</span>}
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setConfirmation(undefined);
            setPage(undefined);
            setSearch("");
            void refresh();
          }}
        >
          <Icon name="refresh" size={16} />
          {localize(tr, "Refresh", "Yenile")}
        </button>
      </div>
      <p>
        {localize(
          tr,
          "Your devices share the same account limits. Check the reference and last activity before disconnecting a device.",
          "Tüm cihazlar aynı hesap limitlerini paylaşır. Bağlantıyı kesmeden önce cihaz kimliğini ve son etkinliği kontrol edin.",
        )}
      </p>
      {canSearch && (
        <div className="session-search">
          <label>
            {paged
              ? localize(tr, "Find a device on this page", "Bu sayfada cihaz ara")
              : localize(tr, "Find a device", "Cihaz ara")}
            <input
              type="search"
              value={search}
              autoComplete="off"
              disabled={busy}
              placeholder={localize(tr, "Name or reference", "Cihaz adı veya kimliği")}
              onChange={(e) => {
                setConfirmation(undefined);
                setSearch(e.target.value);
              }}
            />
          </label>
          <output>
            {localize(tr, "Showing", "Gösterilen")} · {visible.length} / {devices.length}
          </output>
        </div>
      )}
      {visible.length === 0 ? (
        <div className="no-sessions">
          <Icon name="devices" size={26} />
          <p>
            {!devices.length && !paged
              ? localize(tr, "No connected devices.", "Bağlı cihaz yok.")
              : paged
                ? localize(tr, "No matching devices on this page.", "Bu sayfada eşleşen cihaz yok.")
                : localize(tr, "No matching devices.", "Eşleşen cihaz yok.")}
          </p>
        </div>
      ) : (
        <ul className="device-list">
          {visible.map((item) => (
            <li key={item.device} data-reviewing={item.device === revoke}>
              <span className="tile">
                <Icon name="terminal" />
              </span>
              <div>
                <strong>
                  {item.label} · <span>{reference(item.device)}</span>
                </strong>
                <p>
                  <Icon name="clock" size={14} /> {last(item)}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`${localize(tr, "Disconnect", "Bağlantıyı kes")} · ${describe(item)}`}
                onClick={(e) => ask(item.device, e.currentTarget)}
              >
                {localize(tr, "Disconnect", "Bağlantıyı kes")}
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
            {localize(tr, "Previous", "Önceki")}
          </button>
        )}
        {next && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void navigate([...(current?.cursors ?? []), next])}
          >
            {localize(tr, "Next", "Sonraki")}
          </button>
        )}
        {paged && (
          <small>
            {localize(tr, "Page", "Sayfa")} {(current?.cursors.length ?? 0) + 1}
          </small>
        )}
      </div>
      <div className="row between session-reset">
        <p id="disconnect-impact">
          {localize(
            tr,
            "Disconnect all ends every CLI session and cancels pending approvals.",
            "Tüm bağlantıları kesmek bütün CLI oturumlarını kapatır ve bekleyen onayları iptal eder.",
          )}
        </p>
        <button
          type="button"
          disabled={busy}
          aria-describedby="disconnect-impact"
          onClick={(e) => ask("all", e.currentTarget)}
        >
          {localize(tr, "Disconnect all", "Tüm bağlantıları kes")}
        </button>
      </div>
      {(all || selected) && (
        <fieldset>
          <legend>
            {selected ? describe(selected) : localize(tr, "All CLI devices", "Tüm CLI cihazları")}
          </legend>
          {selected && <p>{last(selected)}</p>}
          {all && (
            <p>
              {localize(
                tr,
                "Pending approvals for this account will also be cancelled.",
                "Bu hesaba bağlı bekleyen onaylar da iptal edilir.",
              )}
            </p>
          )}
          <p>
            {localize(
              tr,
              "This ends CLI access. Local files and personal keys stay on the device.",
              "CLI üzerinden hesap erişimi sona erer. Yerel dosyalar ve kişisel anahtarlar korunur.",
            )}
          </p>
          <div className="actions">
            <button
              ref={cancel}
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmation(undefined);
                trigger.current?.focus();
              }}
            >
              {localize(tr, "Cancel", "Vazgeç")}
            </button>
            <button
              type="button"
              className="warn"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              {localize(tr, "Confirm disconnect", "Bağlantıyı kesmeyi onayla")}
            </button>
          </div>
        </fieldset>
      )}
    </section>
  );
}
