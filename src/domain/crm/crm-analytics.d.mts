import type {
  CrmActivity,
  CrmActivityType,
  CrmCompany,
  CrmContact,
  CrmDeal,
  CrmDealStage,
  CrmWorkspaceData
} from "../../core/models/entities.js";

export interface CrmStageDefinition {
  id: CrmDealStage;
  label: string;
  probability: number;
  color: string;
}

export interface CrmStageBreakdown extends CrmStageDefinition {
  count: number;
  value: number;
}

export interface CrmStageReportRow extends CrmStageDefinition {
  count: number;
  value: number;
  weighted: number;
}

export interface CrmAgeingRow {
  id: string;
  label: string;
  min: number;
  max: number;
  count: number;
  value: number;
  deals: CrmDeal[];
}

export interface CrmOwnerReportRow {
  label: string;
  count: number;
  value: number;
}

export interface CrmDashboardMetrics {
  totalContacts: number;
  totalCompanies: number;
  openDeals: number;
  pipelineValue: number;
  weightedForecast: number;
  wonCount: number;
  lostCount: number;
  wonValue: number;
  winRate: number;
  averageDeal: number;
  staleDeals: CrmDeal[];
  stageBreakdown: CrmStageBreakdown[];
  hotDeals: CrmDeal[];
  recentActivities: CrmActivity[];
  followUpsDue: number;
}

export interface CrmPipelineReport {
  openValue: number;
  weightedForecast: number;
  wonValue: number;
  lostValue: number;
  winRate: number;
  stageRows: CrmStageReportRow[];
  ageing: CrmAgeingRow[];
  staleDeals: CrmDeal[];
  ownerRows: CrmOwnerReportRow[];
}

export interface CrmSalesMonth {
  key: string;
  label: string;
  revenue: number;
  lostValue: number;
  wonCount: number;
  lostCount: number;
}

export interface CrmSalesReport {
  wonRevenue: number;
  lostValue: number;
  captureRate: number;
  averageDeal: number;
  wonCount: number;
  lostCount: number;
  months: CrmSalesMonth[];
  topWins: CrmDeal[];
  ownerRows: CrmOwnerReportRow[];
}

export interface CrmActivityWeek {
  start: number;
  end: number;
  label: string;
  count: number;
}

export interface CrmActivityTypeRow {
  type: CrmActivityType;
  count: number;
}

export interface CrmContactActivityRow {
  contactId: string;
  count: number;
  lastAt: number;
}

export interface CrmActivityReport {
  totalActivities: number;
  typeRows: CrmActivityTypeRow[];
  weeks: CrmActivityWeek[];
  topContacts: CrmContactActivityRow[];
  recentActivities: CrmActivity[];
  last30Days: number;
}

export const CRM_STAGES: readonly CrmStageDefinition[];
export const CRM_DEFAULT_CURRENCY: string;
export const CRM_OPEN_STAGES: readonly CrmDealStage[];

export function normalizeCrmData(value?: unknown): CrmWorkspaceData;
export function buildCrmDashboardMetrics(data?: unknown, now?: number): CrmDashboardMetrics;
export function buildPipelineReport(data?: unknown, now?: number): CrmPipelineReport;
export function buildSalesReport(data?: unknown, now?: number, monthCount?: number): CrmSalesReport;
export function buildActivityReport(data?: unknown, now?: number, weekCount?: number): CrmActivityReport;
export function stageProbability(stage: CrmDealStage): number;
