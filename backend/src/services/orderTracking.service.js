/**
 * orderTracking.service.js
 * What a client may see about their order. Everything is picked field by field:
 * no prices, staff names, phone numbers, internal notes or delay reasons.
 */
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const Template = require('../domains/sales/quotations/template.model');
const DelayDecision = require('../domains/notifications/models/delayDecision.model');
const { stageExpr } = require('./lineStage');

const DAY = 86400000;
const OPEN_DAYS_AFTER_FINISH = 90;

// Campaign vans have no marker of their own in the CRM, so they are known by the job's name.
// "Van sticker" or "van branding" is a normal print job and must not match.
const VAN = /\b(mobile|led|display|campaign|promotion(al)?|advertis\w+|road\s?show)\s+(led\s+)?vans?\b|\bvans?\s+(campaign|rental|hire|advertis\w+|promotion)\b/i;
// Only the words right after "van" say it is a print job: "Mobile Van - 1 month, flex" is a campaign.
const VAN_PRINT = /\bvans?\s+(stickers?|wrap\w*|vinyl|branding|flex|print\w*)\b/i;
const VAN_DAYS = /\b(days?|months?|campaign|hire|rental)\b/i;
const NOT_OURS = /\bonly\s+fabrication\b/i; // the client runs their own vehicle
const isVanJob = (name) => {
  const text = String(name || '');
  return VAN.test(text) && !NOT_OURS.test(text) && (!VAN_PRINT.test(text) || VAN_DAYS.test(text));
};

const ORDER_OF = { design: 1, printing: 2, installation: 3, inprogress: 3, completed: 4 };

function stepsFor(stage, { needsDesign, van }) {
  const at = ORDER_OF[stage];
  const last = van ? { key: 'fitting', label: 'Van running' } : { key: 'fitting', label: 'Fitting' };
  return [
    { key: 'confirmed', label: 'Confirmed', n: 0 },
    ...(needsDesign || at === 1 ? [{ key: 'design', label: 'Designing', n: 1 }] : []),
    { key: 'printing', label: 'Printing', n: 2 },
    { ...last, n: 3 },
    { key: 'completed', label: 'Completed', n: 4 },
  ].map(({ n, ...s }) => ({ ...s, state: at === 4 || n < at ? 'done' : n === at ? 'current' : 'todo' }));
}

const dateText = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

function noteFor(stage, visit, van) {
  if (stage === 'design') return 'Our designers are working on it.';
  if (stage === 'printing') return 'Your job is being printed and checked.';
  if (stage === 'installation') {
    if (!visit) return van ? 'Printing is done. We are getting the van ready.' : 'Printing is done. We are booking the visit.';
    return van ? `The van starts on ${dateText(visit)}.` : `Our team is booked for ${dateText(visit)}.`;
  }
  if (stage === 'inprogress') return van ? 'The van is on the road. It runs until your campaign ends.' : 'Our team is working on it.';
  return van ? 'The campaign is finished.' : 'The work is finished.';
}

async function company() {
  const t = (await Template.findOne({ isDefault: true }).select('companyName logoUrl contactPhone').lean()) || {};
  const name = /^your company/i.test(t.companyName || '') ? '' : t.companyName || ''; // not filled in yet
  return { name, logoUrl: t.logoUrl || '', phone: t.contactPhone || '' };
}

/** { gone: true } when there is nothing to show; otherwise the page's data. */
async function getTracking(orderId) {
  const [order] = await Order.aggregate([
    { $match: { _id: new mongoose.Types.ObjectId(String(orderId)), isDeleted: { $ne: true } } },
    {
      $project: {
        orderNumber: 1, status: 1, createdAt: 1, updatedAt: 1, deliveryDate: 1, deliveredAt: 1, designStatus: 1, designRequired: 1,
        name: '$clientSnapshot.name', clientCompany: '$clientSnapshot.company',
        items: {
          $map: {
            input: { $ifNull: ['$lineItems', []] },
            as: 'li',
            in: {
              name: '$$li.description', quantity: '$$li.quantity', unit: '$$li.unit',
              visit: '$$li.serviceWorkflow.scheduleDate', finishedAt: '$$li.serviceWorkflow.completedAt',
              stage: stageExpr('$$li'),
            },
          },
        },
      },
    },
  ]);
  if (!order) return { gone: true };

  const finished = ['Completed', 'Delivered'].includes(order.status);
  if (finished) {
    const ends = [order.deliveredAt, ...order.items.map((i) => i.finishedAt)].filter(Boolean).map((d) => new Date(d).getTime());
    const endedAt = ends.length ? Math.max(...ends) : new Date(order.updatedAt).getTime();
    if (Date.now() - endedAt > OPEN_DAYS_AFTER_FINISH * DAY) return { gone: true };
  }

  const base = { orderNumber: order.orderNumber, placedAt: order.createdAt, client: order.clientCompany || order.name || '', company: await company() };
  if (order.status === 'Cancelled') return { ...base, state: 'cancelled', items: [] };
  if (['Draft', 'Pending_Approval'].includes(order.status)) return { ...base, state: 'waiting', items: [] };

  const moved = finished ? null : await DelayDecision.findOne({ order: order._id, decision: 'Approved' }).sort({ createdAt: -1 }).select('newDate').lean();
  const needsDesign = order.designRequired === true || !['Not_Required', undefined, null].includes(order.designStatus);
  // A date that has passed tells the client nothing, and only a manager may announce a new one.
  const date = [moved?.newDate, order.deliveryDate].filter(Boolean).map((d) => new Date(d)).sort((a, b) => b - a)[0];
  const passed = date && date.getTime() + DAY < Date.now();
  return {
    ...base,
    state: finished ? 'completed' : 'active',
    expected: finished || passed ? null : date || null,
    dateMoved: Boolean(moved) && !passed,
    items: order.items.map((i) => {
      const van = isVanJob(i.name);
      return { name: i.name, quantity: i.quantity, unit: i.unit || '', steps: stepsFor(i.stage, { needsDesign, van }), note: noteFor(i.stage, i.visit, van) };
    }),
  };
}

module.exports = { getTracking, isVanJob, company };
