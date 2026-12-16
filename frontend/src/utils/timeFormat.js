// Shows a stored time the same way everywhere: "15:00" and "03:00 PM" both become "03:00 PM".
export function formatTime12(value) {
  if (!value) return '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
  if (!m) return String(value);
  const h = Number(m[1]);
  if (h > 23) return String(value);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${m[2]} ${suffix}`;
}
