import { useNavigate } from 'react-router-dom';
import { Clock3, AlertTriangle, CalendarClock, PenLine, Inbox } from 'lucide-react';
import JobsBoard from '../../../components/dashboard/JobsBoard';
import TodayWorkWidget from '../../../components/widgets/TodayWorkWidget';
import { STAGES, dueText, clientName, isToday, visitText } from './svcFormat';
import { serviceApi } from '../../../services/api';

const LINE = STAGES.filter((s) => s.key !== 'done');
const WORK = [
  { kind: 'booked', label: 'Visits booked' }, { kind: 'moved', label: 'Visits moved' }, { kind: 'started', label: 'Work started' }, { kind: 'photos', label: 'Photos added' },
  { kind: 'signoff', label: 'Sign-offs asked' }, { kind: 'closed', label: 'Jobs closed' }, { kind: 'given', label: 'Jobs given out' }, { kind: 'delays', label: 'Delays marked' },
];
const WORDS = {
  latePath: 'overdue',
  upcomingNote: 'In design or printing',
  upcoming: 'Still in design or printing. They open when printing is finished.',
  noneOwn: 'Book a visit with yourself as the fitter and it shows here. Choose Team to see every job.',
  noneTeam: 'Jobs open here when printing is finished and checked.',
  noPeople: 'No service executives yet. Ask HR to add staff with the Service Executive role.',
};

// Why a job needs the manager now, most urgent first.
function reasonOf(j) {
  if (j.stage === 'signoff') return { rank: 0, text: 'Waiting for client sign-off', Icon: PenLine, tone: 'text-go-700' };
  if (j.late) return { rank: 1, text: dueText(j).text, Icon: AlertTriangle, tone: 'text-stop-700' };
  if (j.delayed) return { rank: 2, text: `Delayed: ${j.delayed.reason}`, Icon: Clock3, tone: 'text-gold-800' };
  if (j.stage === 'waiting') return { rank: 3, text: 'Book the visit', Icon: Inbox, tone: 'text-gold-800' };
  if (isToday(j.schedule)) return { rank: 4, text: visitText(j.schedule), Icon: CalendarClock, tone: 'text-ink-700' };
  if (j.dueToday) return { rank: 5, text: 'Due today', Icon: CalendarClock, tone: 'text-gold-800' };
  return null;
}

/** Service at a glance, for the manager's own jobs or the whole team's. */
export default function ServiceOverview({ user, jobs, team, upcoming, onOpen, refresh, loading }) {
  const navigate = useNavigate();
  return (
    <JobsBoard user={user} desk="service" jobs={jobs} upcoming={upcoming} team={team} stages={LINE} open={(j) => j.stage !== 'done'}
      personOf={(j) => j.fitter} reasonOf={reasonOf} clientName={clientName} work={WORK} words={WORDS} refresh={refresh} loading={loading}
      activity={(q) => serviceApi.activity(q, user?.token)}
      linkFor={(path, own) => `/service/manager/${path}${own ? '?who=me' : ''}`} onGo={navigate} onOpen={onOpen} extra={<TodayWorkWidget />} />
  );
}
