const express = require('express');
const router = express.Router();
const { protect, hrOnly } = require('../../guards/auth.guard');
const send = require('../../utils/sendResult')('Letters');
const letters = require('../../services/hrLetters.service');

router.use(protect, hrOnly);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/', send(() => letters.list()));
router.get('/draft', send((r) => letters.draft(r.query, r.user)));
router.post('/', send((r) => letters.make(r.body, r.user), 'LETTER_MADE'));
router.post('/:id/cancel', send((r) => letters.cancel(r.params.id, r.body, r.user), 'LETTER_CANCELLED'));

module.exports = router;
