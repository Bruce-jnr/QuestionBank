const prisma = require('../src/config/database');

const quietWindow = 15 * 60_000;
const maxFailures = 10;
const clearLoginFailures = { login_failures: 0, login_retry_at: null };
const dummyPasswordHash =
  '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

async function reserveLoginAttempt(role, account) {
  const accounts = prisma[role];
  let current = account;
  for (let attempt = 0; current && attempt < 3; attempt++) {
    const now = Date.now();
    const retryAt = current.login_retry_at?.getTime() || 0;
    if (current.session_version !== account.session_version || retryAt > now)
      return false;
    const recentFailures =
      retryAt > now - quietWindow ? current.login_failures : 0;
    const failures = Math.min(recentFailures + 1, maxFailures);
    const delay = failures < 5 ? 0 : 15_000 * 2 ** (failures - 5);
    const result = await accounts.updateMany({
      where: {
        id: account.id,
        session_version: account.session_version,
        login_failures: current.login_failures,
        login_retry_at: current.login_retry_at,
      },
      data: { login_failures: failures, login_retry_at: new Date(now + delay) },
    });
    if (result.count) return true;
    current = await accounts.findUnique({
      where: { id: account.id },
      select: {
        session_version: true,
        login_failures: true,
        login_retry_at: true,
      },
    });
  }
  return false;
}

module.exports = { clearLoginFailures, dummyPasswordHash, reserveLoginAttempt };
