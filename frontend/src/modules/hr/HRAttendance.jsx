import React, { useState } from 'react';
import { Calendar as CalendarIcon, Clock, CheckCircle, AlertTriangle, AlertCircle } from 'lucide-react';
import useApi from '../../hooks/useApi';
import Badge from '../../components/ui/Badge';
import EmptyState from '../../components/ui/EmptyState';

const HRAttendance = () => {
  const [activeView, setActiveView] = useState('attendance');
  const dayParts = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = `${dayParts.find(p => p.type === 'year').value}-${dayParts.find(p => p.type === 'month').value}-${dayParts.find(p => p.type === 'day').value}`;
  
  const { data: attData, loading: attLoading, error: attError } = useApi(`/attendance?date=${today}`);
  const { data: leaveData, loading: leaveLoading, error: leaveError, refetch: refetchLeaves } = useApi('/leaves?status=PENDING');
  const { request } = useApi();

  const attendanceRecords = attData?.records || attData?.attendance || (Array.isArray(attData) ? attData : []);
  const leaves = leaveData?.leaves || (Array.isArray(leaveData) ? leaveData : []);

  const handleLeaveAction = async (id, action) => {
    try {
      await request('PUT', `/leaves/${id}/hr-review`, { action: action.toUpperCase() });
      refetchLeaves();
    } catch (e) { alert(e.message); }
  };

  // The attendance service records punctuality against the employee's branch schedule.
  const present = attendanceRecords.filter(r => ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME'].includes(r.status)).length;
  const lateLogins = attendanceRecords.filter(r => Number(r.lateMinutes) > 0 || r.onTime === false).length;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Attendance & Leaves</h2>
          <p className="text-muted-foreground text-sm">Monitor daily attendance, working hours, and leave requests.</p>
        </div>
        <div className="flex bg-muted/50 p-1 rounded-lg border">
          <button onClick={() => setActiveView('attendance')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeView === 'attendance' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Today's Attendance</button>
          <button onClick={() => setActiveView('leaves')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeView === 'leaves' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>Leave Requests {leaves.length > 0 && <span className="ml-1.5 inline-flex items-center justify-center bg-red-100 text-red-600 rounded-full h-5 w-5 text-[10px]">{leaves.length}</span>}</button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-1">Present Today</p>
            <h3 className="text-2xl font-bold">{attLoading || attError ? '—' : present}</h3>
          </div>
          <div className="h-10 w-10 rounded-full bg-green-100 flex items-center justify-center text-green-600">
            <CheckCircle className="h-5 w-5" />
          </div>
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-1">Late Logins</p>
            <h3 className="text-2xl font-bold text-yellow-600">{attLoading || attError ? '—' : lateLogins}</h3>
          </div>
          <div className="h-10 w-10 rounded-full bg-yellow-100 flex items-center justify-center text-yellow-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-1">Pending Leaves</p>
            <h3 className="text-2xl font-bold">{leaveLoading || leaveError ? '—' : leaves.length}</h3>
          </div>
          <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
            <CalendarIcon className="h-5 w-5" />
          </div>
        </div>
      </div>

      {activeView === 'attendance' && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="p-4 border-b bg-muted/10 flex items-center justify-between">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" /> Today's Log ({new Date().toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })})
            </h3>
          </div>
          {attLoading ? <div className="p-8 text-center text-muted-foreground">Loading...</div> : attError ? <div className="p-4 text-red-500">{attError}</div> : attendanceRecords.length === 0 ? (
            <EmptyState icon={CalendarIcon} title="No records" description="Attendance hasn't been marked yet today." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-muted-foreground bg-muted/30 border-b">
                  <tr>{['Employee','Status','Login Time','Logout Time','Hours Logged'].map(h => <th key={h} className="px-5 py-3 text-left font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {attendanceRecords.map((r, i) => (
                    <tr key={r._id || i} className="hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-4 font-medium">{r.employee?.name || r.employeeName || '—'}</td>
                      <td className="px-5 py-4"><Badge value={r.status} /></td>
                      <td className="px-5 py-4 font-mono text-xs">{r.loginTime || '—'}</td>
                      <td className="px-5 py-4 font-mono text-xs">{r.logoutTime || '—'}</td>
                      <td className="px-5 py-4">
                        {Number.isFinite(r.workHours) && r.workHours >= 0 ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-md bg-green-50 text-green-700 text-xs font-semibold">
                            {r.workHours.toFixed(2)} hrs
                          </span>
                        ) : <span className="text-muted-foreground text-xs">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeView === 'leaves' && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="p-4 border-b bg-muted/10 flex items-center justify-between">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-500" /> Pending Leave Approvals
            </h3>
          </div>
          {leaveLoading ? <div className="p-8 text-center text-muted-foreground">Loading...</div> : leaveError ? <div className="p-4 text-red-500">{leaveError}</div> : leaves.length === 0 ? (
            <EmptyState icon={CheckCircle} title="All Caught Up" description="No pending leave requests awaiting approval." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-muted-foreground bg-muted/30 border-b">
                  <tr>{['Employee','Type','Duration','Reason','Actions'].map(h => <th key={h} className="px-5 py-3 text-left font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {leaves.map(l => (
                    <tr key={l._id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-4 font-medium">{l.employee?.name || '—'}</td>
                      <td className="px-5 py-4 text-xs font-mono">{l.leaveType || l.type}</td>
                      <td className="px-5 py-4 text-xs">
                        <div className="text-foreground">{l.fromDate ? new Date(l.fromDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</div>
                        <div className="text-muted-foreground mt-0.5">to {l.toDate ? new Date(l.toDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'} ({l.totalDays} days)</div>
                      </td>
                      <td className="px-5 py-4 max-w-[200px] truncate text-muted-foreground">{l.reason || '—'}</td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button onClick={() => handleLeaveAction(l._id, 'approve')} className="px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-md text-xs font-medium transition-colors shadow-sm">Approve</button>
                          <button onClick={() => handleLeaveAction(l._id, 'reject')} className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-md text-xs font-medium transition-colors shadow-sm">Reject</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default HRAttendance;
