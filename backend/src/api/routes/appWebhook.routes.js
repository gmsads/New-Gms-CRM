const express = require('express');
const c = require('../controllers/appWebhook.controller');

const router = express.Router();
router.post('/razorpay', c.razorpay);
router.post('/outpero/:secret', c.outpero);
// Exotel sends a call's end as JSON, but its older setting is a form, so both are read.
router.post('/exotel/:secret/status', require('multer')({ limits: { fields: 60, fieldSize: 5000, files: 0 } }).none(), c.exotelStatus);
router.get('/exotel/:secret/incoming', c.exotelIncoming);
router.get('/exotel/:secret/ended', c.exotelEnded);

module.exports = router;
