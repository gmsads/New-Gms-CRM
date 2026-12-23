// Where one order line (a job) stands in the agency workflow, as a Mongo expression.
// Used by the dashboard's service chart and by the orders list's `stage` filter, so a
// click on a slice opens exactly the orders that were counted in it.
//
//   design        design not finished yet
//   printing      design done (or not needed), not yet handed to service
//   installation  handed to service, waiting or booked for a visit
//   inprogress    crew on the way, installing, or waiting for client sign-off
//   completed     service closed, or the whole order is delivered/completed
const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const RUNNING = ['In Transit', 'Installation Started', 'Installation In Progress', 'Installation Completed', 'Client Confirmation Pending'];
const BOOKED = ['Scheduled', 'Labour Assigned', 'Vendor Assigned'];
const STAGES = ['design', 'printing', 'installation', 'inprogress', 'completed'];

// Orders whose lines are real work (not drafts, waiting for approval, or cancelled).
const LIVE_ORDER = { status: { $nin: ['Cancelled', 'Canceled', 'Draft', 'Pending_Approval'] } };

/** li: path to the line, e.g. '$lineItems' after $unwind or '$$li' inside $map. */
const stageExpr = (li) => {
  const f = (p) => `${li}.${p}`;
  const has = (p) => ({ $ne: [{ $ifNull: [f(p), null] }, null] });
  return {
    $switch: {
      branches: [
        { case: { $or: [{ $in: ['$status', ['Completed', 'Delivered']] }, { $eq: [f('serviceWorkflow.status'), 'Service Completed'] }] }, then: 'completed' },
        { case: { $in: [{ $ifNull: [f('serviceWorkflow.status'), ''] }, RUNNING] }, then: 'inprogress' },
        {
          case: {
            $or: [
              { $in: [{ $ifNull: [f('serviceWorkflow.status'), ''] }, BOOKED] },
              { $eq: [f('productionWorkflow.status'), 'Ready For Service'] },
              { $in: [{ $ifNull: [f('productionWorkflow.handoverStatus'), ''] }, ['Ready For Service', 'Handed Over']] },
              { $eq: ['$status', 'Ready_To_Deliver'] },
            ],
          },
          then: 'installation',
        },
        // Same test the production board uses: the design is finished, or the order needs no
        // design and the line has none, or printing has already started.
        {
          case: {
            $or: [
              { $in: [{ $ifNull: [f('designerWorkflow.currentStatus'), ''] }, DESIGN_DONE] },
              {
                $and: [
                  { $not: [has('designerWorkflow.currentStatus')] },
                  { $in: [{ $ifNull: ['$designStatus', 'Not_Required'] }, ['Completed', 'Not_Required']] },
                ],
              },
              // Orders that need no design go straight to production once verified.
              { $and: [{ $eq: ['$designStatus', 'Not_Required'] }, { $ne: ['$designRequired', true] }, { $in: ['$status', ['In_Production', 'Ready_To_Deliver']] }] },
              { $not: [{ $in: [{ $ifNull: [f('productionWorkflow.status'), 'Pending Production'] }, ['Pending Production', 'Scheduled', '']] }] },
            ],
          },
          then: 'printing',
        },
      ],
      default: 'design',
    },
  };
};

/** $expr for Order.find: the order has at least one line in this stage. */
const orderHasStage = (stage) => ({
  $in: [stage, { $map: { input: { $ifNull: ['$lineItems', []] }, as: 'li', in: stageExpr('$$li') } }],
});

module.exports = { STAGES, LIVE_ORDER, stageExpr, orderHasStage };
