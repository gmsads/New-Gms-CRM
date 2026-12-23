const express = require('express');
const router = express.Router();
const c = require('../controllers/inbox.controller');
const { protect } = require('../../guards/auth.guard');
const { can } = require('../../guards/role.guard');

// Which chats a person may open is checked in the controller for every request.
router.use(protect);
const adminOnly = can('admin:full');

router.get('/settings', adminOnly, c.getSettings);
router.put('/settings', adminOnly, c.saveSettings);
router.post('/settings/try', adminOnly, c.tryQuestion);

router.get('/', c.list);
router.get('/count', c.count);
router.get('/people', c.people);
router.get('/files/:id', c.media);
router.get('/:id', c.thread);
router.post('/:id/messages', c.reply);
router.post('/:id/take', c.take);
router.post('/:id/done', c.done);
router.patch('/:id/assign', c.assign);

module.exports = router;
