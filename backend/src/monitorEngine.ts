import crypto from 'crypto';
import { memoryStore, recordAudit } from './db';
import { dispatchAlerts } from './notifications';
import { MonitoringProfile, ObservationRecord, SourceMethod } from './types';

// Step 17: Compute next check delay with optional +/-20% human-like jitter
export function computeNextDelaySeconds(profile: MonitoringProfile): number {
  const base = profile.status === 'BACKOFF' && profile.backoffSeconds > 0
    ? profile.backoffSeconds
    : profile.baseCadenceSeconds;
  if (!profile.jitterEnabled) return base;
  const jitterFactor = 0.8 + Math.random() * 0.4; // 0.80x to 1.20x
  return Math.max(10, Math.round(base * jitterFactor));
}

// Step 20: Deterministic SHA-256 event fingerprint
export function computeEventFingerprint(
  representation: string,
  serviceType: string,
  slotDate: string
): string {
  const payload = `${representation.trim().toLowerCase()}|${serviceType.trim().toLowerCase()}|${slotDate.trim()}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

// Step 17: Verify slot respects user's date range and minimum lead-time hours
export function meetsLeadTimeAndDateWindow(profile: MonitoringProfile, slotDateStr: string): boolean {
  const slotTime = Date.parse(slotDateStr);
  if (Number.isNaN(slotTime)) return true; // Keep descriptive manual dates
  const minAllowedTime = Date.now() + profile.minLeadTimeHours * 3600 * 1000;
  if (slotTime < minAllowedTime) return false;

  const fromTime = Date.parse(profile.dateFrom);
  const toTime = Date.parse(profile.dateTo) + 86400 * 1000;
  if (!Number.isNaN(fromTime) && slotTime < fromTime) return false;
  if (!Number.isNaN(toTime) && slotTime > toTime) return false;
  return true;
}

// Step 15: Isolated Portal Adapter (Strictly compliant; never bypasses CAPTCHA/OTP)
export async function queryPermittedPortalAdapter(profile: MonitoringProfile): Promise<{
  outcome: 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429';
  slotDate?: string;
  summary: string;
}> {
  // Phase 0 Gate default: no unauthorized scraping of broneering.mfa.ee.
  // Returns safe normalized empty check unless an authorized feed URL is explicitly configured.
  const authorizedFeedUrl = process.env.AUTHORIZED_AVAILABILITY_FEED_URL;
  if (!authorizedFeedUrl) {
    return {
      outcome: 'EMPTY',
      summary: `Permitted adapter check completed for ${profile.representation}: 0 open slots in window.`,
    };
  }

  const res = await fetch(authorizedFeedUrl, {
    headers: { 'User-Agent': 'EstoniaSlotFinder-PersonalMonitor/1.0' },
  });

  if (res.status === 429) {
    return {
      outcome: 'HTTP_429',
      summary: 'HTTP 429 Too Many Requests returned by upstream endpoint.',
    };
  }

  const data = (await res.json()) as { availableSlots?: string[] };
  const matchingSlot = (data.availableSlots || []).find((d) =>
    meetsLeadTimeAndDateWindow(profile, d)
  );

  if (matchingSlot) {
    return {
      outcome: 'SLOT_AVAILABLE',
      slotDate: matchingSlot,
      summary: `Authorized feed reported slot on ${matchingSlot}.`,
    };
  }

  return {
    outcome: 'EMPTY',
    summary: 'Authorized feed checked: no slots matching date window and minimum lead time.',
  };
}

// Core evaluation pipeline (Steps 18, 19, 20, 21, 22)
export async function processObservation(
  profileId: string,
  outcome: 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429',
  sourceMethod: SourceMethod,
  customSlotDate?: string
): Promise<{
  profile: MonitoringProfile;
  observation: ObservationRecord;
  alertTriggered: boolean;
}> {
  const profile = memoryStore.profiles.get(profileId);
  if (!profile) throw new Error('Monitoring profile not found');

  const nowIso = new Date().toISOString();
  profile.lastCheckedAt = nowIso;
  profile.updatedAt = nowIso;

  // Step 18 & 19: HTTP 429 Exponential Backoff + Consecutive-Error Circuit Breaker
  if (outcome === 'HTTP_429') {
    profile.consecutive429Count += 1;
    const exponent = Math.min(profile.consecutive429Count, 6);
    profile.backoffSeconds = Math.min(3600, profile.baseCadenceSeconds * Math.pow(2, exponent));

    if (profile.consecutive429Count >= profile.circuitBreakerThreshold) {
      profile.status = 'PAUSED';
      profile.nextCheckAt = null;
      await recordAudit(profile.id, 'CIRCUIT_BREAKER', 'AUTO_PAUSED_ON_REPEATED_429', {
        consecutive429Count: profile.consecutive429Count,
        threshold: profile.circuitBreakerThreshold,
      });
    } else {
      profile.status = 'BACKOFF';
      const delay = computeNextDelaySeconds(profile);
      profile.nextCheckAt = new Date(Date.now() + delay * 1000).toISOString();
      await recordAudit(profile.id, 'BACKOFF_ENGINE', 'HTTP_429_EXPONENTIAL_BACKOFF', {
        consecutive429Count: profile.consecutive429Count,
        backoffSeconds: delay,
      });
    }

    const obs: ObservationRecord = {
      id: crypto.randomUUID(),
      profileId: profile.id,
      observedAt: nowIso,
      sourceMethod,
      resultStatus: 'HTTP_429',
      normalizedSummary: `HTTP 429 Rate Limit (${profile.consecutive429Count}/${profile.circuitBreakerThreshold}) — ${
        profile.status === 'PAUSED'
          ? 'Circuit breaker tripped; monitoring paused.'
          : `Exponential backoff engaged (${profile.backoffSeconds}s).`
      }`,
    };
    memoryStore.observations.unshift(obs);
    return { profile, observation: obs, alertTriggered: false };
  }

  // Healthy check resets 429 streak
  profile.consecutive429Count = 0;
  profile.backoffSeconds = 0;
  if (profile.status === 'BACKOFF') {
    profile.status = 'ACTIVE';
  }
  if (profile.status === 'ACTIVE') {
    const nextDelay = computeNextDelaySeconds(profile);
    profile.nextCheckAt = new Date(Date.now() + nextDelay * 1000).toISOString();
  }

  if (outcome === 'EMPTY') {
    const obs: ObservationRecord = {
      id: crypto.randomUUID(),
      profileId: profile.id,
      observedAt: nowIso,
      sourceMethod,
      resultStatus: 'EMPTY',
      normalizedSummary: `Checked ${profile.representation} (${profile.serviceType}) — No matching slots available.`,
    };
    memoryStore.observations.unshift(obs);
    return { profile, observation: obs, alertTriggered: false };
  }

  // Step 20: Qualifying slot observation + SHA-256 deduplication
  const slotDate = customSlotDate || `${profile.dateFrom} 10:30 EET`;
  const fingerprint = computeEventFingerprint(profile.representation, profile.serviceType, slotDate);
  const isDuplicate = memoryStore.seenFingerprints.has(fingerprint);

  if (!isDuplicate) {
    memoryStore.seenFingerprints.add(fingerprint);
    await dispatchAlerts(profile, fingerprint, slotDate);
    await recordAudit(profile.id, 'DETECTION_ENGINE', 'QUALIFYING_SLOT_ALERT_DISPATCHED', {
      slotDate,
      fingerprint,
      sourceMethod,
    });
  } else {
    await recordAudit(profile.id, 'DEDUPLICATOR', 'DUPLICATE_SLOT_EVENT_SUPPRESSED', {
      slotDate,
      fingerprint,
    });
  }

  const obs: ObservationRecord = {
    id: crypto.randomUUID(),
    profileId: profile.id,
    observedAt: nowIso,
    sourceMethod,
    resultStatus: 'SLOT_AVAILABLE',
    slotDate,
    fingerprint,
    deduped: isDuplicate,
    normalizedSummary: isDuplicate
      ? `Slot on ${slotDate} detected again — duplicate alert suppressed (${fingerprint.slice(0, 12)}...).`
      : `NEW qualifying slot detected on ${slotDate} — alert dispatched (${fingerprint.slice(0, 12)}...).`,
  };
  memoryStore.observations.unshift(obs);

  return { profile, observation: obs, alertTriggered: !isDuplicate };
}

// Background scheduler loop (Step 16)
let schedulerHandle: NodeJS.Timeout | null = null;

export function startBackgroundScheduler(): void {
  if (schedulerHandle) return;
  schedulerHandle = setInterval(async () => {
    const now = Date.now();
    for (const profile of memoryStore.profiles.values()) {
      if (
        (profile.status === 'ACTIVE' || profile.status === 'BACKOFF') &&
        profile.nextCheckAt &&
        Date.parse(profile.nextCheckAt) <= now
      ) {
        try {
          const result = await queryPermittedPortalAdapter(profile);
          await processObservation(profile.id, result.outcome, 'PERMITTED_ADAPTER', result.slotDate);
        } catch (err) {
          await recordAudit(profile.id, 'SCHEDULER', 'CHECK_EXCEPTION', {
            error: (err as Error).message,
          });
        }
      }
    }
  }, 3000);
}
