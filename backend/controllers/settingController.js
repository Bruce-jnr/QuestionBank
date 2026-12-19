const { logError } = require('../utils/logError');
const Setting = require('../models/Setting');
const { auditChange } = require('../services/adminAuditService');
const { z } = require('zod');

const settingValue = z.union([
  z.object({ type: z.literal('boolean'), value: z.boolean() }),
  z.object({ type: z.literal('number'), value: z.number().int() }),
  z.object({ type: z.literal('string').optional(), value: z.string().max(5000) }),
]);
const settingsSchema = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,99}$/), settingValue)
  .refine((settings) => Object.keys(settings).length <= 50)
  .refine((settings) => !Object.hasOwn(settings, 'contact_email') ||
    z.email().max(255).safeParse(settings.contact_email.value).success);

async function getSettings(req, res) {
  try {
    const settings = await Setting.findAll();
    return res.json({ settings });
  } catch (error) {
    logError('Error fetching settings:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
async function updateSettings(req, res) {
  try {
    const result = settingsSchema.safeParse(req.body?.settings);
    if (!result.success) {
      return res.status(400).json({ error: 'Invalid settings data' });
    }

    const settings = result.data;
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
    logError('Error updating settings:', error, req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getSettings,
  updateSettings,
};
