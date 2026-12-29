import { useEffectEvent, useLayoutEffect } from "react";
import { localize } from "./localize.ts";

// The browser gets only an allowlisted destination. Never restore a target or a form.
export function savedPage<T extends string>(pages: readonly T[]): T | undefined {
  const entry: unknown = history.state;
  if (!entry || typeof entry !== "object" || !("section" in entry)) return;
  return pages.find((id) => id === entry.section);
}

export function visit(section: string, replace = false, fragment = "") {
  const url = location.pathname + location.search + fragment;
  if (replace) history.replaceState({ section }, "", url);
  else history.pushState({ section }, "", url);
}

export function mayLeave(tr: boolean, container: ParentNode = document) {
  return (
    !container.querySelector('[data-unsaved="true"]') ||
    window.confirm(
      localize(
        tr,
        "Discard unsaved changes and continue? Cancel to keep editing.",
        "Kaydedilmemiş değişiklikleri silip devam etmek istiyor musunuz? Düzenlemeye dönmek için iptal edin.",
      ),
    )
  );
}

// Traversal within this document can fire both events. Handle a location once.
export function useTraversal(read: () => void) {
  const update = useEffectEvent(read);
  useLayoutEffect(() => {
    let popped: string | undefined;
    function pop() {
      popped = location.href;
      update();
    }
    function hash(event: HashChangeEvent) {
      if (event.newURL !== popped && event.newURL === location.href) update();
      popped = undefined;
    }
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", hash);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", hash);
    };
  }, []);
}
