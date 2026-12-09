const PLACEHOLDER_VALUE_PATTERN =
  /^(?:your[-_a-z0-9]*|change[-_]?this.*|example.*|placeholder.*|<[^>]+>|\*+|x+|\[REDACTED_SECRET\]|null|undefined|true|false|\d+)$/i;

const SENSITIVE_ENV_KEY_PATTERN =
  /^([+-]?\s*(?:export\s+)?['"]?[A-Z0-9_]*(?:SECRET|API_KEY|ACCESS_KEY|PRIVATE_KEY|TOKEN|PASSWORD|PASSWD|CLIENT_SECRET|AUTH_KEY|SIGNING_KEY|WEBHOOK_SECRET|ENCRYPTION_KEY|MONGODB_URI|DATABASE_URL|REDIS_URL|POSTGRES_URL|MYSQL_URL)[A-Z0-9_]*['"]?\s*[:=]\s*)(['"]?)([^\s'"`#,}]+)\2/gim;

/**
 * Scrubs API keys, tokens, DB connection credentials, private keys, JWTs,
 * and sensitive .env key-value assignments before any payload is sent to an LLM.
 */
export function scrubSecrets(input = '') {
  if (!input || typeof input !== 'string') return '';

  let sanitized = input;

  // 1. PEM private keys (multi-line)
  sanitized = sanitized.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    '[REDACTED_SECRET]'
  );

  // 2. Database / queue connection strings containing username:password@
  sanitized = sanitized.replace(
    /((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|mariadb|redis(?:s)?|amqps?):\/\/)([^:\s'"`]+:[^@\s'"`]+)(@)/gi,
    '$1[REDACTED_SECRET]$3'
  );

  // 3. Known provider key/token prefixes
  sanitized = sanitized
    // GitHub PATs / OAuth / App tokens
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{16,}\b/g, '[REDACTED_SECRET]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_SECRET]')
    // Google AI / Gemini / GCP keys
    .replace(/\bAIza[0-9A-Za-z\-_]{25,}\b/g, '[REDACTED_SECRET]')
    .replace(/\bAQ\.[A-Za-z0-9\-_]{20,}\b/g, '[REDACTED_SECRET]')
    // OpenAI / Stripe / Anthropic secret keys
    .replace(/\bsk-(?:proj-|live-|test-|svcacct-|ant-)?[A-Za-z0-9\-_]{20,}\b/g, '[REDACTED_SECRET]')
    // AWS access key IDs
    .replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, '[REDACTED_SECRET]')
    // Slack tokens
    .replace(/\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/g, '[REDACTED_SECRET]')
    // JWTs (header.payload.signature)
    .replace(/\beyJ[A-Za-z0-9\-_]{8,}\.eyJ[A-Za-z0-9\-_]{8,}\.[A-Za-z0-9\-_]{8,}\b/g, '[REDACTED_SECRET]')
    // Authorization Bearer tokens
    .replace(/(\bBearer\s+)([A-Za-z0-9\-._~+/]{16,}=*)/gi, '$1[REDACTED_SECRET]');

  // 4. Sensitive .env / config assignments (preserving variable names, placeholders, and already-scrubbed URIs)
  sanitized = sanitized.replace(SENSITIVE_ENV_KEY_PATTERN, (full, prefix, quote, value) => {
    const cleanVal = String(value || '').trim();
    if (!cleanVal || PLACEHOLDER_VALUE_PATTERN.test(cleanVal)) {
      return full;
    }
    // Credentials inside connection URIs were already scrubbed in step 2; keep protocol/host for docs context
    if (/^(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|mariadb|redis(?:s)?|amqps?):\/\//i.test(cleanVal)) {
      return full;
    }
    // Skip obvious code references like process.env.JWT_SECRET or env.jwtSecret
    if (/^(?:process\.env\.|env\.|req\.|config\.|input\.)/i.test(cleanVal)) {
      return full;
    }
    return `${prefix}${quote}[REDACTED_SECRET]${quote}`;
  });

  return sanitized;
}

/**
 * Scrubs secret values across file diff/content arrays before sending to LLMs.
 */
export function scrubFileEntries(files = []) {
  return files.map((file) => ({
    ...file,
    ...(typeof file.patch === 'string' ? { patch: scrubSecrets(file.patch) } : {}),
    ...(typeof file.content === 'string' ? { content: scrubSecrets(file.content) } : {}),
  }));
}
