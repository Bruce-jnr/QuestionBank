const Setting = require('../models/Setting');

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}
async function getSettings(req, res) {
  try {
    const settings = await Setting.findAll();
    sendJSON(res, 200, { settings });
  } catch (error) {
    console.error('Error fetching settings:', error);
    sendJSON(res, 500, { error: 'Internal server error' });
  }
}
async function updateSettings(req, res) {
  try {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const { settings } = data;

        if (!settings || typeof settings !== 'object') {
          return sendJSON(res, 400, { error: 'Invalid settings data' });
        }

        await Setting.updateMultiple(settings);
        const updatedSettings = await Setting.findAll();
        
        sendJSON(res, 200, { 
          message: 'Settings updated successfully',
          settings: updatedSettings 
        });
      } catch (parseError) {
        console.error('Error parsing request body:', parseError);
        sendJSON(res, 400, { error: 'Invalid JSON in request body' });
      }
    });
  } catch (error) {
    console.error('Error updating settings:', error);
    sendJSON(res, 500, { error: 'Internal server error' });
  }
}

module.exports = {
  getSettings,
  updateSettings
};

