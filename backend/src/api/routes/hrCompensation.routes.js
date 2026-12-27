const express = require('express');
const router = express.Router();
const c = require('../controllers/hrCompensation.controller');
const { protect, hrOnly } = require('../../guards/auth.guard');

router.use(protect);
router.use(hrOnly);

// Compensation
router.get('/compensations', c.getCompensations);
router.post('/compensations', c.createCompensation);
router.put('/compensations/:id', c.updateCompensation);
router.patch('/compensations/:id/review', c.reviewCompensation);
router.delete('/compensations/:id', c.deleteCompensation);

// Payslips are made by payroll (/api/payroll) when a month is approved; they are never typed by hand.

module.exports = router;
