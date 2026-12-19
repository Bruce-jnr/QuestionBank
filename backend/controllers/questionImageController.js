const { logError } = require('../utils/logError');
const { parseMultipartFormData, UploadError } = require('../utils/fileUpload');
const { uploadQuestionImage, ImageConfigurationError } = require('../services/s3ImageService');

async function uploadImage(req, res) {
  try {
    const { files } = await parseMultipartFormData(req, {
      persistFiles: false,
    });
    const file = files?.image || Object.values(files || {})[0];
    if (!file)
      return res.status(400).json({ error: 'No question image uploaded' });

    const uploaded = await uploadQuestionImage(file);
    return res.status(201).json({
      image: {
        ...uploaded,
        originalName: file.originalName,
        size: file.size,
      },
    });
  } catch (error) {
    if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
    logError('Question image upload error:', error, req);
    if (error instanceof ImageConfigurationError) {
      return res.status(503).json({ error: 'Question image storage is unavailable' });
    }
    return res.status(500).json({ error: 'Unable to upload the question image' });
  }
}

module.exports = { uploadImage };
