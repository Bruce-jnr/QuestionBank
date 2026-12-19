const { logError } = require('../utils/logError');
const Post = require('../models/Post');
const { z } = require('zod');

const positiveInteger = (max) => z.string().regex(/^[0-9]{1,10}$/)
  .transform(Number).pipe(z.number().int().min(1).max(max));
const filters = z.object({
  page: positiveInteger(1_000_000).optional(),
  limit: positiveInteger(100).optional(),
  search: z.string().trim().max(255).optional(),
  category: z.string().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
});

async function getPublishedPosts(req, res) {
  const result = filters.safeParse(req.query);
  if (!result.success) return res.status(400).json({ error: 'Invalid post filters' });
  const { page = 1, limit = 10, search = '', category, featured } = result.data;
  try {
    const posts = await Post.findAll({
      page,
      limit,
      search,
      status: 'published',
      category: category || null,
      featured: featured === 'true' ? true : null,
    });

    return res.json(posts);
  } catch (error) {
    logError('Error fetching published posts:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getPostBySlug(req, res) {
  try {
    const { slug } = req.params;

    if (!slug) {
      return res.status(400).json({ error: 'Slug is required' });
    }

    const post = await Post.findBySlug(slug);

    if (post?.status !== 'published') {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ post });
  } catch (error) {
    logError('Error fetching post:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getPostById(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const post = await Post.findById(id);

    if (post?.status !== 'published') {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ post });
  } catch (error) {
    logError('Error fetching post:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getPublishedPosts,
  getPostBySlug,
  getPostById,
};
