import {
  type Finance,
  type FinanceStatus,
  type StaffView,
  staffAction,
} from "@portal/contracts/staff";
import { useCallback, useLayoutEffect, useState } from "react";

export type Decision = Extract<Finance["task"], { kind: FinanceStatus["kind"] }>;
export type Instruction = Finance & { task: Decision };
type Slot = Pick<FinanceStatus, "resource" | "kind"> & { key: string };
export type Marker = Slot & { decisionId: string };
type Index = {
  actor: string;
  revision: number;
  grants: string;
  slots: Slot[];
  markers: Marker[];
  failed: boolean;
};

const prefix = "portal.finance.";
async function digest(value: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function clearOtherOperators(own?: string) {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(prefix) && (!own || !key.startsWith(own))) sessionStorage.removeItem(key);
  }
}

// Derive opaque slot names only from the live staff view. The tab stores no
// command, account, human-readable label, order, amount or customer reference.
async function indexFor(user: StaffView) {
  const own = `${prefix}${await digest(user.actor)}.`;
  const slots = await Promise.all(
    user.resources.flatMap((row) => {
      if (!user.finance?.includes(row.id)) return [];
      return (["refund", "goodwill", "correction"] as const)
        .filter((kind) => row.permissions.includes(kind))
        .map(async (kind) => ({
          key: own + (await digest(`${user.actor}/${row.id}/${kind}`)),
          resource: row.id,
          kind,
        }));
    }),
  );
  return { own, slots };
}

function readMarkers(user: StaffView, slots: Slot[]) {
  const markers: Marker[] = [];
  for (const slot of slots) {
    const decisionId = sessionStorage.getItem(slot.key);
    if (decisionId === null) continue;
    const { actor, revision } = user;
    const { resource, kind } = slot;
    const parsed = staffAction.parse({
      action: "finance-status",
      actor,
      revision,
      resource,
      kind,
      decisionId,
    });
    if (parsed.action === "finance-status")
      markers.push({ ...slot, decisionId: parsed.decisionId });
  }
  return markers;
}

// Refreshing access must not erase an in-memory decision if the browser has
// lost storage. A conflicting marker needs manual reconciliation.
function updateIndex(previous: Index | undefined, next: Index) {
  if (previous?.actor !== next.actor) return next;
  const markers = [...next.markers];
  for (const known of previous.markers) {
    const stored = markers.find((marker) => marker.key === known.key);
    if (!stored) markers.push(known);
    else if (stored.decisionId !== known.decisionId)
      return { ...next, markers: previous.markers, failed: true };
  }
  return { ...next, markers };
}

function available(user: StaffView, resource: string, kind: FinanceStatus["kind"]) {
  return (
    user.finance?.includes(resource) &&
    user.resources.some((row) => row.id === resource && row.permissions.includes(kind))
  );
}

export function useFinance(user: StaffView | null | undefined) {
  const [index, setIndex] = useState<Index>();
  const [intents, setIntents] = useState<Instruction[]>([]);
  const clear = useCallback(() => {
    setIntents([]);
    setIndex(undefined);
    try {
      clearOtherOperators();
    } catch {
      // An inaccessible reference cannot be used to authorize or reconstruct a write.
    }
  }, []);
  const grants = JSON.stringify(
    user?.resources
      .filter((row) => user.finance?.includes(row.id))
      .map((row) => [row.id, row.permissions]),
  );
  useLayoutEffect(() => {
    if (!user) return;
    const { actor, revision } = user;
    let live = true;
    setIntents((prior) =>
      prior.filter(
        (item) => item.actor === actor && available(user, item.resource, item.task.kind),
      ),
    );
    indexFor(user)
      .then(({ own, slots }) => {
        if (!live) return;
        clearOtherOperators(own);
        const markers = readMarkers(user, slots);
        setIndex((prior) =>
          updateIndex(prior, { actor, revision, grants, slots, markers, failed: false }),
        );
      })
      .catch(() => {
        if (live)
          setIndex((prior) =>
            updateIndex(prior, { actor, revision, grants, slots: [], markers: [], failed: true }),
          );
      });
    return () => {
      live = false;
    };
  }, [user, grants]);

  const current =
    user &&
    index?.actor === user.actor &&
    index.revision === user.revision &&
    index.grants === grants
      ? index
      : undefined;
  const pending =
    current?.markers
      .filter((marker) => user && available(user, marker.resource, marker.kind))
      .map((marker) => ({
        marker,
        intent: intents.find(
          (c) =>
            c.actor === current.actor &&
            c.resource === marker.resource &&
            c.task.kind === marker.kind &&
            c.decisionId === marker.decisionId,
        ),
      })) ?? [];

  function reserve(item: Instruction, existing?: Marker) {
    const slot = current?.slots.find(
      (s) => s.resource === item.resource && s.kind === item.task.kind,
    );
    if (!current || !slot || item.actor !== current.actor || item.revision !== current.revision)
      return;
    const marker = { ...slot, decisionId: item.decisionId };
    try {
      const id = sessionStorage.getItem(slot.key);
      if (id !== null && (id !== existing?.decisionId || id !== item.decisionId)) return;
      sessionStorage.setItem(slot.key, item.decisionId);
      if (sessionStorage.getItem(slot.key) !== item.decisionId) return;
    } catch {
      return;
    }
    if (!existing) {
      setIndex({ ...current, markers: [...current.markers, marker] });
      setIntents((prior) => [...prior, item]);
    }
    return marker;
  }
  function settle(marker: Marker) {
    try {
      const stored = sessionStorage.getItem(marker.key);
      if (stored !== null && stored !== marker.decisionId) return false;
      sessionStorage.removeItem(marker.key);
    } catch {
      return false;
    }
    setIndex(
      (prior) =>
        prior && {
          ...prior,
          markers: prior.markers.filter(
            (m) => m.key !== marker.key || m.decisionId !== marker.decisionId,
          ),
        },
    );
    setIntents((prior) => prior.filter((item) => item.decisionId !== marker.decisionId));
    return true;
  }
  return { clear, pending, loading: !current, failed: current?.failed, reserve, settle };
}
