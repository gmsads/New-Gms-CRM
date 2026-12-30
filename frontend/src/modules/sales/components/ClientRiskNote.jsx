import { AlertTriangle } from 'lucide-react';
import { inr, recordLine } from '../../../utils/settle';

/** On the order form: this client owes money or was settled before. Red stops the order, gold only warns. */
export default function ClientRiskNote({ risk, needsYes }) {
  if (!risk) return null;
  const stop = risk.level === 'stop';
  return (
    <div role="alert" className={`mb-4 flex gap-3 rounded-xl border p-3 text-sm ${stop ? 'border-stop-300 bg-stop-50 text-stop-800' : 'border-gold-200 bg-gold-50 text-gold-900'}`}>
      <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">{stop ? recordLine(risk) : risk.sameName ? 'A client with the same business name has old dues' : `${inr(risk.pending)} is still pending on this client’s running order`}</p>
        <p className="mt-0.5">{needsYes ? 'Send this order for approval. Work starts only after CEO, MD, branch head or Accounts approves.' : stop ? 'Check the old dues before you go on.' : risk.sameName ? 'Check whether it is the same client. You can still enter the order.' : 'You can enter the order. Collect the balance on time.'}</p>
      </div>
    </div>
  );
}
