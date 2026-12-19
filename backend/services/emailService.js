const { MailtrapClient } = require('mailtrap');
const { z } = require('zod');

const token = process.env.MAILTRAP_KEY?.trim();
const sender = z.email().safeParse(process.env.MAILTRAP_FROM_EMAIL?.trim());
const client = token && sender.success ? new MailtrapClient({ token }) : null;

async function sendEmail({ to, subject, html, text, replyTo, category }) {
  if (!token) throw new Error('Set MAILTRAP_KEY to your Mailtrap Email Sending API token.');
  if (!sender.success) throw new Error('Set MAILTRAP_FROM_EMAIL to an email address on your verified Mailtrap sending domain.');

  let result;
  try {
    result = await client.send({
      from: { email: sender.data, name: 'CBRUCENCLEX' },
      to: (Array.isArray(to) ? to : [to]).map((email) => ({ email })),
      subject,
      html,
      text,
      category,
      ...(replyTo ? { reply_to: { email: replyTo } } : {}),
    });
  } catch (error) {
    const statusCode = error?.cause?.response?.status ?? error?.response?.status;
    if (!Number.isInteger(statusCode)) throw new Error('Unable to reach the Mailtrap Email API.');

    let message = `Mailtrap rejected email delivery (HTTP ${statusCode}).`;
    if (statusCode === 401 || statusCode === 403) {
      message += ' Check that MAILTRAP_KEY can send from the verified domain in MAILTRAP_FROM_EMAIL.';
    }
    throw Object.assign(new Error(message), { statusCode });
  }

  if (result?.success !== true) throw new Error('Mailtrap did not accept the email.');
  return result;
}

module.exports = { sendEmail };
