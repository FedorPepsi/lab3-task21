const { ApiError } = require('../errors');

// Использование: router.post('/', authenticate, requireRole('ADMIN'), handler)
module.exports = function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, 'FORBIDDEN',
        'Роль текущей учётной записи не позволяет выполнить данное действие'));
    }
    next();
  };
};