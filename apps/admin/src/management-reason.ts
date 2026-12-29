import type { Manage } from "@portal/contracts/staff";

export const reasons = {
  "access-review": ["Access review", "Erişim incelemesi"],
  "case-review": ["Case review", "Vaka incelemesi"],
  training: ["Training", "Eğitim"],
} as const;

export function reasonLabel(value: Manage["reason"], tr: boolean) {
  return reasons[value][tr ? 1 : 0];
}
