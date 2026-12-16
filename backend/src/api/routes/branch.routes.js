const express = require('express');
const router = express.Router();
const c = require('../controllers/branch.controller');
const { protect, authorize } = require('../../guards/auth.guard');

// HR and management set up branches and who belongs to them.
const manage = authorize('ADMIN', 'HR', 'MD_CEO', 'CEO', 'COO');

router.use(protect);
router.get('/', c.list);
router.get('/people', manage, c.people);
router.post('/', manage, c.create);
router.patch('/assign', manage, c.assign);
router.patch('/:id', manage, c.update);

module.exports = router;
