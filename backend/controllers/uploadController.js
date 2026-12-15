const { parseMultipartFormData } = require('../utils/fileUpload');
async function uploadFile(req, res) {
  try {
    const { files } = await parseMultipartFormData(req);
    
    const file = Object.values(files ?? {})[0];
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    return res.json({
      success: true,
      file: {
        path: file.path,
        filename: file.filename,
        originalName: file.originalName,
        size: file.size
      }
    });

  } catch (error) {
    console.error('Upload error:', error);
    return res.status(error.statusCode || 400).json({
      error: error.message || 'File upload failed'
    });
  }
}

module.exports = {
  uploadFile
};

