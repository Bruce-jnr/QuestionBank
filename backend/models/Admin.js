const prisma = require('../src/config/database');

class Admin {
  static async findByEmail(email, select) {
    const admins = await prisma.admin.findMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      select,
      take: 2,
    });
    return admins.length === 1 ? admins[0] : null;
  }

  static async findByUsername(username) {
    return prisma.admin.findUnique({
      where: { username },
      select: { id: true, username: true, password: true, email: true, session_version: true }
    });
  }

  static async findById(id) {
    return prisma.admin.findUnique({
      where: { id: Number(id) },
      select: { id: true, username: true, email: true }
    });
  }

}

module.exports = Admin;
