const express = require('express');
const {
  deleteStudent,
  listStudents,
  resetStudentPassword,
  reviewStudentSignup,
  updateStudent,
} = require('../controllers/studentController');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken);
router.get('/', listStudents);
router.post('/:id/approval', reviewStudentSignup);
router.patch('/:id', updateStudent);
router.post('/:id/reset-password', resetStudentPassword);
router.delete('/:id', deleteStudent);

module.exports = router;
