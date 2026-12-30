const express = require('express');
const router = express.Router();
const work = require('../../services/teamWork.service');
const { send } = require('../../domains/hr/promotion.controller');
const { protect, authorize } = require('../../guards/auth.guard');
const { POSITION_ROLES } = require('../../domains/hr/positions');

router.use(protect, authorize(...POSITION_ROLES));
router.get('/', send(200, (q) => work.board(q.user)));
router.post('/', send(201, (q) => work.add(q.body, q.user)));

module.exports = router;
