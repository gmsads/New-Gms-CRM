// The API's address. In production the website and the API live on different hosts
// (crm.… and api.…), so never call a bare '/api/...' path: always build it from this.
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

/** apiUrl('/products?x=1') -> 'https://api.…/api/products?x=1' */
export const apiUrl = (path) => `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
