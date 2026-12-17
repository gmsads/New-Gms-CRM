const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../guards/auth.guard');
const catchAsync = require('../../utils/catchAsync');
const cashBook = require('../../services/cashBook.service');

// Same people as bank accounts: those who handle the money.
const READ = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'COO'];
const WRITE = ['ACCOUNTS', 'ADMIN', 'MD_CEO'];

router.use(protect);

// GET /api/cash-book?date=YYYY-MM-DD : balances, expenses and entries for one day
router.get('/', authorize(...READ), catchAsync(async (req, res) => {
  res.json({ success: true, data: await cashBook.getDay(req.query.date) });
}));

// POST /api/cash-book : add an expense, credit, other income or transfer
router.post('/', authorize(...WRITE), async (req, res) => {
  try {
    const entry = await cashBook.addEntry(req.body || {}, req.user);
    res.status(201).json({ success: true, data: entry });
  } catch (e) {
    res.status(e.statusCode || 500).json({ success: false, message: e.message });
  }
});

// DELETE /api/cash-book/:id : remove a wrong entry (kept in the database, hidden)
router.delete('/:id', authorize(...WRITE), async (req, res) => {
  try {
    await cashBook.removeEntry(req.params.id, req.user);
    res.json({ success: true });
  } catch (e) {
    res.status(e.statusCode || (e.name === 'CastError' ? 404 : 500)).json({ success: false, message: e.name === 'CastError' ? 'Entry not found.' : e.message });
  }
});

module.exports = router;
