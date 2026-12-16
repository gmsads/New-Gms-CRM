const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/prospect.controller');
const { protect } = require('../../guards/auth.guard');
const { ownProspect } = require('../../guards/ownRecord.guard');

router.use(protect);

router.get('/', ctrl.list);
router.get('/stats', ctrl.stats);
router.get('/search', ctrl.searchByPhone);
router.post('/bulk', ctrl.bulkImport);
router.post('/', ctrl.create);
router.patch('/:id', ownProspect, ctrl.update);
router.patch('/:id/stage', ownProspect, ctrl.updateStage);
router.post('/:id/interactions', ownProspect, ctrl.addInteraction);
router.delete('/:id', ownProspect, ctrl.remove);

module.exports = router;
