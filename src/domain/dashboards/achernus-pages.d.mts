export type AchernusWorkspaceEntityCollection = "companies" | "projects" | "teams" | "people";
export type AchernusWorkspacePageKind = "general" | "company" | "project" | "team" | "person";
export interface AchernusPageEntityReference {
  type: "crm-company" | "project" | "project-team" | "crm-contact";
  id: string;
}
export interface AchernusPageAddressRecord {
  id: string;
  name: string;
  pageKind?: AchernusWorkspacePageKind;
  entityRef?: AchernusPageEntityReference | null;
}
export type AchernusPageAddressResolution =
  | { status: "found"; pageId: string }
  | { status: "empty" | "external" | "invalid" | "not-found" | "ambiguous" };
export function getAchernusPageSlug(name: string): string;
export function getAchernusPageAddress(name: string): string;
export function getAchernusEntityAddress(collection: AchernusWorkspaceEntityCollection, entityId: string): string;
export function getAchernusWorkspaceAddressForPage(page: AchernusPageAddressRecord): string;
export function resolveAchernusPageAddress(input: string, pages: AchernusPageAddressRecord[]): AchernusPageAddressResolution;
