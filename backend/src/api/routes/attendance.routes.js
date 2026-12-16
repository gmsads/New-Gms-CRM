const express = require('express');
const router = express.Router();
const c = require('../controllers/attendance.controller');
const { protect, hrOnly } = require('../../guards/auth.guard');

router.use(protect);
// Everyone: their own day, check in (login) and check out (logout).
router.get('/me/today', c.myToday);
router.post('/me/check-in', c.checkIn);
router.post('/me/check-out', c.checkOut);
// HR, management and managers (scope checked inside).
router.get('/board', c.board);

router.post('/', hrOnly, c.markAttendance);
router.get('/', hrOnly, c.getAttendance);
router.get('/report', hrOnly, c.getReport);
router.put('/:id', hrOnly, c.editAttendance);

module.exports = router;
