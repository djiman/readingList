const crypto = require('node:crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const config = require('./config');

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function buildAccessSession(settings, clientIp) {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    clientIp,
    completedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + settings.sessionTtlMinutes * 60 * 1000).toISOString(),
  };
}

function pruneExpiredSessions(sessions) {
  const now = Date.now();
  for (const [sessionId, session] of sessions.entries()) {
    if (Date.parse(session.expiresAt) <= now) {
      sessions.delete(sessionId);
    }
  }
}

function getAccessSession(req, settings, sessions) {
  const sessionId = req.signedCookies[settings.cookieName];
  if (!sessionId) {
    return null;
  }

  const session = sessions.get(sessionId);
  if (!session || Date.parse(session.expiresAt) <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }

  return session;
}

function videoCompletionIsValid(body, minWatchPercent) {
  const duration = Number(body.duration);
  const currentTime = Number(body.currentTime);
  const ended = body.ended === true;

  if (!Number.isFinite(duration) || duration <= 0) {
    return false;
  }

  if (!Number.isFinite(currentTime) || currentTime < 0) {
    return false;
  }

  const minimumWatchedSeconds = duration * (minWatchPercent / 100);
  return ended && currentTime >= minimumWatchedSeconds;
}

async function notifyAccessGrant(settings, req, session) {
  if (!settings.accessGrantWebhookUrl) {
    return { mode: 'local-only' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const headers = { 'content-type': 'application/json' };
    if (settings.accessGrantWebhookToken) {
      headers.authorization = `Bearer ${settings.accessGrantWebhookToken}`;
    }

    const response = await fetch(settings.accessGrantWebhookUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        sessionId: session.id,
        clientIp: req.ip,
        userAgent: req.get('user-agent') || '',
        completedAt: session.completedAt,
        expiresAt: session.expiresAt,
      }),
    });

    if (!response.ok) {
      throw new Error(`Access grant webhook returned HTTP ${response.status}`);
    }

    return { mode: 'webhook', status: response.status };
  } finally {
    clearTimeout(timeout);
  }
}

function createApp(overrides = {}) {
  const settings = { ...config, ...overrides };
  const sessions = new Map();
  const app = express();

  app.locals.sessions = sessions;
  app.set('trust proxy', settings.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          mediaSrc: ["'self'", 'https:', 'http:', 'data:', 'blob:'],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
        },
      },
    }),
  );
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser(settings.cookieSecret));
  app.use(morgan(process.env.NODE_ENV === 'test' ? 'tiny' : 'combined', { skip: () => process.env.NODE_ENV === 'test' }));

  app.use(
    '/api/',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 60,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/config', (req, res) => {
    res.json({
      portalTitle: settings.portalTitle,
      networkName: settings.networkName,
      videoUrl: settings.videoUrl,
      minWatchPercent: settings.minWatchPercent,
      sessionTtlMinutes: settings.sessionTtlMinutes,
    });
  });

  app.get('/api/session', (req, res) => {
    pruneExpiredSessions(sessions);
    const session = getAccessSession(req, settings, sessions);
    res.json({
      authorized: Boolean(session),
      session: session
        ? {
            completedAt: session.completedAt,
            expiresAt: session.expiresAt,
          }
        : null,
    });
  });

  app.post('/api/video-complete', (req, res) => {
    pruneExpiredSessions(sessions);

    if (!videoCompletionIsValid(req.body, settings.minWatchPercent)) {
      return res.status(400).json({
        error: 'VIDEO_NOT_COMPLETED',
        message: 'La video doit etre visionnee jusqu a la fin avant de continuer.',
      });
    }

    const session = buildAccessSession(settings, req.ip);
    sessions.set(session.id, session);

    res.cookie(settings.cookieName, session.id, {
      httpOnly: true,
      sameSite: 'lax',
      signed: true,
      secure: req.secure,
      maxAge: settings.sessionTtlMinutes * 60 * 1000,
    });

    return res.status(201).json({
      authorized: true,
      completedAt: session.completedAt,
      expiresAt: session.expiresAt,
    });
  });

  app.post('/api/access/authorize', async (req, res, next) => {
    pruneExpiredSessions(sessions);
    const session = getAccessSession(req, settings, sessions);

    if (!session) {
      return res.status(403).json({
        error: 'ACCESS_DENIED',
        message: 'Visionnez la video avant de demander l acces au reseau.',
      });
    }

    try {
      const grant = await notifyAccessGrant(settings, req, session);
      return res.json({
        authorized: true,
        grant,
        redirectUrl: settings.successRedirectUrl || '/connected',
      });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/connected', (req, res) => {
    pruneExpiredSessions(sessions);
    const session = getAccessSession(req, settings, sessions);

    if (!session) {
      return res.redirect('/');
    }

    return res.send(`<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Acces autorise</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body class="success-page">
    <main class="card">
      <p class="eyebrow">Acces autorise</p>
      <h1>Connexion prete pour ${escapeHtml(settings.networkName)}</h1>
      <p>Votre visionnage a ete valide. Vous pouvez maintenant acceder au reseau.</p>
      <p class="muted">Autorisation valable jusqu au ${escapeHtml(new Date(session.expiresAt).toLocaleString('fr-FR'))}.</p>
    </main>
  </body>
</html>`);
  });

  app.use(express.static(settings.publicDir));

  app.use((req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    return res.status(502).json({
      error: 'ACCESS_GRANT_FAILED',
      message: error.message,
    });
  });

  return app;
}

module.exports = createApp;
