// Turns a server file path like /uploads/users/profiles/x.jpg into a full URL.
const apiBase = () => {
  let url = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  if (url === '/api') url = 'http://localhost:5000/api';
  if (url.startsWith('/')) url = window.location.origin + url;
  return url.replace(/\/api\/?$/, '');
};

export const assetUrl = (path) => {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  return `${apiBase()}${path.startsWith('/') ? '' : '/'}${path}`;
};

export const initialsOf = (name) =>
  (name || '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'U';
