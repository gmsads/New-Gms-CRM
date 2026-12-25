const express = require('express');
const c = require('../controllers/leadWebhook.controller');

const router = express.Router();
// JSON and forms are already read by app.js; anything else is kept as text so no enquiry is lost.
const anyText = express.text({ type: (req) => !/json|x-www-form-urlencoded/i.test(req.headers['content-type'] || ''), limit: '200kb' });

router.post('/google', c.google);
router.get('/meta', c.metaVerify);
router.post('/meta', c.meta);
router.get('/custom/:id/:secret', c.custom);
router.post('/custom/:id/:secret', anyText, c.custom);
router.get('/:source/:secret', c.link);
router.post('/:source/:secret', anyText, c.link);

module.exports = router;
