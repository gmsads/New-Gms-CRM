// "Add integration": everything that can be connected, with search and categories.
import { useState } from 'react';
import { Check, Search } from 'lucide-react';
import { CATEGORIES, PRESETS, WORDS } from './brands';
import { input } from './look';
import { Dialog, Tile } from './ui';

export default function Gallery({ items, onPick, onClose }) {
  const [text, setText] = useState('');
  const [group, setGroup] = useState('all');
  const all = [...items.filter((i) => !['own', 'later'].includes(i.group)), ...PRESETS];
  const word = text.trim().toLowerCase();
  const found = all.filter((i) => (group === 'all' || i.group === group) && `${i.title} ${i.desc} ${WORDS[i.provider || i.preset] || ''}`.toLowerCase().includes(word));
  const blank = PRESETS.find((p) => p.preset === 'blank');
  const list = found.length ? found : [{ ...blank, desc: 'Not in the list? Any service with a web address and a key can be connected here.' }];

  return (
    <Dialog wide title="Add integration" onClose={onClose}>
      <div className="space-y-3">
        <label className="relative block">
          <span className="sr-only">Search integrations</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search, for example Razorpay" className={`${input} pl-10`} />
        </label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Category">
          {CATEGORIES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={group === id} onClick={() => setGroup(id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${group === id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{label}</button>
          ))}
        </div>
      </div>
      <p className="sr-only" role="status">{found.length} found</p>
      {!found.length && <p className="text-sm text-slate-600">Nothing in the list matches “{text.trim()}”.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((i) => {
          const on = i.provider && i.status !== 'NOT_CONNECTED';
          return (
            <li key={i.provider || i.preset}>
              <button type="button" onClick={() => onPick(i)} className="flex h-full w-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                <Tile item={i} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 font-semibold text-slate-900">{i.title}{on && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><Check className="h-3.5 w-3.5" aria-hidden="true" />Added</span>}</span>
                  <span className="mt-0.5 block text-sm text-slate-600">{i.desc}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-slate-600">Services that only allow “Sign in with your account”, without a key or a webhook link, cannot be connected directly. Use Zapier, Make or Pabbly Connect in between.</p>
    </Dialog>
  );
}
