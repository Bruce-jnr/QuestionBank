const { logError } = require('../utils/logError');
const Post = require('../models/Post');
const { auditChange } = require('../services/adminAuditService');
async function getPosts(req, res) {
  try {
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '10', 10);
    const search = req.query.search || '';
    const status = req.query.status || null;
    if (isNaN(page) || page < 1) {
      return res.status(400).json({ error: 'Invalid page number' });
    }
    if (isNaN(limit) || limit < 1 || limit > 100) {
      return res
        .status(400)
        .json({ error: 'Invalid limit (must be between 1 and 100)' });
    }

    const result = await Post.findAll({ page, limit, search, status });
    return res.json(result);
  } catch (error) {
    logError('Error fetching posts:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getPost(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const post = await Post.findById(id);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ post });
  } catch (error) {
    logError('Error fetching post:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function createPost(req, res) {
  try {
    const body = req.body ?? {};
    const {
      title,
      content,
      excerpt,
      category,
      featured_image,
      status,
      featured,
    } = body;

    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }
    let slug = body.slug;
    if (!slug) {
      slug = await Post.generateUniqueSlug(title);
    } else {
      if (await Post.slugExists(slug)) {
        slug = await Post.generateUniqueSlug(slug);
      }
    }

    const action = status === 'published' ? 'published' : 'created';
    const post = await auditChange(
      req.user,
      { action, resource: 'post' },
      async (tx) => {
        const postId = await Post.create(
          {
            title,
            slug,
            content: content || '',
            excerpt: excerpt || '',
            category: category || null,
            author_id: req.user.userId,
            featured_image: featured_image || null,
            status: status || 'draft',
            featured: featured || false,
          },
          tx,
        );
        return Post.findById(postId, tx);
      },
    );
    return res.status(201).json({ post, message: 'Post created successfully' });
  } catch (error) {
    logError('Error creating post:', error, req);
    if (error.code === 'P2002') {
      return res
        .status(400)
        .json({
          error:
            'A post with this slug already exists. Please use a different title or slug.',
        });
    }

    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function updatePost(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const body = req.body ?? {};
    if (body.title && !body.slug) {
      body.slug = await Post.generateUniqueSlug(body.title, id);
    } else if (body.slug) {
      if (await Post.slugExists(body.slug, id)) {
        body.slug = await Post.generateUniqueSlug(body.slug, id);
      }
    }

    const action =
      body.status === 'published'
        ? 'published'
        : body.status === 'draft'
          ? 'drafted'
          : 'updated';
    const post = await auditChange(
      req.user,
      { action, resource: 'post', targetId: id },
      async (tx) => {
        if (!(await Post.update(id, body, tx))) return null;
        return Post.findById(id, tx);
      },
    );
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ post, message: 'Post updated successfully' });
  } catch (error) {
    logError('Error updating post:', error, req);
    if (error.code === 'P2002') {
      return res
        .status(400)
        .json({
          error:
            'A post with this slug already exists. Please use a different title or slug.',
        });
    }

    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function deletePost(req, res) {
  try {
    const id = Number(req.params[0]);

    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const deleted = await auditChange(
      req.user,
      { action: 'deleted', resource: 'post', targetId: id },
      (tx) => Post.delete(id, tx),
    );
    if (!deleted) {
      return res.status(404).json({ error: 'Post not found' });
    }

    return res.json({ message: 'Post deleted successfully' });
  } catch (error) {
    logError('Error deleting post:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getPosts,
  getPost,
  createPost,
  updatePost,
  deletePost,
};
