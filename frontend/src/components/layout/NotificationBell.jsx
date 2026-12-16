// Bell in the top bar: unread count, the latest notifications, mark as read.
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Megaphone, LifeBuoy, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { timeAgo } from '../../modules/support/supportRoles';

const POLL_MS = 60000;

const iconFor = (n) => (/issue/i.test(n.title) ? LifeBuoy : n.sender ? Megaphone : Info);

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const [tick, setTick] = useState(0);
  const area = useRef(null);

  useEffect(() => {
    let live = true;
    api.get('/notifications?limit=12', user?.token)
      .then((r) => { if (live) setData({ items: r.data || [], unread: r.unread || 0 }); })
      .catch(() => {});
    return () => { live = false; };
  }, [user?.token, tick, open]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), POLL_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!area.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const openItem = (n) => {
    if (!n.isRead) {
      api.patch(`/notifications/${n._id}/read`, {}, user?.token).catch(() => {});
      setData((d) => ({ items: d.items.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)), unread: Math.max(0, d.unread - 1) }));
    }
    setOpen(false);
    navigate(n.link || '/notifications');
  };
  const readAll = () => {
    api.patch('/notifications/read-all', {}, user?.token).catch(() => {});
    setData((d) => ({ items: d.items.map((x) => ({ ...x, isRead: true })), unread: 0 }));
  };

  return (
    <div ref={area} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={data.unread ? `Notifications, ${data.unread} unread` : 'Notifications'}
        aria-expanded={open}
        className="relative text-muted-foreground p-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted/50 transition-colors active:scale-95"
      >
        <Bell className="w-5 h-5" />
        {data.unread > 0 && (
          <span className="absolute top-1.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-stop-500 text-white text-[10px] font-bold leading-[18px] text-center ring-2 ring-white tabular-nums">
            {data.unread > 99 ? '99+' : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" className="fixed sm:absolute inset-x-2 sm:inset-x-auto top-16 sm:top-full sm:right-0 sm:mt-2 sm:w-[380px] bg-white rounded-2xl shadow-[0_20px_50px_-12px_rgba(32,35,90,0.35)] border border-paper-200 z-[60] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 text-white" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
            <div>
              <div className="text-sm font-bold">Notifications</div>
              <div className="text-[11px] text-ink-100">{data.unread ? `${data.unread} unread` : 'All caught up'}</div>
            </div>
            {data.unread > 0 && (
              <button type="button" onClick={readAll} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-white/90 hover:bg-white/10">
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto divide-y divide-paper-100">
            {data.items.length === 0 && <li className="px-4 py-10 text-center text-sm text-paper-500">No notifications yet.</li>}
            {data.items.map((n) => {
              const Icon = iconFor(n);
              const important = /^Important:|^Urgent/.test(n.title) || n.priority === 'HIGH';
              return (
                <li key={n._id}>
                  <button type="button" onClick={() => openItem(n)} className={`w-full flex gap-3 px-4 py-3 text-left hover:bg-paper-50 ${n.isRead ? '' : 'bg-ink-50/40'}`}>
                    <span className={`mt-0.5 h-8 w-8 shrink-0 rounded-xl flex items-center justify-center ${important ? 'bg-stop-50 text-stop-600' : 'bg-ink-50 text-ink-700'}`}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm leading-snug ${n.isRead ? 'text-paper-700' : 'font-semibold text-paper-900'}`}>{n.title}</span>
                      <span className="block text-xs text-paper-500 line-clamp-2 mt-0.5">{n.message}</span>
                      <span className="block text-[11px] text-paper-400 mt-1">{n.sender?.name ? `${n.sender.name} · ` : ''}{timeAgo(n.createdAt)}</span>
                    </span>
                    {!n.isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-ink-600" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => { setOpen(false); navigate('/notifications'); }} className="w-full border-t border-paper-100 py-2.5 text-sm font-semibold text-ink-700 hover:bg-paper-50">
            See all notifications
          </button>
        </div>
      )}
    </div>
  );
}
