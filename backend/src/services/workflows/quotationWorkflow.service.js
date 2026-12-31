const Quotation = require('../../domains/sales/quotations/quotation.model');
const Template = require('../../domains/sales/quotations/template.model');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const auditWorkflow = require('./auditWorkflow.service');
const documentNumberingService = require('../documentNumbering.service');

// GST only when "Add GST" was ticked. It used to be forced to 0 here, so saving such a quotation was refused.
const taxFor = (tax, taxable) => {
  if (!tax || tax.enabled !== true) return { enabled: false, rate: 0, cgst: 0, sgst: 0, amount: 0 };
  const amount = Number((taxable * 0.18).toFixed(2));
  return { enabled: true, rate: 18, cgst: amount / 2, sgst: amount / 2, amount };
};

class QuotationWorkflowService {
  async createQuotation(data, creatorId, reqContext = {}) {
    const quoteData = { ...data, executive: creatorId };
    
    // Auto-generate ID using central document numbering engine
    quoteData.quotationId = await documentNumberingService.generateNextNumber('quotation');
    
    // Recompute values for security
    let computedSubtotal = 0;
    if (quoteData.items && Array.isArray(quoteData.items)) {
      quoteData.items.forEach(item => {
        item.totalCost = item.quantity * item.unitCost;
        computedSubtotal += item.totalCost;
      });
    }
    
    const computedAdditionalCharges = quoteData.additionalCharges?.reduce((sum, c) => sum + c.amount, 0) || 0;
    const totalBeforeDiscount = computedSubtotal + computedAdditionalCharges;

    let computedDiscountAmount = 0;
    if (quoteData.discount) {
      if (quoteData.discount.type === 'PERCENT') {
        computedDiscountAmount = (totalBeforeDiscount * (quoteData.discount.value || 0)) / 100;
      } else {
        computedDiscountAmount = Number(quoteData.discount.value || 0);
      }
      quoteData.discount.amount = computedDiscountAmount;
    }

    const computedTaxableAmount = totalBeforeDiscount - computedDiscountAmount;
    const tax = taxFor(quoteData.tax, computedTaxableAmount);
    const computedGstAmount = tax.amount;
    const computedFinalTotal = computedTaxableAmount + computedGstAmount;

    // Validate payload against server calculation
    if (quoteData.totalAmount !== undefined && Math.abs(quoteData.totalAmount - computedFinalTotal) > 5.0) {
      throw new Error('Quotation calculations mismatch. Payload verification failed.');
    }

    quoteData.subtotal = computedSubtotal;
    quoteData.totalAmount = computedFinalTotal;
    quoteData.tax = tax;

    // Check if approval is required
    const hasCustomPrice = quoteData.items?.some(i => i.isCustomPrice);
    const hasDiscount = quoteData.discount && quoteData.discount.amount > 0;
    if (hasCustomPrice || hasDiscount) {
      quoteData.requiresApproval = true;
      if (quoteData.status !== 'Draft') {
        quoteData.status = 'Draft'; // Force draft if requires approval
      }
    }
    
    // Attach current template
    const template = await Template.findOne({ isDefault: true });
    if (template) {
      quoteData.templateSnapshot = template.toObject();
      for (const k of Template.PICTURE_FIELDS) delete quoteData.templateSnapshot[k];
    }
    // Bank and QR choices made on this quotation (shown or hidden, UPI ID, QR picture).
    const pay = data.paymentDetails;
    delete quoteData.paymentDetails;
    if (pay && typeof pay === 'object') {
      const snap = quoteData.templateSnapshot || {};
      const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
      if (pay.showBank === false) {
        snap.bankAccounts = [];
        snap.bankDetails = {};
      } else if (pay.bank && typeof pay.bank === 'object' && str(pay.bank.accountNumber, 30)) {
        snap.bankAccounts = [];
        snap.bankDetails = {
          accountName: str(pay.bank.accountName), accountNumber: str(pay.bank.accountNumber, 30),
          ifscCode: str(pay.bank.ifsc, 20).toUpperCase(), bankName: str(pay.bank.bankName), branch: str(pay.bank.branch),
        };
      }
      const img = str(pay.qrImageUrl, 400000);
      snap.qrCode = {
        enabled: pay.showQR !== false && !!(str(pay.upiId, 80) || img),
        upiId: str(pay.upiId, 80),
        imageUrl: /^(data:image\/(png|jpe?g|webp);base64,|https?:\/\/|\/uploads\/)/.test(img) ? img : '',
      };
      quoteData.templateSnapshot = snap;
    }

    // Set audit fields
    quoteData.createdBy = creatorId;
    quoteData.lastModifiedAt = new Date();
    quoteData.activityLogs = [{
      action: 'Created',
      performedBy: creatorId,
      timestamp: new Date(),
      notes: `Quotation created with status: ${quoteData.status || 'Draft'}`
    }];
    
    const quotation = new Quotation(quoteData);
    await quotation.save();

    // Side Effect: Update Prospect indicator
    if (quotation.prospect) {
      await Prospect.findByIdAndUpdate(quotation.prospect, {
        quotationSent: true,
        lastInteraction: new Date(),
        $push: { 
          interactions: { 
            type: 'Quotation', 
            date: new Date(), 
            notes: `Generated Quotation: ${quoteData.quotationId}` 
          } 
        }
      });
    }

    await auditWorkflow.log({
      action: 'QUOTATION_CREATED',
      performedBy: creatorId,
      targetModel: 'Quotation',
      targetId: quotation._id,
      newValue: quotation,
      ipAddress: reqContext.ipAddress,
      userAgent: reqContext.userAgent,
      device: reqContext.device
    });

    return quotation;
  }

  async updateQuotation(id, data, actorId, reqContext = {}) {
    const oldQuotation = await Quotation.findById(id).lean();
    if (!oldQuotation) throw new Error('Quotation not found');

    // Recompute subtotal
    let computedSubtotal = 0;
    if (data.items && Array.isArray(data.items)) {
      data.items.forEach(item => {
        item.totalCost = item.quantity * item.unitCost;
        computedSubtotal += item.totalCost;
      });
      data.subtotal = computedSubtotal;
    } else {
      data.subtotal = oldQuotation.subtotal;
    }

    const computedAdditionalCharges = data.additionalCharges?.reduce((sum, c) => sum + c.amount, 0) || oldQuotation.additionalCharges?.reduce((sum, c) => sum + c.amount, 0) || 0;
    const totalBeforeDiscount = data.subtotal + computedAdditionalCharges;

    let computedDiscountAmount = 0;
    if (data.discount) {
      if (data.discount.type === 'PERCENT') {
        computedDiscountAmount = (totalBeforeDiscount * (data.discount.value || 0)) / 100;
      } else {
        computedDiscountAmount = Number(data.discount.value || 0);
      }
      data.discount.amount = computedDiscountAmount;
    } else if (oldQuotation.discount) {
      if (oldQuotation.discount.type === 'PERCENT') {
        computedDiscountAmount = (totalBeforeDiscount * (oldQuotation.discount.value || 0)) / 100;
      } else {
        computedDiscountAmount = Number(oldQuotation.discount.value || 0);
      }
    }

    const computedTaxableAmount = totalBeforeDiscount - computedDiscountAmount;
    const tax = taxFor(data.tax || oldQuotation.tax, computedTaxableAmount);
    const computedFinalTotal = computedTaxableAmount + tax.amount;

    data.totalAmount = computedFinalTotal;
    data.tax = tax;
    data.updatedBy = actorId;
    data.lastModifiedAt = new Date();

    const quotation = await Quotation.findByIdAndUpdate(
      id,
      {
        ...data,
        $push: {
          activityLogs: {
            action: 'Updated',
            performedBy: actorId,
            timestamp: new Date(),
            notes: `Quotation details modified`
          }
        }
      },
      { new: true }
    ).lean();

    await auditWorkflow.trackUpdate('Quotation', id, actorId, oldQuotation, quotation, reqContext);
    return quotation;
  }

  async updateStatus(id, updateData, actorId, reqContext = {}) {
    const { status, sentVia } = updateData;
    const oldQuotation = await Quotation.findById(id).lean();
    if (!oldQuotation) throw new Error('Quotation not found');

    const update = { 
      status, 
      updatedBy: actorId,
      lastModifiedAt: new Date()
    };
    
    let logNotes = `Status updated to ${status}`;
    if (status === 'Sent') { 
      update.sentAt = new Date(); 
      update.sentBy = actorId;
      if (sentVia) update.sentVia = sentVia; 
      logNotes = `Quotation dispatched via ${sentVia || 'WhatsApp'}`;
    } else if (status === 'Converted to Order') {
      update.convertedToOrder = true;
      update.convertedAt = new Date();
      if (updateData.orderId) update.convertedOrderId = updateData.orderId;
      logNotes = `Quotation successfully converted to Order`;
    }

    const quotation = await Quotation.findByIdAndUpdate(
      id, 
      { 
        $set: update,
        $push: {
          activityLogs: {
            action: status,
            performedBy: actorId,
            timestamp: new Date(),
            notes: logNotes
          }
        }
      }, 
      { new: true }
    ).lean();

    await auditWorkflow.trackUpdate('Quotation', id, actorId, oldQuotation, quotation, reqContext);
    return quotation;
  }
}

module.exports = new QuotationWorkflowService();
