import {
  AlertRecord,
  AuditLogRecord,
  MonitoringProfile,
  ObservationRecord,
} from '../types/slotFinder';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export const slotFinderApi = {
  checkHealth: () =>
    request<{ ok: boolean; postgresConnected: boolean; officialPortalUrl: string }>('/health'),

  getProviders: () =>
    request<{ representations: string[]; services: string[] }>('/providers'),

  getProfiles: () => request<MonitoringProfile[]>('/profiles'),

  updateProfile: (id: string, patch: Partial<MonitoringProfile>) =>
    request<MonitoringProfile>(`/profiles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  controlMonitoring: (id: string, action: 'start' | 'pause' | 'stop') =>
    request<MonitoringProfile>(`/monitoring/${id}/${action}`, { method: 'POST' }),

  recordObservation: (
    id: string,
    payload: {
      outcome: 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429';
      sourceMethod?: 'MOCK_SIMULATOR' | 'USER_ASSISTED_MANUAL';
      slotDate?: string;
    }
  ) =>
    request<{
      profile: MonitoringProfile;
      observation: ObservationRecord;
      alertTriggered: boolean;
    }>(`/observations/${id}/record`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetDedupe: () => request<{ ok: boolean }>('/observations/reset-dedupe', { method: 'POST' }),

  getObservations: () => request<ObservationRecord[]>('/observations'),

  getAlerts: () => request<AlertRecord[]>('/alerts'),

  getAuditLogs: () => request<AuditLogRecord[]>('/audit-logs'),
};
