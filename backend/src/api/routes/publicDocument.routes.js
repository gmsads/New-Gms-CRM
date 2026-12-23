const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/documentSend.controller');

// No login: the signed token in the link is the permission to see one document.
router.get('/documents/:token', ctrl.publicDocument);
router.get('/track/:token', require('../controllers/clientUpdates.controller').publicTracking);

module.exports = router;
