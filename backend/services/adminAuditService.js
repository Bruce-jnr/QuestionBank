const prisma = require('../src/config/database');

function recordAdminEvent(
  database,
  actor,
  { action, resource, targetId, itemCount },
) {
  return database.adminAuditLog.create({
    data: {
      admin_id: actor.userId,
      admin_username: actor.username,
      action,
      resource,
      target_id: targetId == null ? null : String(targetId),
      item_count: itemCount ?? null,
    },
  });
}

function auditChange(actor, event, change, transactionOptions) {
  return prisma.$transaction(async (tx) => {
    const result = await change(tx);
    if (result !== false && result !== null) {
      await recordAdminEvent(tx, actor, {
        ...event,
        targetId: event.targetId ?? result?.id,
      });
    }
    return result;
  }, transactionOptions);
}

module.exports = { auditChange, recordAdminEvent };
