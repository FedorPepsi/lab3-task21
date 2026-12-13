const router = require('express').Router();
const { authenticate } = require('../middleware/auth');

// 5. Информация о своей учётной записи
router.get('/', authenticate, (req, res) => {
  const u = req.user;
  res.json({ data: { accountId: u.id, email: u.email, fullName: u.full_name, companyName: u.company_name, role: u.role } });
});

module.exports = router;