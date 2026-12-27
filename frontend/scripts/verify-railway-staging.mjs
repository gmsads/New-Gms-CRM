// Build must have a Railway staging deployment source and API URL.
const env = process.env;
if (env.RAILWAY_GIT_BRANCH !== 'staging' || env.RAILWAY_ENVIRONMENT_NAME !== 'gms-crm-staging') {
  throw new Error('Only the Railway staging branch/environment can build this image');
}
if (!/^[a-z0-9-]+\.up\.railway\.app$/.test(env.RAILWAY_PUBLIC_DOMAIN || '') ||
    env.VITE_API_URL !== 'https://' + env.RAILWAY_PUBLIC_DOMAIN + '/api') {
  throw new Error('Frontend must use the isolated Railway staging API');
}
