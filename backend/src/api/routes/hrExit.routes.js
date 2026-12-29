const express = require('express');
const router = express.Router();
const { protect, hrOnly } = require('../../guards/auth.guard');
const send = require('../../utils/sendResult')('Exit');
const exit = require('../../services/staffExit.service');

router.use(protect, hrOnly);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// :id is the employee.
router.get('/', send(() => exit.list()));
router.post('/', send((r) => exit.begin(r.body, r.user), 'EXIT_STARTED'));
router.get('/:id', send((r) => exit.one(r.params.id)));
router.put('/:id', send((r) => exit.update(r.params.id, r.body, r.user), 'EXIT_UPDATED'));
router.post('/:id/finish', send((r) => exit.finish(r.params.id, r.body, r.user), 'EMPLOYEE_DEACTIVATED'));
router.post('/:id/withdraw', send((r) => exit.withdraw(r.params.id, r.body, r.user), 'EXIT_WITHDRAWN'));
router.post('/:id/close', send((r) => exit.close(r.params.id, r.body, r.user), 'EXIT_CLOSED'));

module.exports = router;
