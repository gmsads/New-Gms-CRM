// The one way to call a client from any screen. CallHost (in Layout) does the work:
// it uses the company number when that is connected, and the person's own phone when it is not.
export const CALL_EVENT = 'gms:call';
export const CALL_DONE_EVENT = 'gms:call-done';
export const DIALPAD_EVENT = 'gms:dialpad';

/** Last 10 digits, or '' when it is not an Indian phone number. */
export const tenDigits = (v) => {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^(00)?91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
  return d.length === 10 ? d : '';
};

/** call: { phone, name?, lead? }. With `lead`, the lead's result form opens after the call. */
export function openCall(call) {
  const phone = String(call?.phone ?? '').trim();
  if (!phone) return;
  const ev = new CustomEvent(CALL_EVENT, { detail: { ...call, phone }, cancelable: true });
  // CallHost cancels the event when it takes the call. Outside the CRM layout nobody does.
  if (window.dispatchEvent(ev)) window.location.href = `tel:${phone}`;
}

/** Call a list one after the other. The person presses Call each time. */
export const openCallList = (leads) => window.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: { list: leads }, cancelable: true }));
export const openDialpad = () => window.dispatchEvent(new Event(DIALPAD_EVENT));

/** For <a href="tel:..." onClick={dial}>: long press and copy still work, a click calls through the CRM. */
export function dial(e) {
  e.preventDefault();
  openCall({ phone: decodeURIComponent(e.currentTarget.getAttribute('href').slice(4)) });
}
