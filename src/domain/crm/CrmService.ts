import type { CrmActivity, CrmActivityType, CrmCompany, CrmContact, CrmDeal, CrmDealStage, CrmWorkspaceData } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";
import { normalizeCrmData, stageProbability } from "./crm-analytics.mjs";

export type CrmContactInput = Partial<Omit<CrmContact, "id" | "createdAt" | "updatedAt">> & { name: string };
export type CrmCompanyInput = Partial<Omit<CrmCompany, "id" | "createdAt" | "updatedAt">> & { name: string };
export type CrmDealInput = Partial<Omit<CrmDeal, "id" | "createdAt" | "updatedAt">> & { title: string };
export type CrmActivityInput = Partial<Omit<CrmActivity, "id" | "createdAt">> & { title: string; type: CrmActivityType };

/** Workspace-wide CRM. It is separate from the legacy project-local relationship panel. */
export class CrmService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }
  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type === "crm.changed" || event.type === "crm.deleted" || event.type === "workspace.restored" || event.type === "projects.changed" || event.type === "projects.deleted" || event.type === "tasks.changed" || event.type === "tasks.deleted") listener();
    });
  }
  async load(): Promise<CrmWorkspaceData> {
    const [contacts, companies, deals, activities] = await Promise.all([this.persistence.listCrmContacts(), this.persistence.listCrmCompanies(), this.persistence.listCrmDeals(), this.persistence.listCrmActivities()]);
    return normalizeCrmData({ contacts, companies, deals, activities }) as CrmWorkspaceData;
  }
  async createContact(input: CrmContactInput): Promise<CrmContact> {
    const name = required(input.name, "A contact needs a name."); const now = Date.now();
    const contact = normalizeCrmData({ contacts: [{ ...input, id: createId(), name, companyId: input.companyId ?? null, lifecycleStage: input.lifecycleStage ?? "lead", nextFollowUpAt: input.nextFollowUpAt ?? null, createdAt: now, updatedAt: now }] }).contacts[0] as CrmContact;
    await this.validateContact(contact); await this.persistence.saveCrmContact(contact);
    await this.activity.record("crm-contact", contact.id, "crm.contact-created", { name, companyId: contact.companyId }); this.events.emit({ type: "crm.changed", entityType: "contact", entityId: contact.id }); return contact;
  }
  async updateContact(id: string, input: Partial<CrmContactInput>): Promise<CrmContact> {
    const current = await this.persistence.getCrmContact(id); if (!current) throw new Error("This contact no longer exists.");
    const next = normalizeCrmData({ contacts: [{ ...current, ...input, id, name: input.name ?? current.name, updatedAt: Date.now() }] }).contacts[0] as CrmContact;
    await this.validateContact(next); await this.persistence.saveCrmContact(next);
    await this.activity.record("crm-contact", id, "crm.contact-updated", { name: next.name }); this.events.emit({ type: "crm.changed", entityType: "contact", entityId: id }); return next;
  }
  async deleteContact(id: string): Promise<void> {
    const current = await this.persistence.getCrmContact(id); if (!current) return;
    await this.persistence.deleteCrmContact(id); await this.activity.record("crm-contact", id, "crm.contact-deleted", { name: current.name }); this.events.emit({ type: "crm.deleted", entityType: "contact", entityId: id });
  }
  async createCompany(input: CrmCompanyInput): Promise<CrmCompany> {
    const name = required(input.name, "A company needs a name."); const now = Date.now();
    const company = normalizeCrmData({ companies: [{ ...input, id: createId(), name, createdAt: now, updatedAt: now }] }).companies[0] as CrmCompany;
    await this.assertUniqueCompanyName(name); await this.validateCompany(company); await this.persistence.saveCrmCompany(company);
    await this.activity.record("crm-company", company.id, "crm.company-created", { name }); this.events.emit({ type: "crm.changed", entityType: "company", entityId: company.id }); return company;
  }
  async updateCompany(id: string, input: Partial<CrmCompanyInput>): Promise<CrmCompany> {
    const current = await this.persistence.getCrmCompany(id); if (!current) throw new Error("This company no longer exists.");
    const next = normalizeCrmData({ companies: [{ ...current, ...input, id, name: input.name ?? current.name, updatedAt: Date.now() }] }).companies[0] as CrmCompany;
    await this.assertUniqueCompanyName(next.name, id); await this.validateCompany(next); await this.persistence.saveCrmCompany(next);
    await this.activity.record("crm-company", id, "crm.company-updated", { name: next.name }); this.events.emit({ type: "crm.changed", entityType: "company", entityId: id }); return next;
  }
  async deleteCompany(id: string): Promise<void> {
    const current = await this.persistence.getCrmCompany(id); if (!current) return;
    await this.persistence.deleteCrmCompany(id); await this.activity.record("crm-company", id, "crm.company-deleted", { name: current.name }); this.events.emit({ type: "crm.deleted", entityType: "company", entityId: id });
  }
  async createDeal(input: CrmDealInput): Promise<CrmDeal> {
    const now = Date.now(); const stage = input.stage ?? "lead";
    const deal = this.normalizeDeal({ ...input, id: createId(), title: required(input.title, "An opportunity needs a title."), stage, createdAt: now, updatedAt: now, wonAt: stage === "won" ? now : null, lostAt: stage === "lost" ? now : null });
    await this.validateDeal(deal); await this.persistence.saveCrmDeal(deal);
    await this.activity.record("crm-deal", deal.id, "crm.deal-created", { title: deal.title, stage: deal.stage, value: deal.value, currency: deal.currency }); this.events.emit({ type: "crm.changed", entityType: "deal", entityId: deal.id }); return deal;
  }
  async updateDeal(id: string, input: Partial<CrmDealInput>): Promise<CrmDeal> {
    const current = await this.persistence.getCrmDeal(id); if (!current) throw new Error("This opportunity no longer exists.");
    const stage = input.stage ?? current.stage; const now = Date.now();
    const probability = input.probability ?? (input.stage && input.stage !== current.stage ? stageProbability(stage) : current.probability);
    const next = this.normalizeDeal({ ...current, ...input, id, title: input.title ?? current.title, stage, probability, updatedAt: now, wonAt: stage === "won" ? (current.wonAt ?? now) : null, lostAt: stage === "lost" ? (current.lostAt ?? now) : null });
    await this.validateDeal(next); await this.persistence.saveCrmDeal(next);
    await this.activity.record("crm-deal", id, current.stage !== next.stage ? `crm.deal-moved-${next.stage}` : "crm.deal-updated", { title: next.title, previousStage: current.stage, stage: next.stage, value: next.value });
    this.events.emit({ type: "crm.changed", entityType: "deal", entityId: id }); return next;
  }
  async deleteDeal(id: string): Promise<void> {
    const current = await this.persistence.getCrmDeal(id); if (!current) return;
    await this.persistence.deleteCrmDeal(id); await this.activity.record("crm-deal", id, "crm.deal-deleted", { title: current.title }); this.events.emit({ type: "crm.deleted", entityType: "deal", entityId: id });
  }
  async createActivity(input: CrmActivityInput): Promise<CrmActivity> {
    const now = Date.now(); const activity: CrmActivity = {
      id: createId(), type: input.type, title: required(input.title, "An activity needs a title."), description: input.description?.trim() ?? "",
      contactId: input.contactId ?? null, companyId: input.companyId ?? null, dealId: input.dealId ?? null, projectId: input.projectId ?? null,
      taskId: input.taskId ?? null, occurredAt: input.occurredAt ?? now, createdAt: now
    };
    await this.validateActivity(activity); await this.persistence.saveCrmActivity(activity);
    await this.activity.record("crm-activity", activity.id, "crm.activity-logged", { type: activity.type, title: activity.title, contactId: activity.contactId, dealId: activity.dealId });
    this.events.emit({ type: "crm.changed", entityType: "activity", entityId: activity.id }); return activity;
  }
  async deleteActivity(id: string): Promise<void> {
    const current = (await this.persistence.listCrmActivities()).find((item) => item.id === id);
    if (!current) return;
    await this.persistence.deleteCrmActivity(id);
    await this.activity.record("crm-activity", id, "crm.activity-deleted", { title: current.title, type: current.type });
    this.events.emit({ type: "crm.deleted", entityType: "activity", entityId: id });
  }
  private normalizeDeal(input: Partial<CrmDeal> & { id: string; title: string; stage: CrmDealStage; createdAt: number; updatedAt: number }): CrmDeal {
    return normalizeCrmData({ deals: [{ ...input, probability: input.probability ?? stageProbability(input.stage), currency: input.currency ?? "USD" }] }).deals[0] as CrmDeal;
  }
  private async validateContact(contact: CrmContact): Promise<void> {
    if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new Error("Enter a valid email address.");
    if (contact.companyId && !(await this.persistence.getCrmCompany(contact.companyId))) throw new Error("The selected company no longer exists.");
    for (const projectId of contact.projectIds) if (!(await this.persistence.getProject(projectId))) throw new Error(`Linked project ${projectId} no longer exists.`);
    for (const taskId of contact.linkedTaskIds) if (!(await this.persistence.getTask(taskId))) throw new Error(`Linked task ${taskId} no longer exists.`);
  }
  private async validateCompany(company: CrmCompany): Promise<void> {
    if (company.website && !/^https?:\/\//i.test(company.website)) throw new Error("Company website must start with http:// or https://.");
    for (const projectId of company.projectIds) if (!(await this.persistence.getProject(projectId))) throw new Error(`Linked project ${projectId} no longer exists.`);
  }
  private async validateDeal(deal: CrmDeal): Promise<void> {
    if (!Number.isFinite(deal.value) || deal.value < 0) throw new Error("Opportunity value must be zero or greater.");
    if (!Number.isFinite(deal.probability) || deal.probability < 0 || deal.probability > 100) throw new Error("Opportunity probability must be between 0 and 100.");
    if (!/^[A-Z]{3}$/.test(deal.currency)) throw new Error("Use a valid three-letter currency code.");
    if (deal.companyId && !(await this.persistence.getCrmCompany(deal.companyId))) throw new Error("The selected company no longer exists.");
    if (deal.contactId && !(await this.persistence.getCrmContact(deal.contactId))) throw new Error("The selected contact no longer exists.");
    if (deal.projectId && !(await this.persistence.getProject(deal.projectId))) throw new Error("The selected project no longer exists.");
    for (const taskId of deal.linkedTaskIds) if (!(await this.persistence.getTask(taskId))) throw new Error(`Linked task ${taskId} no longer exists.`);
  }
  private async validateActivity(activity: CrmActivity): Promise<void> {
    if (activity.contactId && !(await this.persistence.getCrmContact(activity.contactId))) throw new Error("The selected contact no longer exists.");
    if (activity.companyId && !(await this.persistence.getCrmCompany(activity.companyId))) throw new Error("The selected company no longer exists.");
    if (activity.dealId && !(await this.persistence.getCrmDeal(activity.dealId))) throw new Error("The selected opportunity no longer exists.");
    if (activity.projectId && !(await this.persistence.getProject(activity.projectId))) throw new Error("The selected project no longer exists.");
    if (activity.taskId && !(await this.persistence.getTask(activity.taskId))) throw new Error("The selected task no longer exists.");
  }
  private async assertUniqueCompanyName(name: string, exceptId?: string): Promise<void> {
    const duplicate = (await this.persistence.listCrmCompanies()).find((company) => company.id !== exceptId && company.name.toLowerCase() === name.toLowerCase());
    if (duplicate) throw new Error("A company with this name already exists in the CRM.");
  }
}
function required(value: string, message: string): string { const result = String(value ?? "").trim(); if (!result) throw new Error(message); return result; }
function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`; }
