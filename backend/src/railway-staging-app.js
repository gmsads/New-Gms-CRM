'use strict';
// Single-origin frontend and backend in one service, avoiding a second web instance.
const express = require('express');
const path = require('node:path');
const api = require('./app');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
const dist = path.resolve(__dirname, '../../frontend-dist');

app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = req.get('origin');
  if (origin && origin !== process.env.ALLOWED_ORIGINS) return res.status(403).json({ message: 'Staging origin rejected' });
  if (/^\/api\/auth\/setup(?:\/|$)/i.test(req.path)) return res.status(403).json({ message: 'Initial admin setup disabled in staging' });
  if (/^\/api\/webhooks(?:\/|$)/.test(req.path)) return res.status(403).json({ message: 'External webhooks disabled in staging' });
  if (req.path === '/health' || /^\/(?:api|uploads|socket\.io)(?:\/|$)/.test(req.path)) return api(req, res, next);
  next();
});
app.use(express.static(dist, { dotfiles: 'deny', index: 'index.html' }));
app.get(/.*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
module.exports = app;
