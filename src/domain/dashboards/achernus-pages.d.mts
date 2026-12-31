export interface AchernusPageAddressRecord {
  id: string;
  name: string;
}
export type AchernusPageAddressResolution =
  | { status: "found"; pageId: string }
  | { status: "empty" | "external" | "invalid" | "not-found" | "ambiguous" };
export function getAchernusPageSlug(name: string): string;
export function getAchernusPageAddress(name: string): string;
export function resolveAchernusPageAddress(input: string, pages: AchernusPageAddressRecord[]): AchernusPageAddressResolution;
