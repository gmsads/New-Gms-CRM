import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

const VIEWS = ['own', 'team'];
const keyFor = (id) => `gms_dash_view_${id || 'me'}`;
const saved = (id) => { try { return localStorage.getItem(keyFor(id)); } catch { return null; } };

/**
 * Which dashboard a manager is looking at: 'own' or 'team'. Kept in the address (?view=own) so
 * Back returns to the same one, and remembered per person for the next visit. Starts on Team.
 */
export default function useDashScope(userId) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const kept = saved(userId);
  const scope = VIEWS.includes(asked) ? asked : VIEWS.includes(kept) ? kept : 'team';

  const setScope = useCallback((next) => {
    try { localStorage.setItem(keyFor(userId), next); } catch { /* private browsing: the address still keeps it */ }
    setParams((old) => { const p = new URLSearchParams(old); p.set('view', next); return p; }, { replace: true });
  }, [setParams, userId]);

  return [scope, setScope];
}
