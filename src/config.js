const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ quiet: true });

function integerFromEnv(name, fallback) {
  const rawValue = process.env[name];
  if (!rawValue) {
    return fallback;
  }

  const parsedValue = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
}

function boundedPercent(value) {
  return Math.min(100, Math.max(1, value));
}

module.exports = {
  port: integerFromEnv('PORT', 3000),
  trustProxy: process.env.TRUST_PROXY === 'true',
  cookieName: process.env.COOKIE_NAME || 'captive_portal_session',
  cookieSecret: process.env.COOKIE_SECRET || 'change-this-secret-in-production',
  sessionTtlMinutes: integerFromEnv('SESSION_TTL_MINUTES', 120),
  minWatchPercent: boundedPercent(integerFromEnv('MIN_WATCH_PERCENT', 95)),
  portalTitle: process.env.PORTAL_TITLE || 'Portail captif wifi',
  networkName: process.env.NETWORK_NAME || 'Wifi invite',
  videoUrl: process.env.PORTAL_VIDEO_URL || '/media/intro.mp4',
  successRedirectUrl: process.env.SUCCESS_REDIRECT_URL || '',
  accessGrantWebhookUrl: process.env.ACCESS_GRANT_WEBHOOK_URL || '',
  accessGrantWebhookToken: process.env.ACCESS_GRANT_WEBHOOK_TOKEN || '',
  publicDir: path.join(__dirname, '..', 'public'),
};
