const express = require('express');
const router = express.Router();
const c = require('../controllers/clientUpdates.controller');
const { protect } = require('../../guards/auth.guard');

// Who may do what is checked in the controller, together with whose order it is.
router.use(protect);
router.get('/orders/:id', c.getOrder);
router.patch('/orders/:id', c.setPermission);
router.get('/delays', c.listDelays);
router.post('/delays/:id', c.decideDelay);

module.exports = router;
