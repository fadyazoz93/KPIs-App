export type KpiPolarity = 'higher_better' | 'lower_better';

export type ExternalSourceType = 'url' | 'turso_table';

export interface KpiExternalSource {
  type: ExternalSourceType;
  appUrl?: string;
  tableName?: string;
  indicatorKey: string;
  indicatorLabel?: string;
}

export interface KpiDefinition {
  id: string;
  name: string;
  policyCode: string;
  definition: string;
  formula: string;
  department: string;
  target: number;
  polarity: KpiPolarity;
  unit: string;
  numeratorLabel?: string;
  denominatorLabel?: string;
  externalSource?: KpiExternalSource;
  createdAt: string;
}

export interface MonthlyEntryValue {
  kpiId: string;
  value: number;
  numerator?: number;
  denominator?: number;
  note?: string;
  updatedAt: string;
}

/**
 * Map keyed by "YYYY-MM" -> { [kpiId]: MonthlyEntryValue }
 */
export type MonthlyRecordsMap = Record<string, Record<string, MonthlyEntryValue>>;

export interface OrganizationSettings {
  organizationName: string;
  departmentHeader: string;
  preparedBy: string;
  approvedBy: string;
  reportTitleDefault: string;
  rightLogoUrl?: string;
  leftLogoUrl?: string;
}

export type ActiveTab = 'dashboard' | 'entry' | 'reports' | 'settings';

export type ChartVisualType = 'line' | 'bar' | 'area';

export type PrintLayoutMode = 'per_page_2' | 'per_page_4' | 'per_page_1' | 'combined_summary';

export type PrintOrientation = 'portrait' | 'landscape';

export interface PrintHandoffConfig {
  selectedKpiIds: string[];
  startPeriod: string;
  endPeriod: string;
  startDate?: string;
  endDate?: string;
  chartType: ChartVisualType;
}
