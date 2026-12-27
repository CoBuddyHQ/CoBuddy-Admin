import { validatePublicApiUrl } from './production-config.mjs';

try {
  // Vercel supplies the target environment before the build. Deliberately do not
  // load local .env files or require secrets from the separately hosted backend.
  validatePublicApiUrl(process.env.NEXT_PUBLIC_API_URL);
  const mapsFlag = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_ENABLED || '').trim().toLowerCase();
  if (mapsFlag && mapsFlag !== 'true' && mapsFlag !== 'false') {
    throw new Error(
      `Invalid NEXT_PUBLIC_GOOGLE_MAPS_ENABLED="${mapsFlag}". Expected "true" or "false".`,
    );
  }
  console.log(`Vercel frontend configuration passed (Node ${process.version}).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
