const express = require('express');
const router  = express.Router();
const {
  registerUser, loginUser, getUserProfile,
  changePassword, resetPassword, setup, debugMe,
  updateProfilePhoto, removeProfilePhoto,
} = require('../controllers/auth.controller');
const { protect, authorize } = require('../../guards/auth.guard');
const { authLimiter } = require('../middlewares/rateLimiter');

// ── Public routes ─────────────────────────────────────────────
router.get('/setup',    setup);          // GET /api/auth/setup  → creates first admin
router.post('/login',   authLimiter, loginUser);      // POST /api/auth/login
router.post('/register', registerUser);  // disabled — returns 410

// ── Protected routes ──────────────────────────────────────────
router.get('/me',                   protect, getUserProfile);
router.post('/change-password',     protect, changePassword);
router.put('/profile-photo',        protect, updateProfilePhoto);   // own photo
router.delete('/profile-photo',     protect, removeProfilePhoto);
router.post('/reset-password/:id',  protect, authorize('ADMIN', 'MD_CEO', 'HR'), resetPassword);

module.exports = router;
