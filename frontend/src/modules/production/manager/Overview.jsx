import { useNavigate } from 'react-router-dom';
import { Clock3, RotateCcw, UserRound, AlertTriangle, ShieldCheck, PackageCheck, CalendarClock } from 'lucide-react';
import JobsBoard from '../../../components/dashboard/JobsBoard';
import { STAGES, dueText, clientName } from './prodFormat';
import { productionApi } from '../../../services/api';

const LINE = STAGES.filter((s) => s.key !== 'handed');
const WORK = [
  { kind: 'started', label: 'Printing started' }, { kind: 'photos', label: 'Photos added' }, { kind: 'sent', label: 'Sent to check' }, { kind: 'passed', label: 'Passed the check' },
  { kind: 'redo', label: 'Sent back to redo' }, { kind: 'handed', label: 'Handed to service' }, { kind: 'given', label: 'Jobs given out' }, { kind: 'delays', label: 'Delays marked' },
];
const WORDS = {
  latePath: 'late',
  upcomingNote: 'Still in design',
  upcoming: 'Confirmed orders still in design. They open when the design is finished.',
  noneOwn: 'Start a job nobody has, or transfer one to yourself, and it shows here. Choose Team to see every job.',
  noneTeam: 'Finished designs land here, ready to print.',
  noPeople: 'No printers yet. Ask HR to add staff with the Production Executive role.',
};

// Why a job needs the manager now, most urgent first.
function reasonOf(j) {
  const due = dueText(j);
  if (j.stage === 'qc') return { rank: 0, text: 'Waiting for your check', Icon: ShieldCheck, tone: 'text-gold-800' };
  if (j.late) return { rank: 1, text: due.text, Icon: AlertTriangle, tone: 'text-stop-700' };
  if (j.delayed) return { rank: 2, text: `Delayed: ${j.delayed.reason}`, Icon: Clock3, tone: 'text-gold-800' };
  if (j.rework) return { rank: 3, text: 'Being redone', Icon: RotateCcw, tone: 'text-stop-700' };
  if (j.stage === 'ready') return { rank: 4, text: 'Ready to hand over', Icon: PackageCheck, tone: 'text-go-700' };
  if (j.stage === 'queue' && !j.exec) return { rank: 5, text: 'No printer yet', Icon: UserRound, tone: 'text-gold-800' };
  if (j.dueToday) return { rank: 6, text: 'Due today', Icon: CalendarClock, tone: 'text-gold-800' };
  return null;
}

/** Production at a glance, for the manager's own jobs or the whole team's. */
export default function Overview({ user, jobs, team, upcoming, onOpen, refresh, loading }) {
  const navigate = useNavigate();
  return (
    <JobsBoard user={user} desk="production" jobs={jobs} upcoming={upcoming} team={team} stages={LINE} open={(j) => j.stage !== 'handed'}
      personOf={(j) => j.exec} reasonOf={reasonOf} clientName={clientName} work={WORK} words={WORDS} refresh={refresh} loading={loading}
      activity={(q) => productionApi.activity(q, user?.token)}
      linkFor={(path, own) => `/production/manager/${path}${own ? `?printer=${user?._id}` : ''}`} onGo={navigate}
      onOpen={(j) => onOpen(j, j.stage === 'qc' ? 'check' : undefined)} />
  );
}
