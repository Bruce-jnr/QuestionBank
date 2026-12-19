const { logError } = require('../utils/logError');
const { parseMultipartFormData, UploadError } = require('../utils/fileUpload');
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
        size: file.size,
      },
    });
  } catch (error) {
    if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
    logError('Upload error:', error, req);
    return res.status(500).json({ error: 'File upload failed' });
  }
}

module.exports = {
  uploadFile,
};
