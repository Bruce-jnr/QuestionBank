const Setting = require('../models/Setting');

async function getSettings(req, res) {
  try {
    const settings = await Setting.findAll();
    return res.json({ settings });
  } catch (error) {
    console.error('Error fetching settings:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function updateSettings(req, res) {
  try {
    const { settings } = req.body ?? {};
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      return res.status(400).json({ error: 'Invalid settings data' });
    }

    const updatedSettings = await Setting.updateMultiple(settings);
    return res.json({ message: 'Settings updated successfully', settings: updatedSettings });

    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const { settings } = data;

        if (!settings || typeof settings !== 'object') {
          return res.status(400).json({ error: 'Invalid settings data' });
        }

        await Setting.updateMultiple(settings);
        const updatedSettings = await Setting.findAll();

        return res.json({
          message: 'Settings updated successfully',
          settings: updatedSettings
        });
      } catch (parseError) {
        console.error('Error parsing request body:', parseError);
        return res.status(400).json({ error: 'Invalid JSON in request body' });
      }
    });
  } catch (error) {
    console.error('Error updating settings:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getSettings,
  updateSettings
};

