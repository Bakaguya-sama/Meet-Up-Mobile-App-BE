// Jest integration tests run locally from `.env`; they never load `.env.production`.
// Override inherited shell/IDE values so DATABASE_URL and REDIS_URL are exactly
// the local values selected by the developer in this repository.
import { config } from 'dotenv';

config({ path: '.env', override: true, quiet: true });

// Explicit override for isolated test infrastructure used by the preference gate.
if (process.env.PREFERENCE_TEST_DATABASE_URL)
  process.env.DATABASE_URL = process.env.PREFERENCE_TEST_DATABASE_URL;
if (process.env.PREFERENCE_TEST_REDIS_URL)
  process.env.REDIS_URL = process.env.PREFERENCE_TEST_REDIS_URL;
