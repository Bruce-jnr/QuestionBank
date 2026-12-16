const express = require('express');
const { z } = require('zod');
const { authenticateToken } = require('../middleware/auth');
const prisma = require('../src/config/database');

const pageSize = 25;
const querySchema = z.object({
  before: z.string().regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().min(1).max(2147483647)).optional(),
  resource: z.enum(['account', 'student', 'question', 'post', 'category', 'comment', 'domain', 'module', 'flashcard', 'settings']).optional(),
});

const router = express.Router();
router.get('/', authenticateToken, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const query = querySchema.safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: 'Invalid audit log filter or page' });

  const { before, resource } = query.data;
  const rows = await prisma.adminAuditLog.findMany({
    where: { id: before === undefined ? undefined : { lt: before }, resource },
    orderBy: { id: 'desc' },
    take: pageSize + 1,
    select: {
      id: true,
      admin_username: true,
      action: true,
      resource: true,
      target_id: true,
      item_count: true,
      created_at: true,
    },
  });
  const entries = rows.slice(0, pageSize);
  return res.json({ entries, nextCursor: rows.length > pageSize ? entries.at(-1).id : null });
});

module.exports = router;
