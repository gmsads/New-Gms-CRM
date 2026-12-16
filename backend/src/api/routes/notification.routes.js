const express = require('express');
const { protect } = require('../../guards/auth.guard');
const c = require('../controllers/notification.controller');

const router = express.Router();
router.use(protect);

router.get('/', c.list);
router.patch('/read-all', c.markAllRead);
router.get('/audience', c.audience);
router.get('/sent', c.sent);
router.post('/send', c.send);
router.patch('/:id/read', c.markRead);

module.exports = router;
