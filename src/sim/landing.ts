/**
 * Landing rule. Pure and testable: given the touchdown x and the next table,
 * say whether the case lands on it, falls short, or sails past it.
 */

export type LandingKind = "table" | "short" | "long";

export interface TableSpan {
  startX: number;
  endX: number;
}

export function landingAt(x: number, table: TableSpan): LandingKind {
  if (x < table.startX) return "short";
  if (x > table.endX) return "long";
  return "table";
}
