import { useEffectEvent, useLayoutEffect, useRef } from "react";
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

// Keep the browser's own cursor out of application state. On cancellation
// walk back to the original entry instead of overwriting the destination.
function position() {
  return window.navigation?.currentEntry?.index;
}

export function useTraversal(read: () => boolean | undefined, fallback: () => void) {
  const update = useEffectEvent(read);
  const restore = useEffectEvent(fallback);
  const cursor = useRef(position());
  useLayoutEffect(() => {
    cursor.current = position();
  });
  useLayoutEffect(() => {
    let popped: string | undefined;
    let restoring: number | undefined;
    function apply() {
      const at = position();
      const previous = cursor.current;
      if (restoring !== undefined && restoring === at) {
        restoring = undefined;
        cursor.current = at;
        return;
      }
      if (update() === false) {
        if (previous !== undefined && at !== undefined && previous !== at) {
          restoring = previous;
          history.go(previous - at);
        } else restore();
      } else cursor.current = at;
    }
    function pop() {
      popped = location.href;
      apply();
    }
    function hash(event: HashChangeEvent) {
      if (event.newURL !== popped && event.newURL === location.href) apply();
      popped = undefined;
    }
    function leave(event: BeforeUnloadEvent) {
      if (document.querySelector('[data-unsaved="true"]')) event.preventDefault();
    }
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", hash);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("beforeunload", leave);
    };
  }, []);
}
