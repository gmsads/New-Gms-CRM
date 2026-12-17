import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

/**
 * After a 6-digit PIN code is typed, lists the areas / villages under it. Picking one calls
 * onPick({ area, taluk, district, state, pincode }) so the form can fill the address; the user
 * then only types the door / plot number.
 */
export default function PincodePlaces({ pincode, value = '', onPick, disabled = false, className = '' }) {
  const { user } = useAuth();
  const pin = String(pincode || '').replace(/\D/g, '');
  const [res, setRes] = useState({ pin: '', data: null, error: '' });

  useEffect(() => {
    if (pin.length !== 6 || !user?.token) return undefined;
    let live = true;
    api.get(`/pincode/${pin}`, user.token)
      .then((r) => { if (live) setRes({ pin, data: r.data, error: '' }); })
      .catch((e) => { if (live) setRes({ pin, data: null, error: e.message || 'PIN code not found.' }); });
    return () => { live = false; };
  }, [pin, user?.token]);

  if (pin.length !== 6) return null;
  const loading = res.pin !== pin;
  const places = !loading && res.data ? res.data.places : [];

  const pick = (name) => {
    const p = places.find((x) => x.name === name);
    if (!p) return;
    onPick({ area: p.name, taluk: p.taluk, district: p.district, state: res.data.state, pincode: pin });
  };

  return (
    <div className={className}>
      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
        <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Area / village
      </label>
      {loading ? (
        <div className="h-9 w-full animate-pulse rounded border border-slate-200 bg-slate-100" />
      ) : res.error ? (
        <p className="py-2 text-xs text-amber-700">{res.error} Type the address by hand.</p>
      ) : (
        <select
          value={places.some((p) => p.name === value) ? value : ''}
          onChange={(e) => pick(e.target.value)}
          disabled={disabled}
          className="h-9 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-600 disabled:bg-slate-100"
        >
          <option value="">{places.length} place{places.length === 1 ? '' : 's'} in {pin}: pick one</option>
          {places.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.taluk})</option>)}
        </select>
      )}
    </div>
  );
}
