const { logError } = require('../utils/logError');
const Comment = require('../models/Comment');
const Post = require('../models/Post');
const { auditChange } = require('../services/adminAuditService');

async function getPostComments(req, res) {
  try {
    const postId = Number(req.params[0]);

    if (!postId || isNaN(postId)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }
    const post = await Post.findById(postId);
    if (!post || post.status !== 'published') {
      return res.status(404).json({ error: 'Post not found' });
    }

    const comments = await Comment.findPublicByPostId(postId);
    const commentMap = new Map(
      comments.map((comment) => [comment.id, { ...comment, replies: [] }]),
    );
    const rootComments = [];
    for (const comment of commentMap.values()) {
      if (comment.parent_id) {
        commentMap.get(comment.parent_id)?.replies.push(comment);
      } else {
        rootComments.push(comment);
      }
    }

    return res.json({ comments: rootComments });
  } catch (error) {
    logError('Error fetching comments:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function createComment(req, res) {
  try {
    const { post_id, parent_id, author_name, author_email, content } =
      req.body ?? {};
    if (
      !post_id ||
      typeof author_name !== 'string' ||
      typeof content !== 'string' ||
      !author_name.trim() ||
      !content.trim()
    ) {
      return res.status(400).json({
        error: 'Missing required fields: post_id, author_name, content',
      });
    }

    if (content.trim().length < 3) {
      return res.status(400).json({
        error: 'Comment must be at least 3 characters long',
      });
    }
    if (content.trim().length > 5000 || author_name.trim().length > 100) {
      return res
        .status(400)
        .json({ error: 'Comment name or content is too long' });
    }
    if (
      author_email &&
      (typeof author_email !== 'string' ||
        author_email.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(author_email))
    ) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    const post = await Post.findById(post_id);
    if (!post || post.status !== 'published') {
      return res.status(404).json({ error: 'Post not found' });
    }
    if (parent_id) {
      const parentComment = await Comment.findById(parent_id);
      if (!parentComment || parentComment.post_id !== post_id) {
        return res.status(400).json({ error: 'Invalid parent comment' });
      }
    }

    const comment = await Comment.create({
      post_id,
      parent_id: parent_id || null,
      author_name: author_name.trim(),
      author_email: author_email ? author_email.trim() : null,
      content: content.trim(),
    });

    return res.status(201).json({ comment });
  } catch (error) {
    logError('Error creating comment:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function upvoteComment(req, res) {
  try {
    const commentId = Number(req.params[0]);

    if (!commentId || isNaN(commentId)) {
      return res.status(400).json({ error: 'Invalid comment ID' });
    }

    const updatedComment = await Comment.upvote(commentId);
    return res.json({ comment: updatedComment });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Comment not found' });
    logError('Error upvoting comment:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function getAllComments(req, res) {
  try {
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '20', 10);
    const status = req.query.status || null;
    const postId = req.query.post_id ? parseInt(req.query.post_id) : null;

    const result = await Comment.findAll({ page, limit, status, postId });
    return res.json(result);
  } catch (error) {
    logError('Error fetching comments:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function updateCommentStatus(req, res) {
  try {
    const commentId = Number(req.params[0]);

    if (!commentId || isNaN(commentId)) {
      return res.status(400).json({ error: 'Invalid comment ID' });
    }

    const { status } = req.body ?? {};

    if (!status || !['pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({
        error: 'Invalid status. Must be: pending, approved, or rejected',
      });
    }

    const action = status === 'pending' ? 'marked_pending' : status;
    const comment = await auditChange(
      req.user,
      { action, resource: 'comment' },
      (tx) => Comment.update(commentId, { status }, tx),
    );
    return res.json({ comment });
  } catch (error) {
    logError('Error updating comment:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function deleteComment(req, res) {
  try {
    const commentId = Number(req.params[0]);

    if (!commentId || isNaN(commentId)) {
      return res.status(400).json({ error: 'Invalid comment ID' });
    }

    await auditChange(
      req.user,
      { action: 'deleted', resource: 'comment', targetId: commentId },
      (tx) => Comment.delete(commentId, tx),
    );
    return res.json({ message: 'Comment deleted successfully' });
  } catch (error) {
    logError('Error deleting comment:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getPostComments,
  createComment,
  upvoteComment,
  getAllComments,
  updateCommentStatus,
  deleteComment,
};
