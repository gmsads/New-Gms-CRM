import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ADMINS } from './payFormat';
import MonthTab from './MonthTab';
import SalariesTab from './SalariesTab';
import AdvancesTab from './AdvancesTab';
import PayTab from './PayTab';
import SettingsTab from './SettingsTab';
import LeavingTab from './LeavingTab';

const TABS = {
  month: ['Monthly salaries', MonthTab], salaries: ['Set salaries', SalariesTab], advances: ['Advances', AdvancesTab], pay: ['Pay', PayTab], leaving: ['People leaving', LeavingTab], settings: ['Settings', SettingsTab],
};

/** HR prepares, Admin approves, Accounts pays. Each sees only their own part; the server checks the same. */
export default function PayrollPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const admin = ADMINS.includes(user?.role);
  const list = admin ? ['month', 'salaries', 'advances', 'pay', 'leaving', 'settings'] : user?.role === 'HR' ? ['month', 'salaries', 'advances', 'leaving', 'settings'] : ['pay', 'advances', 'leaving'];
  const tab = list.includes(params.get('tab')) ? params.get('tab') : list[0];
  const Tab = TABS[tab][1];
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-10">
      <h1 className="font-display text-2xl font-bold text-ink-950 sm:text-3xl">Payroll</h1>
      <div role="tablist" aria-label="Payroll" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {list.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setParams(id === list[0] ? {} : { tab: id })}
            className={`h-11 shrink-0 rounded-xl px-4 text-sm font-semibold ${tab === id ? 'bg-ink-600 text-white' : 'text-paper-700 hover:bg-paper-100'}`}>{TABS[id][0]}</button>
        ))}
      </div>
      <Tab token={user?.token} user={user} admin={admin} month={params.get('month')} setMonth={(m) => setParams({ month: m }, { replace: true })} goTo={(id) => setParams({ tab: id })} />
    </div>
  );
}
