const Post = require('../models/Post');
async function getPublishedPosts(req, res) {
  try {
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '10', 10);
    const search = req.query.search || '';
    const category = req.query.category || null;
    const featured = req.query.featured === 'true' ? true : null;
    if (isNaN(page) || page < 1) {
      return res.status(400).json({ error: 'Invalid page number' });
    }
    if (isNaN(limit) || limit < 1 || limit > 100) {
      return res
        .status(400)
        .json({ error: 'Invalid limit (must be between 1 and 100)' });
    }
    const result = await Post.findAll({
      page,
      limit,
      search,
      status: 'published',
      category,
      featured,
    });

    return res.json(result);
  } catch (error) {
    console.error('Error fetching published posts:', error);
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
    console.error('Error fetching post:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getPostById(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const post = await Post.findById(id);

    if (post?.status !== 'published') {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ post });
  } catch (error) {
    console.error('Error fetching post:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getPublishedPosts,
  getPostBySlug,
  getPostById,
};
