import { Link } from 'react-router-dom';
import DateInput from '../../components/ui/DateInput';
import { Field } from '../finance/components/money';
import { inputCls, useBankAccounts } from '../finance/components/moneyUtils';
import { istToday } from './payFormat';

const METHODS = ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'];

/** Which account the money left (or, with `received`, came into), how and when. It goes into the cash book by itself. */
export default function PaidFrom({ token, value, onChange, received }) {
  const accounts = useBankAccounts(token);
  const live = (accounts || []).filter((a) => a.isActive !== false);
  const set = (p) => onChange({ ...value, ...p });
  if (accounts && !live.length) return <p className="text-sm text-paper-700">First add the bank account or cash box it is {received ? 'paid into' : 'paid from'}, under <Link to="/finance/banks" className="font-semibold underline">Bank accounts</Link>.</p>;
  return (
    <div className="space-y-4">
      <Field label={received ? 'Received in' : 'Paid from'}><select required className={inputCls} value={value.account} onChange={(e) => set({ account: e.target.value })}><option value="">Pick an account</option>{live.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="How"><select className={inputCls} value={value.method} onChange={(e) => set({ method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Date"><DateInput aria-label="Date paid" max={istToday()} value={value.date} onChange={(e) => set({ date: e.target.value })} className={inputCls} /></Field>
      </div>
      <p className="text-sm text-paper-600">This only records the payment and adds it to the cash book.{received ? '' : ' It does not send any money.'}</p>
    </div>
  );
}
