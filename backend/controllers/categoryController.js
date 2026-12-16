const prisma = require('../src/config/database');
const Category = require('../models/Category');
const { auditChange } = require('../services/adminAuditService');
async function getCategories(req, res) {
  try {
    const type = req.query.type === 'STUDY' ? 'STUDY' : 'BLOG';
    if (type === 'STUDY') {
      const categories = await prisma.category.findMany({
        where: {
          type,
          is_published: true,
          OR: [{ domain_id: null }, { domain: { is_published: true } }],
        },
        select: { id: true, name: true, slug: true, distribution: true, client_need: true },
        orderBy: [{ display_order: 'asc' }, { name: 'asc' }],
      });
      return res.json({ categories });
    }

    const [categories, groups] = await Promise.all([prisma.category.findMany({
      where: { type, is_published: true },
      select: { id: true, name: true, slug: true, description: true },
      orderBy: { name: 'asc' },
    }), prisma.post.groupBy({
      by: ['category'],
      where: {
        status: 'published',
        AND: [
          { category: { not: null } },
          { category: { not: '' } }
        ]
      },
      _count: { id: true },
      orderBy: { category: 'asc' }
    })]);
    const counts = new Map(groups.map((group) => [group.category, group._count.id]));

    return res.json({
      categories: categories.map((category) => ({
        ...category,
        post_count: counts.get(category.name) || 0
      }))
    });
  } catch (error) {
    console.error('Error fetching categories:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getAllCategories(req, res) {
  try {
    const requestedType = req.query.type;
    const categories = await Category.findAll(['BLOG', 'STUDY'].includes(requestedType) ? requestedType : null);
    return res.json({ categories });
  } catch (error) {
    console.error('Error fetching categories:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getCategory(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid category ID' });
    }

    const category = await Category.findById(id);
    if (!category) {
      return res.status(404).json({ error: 'Category not found' });
    }

    return res.json({ category });
  } catch (error) {
    console.error('Error fetching category:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function createCategory(req, res) {
  try {
    const body = req.body ?? {};
    const { name, slug, description, distribution, clientNeed, type, domainId, displayOrder, isPublished } = body;

    if (!name) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const existing = await Category.findByName(name);
    if (existing) {
      return res.status(400).json({ error: 'Category with this name already exists' });
    }

    if (distribution != null && (!Number.isInteger(Number(distribution)) || Number(distribution) < 0 || Number(distribution) > 100)) {
      return res.status(400).json({ error: 'Distribution must be a whole number from 0 to 100' });
    }
    const category = await auditChange(req.user, { action: 'created', resource: 'category' }, async (tx) => {
      const categoryId = await Category.create({
        name, slug, description,
        distribution: distribution === '' || distribution == null ? null : Number(distribution),
        clientNeed,
        type: type === 'STUDY' ? 'STUDY' : 'BLOG', domainId, displayOrder, isPublished
      }, tx);
      return Category.findById(categoryId, tx);
    });

    return res.status(201).json({ category, message: 'Category created successfully' });
  } catch (error) {
    console.error('Error creating category:', error);
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Category with this name or slug already exists' });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function updateCategory(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid category ID' });
    }

    const body = req.body ?? {};
    if (body.distribution !== undefined) {
      if (body.distribution !== null && body.distribution !== '' && (!Number.isInteger(Number(body.distribution)) || Number(body.distribution) < 0 || Number(body.distribution) > 100)) {
        return res.status(400).json({ error: 'Distribution must be a whole number from 0 to 100' });
      }
      body.distribution = body.distribution === '' ? null : body.distribution;
    }
    const category = await auditChange(req.user, { action: 'updated', resource: 'category', targetId: id }, async (tx) => {
      if (!await Category.update(id, body, tx)) return null;
      return Category.findById(id, tx);
    });

    if (!category) {
      return res.status(404).json({ error: 'Category not found' });
    }

    return res.json({ category, message: 'Category updated successfully' });
  } catch (error) {
    console.error('Error updating category:', error);
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Category with this name or slug already exists' });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function deleteCategory(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid category ID' });
    }

    const deleted = await auditChange(req.user, { action: 'deleted', resource: 'category', targetId: id }, (tx) => Category.delete(id, tx));
    if (!deleted) {
      return res.status(404).json({ error: 'Category not found or cannot be deleted' });
    }

    return res.json({ message: 'Category deleted successfully' });
  } catch (error) {
    console.error('Error deleting category:', error);
    if (error.message.includes('in use')) {
      return res.status(400).json({ error: error.message });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getCategories,
  getAllCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory
};

