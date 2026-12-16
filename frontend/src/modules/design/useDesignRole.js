// What the signed-in person may do in design: manage the team, change rules, hand over work.
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { designJobApi } from '../../services/api';

// Last answer per user, so the menu and pages don't flash while it loads again.
const cache = new Map();

export default function useDesignRole(reloadKey = 0, enabled = true) {
  const { user } = useAuth();
  const userKey = String(user?._id || '');
  const [state, setState] = useState(() => ({ data: cache.get(userKey) || null, error: '' }));
  useEffect(() => {
    if (!enabled || !user?.token) return undefined;
    let live = true;
    designJobApi.me(user.token)
      .then((r) => { cache.set(userKey, r.data); if (live) setState({ data: r.data, error: '' }); })
      .catch((e) => { if (live) setState((s) => ({ ...s, error: e.message })); });
    return () => { live = false; };
  }, [userKey, user?.token, enabled, reloadKey]);
  return state;
}
