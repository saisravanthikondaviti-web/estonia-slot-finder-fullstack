import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { AlertRecord, MonitoringProfile } from './types';
import { memoryStore } from './db';

export async function dispatchAlerts(
  profile: MonitoringProfile,
  fingerprint: string,
  slotDate: string
): Promise<AlertRecord[]> {
  const portalUrl = process.env.OFFICIAL_PORTAL_URL || 'https://broneering.mfa.ee/';
  const messageText = [
    `🇪🇪 Estonia Slot Finder — Qualifying Availability`,
    `Mission: ${profile.representation}`,
    `Service: ${profile.serviceType}`,
    `Observed Slot: ${slotDate}`,
    `Fingerprint: ${fingerprint.slice(0, 16)}...`,
    `Verify & Book: ${portalUrl}`,
    `⚠️ Complete CAPTCHA, OTP & final submission manually on the official portal.`,
  ].join('\n');

  const dispatched: AlertRecord[] = [];

  // 1. Telegram Bot API (Step 23)
  if (profile.telegramEnabled) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = profile.telegramChatId;
    let status: 'SENT' | 'FAILED' | 'QUEUED_LOCAL' = 'QUEUED_LOCAL';

    if (token && chatId && !chatId.startsWith('@estonia_applicant')) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: messageText }),
        });
        status = res.ok ? 'SENT' : 'FAILED';
      } catch {
        status = 'FAILED';
      }
    }

    const alert: AlertRecord = {
      id: crypto.randomUUID(),
      profileId: profile.id,
      eventFingerprint: fingerprint,
      slotDate,
      representation: profile.representation,
      serviceType: profile.serviceType,
      channel: 'TELEGRAM',
      deliveryStatus: status,
      sentAt: new Date().toISOString(),
      messagePreview: messageText,
    };
    memoryStore.alerts.unshift(alert);
    dispatched.push(alert);
  }

  // 2. SMTP Email Notification (Step 23)
  if (profile.emailEnabled && profile.alertEmail) {
    let status: 'SENT' | 'FAILED' | 'QUEUED_LOCAL' = 'QUEUED_LOCAL';
    if (process.env.SMTP_HOST && process.env.SMTP_USER) {
      try {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
        await transporter.sendMail({
          from: process.env.SMTP_FROM || 'alerts@estoniaslotfinder.local',
          to: profile.alertEmail,
          subject: `[Estonia Slot Finder] New Slot Observed: ${slotDate}`,
          text: messageText,
        });
        status = 'SENT';
      } catch {
        status = 'FAILED';
      }
    }

    const emailAlert: AlertRecord = {
      id: crypto.randomUUID(),
      profileId: profile.id,
      eventFingerprint: fingerprint,
      slotDate,
      representation: profile.representation,
      serviceType: profile.serviceType,
      channel: 'EMAIL',
      deliveryStatus: status,
      sentAt: new Date().toISOString(),
      messagePreview: messageText,
    };
    memoryStore.alerts.unshift(emailAlert);
    dispatched.push(emailAlert);
  }

  return dispatched;
}
