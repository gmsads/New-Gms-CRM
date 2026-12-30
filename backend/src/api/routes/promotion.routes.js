const express = require('express');
const router = express.Router();
const promotions = require('../../services/promotion.service');
const { send } = require('../../domains/hr/promotion.controller');
const { protect, authorize, hrOnly } = require('../../guards/auth.guard');

const deciders = authorize('ADMIN', 'MD_CEO', 'BRANCH_HEAD');

router.use(protect);
router.get('/', authorize('ADMIN', 'MD_CEO', 'BRANCH_HEAD', 'HR'), send(200, (q) => promotions.list(q.user)));
router.get('/count', deciders, send(200, (q) => promotions.count(q.user)));
router.get('/options/:employee', hrOnly, send(200, (q) => promotions.options(q.params.employee, q.user)));
router.post('/', hrOnly, send(200, (q) => promotions.ask(q.body, q.user, q)));
router.post('/:id/cancel', authorize('HR'), send(200, (q) => promotions.cancel(q.params.id, q.user, q)));
router.post('/:id/approve', deciders, send(200, (q) => promotions.decide(q.params.id, 'approve', q.body, q.user, q)));
router.post('/:id/reject', deciders, send(200, (q) => promotions.decide(q.params.id, 'reject', q.body, q.user, q)));

module.exports = router;
