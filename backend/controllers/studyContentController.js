const prisma = require('../src/config/database');
const { auditChange } = require('../services/adminAuditService');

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
    estimated_minutes: body.estimatedMinutes ? Number(body.estimatedMinutes) : null,
    display_order: Number(body.displayOrder) || 0,
    is_published: body.isPublished !== false,
  };
}

async function publicStudyGuide(req, res) {
  try {
    const [domains, questionGroups] = await Promise.all([
      prisma.studyDomain.findMany({
        where: { is_published: true },
        orderBy: [{ display_order: 'asc' }, { name: 'asc' }],
        include: {
          topics: {
            where: { type: 'STUDY', is_published: true },
            orderBy: [{ display_order: 'asc' }, { name: 'asc' }],
            include: { modules: { where: { is_published: true }, orderBy: [{ display_order: 'asc' }, { title: 'asc' }] } },
          },
        },
      }),
      prisma.question.groupBy({
        by: ['client_need', 'access_tier'],
        where: { status: 'PUBLISHED' },
        _count: { id: true },
      }),
    ]);
    const questionCounts = new Map(
      questionGroups.map((group) => [`${group.client_need}:${group.access_tier}`, group._count.id]),
    );
    return res.json({
      domains: domains.map((domain) => ({
        ...domain,
        topics: domain.topics.map((topic) => ({
          ...topic,
          free_question_count: questionCounts.get(`${topic.client_need}:FREE`) || 0,
          premium_question_count: questionCounts.get(`${topic.client_need}:PREMIUM`) || 0,
          question_count: (questionCounts.get(`${topic.client_need}:FREE`) || 0)
            + (questionCounts.get(`${topic.client_need}:PREMIUM`) || 0),
        })),
      })),
    });
  } catch (error) {
    console.error('Load study guide error:', error);
    return res.status(500).json({ error: 'Unable to load study guide' });
  }
}

async function listDomains(req, res) {
  const domains = await prisma.studyDomain.findMany({ orderBy: [{ display_order: 'asc' }, { name: 'asc' }] });
  return res.json({ domains });
}

async function createDomain(req, res) {
  if (!req.body.name?.trim()) return res.status(400).json({ error: 'Domain name is required' });
  try {
    const domain = await auditChange(req.user, { action: 'created', resource: 'domain' }, (tx) => (
      tx.studyDomain.create({ data: domainData(req.body) })
    ));
    return res.status(201).json({ domain });
  } catch (error) {
    if (error.code === 'P2002') return res.status(400).json({ error: 'Domain name already exists' });
    throw error;
  }
}

async function updateDomain(req, res) {
  try {
    const domain = await auditChange(req.user, { action: 'updated', resource: 'domain' }, (tx) => (
      tx.studyDomain.update({ where: { id: Number(req.params.id) }, data: domainData(req.body) })
    ));
    return res.json({ domain });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Unable to update domain' });
    throw error;
  }
}

async function deleteDomain(req, res) {
  const topicCount = await prisma.category.count({ where: { domain_id: Number(req.params.id) } });
  if (topicCount) return res.status(400).json({ error: 'Move or delete this domain’s topics first' });
  try {
    await auditChange(req.user, { action: 'deleted', resource: 'domain' }, (tx) => (
      tx.studyDomain.delete({ where: { id: Number(req.params.id) } })
    ));
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Domain not found' });
    throw error;
  }
}

async function createModule(req, res) {
  if (!req.body.title?.trim() || !req.body.topicId) return res.status(400).json({ error: 'Topic and module title are required' });
  const module = await auditChange(req.user, { action: 'created', resource: 'module' }, (tx) => (
    tx.studyModule.create({ data: moduleData(req.body) })
  ));
  return res.status(201).json({ module });
}

async function updateModule(req, res) {
  try {
    const module = await auditChange(req.user, { action: 'updated', resource: 'module' }, (tx) => (
      tx.studyModule.update({ where: { id: Number(req.params.id) }, data: moduleData(req.body) })
    ));
    return res.json({ module });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Unable to update module' });
    throw error;
  }
}

async function deleteModule(req, res) {
  try {
    await auditChange(req.user, { action: 'deleted', resource: 'module' }, (tx) => (
      tx.studyModule.delete({ where: { id: Number(req.params.id) } })
    ));
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Module not found' });
    throw error;
  }
}

module.exports = { publicStudyGuide, listDomains, createDomain, updateDomain, deleteDomain, createModule, updateModule, deleteModule };
