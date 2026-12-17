const express = require('express');
const { protect } = require('../../guards/auth.guard');
const pincode = require('../../services/pincode.service');

const router = express.Router();
router.use(protect);

// GET /api/pincode/500079 → the areas / villages under that PIN code.
router.get('/:pin', (req, res) => {
  const data = pincode.lookup(req.params.pin);
  if (!data) return res.status(404).json({ success: false, message: 'No places found for this PIN code.' });
  res.set('Cache-Control', 'private, max-age=86400');
  return res.json({ success: true, data });
});

module.exports = router;
