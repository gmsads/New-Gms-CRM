/**
 * settings.service.js
 * Automatic reply settings and the AI models an admin can choose.
 */
const Settings = require('./autoReplySettings.model');
const { decrypt } = require('../../utils/secretBox');

// cost: US dollars for about 100 replies (3,000 tokens in and 300 out each), at the list price in December 2026.
const MODELS = {
  claude: [
    { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', about: 'Most careful answers', cost: 1.8 },
    { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', about: 'Balanced', cost: 0.9 },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', about: 'Fast, for simple questions', cost: 0.05 },
  ],
  openai: [
    { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', about: 'Most careful answers', cost: 3.6 },
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', about: 'Everyday work', cost: 0.9 },
    { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', about: 'Fast, natural writing', cost: 0.45 },
    { id: 'gpt-6-luna', name: 'GPT-6 Luna', about: 'Fast, for simple questions', cost: 0.05 },
  ],
};
const FIRST_CHOICE = { claude: 'claude-opus-5-6', openai: 'gpt-6.2-sol' };

const load = async () => (await Settings.findOne({ key: 'main' }).select('+claudeKey +openaiKey').lean()) || {};

/** The chosen AI, ready to call, or null when no key is saved for it. */
function aiFrom(s) {
  const provider = MODELS[s.provider] ? s.provider : 'claude';
  const apiKey = decrypt(s[`${provider}Key`]);
  const saved = s[`${provider}Model`];
  const model = MODELS[provider].some((m) => m.id === saved) ? saved : FIRST_CHOICE[provider];
  return apiKey ? { provider, model, apiKey } : null;
}

/** Counts one AI request for today. false when today's limit is used up. */
async function takeAiRequest(limit) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const one = () => Settings.updateOne({ key: 'main', aiDay: today, aiUsed: { $lt: limit } }, { $inc: { aiUsed: 1 } });
  if ((await one()).modifiedCount) return true;
  if ((await Settings.updateOne({ key: 'main', aiDay: { $ne: today } }, { $set: { aiDay: today, aiUsed: 1 } })).modifiedCount) return true;
  return Boolean((await one()).modifiedCount); // another chat started the new day at the same moment
}

const noteProblem = (text) => Settings.updateOne({ key: 'main' }, { $set: { lastProblem: { at: new Date(), text } } }).catch(() => {});

module.exports = { MODELS, FIRST_CHOICE, load, aiFrom, takeAiRequest, noteProblem };
