const express = require('express');
const { protect } = require('../../guards/auth.guard');
const c = require('../controllers/issue.controller');

const router = express.Router();
router.use(protect);

router.get('/options', c.options);
router.get('/mine', c.mine);
router.get('/inbox', c.inbox);
router.get('/inbox/count', c.inboxCount);
router.post('/', c.create);
router.post('/:id/reply', c.reply);

module.exports = router;
