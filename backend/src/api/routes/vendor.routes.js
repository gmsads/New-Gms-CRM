const express = require('express');
const router = express.Router();

const { protect, authorize } = require('../../guards/auth.guard');

const vendorController = require('../controllers/vendor.controller');
const vendorCategoryController = require('../controllers/vendorCategory.controller');
const vendorAssignmentController = require('../controllers/vendorAssignment.controller');
const vendorPaymentController = require('../controllers/vendorPayment.controller');

// Secure all routes
router.use(protect);

// ---- VENDOR CATEGORIES ----
router
  .route('/categories')
  .get(vendorCategoryController.getAllCategories)
  .post(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorCategoryController.createCategory);

router
  .route('/categories/:id')
  .patch(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorCategoryController.updateCategory)
  .delete(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorCategoryController.deleteCategory);

// ---- VENDORS ----
router.get('/summary', vendorController.getSummary);
router
  .route('/')
  .get(vendorController.getAllVendors)
  .post(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorController.createVendor);


// ---- VENDOR ASSIGNMENTS ----
router
  .route('/assignments')
  .get(vendorAssignmentController.getAllAssignments)
  .post(authorize('OPERATION_MANAGER', 'OPERATION_EXEC', 'ADMIN', 'MD_CEO'), vendorAssignmentController.createAssignment);

router
  .route('/assignments/:id')
  .patch(authorize('OPERATION_MANAGER', 'OPERATION_EXEC', 'ADMIN', 'MD_CEO'), vendorAssignmentController.updateAssignment)
  .delete(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorAssignmentController.deleteAssignment);

// ---- VENDOR PAYMENTS & LEDGER ----
// Who can see what the company owes vendors, and who can pay them
const MONEY_READ = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'COO', 'OPERATION_MANAGER'];
const MONEY_WRITE = ['ACCOUNTS', 'ADMIN', 'MD_CEO'];
const JOB_WRITE = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'OPERATION_MANAGER'];

router.get('/balances', authorize(...MONEY_READ), vendorPaymentController.getBalances);
router.patch('/jobs/:jobId', authorize(...JOB_WRITE), vendorPaymentController.updateJob);

router
  .route('/payments')
  .get(authorize(...MONEY_READ), vendorPaymentController.getAllPayments)
  .post(authorize(...MONEY_WRITE), vendorPaymentController.createPayment);

router
  .route('/payments/:id')
  .patch(authorize('ACCOUNTS', 'ADMIN', 'MD_CEO'), vendorPaymentController.updatePayment)
  .delete(authorize('ADMIN', 'MD_CEO'), vendorPaymentController.deletePayment);

router.get('/:id/ledger', authorize(...MONEY_READ), vendorPaymentController.getLedger);
router.post('/:id/jobs', authorize(...JOB_WRITE), vendorPaymentController.addJob);

// ---- SINGLE VENDOR ----
// Must come after /assignments and /payments, otherwise '/:id' captures them
// (GET /vendors/assignments failed with 'Invalid _id: assignments').
router
  .route('/:id')
  .get(vendorController.getVendor)
  .patch(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorController.updateVendor)
  .delete(authorize('OPERATION_MANAGER', 'ADMIN', 'MD_CEO'), vendorController.deleteVendor);

module.exports = router;
