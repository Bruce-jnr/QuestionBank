const { logError } = require('../utils/logError');
const { parseMultipartFormData, UploadError } = require('../utils/fileUpload');
const { storeImage, ImageConfigurationError } = require('../services/s3ImageService');

async function uploadFile(req, res) {
  try {
    const { files } = await parseMultipartFormData(req);

    const file = Object.values(files ?? {})[0];
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const uploaded = await storeImage(file);
    return res.json({
      success: true,
      file: {
        path: uploaded.url,
        filename: uploaded.key.split('/').at(-1),
        originalName: file.originalName,
        size: file.size,
      },
    });
  } catch (error) {
    if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
    logError('Upload error:', error, req);
    if (error instanceof ImageConfigurationError) {
      return res.status(503).json({ error: 'Blog image storage is unavailable' });
    }
    return res.status(500).json({ error: 'File upload failed' });
  }
}

module.exports = {
  uploadFile,
};
