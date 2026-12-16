const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../guards/auth.guard');
const ctrl = require('../controllers/bankAccount.controller');

// Bank details are for the people who handle money
const READ = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'COO'];
const WRITE = ['ACCOUNTS', 'ADMIN', 'MD_CEO'];

router.use(protect);

router.route('/')
  .get(authorize(...READ), ctrl.list)
  .post(authorize(...WRITE), ctrl.create);

router.route('/:id')
  .patch(authorize(...WRITE), ctrl.update)
  .delete(authorize(...WRITE), ctrl.remove);

module.exports = router;
