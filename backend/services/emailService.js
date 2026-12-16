const RESEND_ENDPOINT = 'https://api.resend.com/emails';

function emailConfig() {
  return {
    apiKey: process.env.RESEND_KEY?.trim() || process.env.RESEND_API_KEY?.trim(),
    from: process.env.RESEND_FROM_EMAIL?.trim() || 'CBRUCENCLEX <onboarding@resend.dev>',
  };
}

function resendError(statusCode, result) {
  const providerCode = typeof result?.name === 'string' && /^[a-z_]{1,64}$/.test(result.name)
    ? result.name
    : 'unknown_error';
  const providerMessage = typeof result?.message === 'string' ? result.message : '';
  let message = `Resend rejected email delivery (HTTP ${statusCode}, ${providerCode}).`;

  if (statusCode === 403 && /domain is not verified/i.test(providerMessage)) {
    message += ' Verify the exact RESEND_FROM_EMAIL domain in the Resend team that owns the sending key.';
  } else if (statusCode === 403 && /only send testing emails/i.test(providerMessage)) {
    message += ' Set RESEND_FROM_EMAIL to a sender on a verified domain to email other recipients.';
  } else if (statusCode === 401 || statusCode === 403) {
    message += ' Check that the Resend key is active and authorized to send from this domain.';
  }

  return Object.assign(new Error(message), { statusCode });
}

async function sendEmail({ from, to, subject, html, text, replyTo, idempotencyKey }) {
  const config = emailConfig();
  if (!config.apiKey) throw new Error('Resend is not configured');

  const response = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: from || config.from,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw resendError(response.status, result);
  return result;
}

module.exports = { sendEmail };
