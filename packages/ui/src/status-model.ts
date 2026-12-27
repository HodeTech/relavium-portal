// Public-only example at a fixed point in the two-family rehearsal. There is no live reader.
export const example = {
  observed: "2026-12-01T10:02:00Z",
  next: "2026-12-01T10:33:00Z",
  components: {
    entry: "operational",
    billing: "unknown",
    first: "down",
    second: "operational",
  },
  incident: { component: "first", stage: "investigating", published: "2026-12-01T10:03:00Z" },
  maintenance: {
    component: "entry",
    begins: "2026-12-02T03:00:00Z",
    ends: "2026-12-02T03:30:00Z",
  },
} as const;
