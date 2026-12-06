import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { initDatabase, isPostgresConnected, memoryStore, recordAudit } from './db';
import {
  computeNextDelaySeconds,
  processObservation,
  startBackgroundScheduler,
} from './monitorEngine';

dotenv.config();

// Load Telegram configuration into the seeded monitoring profile
const defaultProfile = memoryStore.profiles.get(
  '11111111-1111-1111-1111-111111111111'
);

if (defaultProfile && process.env.TELEGRAM_DEFAULT_CHAT_ID) {
  defaultProfile.telegramChatId =
    process.env.TELEGRAM_DEFAULT_CHAT_ID.trim();

  console.log('[Telegram] Chat ID configured successfully.');
} else {
  console.warn('[Telegram] Chat ID is missing from environment.');
}

const app = express();
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-estonia-slot-finder-secret';

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || '*' }));
app.use(express.json());

// Health & system telemetry endpoint (Step 22 & 27)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'estonia-slot-finder-api',
    postgresConnected: isPostgresConnected(),
    officialPortalUrl: process.env.OFFICIAL_PORTAL_URL || 'https://broneering.mfa.ee/',
    timestamp: new Date().toISOString(),
  });
});

// Step 14: Applicant session authentication
app.post('/api/auth/session', (req, res) => {
  const email = String(req.body?.email || 'applicant@example.com').trim();
  const token = jwt.sign({ email, role: 'applicant' }, JWT_SECRET, { expiresIn: '24h' });
  res.json({
    token,
    user: { id: 'demo-applicant-01', email, fullName: 'Estonia Visa Applicant' },
  });
});

// Step 12: Supported diplomatic representations & consular services
app.get('/api/providers', (_req, res) => {
  res.json({
    representations: [
      'Estonian Embassy in New Delhi, India',
      'Estonian Embassy in London, United Kingdom',
      'Estonian Embassy in Washington, D.C., USA',
      'Estonian Embassy in Ankara, Turkey',
      'Estonian Embassy in Abu Dhabi, UAE',
      'Estonian Consulate General in San Francisco, USA',
    ],
    services: [
      'Long-stay D-visa application',
      'Schengen C-visa (Consular representation)',
      'Digital Nomad Visa (D-visa)',
      'Estonian e-Residency digital ID card pickup',
      'Passport / ID-card renewal (Estonian citizens)',
      'Notarial acts & document legalization',
    ],
  });
});

// Step 12 & 14: Get or update monitoring profile
app.get('/api/profiles', (_req, res) => {
  res.json(Array.from(memoryStore.profiles.values()));
});

app.put('/api/profiles/:id', async (req, res) => {
  const profile = memoryStore.profiles.get(req.params.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });

  const allowedKeys = [
    'representation',
    'serviceType',
    'dateFrom',
    'dateTo',
    'minLeadTimeHours',
    'baseCadenceSeconds',
    'jitterEnabled',
    'circuitBreakerThreshold',
    'telegramEnabled',
    'telegramChatId',
    'emailEnabled',
    'alertEmail',
    'browserEnabled',
  ] as const;

  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      (profile as unknown as Record<string, unknown>)[key] = req.body[key];
    }
  }
  profile.updatedAt = new Date().toISOString();

  if (profile.status === 'ACTIVE') {
    const delay = computeNextDelaySeconds(profile);
    profile.nextCheckAt = new Date(Date.now() + delay * 1000).toISOString();
  }

  await recordAudit(profile.id, 'USER', 'UPDATED_MONITORING_PROFILE', {
    representation: profile.representation,
    serviceType: profile.serviceType,
    baseCadenceSeconds: profile.baseCadenceSeconds,
    minLeadTimeHours: profile.minLeadTimeHours,
  });

  res.json(profile);
});

// Step 16: Monitoring lifecycle controls (start, pause, stop)
app.post('/api/monitoring/:id/:action', async (req, res) => {
  const profile = memoryStore.profiles.get(req.params.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });

  const action = req.params.action.toLowerCase();
  if (action === 'start') {
    profile.status = 'ACTIVE';
    profile.consecutive429Count = 0;
    profile.backoffSeconds = 0;
    const delay = computeNextDelaySeconds(profile);
    profile.nextCheckAt = new Date(Date.now() + delay * 1000).toISOString();
  } else if (action === 'pause') {
    profile.status = 'PAUSED';
    profile.nextCheckAt = null;
  } else if (action === 'stop') {
    profile.status = 'STOPPED';
    profile.consecutive429Count = 0;
    profile.backoffSeconds = 0;
    profile.nextCheckAt = null;
  } else {
    return res.status(400).json({ error: 'Unsupported action. Use start, pause, or stop.' });
  }

  profile.updatedAt = new Date().toISOString();
  await recordAudit(profile.id, 'USER', `MONITORING_${action.toUpperCase()}`, {
    status: profile.status,
  });

  res.json(profile);
});

// Step 21 & 25: Trigger simulated check or record user-assisted manual observation
app.post('/api/observations/:id/record', async (req, res) => {
  try {
    const outcome = req.body?.outcome as 'EMPTY' | 'SLOT_AVAILABLE' | 'HTTP_429';
    const sourceMethod =
      req.body?.sourceMethod === 'USER_ASSISTED_MANUAL'
        ? 'USER_ASSISTED_MANUAL'
        : 'MOCK_SIMULATOR';
    const slotDate = req.body?.slotDate as string | undefined;

    if (!['EMPTY', 'SLOT_AVAILABLE', 'HTTP_429'].includes(outcome)) {
      return res.status(400).json({ error: 'Invalid outcome' });
    }

    const result = await processObservation(req.params.id, outcome, sourceMethod, slotDate);
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

// Step 20: Reset deduplication cache (for testing repeated slot alerts)
app.post('/api/observations/reset-dedupe', async (_req, res) => {
  memoryStore.seenFingerprints.clear();
  res.json({ ok: true, cleared: true });
});

// Step 12 & 22: Observations, Alerts, and Audit Logs
app.get('/api/observations', (_req, res) => {
  res.json(memoryStore.observations);
});

app.get('/api/alerts', (_req, res) => {
  res.json(memoryStore.alerts);
});

app.get('/api/audit-logs', (_req, res) => {
  res.json(memoryStore.auditLogs);
});

async function bootstrap() {
  await initDatabase();
  startBackgroundScheduler();
  app.listen(PORT, () => {
    console.log(`[API] Estonia Slot Finder backend listening on http://localhost:${PORT}`);
  });
}

bootstrap();
