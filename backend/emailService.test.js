const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const axios = createRequire(require.resolve('mailtrap'))('axios');

test('sends through the Mailtrap SDK and keeps provider payloads out of errors', async (context) => {
  const config = { MAILTRAP_KEY: 'test-token', MAILTRAP_FROM_EMAIL: 'noreply@example.com' };
  const previous = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  Object.assign(process.env, config);
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const createClient = axios.create.bind(axios);
  const accepted = { success: true, message_ids: ['test-message'] };
  const adapter = context.mock.fn(async (request) => ({ status: 200, data: accepted, config: request }));
  context.mock.method(axios, 'create', (options) => createClient({ ...options, adapter }));

  const { sendEmail } = require('./services/emailService');
  const message = {
    to: 'support@example.net',
    subject: 'New contact message',
    text: 'Test message',
    html: '<p>Test message</p>',
    replyTo: 'visitor@example.net',
    category: 'Contact Form',
  };
  assert.deepEqual(await sendEmail(message), accepted);
  const [request] = adapter.mock.calls[0].arguments;
  assert.equal(request.url, 'https://send.api.mailtrap.io/api/send');
  assert.equal(request.method, 'post');
  assert.equal(request.headers.get('Authorization'), 'Bearer test-token');
  assert.deepEqual(JSON.parse(request.data), {
    from: { email: 'noreply@example.com', name: 'CBRUCENCLEX' },
    to: [{ email: 'support@example.net' }],
    subject: message.subject,
    text: message.text,
    html: message.html,
    reply_to: { email: 'visitor@example.net' },
    category: message.category,
  });

  adapter.mock.mockImplementation(async (request) => {
    throw new axios.AxiosError('Forbidden', 'ERR_BAD_REQUEST', request, undefined, {
      status: 403,
      data: { success: false, errors: ['Domain not allowed for visitor@example.net'] },
    });
  });
  await assert.rejects(sendEmail(message), {
    statusCode: 403,
    message: 'Mailtrap rejected email delivery (HTTP 403). Check that MAILTRAP_KEY can send from the verified domain in MAILTRAP_FROM_EMAIL.',
  });

  adapter.mock.mockImplementation(async () => ({ status: 200, data: { success: false } }));
  await assert.rejects(sendEmail(message), { message: 'Mailtrap did not accept the email.' });
});
