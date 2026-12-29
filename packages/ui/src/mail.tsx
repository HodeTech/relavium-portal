import { mailRows } from "@portal/contracts/access";
import { useState } from "react";
import { localize } from "./localize.ts";

type Rows = ReturnType<typeof mailRows.parse>;
type Props = Readonly<{
  tr: boolean;
  busy: boolean;
  read: () => Promise<unknown>;
  owner?: boolean;
}>;
export function MailSummary({ tr, busy, read, owner }: Props) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const [rows, setRows] = useState<Rows | null>();
  const [loading, setLoading] = useState(false);
  const state = {
    accepted: t("Accepted by HodeConnect", "HodeConnect kabul etti"),
    provider: t("Accepted by provider", "Sağlayıcı kabul etti"),
    delivered: t("Delivered to mail server", "Posta sunucusuna teslim edildi"),
    failed: t("Delivery issue", "Teslimat sorunu"),
    unknown: t("Result unknown", "Sonuç belirsiz"),
    pending: t("Pending", "Beklemede"),
    cancelled: t("Cancelled", "İptal edildi"),
    stopped: t("Stopped before release", "Gönderim durduruldu"),
  };
  const family = {
    identity: t("Account", "Hesap"),
    billing: t("Billing", "Faturalandırma"),
    device: t("Devices", "Cihazlar"),
  };
  async function load() {
    setLoading(true);
    setRows(undefined);
    try {
      const result = await read();
      setRows(
        result && typeof result === "object" && "rows" in result
          ? (mailRows.safeParse(result.rows).data ?? null)
          : null,
      );
    } catch {
      setRows(null);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="panel stack" aria-label={t("Email activity", "E-posta etkinliği")}>
      <h2>{t("Email activity", "E-posta etkinliği")}</h2>
      <p>
        {owner
          ? t(
              "All accounts · Last 100 test messages per category.",
              "Tüm hesaplar · Kategori başına son 100 deneme iletisi.",
            )
          : t(
              "Your last 100 test messages per category. Sign-in and recovery codes stay private.",
              "Kategori başına son 100 deneme iletiniz. Giriş ve kurtarma kodları burada gösterilmez.",
            )}
      </p>
      <div>
        <button type="button" disabled={busy || loading} onClick={load}>
          {t("Check email status", "E-posta durumunu kontrol et")}
        </button>
      </div>
      <div aria-live="polite">
        {loading && <p>{t("Checking email status…", "E-posta durumu kontrol ediliyor…")}</p>}
        {rows === null && (
          <p>
            {t("Could not load email activity.", "E-posta etkinliği yüklenemedi.")}{" "}
            {t(
              "Check email status again to refresh the list. No message will be resent.",
              "Listeyi yenilemek için e-posta durumunu tekrar kontrol edin. İletiler yeniden gönderilmez.",
            )}
          </p>
        )}
        {rows?.length === 0 && <p>{t("No messages to show.", "Gösterilecek ileti yok.")}</p>}
        {!!rows?.length && (
          <ul>
            {rows.map((r) => (
              <li key={`${r.family}/${r.state}/${r.cancelling}`}>
                {family[r.family]} · {state[r.state]}
                {r.cancelling && t(" · Cancellation requested", " · İptal istendi")} ·{" "}
                <strong>{r.count}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
