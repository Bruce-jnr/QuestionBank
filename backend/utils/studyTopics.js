const { z } = require('zod');

const topicIdSchema = z.number().int().min(1).max(2147483647);
const clinicalTopicWhere = { type: 'STUDY', client_need: null };
const publishedStudyTopicWhere = {
  type: 'STUDY',
  is_published: true,
  OR: [{ domain_id: null }, { domain: { is_published: true } }],
};

const publishedClinicalTopicWhere = {
  ...clinicalTopicWhere,
  ...publishedStudyTopicWhere,
};

module.exports = { topicIdSchema, clinicalTopicWhere, publishedStudyTopicWhere, publishedClinicalTopicWhere };
