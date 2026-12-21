import { type AccountView, review } from "@portal/contracts/access";
import { useState } from "react";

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
export function Devices({ user, busy, refresh }: Props) {
  const [pending, setPending] = useState<ReturnType<typeof review.parse>>();
  const [revoke, setRevoke] = useState<string>();
  const tr = user.language === "tr";
  const owned = { scope: user.scope, revision: user.revision };
  const format = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "long" });
  async function inspect(raw: FormDataEntryValue | null) {
    if (typeof raw !== "string") return;
    const result = review.safeParse(
      await refresh(
        { action: "review", ...owned, code: raw.trim().replace("-", "") },
        tr ? "İsteği inceleyin." : "Review the request.",
        false,
      ),
    );
    if (result.success) setPending(result.data);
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
    await refresh({ action: "decide", ...owned, challenge: pending.challenge, approve }, message);
    setPending(undefined);
  }
  const target =
    revoke === "all"
      ? tr
        ? "Tüm CLI cihazları"
        : "All CLI devices"
      : user.devices.find((item) => item.device === revoke)?.label;
  return (
    <>
      {pending ? (
        <fieldset>
          <legend>{tr ? "Bağlantı isteği" : "Connection request"}</legend>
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
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void decide(false)}>
              {tr ? "Reddet" : "Deny"}
            </button>
            <button
              className="primary"
              type="button"
              disabled={busy}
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
          <label>
            {tr ? "CLI cihaz kodu" : "CLI device code"}
            <input
              name="code"
              disabled={busy}
              required
              minLength={8}
              maxLength={9}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="hint"
            />
          </label>
          <p id="hint">
            {tr
              ? "Terminalinizde görünen 8 karakteri girin. E-posta giriş kodunu burada kullanmayın."
              : "Enter the 8 characters from your terminal. Your email sign-in code is separate."}
          </p>
          <button disabled={busy} type="submit" className="primary">
            {tr ? "Cihazı incele" : "Review device"}
          </button>
        </form>
      )}
      <hr />
      <div className="actions">
        <h2>{tr ? "Bağlı cihazlar" : "Connected devices"}</h2>
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
      </div>
      <p>
        {tr
          ? "Tüm cihazlar aynı kullanım limitini paylaşır."
          : "All devices share one account allowance."}
      </p>
      {user.devices.length === 0 ? (
        <p>{tr ? "Bağlı cihaz yok." : "No connected devices."}</p>
      ) : (
        <>
          <ul>
            {user.devices.map((item) => (
              <li key={item.device}>
                <strong>{item.label}</strong>
                <p>
                  {tr ? "Son etkinlik" : "Last active"} · {format.format(item.activity)}
                </p>
                <button type="button" disabled={busy} onClick={() => setRevoke(item.device)}>
                  {tr ? "Bağlantıyı kes" : "Disconnect"} · {item.label}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={() => setRevoke("all")}>
            {tr ? "Tüm bağlantıları kes" : "Disconnect all"}
          </button>
        </>
      )}
      {target && (
        <fieldset>
          <legend>{target}</legend>
          <p>
            {tr
              ? "Hesap erişimi sona erer. Yerel dosyalar ve kişisel anahtarlar korunur."
              : "This ends account access. Local files and personal keys stay on the device."}
          </p>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => setRevoke(undefined)}>
              {tr ? "Vazgeç" : "Cancel"}
            </button>
            <button
              type="button"
              className="warn"
              disabled={busy}
              onClick={() => {
                void refresh(
                  { action: "revoke", device: revoke, ...owned },
                  tr ? "Bağlantı kesildi." : "Disconnected.",
                );
                setRevoke(undefined);
              }}
            >
              {tr ? "Bağlantıyı kesmeyi onayla" : "Confirm disconnect"}
            </button>
          </div>
        </fieldset>
      )}
    </>
  );
}
