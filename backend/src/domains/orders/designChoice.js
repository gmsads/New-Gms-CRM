// The order form offers "Need Design" or "Design Provided". Those are choices, not stored statuses:
// this turns the choice into the design workflow, for a new order and for an edited one.
const TYPE = { 'Need Design': 'DESIGN_CREATED', 'Design Provided': 'CLIENT_UPLOADED' };

const isDesignChoice = (v) => Object.prototype.hasOwnProperty.call(TYPE, v);

/** keepIds: lines that were already on the order; their design progress is left alone unless the choice changed. */
const applyDesignChoice = (order, choice, { userId, rootFile, keepIds = new Set() } = {}) => {
  const type = TYPE[choice];
  if (!type) return;
  order.designRequired = true; // a file from the client still goes to the designer for a check
  if (!order.designStatus || order.designStatus === 'Not_Required') order.designStatus = 'Pending';
  order.lineItems.forEach((item, idx) => {
    if (!item.designerWorkflow) item.designerWorkflow = {};
    const wf = item.designerWorkflow;
    if (!keepIds.has(String(item._id)) || wf.workflowType !== type) {
      wf.workflowType = type;
      wf.currentStatus = 'Assigned';
    }
    if (type !== 'CLIENT_UPLOADED') return;
    const file = item.designFileUrl || (idx === 0 ? rootFile : null);
    if (!file) return;
    item.designFileUrl = file;
    if (!item.serviceFiles) item.serviceFiles = [];
    if (!item.serviceFiles.some((f) => f.fileUrl === file)) {
      item.serviceFiles.push({ type: 'CLIENT_UPLOAD', fileUrl: file, uploadedBy: userId, uploadedAt: new Date() });
    }
  });
};

// Work done by other departments on a line; the order form never changes it.
const LINE_WORK = ['designerWorkflow', 'productionWorkflow', 'serviceWorkflow', 'serviceFiles', 'amount', 'designerStatus', 'operationStatus', 'operationFileUrl', 'serviceStatus', 'serviceFileUrl', 'installedQuantity', 'remainingQuantity'];

/** Edited lines laid over the saved ones, so nothing another department did is lost. */
const mergeLineItems = (saved = [], edited = []) => {
  const byId = new Map(saved.map((l) => [String(l._id), l]));
  return edited.map((line) => {
    const next = { ...line };
    for (const k of LINE_WORK) delete next[k];
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    const old = line._id && byId.get(String(line._id));
    if (!old) { delete next._id; return next; }
    const merged = { ...old, ...next, _id: old._id };
    if (Number(next.quantity) !== Number(old.quantity) && !old.installedQuantity) delete merged.remainingQuantity;
    return merged;
  });
};

module.exports = { isDesignChoice, applyDesignChoice, mergeLineItems };
