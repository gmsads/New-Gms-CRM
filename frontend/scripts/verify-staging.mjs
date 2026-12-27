// Prevent Vite staging builds that accidentally target the production API.
let url;
try { url = new URL(process.env.VITE_API_URL); } catch {
  throw new Error('VITE_API_URL must be an isolated staging API URL');
}
if (url.protocol !== 'https:' ||
    !url.hostname.startsWith('gms-crm-staging-api') ||
    !url.hostname.endsWith('.onrender.com') ||
    url.pathname !== '/api' || url.search || url.hash || url.username || url.password || url.port) {
  throw new Error('VITE_API_URL must target the staging Render API at /api');
}
