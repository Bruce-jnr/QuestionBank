const { jsonBody: json } = require('../middleware/jsonBody');
const authRoutes = require('./auth');
const { uploadFile } = require('../controllers/uploadController');
const { uploadImage: uploadQuestionImage } = require('../controllers/questionImageController');
const { authenticateToken } = require('../middleware/auth');
const examRoutes = require('./exams');
const questionRoutes = require('./questions');
const studentAuthRoutes = require('./studentAuth');
const studentRoutes = require('./students');
const contactRoutes = require('./contact');
const guestQuestionRoutes = require('./guestQuestions');
const { adminRouter: adminFlashcardRoutes, studentRouter: studentFlashcardRoutes } = require('./flashcards');
const { publicRouter: publicStudyRoutes, adminRouter: adminStudyRoutes } = require('./studyContent');
const profileRoutes = require('./adminProfile');
const categoryRoutes = require('./categories');
const postRoutes = require('./posts');
const publicPostRoutes = require('./publicPosts');
const { adminRouter: adminCommentRoutes, publicRouter: publicCommentRoutes } = require('./comments');
const settingRoutes = require('./settings');
const auditRoutes = require('./adminAudit');

function mountExpressRoutes(app) {
  app.use('/api/auth', json, authRoutes);
  app.post('/api/upload', authenticateToken, uploadFile);
  app.post('/api/question-images', authenticateToken, uploadQuestionImage);
  app.use('/api/student/auth', json, studentAuthRoutes);
  app.use('/api/public/contact', json, contactRoutes);
  app.use('/api/public/question-preview', json, guestQuestionRoutes);
  app.use('/api/public/study-guide', json, publicStudyRoutes);
  app.use('/api/public/categories', categoryRoutes.publicRouter);
  app.use('/api/public/posts', publicPostRoutes);
  app.use('/api/public/comments', publicCommentRoutes);
  app.use('/api/study-content', json, adminStudyRoutes);
  app.use('/api/settings/profile', json, profileRoutes);
  app.use('/api/settings', settingRoutes);
  app.use('/api/categories', categoryRoutes.adminRouter);
  app.use('/api/posts', postRoutes);
  app.use('/api/comments', adminCommentRoutes);
  app.use('/api/students', json, studentRoutes);
  app.use('/api/questions', json, questionRoutes);
  app.use('/api/exam-sessions', json, examRoutes);
  app.use('/api/admin/flashcards', json, adminFlashcardRoutes);
  app.use('/api/admin/audit-log', auditRoutes);
  app.use('/api/student/flashcards', studentFlashcardRoutes);
}

module.exports = { mountExpressRoutes };
