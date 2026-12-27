import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Play } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { API } from './callFormat';

const btn = 'inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-60';

/**
 * Plays and downloads one call recording. The file opens only with the person's login, which an
 * <audio> link cannot send, so it is fetched first and played from memory.
 */
export default function Recording({ call, download = false }) {
  const { user } = useAuth();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const made = useRef('');
  useEffect(() => () => { if (made.current) URL.revokeObjectURL(made.current); }, []);

  if (call.recording === 'waiting') return <span className="text-sm text-paper-500">Recording is on its way</span>;
  if (call.recording === 'gone') return <span className="text-sm text-paper-500">Recording was not received</span>;
  if (call.recording !== 'saved') return null;

  const load = async () => {
    if (made.current) return made.current;
    setBusy(true); setError('');
    try {
      const res = await fetch(`${API}/telecrm/calls/${call.id}/recording`, { headers: { Authorization: `Bearer ${user.token}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'The recording could not be opened.');
      made.current = URL.createObjectURL(await res.blob());
      setUrl(made.current);
      return made.current;
    } catch (e) { setError(e.message); return ''; } finally { setBusy(false); }
  };
  const save = async () => {
    const href = await load();
    if (!href) return;
    const a = document.createElement('a');
    a.href = href; a.download = `call-${call.phone || 'client'}-${String(call.at).slice(0, 10)}`;
    a.click();
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {url
        ? <audio controls autoPlay src={url} className="h-11 w-full min-w-0 max-w-xs" aria-label="Call recording" />
        : <button type="button" onClick={load} disabled={busy} className={btn}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}{busy ? 'Opening…' : 'Listen'}</button>}
      {download && <button type="button" onClick={save} disabled={busy} aria-label="Download recording" className={`${btn} w-11 justify-center !px-0`}><Download className="h-4 w-4" aria-hidden="true" /></button>}
      {error && <span role="alert" className="text-sm text-stop-700">{error}</span>}
    </div>
  );
}
