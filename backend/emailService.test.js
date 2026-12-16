const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sendEmail } = require('./services/emailService');

test('reports a sender-domain rejection without logging provider payload details', async (context) => {
  const previousKey = process.env.RESEND_KEY;
  process.env.RESEND_KEY = 're_test';
  context.after(() => {
    if (previousKey === undefined) delete process.env.RESEND_KEY;
    else process.env.RESEND_KEY = previousKey;
  });

  context.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    name: 'validation_error',
    message: 'The example.com domain is not verified. Recipient: private@example.net',
  }), { status: 403 }));

  await assert.rejects(sendEmail({
    to: 'private@example.net',
    subject: 'Test',
    text: 'Test',
  }), (error) => {
    assert.equal(error.statusCode, 403);
    assert.match(error.message, /Verify the exact RESEND_FROM_EMAIL domain/);
    assert.doesNotMatch(error.message, /private@example\.net/);
    return true;
  });
});
