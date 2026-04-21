// Tổ chức lại cấu trúc middlewares: index file cho middlewares
const errorHandler = require('./errorHandler');
// ...import các middleware khác nếu có

module.exports = {
  errorHandler,
  // ...
};
