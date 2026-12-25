export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (!err || typeof err !== 'object') return fallback;
  const anyErr = err as {
    response?: { data?: { message?: unknown; error?: { message?: unknown } } };
    message?: unknown;
  };
  const msg =
    anyErr.response?.data?.error?.message ?? anyErr.response?.data?.message ?? anyErr.message;
  if (Array.isArray(msg) && msg.length > 0) {
    return String(msg[0]);
  }
  if (typeof msg === 'string' && msg.trim().length > 0) {
    return msg.trim();
  }
  return fallback;
}
