function logError(event, error, req) {
  const code = typeof error?.code === 'string' && /^P[0-9]{4}$/.test(error.code)
    ? error.code
    : undefined;
  const providerStatus = error?.statusCode ?? error?.$metadata?.httpStatusCode;
  const status = Number.isInteger(providerStatus) && providerStatus >= 400 && providerStatus <= 599
    ? providerStatus
    : undefined;
  const failure = error instanceof TypeError ? 'TypeError' : undefined;
  console.error(JSON.stringify({ event, requestId: req?.id, code, status, failure }));
}

module.exports = { logError };
