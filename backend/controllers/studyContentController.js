const { logError } = require('../utils/logError');
const prisma = require('../src/config/database');
const { auditChange } = require('../services/adminAuditService');
const { publishedStudyTopicWhere } = require('../utils/studyTopics');

function domainData(body) {
  return {
    name: body.name?.trim(),
    description: body.description?.trim() || null,
    display_order: Number(body.displayOrder) || 0,
    is_published: body.isPublished !== false,
  };
}

function moduleData(body) {
  return {
    topic_id: Number(body.topicId),
    title: body.title?.trim(),
    summary: body.summary?.trim() || null,
    content: body.content?.trim() || null,
    estimated_minutes: body.estimatedMinutes
      ? Number(body.estimatedMinutes)
      : null,
    display_order: Number(body.displayOrder) || 0,
    is_published: body.isPublished !== false,
  };
}

async function publicStudyGuide(req, res) {
  try {
    const [topics, questionGroups] = await Promise.all([
      prisma.category.findMany({
        where: publishedStudyTopicWhere,
        orderBy: [{ display_order: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          description: true,
          client_need: true,
          distribution: true,
          modules: {
            where: { is_published: true },
            orderBy: [{ display_order: 'asc' }, { title: 'asc' }],
          },
        },
      }),
      prisma.question.groupBy({
        by: ['client_need', 'topic_id', 'access_tier'],
        where: { status: 'PUBLISHED' },
        _count: { id: true },
      }),
    ]);
    const questionCounts = new Map();
    const topicNeeds = new Map();
    for (const group of questionGroups) {
      const needKey = `${group.client_need}:${group.access_tier}`;
      questionCounts.set(
        needKey,
        (questionCounts.get(needKey) || 0) + group._count.id,
      );
      if (group.topic_id != null) {
        const topicKey = `${group.topic_id}:${group.access_tier}`;
        questionCounts.set(
          topicKey,
          (questionCounts.get(topicKey) || 0) + group._count.id,
        );
        if (!topicNeeds.has(group.topic_id))
          topicNeeds.set(group.topic_id, new Set());
        topicNeeds.get(group.topic_id).add(group.client_need);
      }
    }
    return res.json({
      topics: topics.map((topic) => {
        const key = topic.client_need || topic.id;
        const free = questionCounts.get(`${key}:FREE`) || 0;
        const premium = questionCounts.get(`${key}:PREMIUM`) || 0;
        return {
          ...topic,
          free_question_count: free,
          premium_question_count: premium,
          question_count: free + premium,
          client_needs: [...(topicNeeds.get(topic.id) || [])],
        };
      }),
    });
  } catch (error) {
    logError('Load study guide error:', error, req);
    return res.status(500).json({ error: 'Unable to load study guide' });
  }
}

async function listDomains(req, res) {
  const domains = await prisma.studyDomain.findMany({
    orderBy: [{ display_order: 'asc' }, { name: 'asc' }],
  });
  return res.json({ domains });
}

async function createDomain(req, res) {
  if (!req.body.name?.trim())
    return res.status(400).json({ error: 'Domain name is required' });
  try {
    const domain = await auditChange(
      req.user,
      { action: 'created', resource: 'domain' },
      (tx) => tx.studyDomain.create({ data: domainData(req.body) }),
    );
    return res.status(201).json({ domain });
  } catch (error) {
    if (error.code === 'P2002')
      return res.status(400).json({ error: 'Domain name already exists' });
    throw error;
  }
}

async function updateDomain(req, res) {
  try {
    const domain = await auditChange(
      req.user,
      { action: 'updated', resource: 'domain' },
      (tx) =>
        tx.studyDomain.update({
          where: { id: Number(req.params.id) },
          data: domainData(req.body),
        }),
    );
    return res.json({ domain });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Unable to update domain' });
    throw error;
  }
}

async function deleteDomain(req, res) {
  const topicCount = await prisma.category.count({
    where: { domain_id: Number(req.params.id) },
  });
  if (topicCount)
    return res
      .status(400)
      .json({ error: 'Move or delete this domain’s topics first' });
  try {
    await auditChange(
      req.user,
      { action: 'deleted', resource: 'domain' },
      (tx) => tx.studyDomain.delete({ where: { id: Number(req.params.id) } }),
    );
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Domain not found' });
    throw error;
  }
}

async function createModule(req, res) {
  if (!req.body.title?.trim() || !req.body.topicId)
    return res
      .status(400)
      .json({ error: 'Topic and module title are required' });
  const module = await auditChange(
    req.user,
    { action: 'created', resource: 'module' },
    (tx) => tx.studyModule.create({ data: moduleData(req.body) }),
  );
  return res.status(201).json({ module });
}

async function updateModule(req, res) {
  try {
    const module = await auditChange(
      req.user,
      { action: 'updated', resource: 'module' },
      (tx) =>
        tx.studyModule.update({
          where: { id: Number(req.params.id) },
          data: moduleData(req.body),
        }),
    );
    return res.json({ module });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Unable to update module' });
    throw error;
  }
}

async function deleteModule(req, res) {
  try {
    await auditChange(
      req.user,
      { action: 'deleted', resource: 'module' },
      (tx) => tx.studyModule.delete({ where: { id: Number(req.params.id) } }),
    );
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025')
      return res.status(404).json({ error: 'Module not found' });
    throw error;
  }
}

module.exports = {
  publicStudyGuide,
  listDomains,
  createDomain,
  updateDomain,
  deleteDomain,
  createModule,
  updateModule,
  deleteModule,
};
