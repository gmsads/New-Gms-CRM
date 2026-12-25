import { useEffect, useState } from 'react';
import leadApi from '../../services/lead.api';
import { LEAD_SOURCES } from './leadSources';

const NONE = { aiCalls: false, sources: [] };

/** What the admin connected in Settings > Integrations, as far as the lead screens need it. */
export default function useConnected(token) {
  const [got, setGot] = useState(NONE);
  useEffect(() => {
    let live = true;
    if (token) leadApi.getConnected(token).then((r) => { if (live) setGot(r.data || NONE); }, () => {});
    return () => { live = false; };
  }, [token]);
  return { aiCalls: got.aiCalls, sources: [...new Set([...LEAD_SOURCES, ...got.sources])] };
}
