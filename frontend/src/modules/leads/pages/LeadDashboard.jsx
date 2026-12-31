import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import leadApi from '../../../services/lead.api';
import { CeoFunnelWidget, EnterpriseConfigModal } from '../components/EnterpriseTelePanels';
import { RankedBars } from '../../../components/ui/viz';
import { talkLine } from '../../calls/callFormat';
import { Users, PhoneCall, CheckCircle2, Clock, Flame, Megaphone, Activity, TrendingUp, AlertCircle, Settings } from 'lucide-react';

/**
 * LeadDashboard.jsx
 * Admin & Manager KPI Dashboard specifically for Lead Management.
 */
export default function LeadDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [topExecs, setTopExecs] = useState([]);
  const [pipeline, setPipeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showConfigModal, setShowConfigModal] = useState(false);

  useEffect(() => {
    if (!user) return;
    leadApi.getDashboard(user.token)
      .then(res => {
        if (res.success) {
          setStats(res.stats);
          setTopExecs(res.topExecs || []);
          setPipeline(res.pipeline || []);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [user]);

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground animate-pulse">Loading Lead Analytics...</div>;
  }

  const cards = [
    { label: 'Total Leads Pool', value: stats?.totalLeads || 0, icon: Users, color: 'text-blue-500 bg-blue-500/10' },
    { label: "Today's New Leads", value: stats?.todayLeads || 0, icon: TrendingUp, color: 'text-emerald-500 bg-emerald-500/10' },
    { label: "Today's Tele Calls", value: stats?.todayCalls || 0, note: stats?.noResultCalls ? `${stats.noResultCalls} with no result saved` : '', icon: PhoneCall, color: 'text-purple-500 bg-purple-500/10' },
    { label: 'Connected Calls', value: stats?.connectedCalls || 0, icon: CheckCircle2, color: 'text-teal-500 bg-teal-500/10' },
    { label: 'Busy / Waiting', value: stats?.busyCalls || 0, icon: Clock, color: 'text-amber-500 bg-amber-500/10' },
    { label: 'Not Picked Up', value: stats?.notConnectedCalls || 0, icon: AlertCircle, color: 'text-rose-500 bg-rose-500/10' },
    { label: 'Interested Leads', value: stats?.interestedLeads || 0, icon: Flame, color: 'text-amber-600 bg-amber-600/10' },
    { label: 'Converted to Prospect', value: stats?.convertedLeads || 0, icon: Activity, color: 'text-emerald-600 bg-emerald-600/10' },
  ];

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 w-full sm:flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight truncate">Lead Management & Tele Sales Dashboard</h1>
          <p className="text-xs text-muted-foreground break-words">Real-time enterprise acquisition KPIs and calling telemetry.</p>
        </div>
        <button
          onClick={() => setShowConfigModal(true)}
          className="btn-icon-sm w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 shadow-sm flex items-center justify-center gap-1.5 shrink-0"
        >
          <Settings className="w-4 h-4" /> Enterprise Rules
        </button>
      </div>

      <CeoFunnelWidget token={user?.token} />

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {cards.map((c, i) => (
          <div key={i} className="bg-card border border-border rounded-xl p-4 shadow-sm flex items-center justify-between min-w-0 gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-muted-foreground uppercase truncate">{c.label}</p>
              <h3 className="text-xl sm:text-2xl font-black text-foreground mt-1 font-mono truncate">{c.value}</h3>
              {c.note && <p className="mt-0.5 text-xs text-muted-foreground">{c.note}</p>}
            </div>
            <div className={`p-3 rounded-xl ${c.color} shrink-0`}>
              <c.icon className="h-6 w-6" />
            </div>
          </div>
        ))}
      </div>

      {/* Leaderboard & Campaign Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0">
        <div className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-base flex items-center gap-2">
            🏆 Top Performing Sales Executives
          </h3>
          <div className="space-y-3">
            {topExecs.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">No telecalling activity recorded today.</p>
            ) : (
              topExecs.map((ex, idx) => (
                <div key={idx} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-muted/40 p-3 rounded-lg text-sm">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-primary">#{idx + 1}</span>
                    <span className="font-bold">{ex.callerName || 'Sales Executive'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span>{ex.callsCount} {ex.callsCount === 1 ? 'call' : 'calls'}, {ex.connectedCount} picked up</span>
                    <span className="font-bold text-emerald-700">Talk time: {talkLine({ talk: ex.talkTimeSeconds, timed: ex.timedCalls, about: ex.aboutSeconds, picked: ex.connectedCount })}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-4">
          <h3 className="font-bold text-base flex items-center gap-2">
            📢 Leads by status
          </h3>
          <RankedBars rows={pipeline.map((s) => ({ key: s.status, label: s.status, value: s.count }))} empty="No leads yet." />
        </div>
      </div>

      <EnterpriseConfigModal isOpen={showConfigModal} onClose={() => setShowConfigModal(false)} token={user?.token} />
    </div>
  );
}
