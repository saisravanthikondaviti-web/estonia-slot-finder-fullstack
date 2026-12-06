export type MonitoringStatus = 'ACTIVE' | 'PAUSED' | 'BACKOFF' | 'STOPPED';
export type ResultStatus = 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429' | 'ERROR';
export type SourceMethod = 'PERMITTED_ADAPTER' | 'USER_ASSISTED_MANUAL' | 'MOCK_SIMULATOR';

export interface MonitoringProfile {
  id: string;
  userId: string;
  representation: string;
  serviceType: string;
  dateFrom: string;
  dateTo: string;
  minLeadTimeHours: number;
  baseCadenceSeconds: number;
  jitterEnabled: boolean;
  circuitBreakerThreshold: number;
  consecutive429Count: number;
  backoffSeconds: number;
  status: MonitoringStatus;
  telegramEnabled: boolean;
  telegramChatId: string;
  emailEnabled: boolean;
  alertEmail: string;
  browserEnabled: boolean;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  updatedAt: string;
}

export interface ObservationRecord {
  id: string;
  profileId: string;
  observedAt: string;
  sourceMethod: SourceMethod;
  resultStatus: ResultStatus;
  normalizedSummary: string;
  slotDate?: string;
  fingerprint?: string;
  deduped?: boolean;
}

export interface AlertRecord {
  id: string;
  profileId: string;
  eventFingerprint: string;
  slotDate: string;
  representation: string;
  serviceType: string;
  channel: 'TELEGRAM' | 'EMAIL' | 'BROWSER';
  deliveryStatus: 'SENT' | 'FAILED' | 'QUEUED_LOCAL';
  sentAt: string;
  messagePreview: string;
}

export interface AuditLogRecord {
  id: string;
  profileId: string;
  actor: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
}
