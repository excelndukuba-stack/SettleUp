export function evaluateWebSearchQuota({ used, limit, acknowledgedWarning }) {
  if (limit === 0) return { status: 'disabled' };
  if (used >= limit) return { status: 'limit' };

  const warningThreshold = Math.max(1, Math.ceil(limit * 0.8));
  if (used + 1 >= warningThreshold && !acknowledgedWarning) {
    return { status: 'warning', remaining: limit - used };
  }

  return { status: 'allow' };
}
