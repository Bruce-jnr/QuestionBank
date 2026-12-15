function hasPremiumAccess(student) {
  return student.access_tier === 'PREMIUM'
    && (!student.premium_until || student.premium_until > new Date());
}

module.exports = { hasPremiumAccess };
