// The environment an agent starts with. The owner's own credentials never reach it:
// anything that looks like a token, key, password or cloud credential is dropped.
// The agent's own sign-in variables, which it needs to reach its model, are the only
// exception, and the adapter names them. So are values that hold a password in an
// address, database settings, and NODE_OPTIONS, which could load code into an agent
// that runs on Node.

const CREDENTIAL = [
  /TOKEN/i,
  /SECRET/i,
  /PASSW(OR)?D/i,
  /CREDENTIAL/i,
  /(^|_)API_?KEY$/i,
  /(^|_)KEY$/i,
  /^AWS_/i,
  /^AZURE_/i,
  /^GOOGLE_APPLICATION_CREDENTIALS$/i,
  /^GH_/i,
  /^GITHUB_/i,
  /^NPM_CONFIG__?AUTH/i,
  /^NODE_AUTH/i,
  /^ANTHROPIC_/i,
  /^CLAUDE_CODE_/i,
  /^SSH_AUTH_SOCK$/i,
  /DATABASE/i,
  /CONNECTION_?STRING/i,
  /(^|_)DSN$/i,
  /^NODE_OPTIONS$/i,
  /(^|_)AUTH(_|$)/i,
  /(^|_)PWD$/i,
  /(^|_)PASS$/i,
  /HEADERS?$/i,
];

/** A value with a sign-in in a web address (https://user:pass@host, https://token@host) or a key in its query. */
const CREDENTIAL_VALUE = /[a-z][\w+.-]*:\/\/[^\s/@]+@|[?&](access_?token|token|key|api_?key|sig|signature|password|secret)=/i;

export function isCredentialName(name) {
  return CREDENTIAL.some((pattern) => pattern.test(name));
}

/**
 * Copy `env` without credentials, keeping only the names in `keep`, then apply
 * `extra`. Returns the new environment and the names that were dropped.
 */
export function agentEnv(env, { keep = [], extra = {} } = {}) {
  const kept = new Set(keep.map((name) => name.toUpperCase()));
  const result = {};
  const dropped = [];
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if ((isCredentialName(name) || CREDENTIAL_VALUE.test(value)) && !kept.has(name.toUpperCase())) {
      dropped.push(name);
      continue;
    }
    result[name] = value;
  }
  // On Windows variable names are case-insensitive: replace any spelling of a name.
  for (const [name, value] of Object.entries(extra)) {
    for (const existing of Object.keys(result)) {
      if (existing.toUpperCase() === name.toUpperCase()) delete result[existing];
    }
    result[name] = value;
  }
  return { env: result, dropped };
}
