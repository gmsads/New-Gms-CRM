import { Globe, Inbox, MessageCircle, MessageSquare, PhoneCall, Plus, Workflow } from 'lucide-react';

// Colours an admin can pick for their own connection.
export const COLOURS = { blue: '#2559A7', green: '#18794D', gold: '#92520E', red: '#A32626', violet: '#5B3FA0', teal: '#0F6F7C', pink: '#A8326E', black: '#252A3C' };

export const BRANDS = {
  INDIAMART_LEADS: { colour: '#2E3192' }, TRADEINDIA: { colour: '#B3261E' }, JUSTDIAL: { colour: '#B34700' }, SULEKHA: { colour: '#8A5A00' },
  FACEBOOK_LEAD_ADS: { colour: '#0B5FCC' }, GOOGLE_ADS: { colour: '#1A66D6' }, WEBSITE: { colour: '#0F6F7C', icon: Globe },
  RAZORPAY: { colour: '#0C2451' }, CLAUDE: { colour: '#B0532F' }, CHATGPT: { colour: '#0B7A5C' }, OUTPERO: { colour: '#5B3FA0', icon: PhoneCall }, EXOTEL: { colour: '#1F5FA8', icon: PhoneCall }, WHATSAPP: { colour: '#12805C', icon: MessageCircle },
  slack: { colour: '#5A2A5C' }, googlechat: { colour: '#0B7A43', icon: MessageSquare }, zapier: { colour: '#B83A00' }, make: { colour: '#6D28C9' }, pabbly: { colour: '#167A6B' },
  calling: { colour: '#A8326E', icon: PhoneCall }, receive: { colour: '#0F6F7C', icon: Inbox }, send: { colour: '#252A3C', icon: Workflow }, blank: { colour: '#2559A7', icon: Plus },
};

export const CATEGORIES = [['all', 'All'], ['leads', 'Leads'], ['payments', 'Payments'], ['ai', 'AI'], ['calling', 'Voice calling'], ['messages', 'Messages'], ['own', 'Anything else']];

const lead = (...keys) => keys.map((k) => ({ key: k, value: `{{${k}}}` }));
const LINE = [{ key: 'text', value: '{{event}}: {{name}}{{vendor}} {{phone}} {{requirement}}{{order_number}}' }];
const ALL = lead('name', 'phone', 'email', 'company', 'city', 'source', 'requirement', 'lead_number');

// Ready-made starting points for services the CRM does not have its own page for.
// Everything in them can be changed by the admin.
export const PRESETS = [
  { preset: 'slack', group: 'messages', title: 'Slack', desc: 'Post a message in a channel when a lead or order comes.', colour: 'violet', send: { fields: LINE },
    steps: ['In Slack, add the app "Incoming WebHooks" and choose a channel.', 'Copy the Webhook URL and paste it as the address below.'], hint: 'https://hooks.slack.com/services/...' },
  { preset: 'googlechat', group: 'messages', title: 'Google Chat', desc: 'Post a message in a space when a lead or order comes.', colour: 'green', send: { fields: LINE },
    steps: ['In the Google Chat space, open Apps and integrations, then Webhooks.', 'Create one, copy its link and paste it as the address below.'], hint: 'https://chat.googleapis.com/v1/spaces/...' },
  { preset: 'zapier', group: 'own', title: 'Zapier', desc: 'Send CRM details to Google Sheets, Gmail and thousands of other apps.', colour: 'gold', send: { fields: ALL },
    steps: ['In Zapier, create a Zap that starts with "Webhooks by Zapier", then Catch Hook.', 'Copy the link it gives you and paste it as the address below.', 'Press Save and test here, then finish the Zap.'], hint: 'https://hooks.zapier.com/hooks/catch/...' },
  { preset: 'make', group: 'own', title: 'Make', desc: 'Start a Make scenario when something happens in the CRM.', colour: 'violet', send: { fields: ALL },
    steps: ['In Make, start a scenario with Webhooks, then Custom webhook.', 'Copy its address and paste it below.', 'Press Save and test here so Make learns the fields.'], hint: 'https://hook.eu1.make.com/...' },
  { preset: 'pabbly', group: 'own', title: 'Pabbly Connect', desc: 'Start a Pabbly workflow when something happens in the CRM.', colour: 'teal', send: { fields: ALL },
    steps: ['In Pabbly Connect, choose Webhook as the trigger app.', 'Copy the webhook link and paste it as the address below.'], hint: 'https://connect.pabbly.com/...' },
  { preset: 'calling', group: 'calling', title: 'Another calling service', desc: 'Send each new lead to any other AI or voice calling service.', colour: 'pink', name: '', send: { fields: [{ key: 'phone', value: '{{phone_91}}' }, ...lead('name', 'city', 'requirement')], auth: { type: 'bearer' }, once: true },
    steps: ['Find "API" or "Webhook" in the calling service, and copy the address and key.', 'Name the fields below exactly the way that service asks for them.'], warn: 'From the moment you save, every new lead is sent to this service, and it may call them straight away.' },
  { preset: 'receive', group: 'leads', title: 'Any other lead source', desc: 'Get a private link. Whatever is sent to it becomes a lead.', colour: 'teal', name: '', receive: true },
  { preset: 'blank', group: 'own', title: 'Build your own', desc: 'Connect any service that has a web address and a key. You choose the fields.', colour: 'blue', name: '', send: { fields: lead('name', 'phone') } },
];
export const WORDS = { FACEBOOK_LEAD_ADS: 'facebook instagram', GOOGLE_ADS: 'youtube', CHATGPT: 'gpt openai', CLAUDE: 'anthropic', RAZORPAY: 'upi payment', OUTPERO: 'voice calling ai call phone', EXOTEL: 'calling dialer company number recording ivr phone', zapier: 'google sheets gmail excel', blank: 'api webhook custom', calling: 'exotel voice ai', receive: 'webhook custom' };
