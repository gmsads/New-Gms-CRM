const express = require('express');
const router = express.Router();
const { protect, hrOnly } = require('../../guards/auth.guard');
const send = require('../../utils/sendResult')('Assets');
const assets = require('../../services/companyAssets.service');

router.use(protect, hrOnly);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/', send(() => assets.list()));
router.post('/', send((r) => assets.add(r.body, r.user), 'ASSET_ADDED'));
router.get('/:id', send((r) => assets.one(r.params.id)));
router.put('/:id', send((r) => assets.edit(r.params.id, r.body), 'ASSET_CHANGED'));
router.post('/:id/give', send((r) => assets.give(r.params.id, r.body, r.user), 'ASSET_GIVEN'));
router.post('/:id/take-back', send((r) => assets.takeBack(r.params.id, r.body, r.user), 'ASSET_TAKEN_BACK'));
router.post('/:id/mark', send((r) => assets.mark(r.params.id, r.body, r.user), 'ASSET_CHANGED'));

module.exports = router;
