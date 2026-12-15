const prisma = require('../src/config/database');

class Admin {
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

  static async create(username, password, email = null) {
    const admin = await prisma.admin.create({
      data: { username, password, email },
      select: { id: true }
    });
    return admin.id;
  }

}

module.exports = Admin;
