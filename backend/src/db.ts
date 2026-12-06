import { Pool } from 'pg';
import crypto from 'crypto';
import {
  AlertRecord,
  AuditLogRecord,
  MonitoringProfile,
  ObservationRecord,
} from './types';

import dotenv from 'dotenv';

dotenv.config();

let pool: Pool | null = null;
let pgConnected = false;

export async function initDatabase(): Promise<boolean> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.log('[DB] DATABASE_URL not set; running with in-memory store.');
    return false;
  }
  try {
    pool = new Pool({ connectionString: dbUrl, connectionTimeoutMillis: 2500 });
    await pool.query('SELECT 1');
    pgConnected = true;
    console.log('[DB] Connected to PostgreSQL.');
    return true;
  } catch (err) {
    console.warn('[DB] PostgreSQL unavailable, using resilient in-memory store:', (err as Error).message);
    pgConnected = false;
    return false;
  }
}

export function isPostgresConnected(): boolean {
  return pgConnected;
}

// Default seeded profile (Step 5 & 14)
const defaultProfileId = '11111111-1111-1111-1111-111111111111';

export const memoryStore: {
  profiles: Map<string, MonitoringProfile>;
  observations: ObservationRecord[];
  seenFingerprints: Set<string>;
  alerts: AlertRecord[];
  auditLogs: AuditLogRecord[];
} = {
  profiles: new Map([
    [
      defaultProfileId,
      {
        id: defaultProfileId,
        userId: 'demo-applicant-01',
        representation: 'Estonian Embassy in New Delhi, India',
        serviceType: 'Long-stay D-visa application',
        dateFrom: '2026-12-10',
        dateTo: '2027-01-31',
        minLeadTimeHours: 48,
        baseCadenceSeconds: 300,
        jitterEnabled: true,
        circuitBreakerThreshold: 3,
        consecutive429Count: 0,
        backoffSeconds: 0,
        status: 'STOPPED',
        telegramEnabled: true,
        telegramChatId: process.env.TELEGRAM_DEFAULT_CHAT_ID || '@estonia_applicant_bot',
        emailEnabled: false,
        alertEmail: 'applicant@example.com',
        browserEnabled: true,
        lastCheckedAt: null,
        nextCheckAt: null,
        updatedAt: new Date().toISOString(),
      },
    ],
  ]),
  observations: [],
  seenFingerprints: new Set<string>(),
  alerts: [],
  auditLogs: [
    {
      id: crypto.randomUUID(),
      profileId: defaultProfileId,
      actor: 'SYSTEM',
      action: 'INITIALIZED_COMPLIANT_PROFILE',
      metadata: { phase0Gate: 'PASSED_MOCK_ONLY', portal: 'https://broneering.mfa.ee/' },
      createdAt: new Date().toISOString(),
    },
  ],
};

export async function recordAudit(
  profileId: string,
  actor: string,
  action: string,
  metadata: Record<string, unknown> = {}
): Promise<AuditLogRecord> {
  const entry: AuditLogRecord = {
    id: crypto.randomUUID(),
    profileId,
    actor,
    action,
    metadata,
    createdAt: new Date().toISOString(),
  };
  memoryStore.auditLogs.unshift(entry);
  if (memoryStore.auditLogs.length > 500) memoryStore.auditLogs.pop();

  if (pgConnected && pool) {
    try {
      await pool.query(
        `INSERT INTO audit_events (id, profile_id, actor, action, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [entry.id, profileId, actor, action, JSON.stringify(metadata), entry.createdAt]
      );
    } catch {
      // Keep non-blocking if table hasn't been migrated yet
    }
  }
  return entry;
}
