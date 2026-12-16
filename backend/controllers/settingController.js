const Setting = require('../models/Setting');
const { auditChange } = require('../services/adminAuditService');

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

    const itemCount = Object.keys(settings).length;
    const updatedSettings = itemCount
      ? await auditChange(
          req.user,
          { action: 'updated', resource: 'settings', itemCount },
          (tx) => Setting.updateMultiple(settings, tx),
        )
      : await Setting.findAll();
    return res.json({
      message: 'Settings updated successfully',
      settings: updatedSettings,
    });
  } catch (error) {
    console.error('Error updating settings:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getSettings,
  updateSettings,
};
