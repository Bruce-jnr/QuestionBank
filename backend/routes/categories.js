const {
  getAllCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory
} = require('../controllers/categoryController');
const { authenticateToken } = require('../middleware/auth');

const collectionHandlers = { GET: getAllCategories, POST: createCategory };
const itemHandlers = { GET: getCategory, PUT: updateCategory, PATCH: updateCategory, DELETE: deleteCategory };

function handleCategoryRoutes(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;
  const handlers = pathname === '/api/categories'
    ? collectionHandlers
    : /^\/api\/categories\/\d+$/.test(pathname) ? itemHandlers : {};
  if (!Object.hasOwn(handlers, req.method)) return false;
  authenticateToken(req, res, () => handlers[req.method](req, res));
  return true;
}

module.exports = {
  handleCategoryRoutes
};

