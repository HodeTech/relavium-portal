import type { StaffView } from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { mayLeave, savedPage, useTraversal, visit } from "@portal/ui/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import "./staff-navigation.css";

const tasks = {
  work: ["My work", "İşlerim", "M3 4h7v7H3zM14 4h7v5h-7zM3 15h7v5H3zM14 13h7v7h-7z"],
  inbox: ["Inbox", "Gelen kutusu", "M3 13l3-9h12l3 9v7H3zM3 13h5a4 4 0 0 0 8 0h5"],
  accounts: [
    "Accounts",
    "Hesaplar",
    "M16 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M6 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0M17 4q5 3 0 6m1 4q3 1 3 6",
  ],
  catalog: ["Model catalog", "Model kataloğu", "M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5"],
  plans: ["Plan terms", "Plan koşulları", "M5 3h10l4 4v14H5zM9 11h6m-6 4h6M14 3v5h5"],
  campaigns: ["Campaigns", "Kampanyalar", "M4 9h5l11-5v15L9 14H4zM9 9v5M5 15l2 5h3l-2-5"],
  reports: ["Reports", "Raporlar", "M4 3v17h17M9 15v-4m5 4V5m5 10V8"],
  roles: [
    "Roles and assignments",
    "Roller ve atamalar",
    "M12 3 4 6v6q0 5 8 9 8-4 8-9V6zM9 12l2 2 4-4",
  ],
  checks: [
    "Permission check",
    "İzin kontrolü",
    "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6M7 10l2 2 4-4",
  ],
} as const;
export type Task = keyof typeof tasks;
const groups: ReadonlyArray<readonly [string, string, readonly Task[]]> = [
  ["Workspace", "Çalışma alanı", ["work", "inbox", "accounts"]],
  ["Product", "Ürün", ["catalog", "plans", "campaigns"]],
  ["Oversight", "Denetim", ["reports", "roles", "checks"]],
];
export function accounts(user: StaffView) {
  const assigned = new Set(user.accounts),
    financial = new Set(user.finance);
  return user.resources.filter(
    (r) =>
      (assigned.has(r.id) &&
        r.permissions.some((p) =>
          ["suspension", "subscription.edit", "report", "payment.read"].includes(p),
        )) ||
      (financial.has(r.id) &&
        r.permissions.some((p) => ["refund", "goodwill", "correction"].includes(p))),
  );
}
export function destinations(user: StaffView) {
  const list: Task[] = [];
  const queue = new Set(user.queue?.map((item) => item.resource));
  const assigned = new Set(user.accounts);
  if (
    user.resources.some(
      (r) => queue.has(r.id) && assigned.has(r.id) && r.permissions.includes("support"),
    )
  )
    list.push("inbox");
  if (accounts(user).length) list.push("accounts");
  if (user.catalog) list.push("catalog");
  if (user.resources.some((r) => r.id === user.planResource && r.permissions.includes("plan.edit")))
    list.push("plans");
  if (
    user.resources.some(
      (r) =>
        r.id === user.campaignResource &&
        r.permissions.some((p) => p.startsWith("campaign.") || p === "report"),
    )
  )
    list.push("campaigns");
  if (user.owner || user.budget) list.push("reports");
  if (user.owner) list.push("roles");
  if (user.owner || list.length > 1) list.unshift("work");
  if (user.resources.some((row) => row.permissions.length)) list.push("checks");
  return list;
}
export function label(task: Task | undefined, tr: boolean) {
  return task
    ? tasks[task][tr ? 1 : 0]
    : localize(tr, "No assigned access.", "Atanmış erişim yok.");
}
function start(list: Task[], owner: boolean) {
  if (!owner && list.includes("inbox")) return "inbox";
  return list[0];
}
export function useTask(user: StaffView, busy: boolean, tr: boolean, clear: () => void) {
  const pages = destinations(user);
  const [selected, setSelected] = useState(() => savedPage(pages));
  const area = selected && pages.includes(selected) ? selected : start(pages, user.owner);
  const title = useRef<HTMLHeadingElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  function go(next: Task, fromHistory = false) {
    drawer.current?.close();
    if (!pages.includes(next) || busy || (next !== area && !mayLeave(tr))) {
      return false;
    }
    if (!fromHistory && next !== area) visit(next);
    setSelected(next);
    clear();
    if (next === area) title.current?.focus();
  }
  useTraversal(
    () => {
      const next = savedPage(pages) ?? start(pages, user.owner);
      if (next) return go(next, true);
    },
    () => {
      if (area) visit(area);
    },
  );
  useLayoutEffect(() => {
    if (area) visit(area, true);
    else history.replaceState(null, "", location.pathname + location.search);
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [area]);
  return { area, pages, go, title, drawer, tr, busy };
}
type Navigation = ReturnType<typeof useTask>;
function Icon({ task }: { readonly task: Task }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={tasks[task][2]} />
    </svg>
  );
}
export function TaskMenu({
  nav,
  pending,
}: {
  readonly nav: Navigation;
  readonly pending: Set<Task>;
}) {
  const { pages, area, go, tr, busy, drawer, title } = nav;
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const trigger = button.current;
    if (!trigger) return;
    const observer = new ResizeObserver(() => {
      if (!trigger.offsetWidth && drawer.current?.open) {
        drawer.current.close();
        title.current?.focus();
      }
    });
    observer.observe(trigger);
    return () => observer.disconnect();
  }, [drawer, title]);
  const menu = localize(tr, "Menu", "Menü");
  const content = (
    <nav aria-label={localize(tr, "Staff tasks", "Personel işlemleri")}>
      {groups.map(([en, tu, items]) => {
        const visible = items.filter((item) => pages.includes(item));
        return (
          visible.length > 0 && (
            <div key={en}>
              <span>{localize(tr, en, tu)}</span>
              {visible.map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={busy}
                  data-destination={item}
                  aria-current={item === area ? "page" : undefined}
                  onClick={() => go(item)}
                >
                  <Icon task={item} />
                  <span>{label(item, tr)}</span>
                  {pending.has(item) && <small>{localize(tr, "Check", "Kontrol")}</small>}
                </button>
              ))}
            </div>
          )
        );
      })}
    </nav>
  );
  return (
    <aside className="task-rail">
      <button
        type="button"
        ref={button}
        data-staff-menu
        aria-haspopup="dialog"
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true });
          drawer.current?.showModal();
        }}
      >
        {menu}
      </button>
      {content}
      <dialog ref={drawer} aria-label={menu}>
        <button type="button" onClick={() => drawer.current?.close()}>
          {localize(tr, "Close menu", "Menüyü kapat")}
        </button>
        {content}
      </dialog>
    </aside>
  );
}
export function Overview({
  nav,
  user,
  pending,
}: {
  readonly nav: Navigation;
  readonly user: StaffView;
  readonly pending: Set<Task>;
}) {
  const { tr, pages, go, busy } = nav;
  const t = (en: string, tu: string) => localize(tr, en, tu);
  const count = user.budget?.incidents.length;
  const visible = new Set(
    user.resources
      .filter((r) => r.permissions.includes("support") && user.accounts?.includes(r.id))
      .map((r) => r.id),
  );
  const assigned = user.queue?.filter(
    (row) => visible.has(row.resource) && row.assigned > 0,
  ).length;
  const details = {
    inbox: assigned
      ? t(
          `Accounts with requests assigned to me · ${assigned}`,
          `Bana talep atanan hesaplar · ${assigned}`,
        )
      : t("Review the support queue and assignments.", "Destek sırasını ve atamaları inceleyin."),
    accounts: t(
      "Choose an account to see available actions.",
      "İşlemleri görmek için bir hesap seçin.",
    ),
    plans: t(
      "Compare terms and review upcoming changes.",
      "Koşulları karşılaştırın ve yaklaşan değişiklikleri inceleyin.",
    ),
    catalog: t(
      "Review model evidence and published choices.",
      "Model bilgilerini ve yayımlanan seçimleri inceleyin.",
    ),
    campaigns: t(
      "Review offers, audiences and costs.",
      "Kampanya, hedef kitle ve maliyetleri inceleyin.",
    ),
    reports: count
      ? t(`Repeated request cases · ${count}`, `Tekrarlanan istek olayları · ${count}`)
      : t(
          "Review available operating reports.",
          "Erişiminiz olan operasyon raporlarını inceleyin.",
        ),
    roles: t("Manage staff access by scope.", "Personel yetkilerini kapsama göre yönetin."),
    checks: t(
      "Test one permission without changing access.",
      "Erişimi değiştirmeden bir izni sınayın.",
    ),
  };
  const priority = (key: Task) =>
    pending.has(key) ? 0 : key === "reports" && count ? 1 : key === "inbox" && assigned ? 2 : 3;
  return (
    <div className="overview">
      {pages
        .filter((item) => item !== "work")
        .sort((a, b) => priority(a) - priority(b))
        .map((item) => (
          <button type="button" key={item} disabled={busy} onClick={() => go(item)}>
            <Icon task={item} />
            <span>
              <strong>{label(item, tr)}</strong>
              {pending.has(item) && (
                <b>{t("Check an unconfirmed action", "Doğrulanmamış işlemi kontrol edin")}</b>
              )}
              <span>{details[item]}</span>
            </span>
            <span aria-hidden="true">→</span>
          </button>
        ))}
    </div>
  );
}
