import 'dotenv/config';

// Runs before each e2e file imports AppModule (throttle settings are read at import time).
// Rate limiting is covered by its own config; disable it so many logins don't hit 429.
process.env.THROTTLE_DISABLED = 'true';

for (const key of ['DATABASE_URL', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD']) {
  if (!process.env[key]) {
    throw new Error(`${key} must be set (backend/.env or CI env) to run e2e tests`);
  }
}
