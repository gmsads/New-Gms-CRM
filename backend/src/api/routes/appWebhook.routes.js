const express = require('express');
const c = require('../controllers/appWebhook.controller');

const router = express.Router();
router.post('/razorpay', c.razorpay);
router.post('/outpero/:secret', c.outpero);

module.exports = router;
