import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import leadApi from '../../../services/lead.api';
import { recordingBlob, downloadRecording } from '../../../services/recording.api';
import { QaReviewModal } from '../components/EnterpriseTelePanels';
import { Phone, Play, Pause, Clock, CheckCircle2, AlertCircle, Filter, Volume2, Star, Download, Loader2 } from 'lucide-react';

/**
 * CallHistory.jsx
 * Telephony Telemetry & Recording Listener Table
 */
export default function CallHistory() {
  const { user } = useAuth();
  const [calls, setCalls] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [playingUrl, setPlayingUrl] = useState(null);
  const [activePlayId, setActivePlayId] = useState(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [qaCall, setQaCall] = useState(null);
  const [audioError, setAudioError] = useState('');
  useEffect(() => () => { if (playingUrl) URL.revokeObjectURL(playingUrl); }, [playingUrl]);

  const canDownload = user && (['ADMIN', 'MD_CEO', 'SALES_MANAGER'].includes(user.role) || user.permissions?.some(p => p.key === 'REPORTS_ACCESS'));

  const fetchHistory = (pg = 1) => {
    if (!user) return;
    setLoading(true);
    leadApi.getCallHistory({ page: pg, limit: 25, status: statusFilter }, user.token)
      .then(res => {
        if (res.success) {
          setCalls(res.calls);
          setPagination(res.pagination);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchHistory(1);
  }, [user, statusFilter]);

  const toggleAudio = async (cl) => {
    if (audioLoading) return;
    setAudioError('');
    setPlayingUrl(null);
    if (activePlayId === cl._id) { setActivePlayId(null); return; }
    setActivePlayId(cl._id); setAudioLoading(true);
    try {
      const { blob } = await recordingBlob(cl._id, user.token);
      setPlayingUrl(URL.createObjectURL(blob));
    } catch (e) {
      setAudioError(e.message); setActivePlayId(null);
    } finally { setAudioLoading(false); }
  };

  const handleDownload = cl => downloadRecording(cl._id, user.token).catch(e => setAudioError(e.message));

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Telephony Call Logs & Recordings</h1>
          <p className="text-xs text-muted-foreground">Audio telemetry and quality assurance review grid.</p>
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-card border rounded-xl px-3 py-2 text-xs font-bold">
          <option value="">All Call Outcomes</option>
          <option value="Connected">Connected</option>
          <option value="Busy">Busy</option>
          <option value="Not Reachable">Not Reachable</option>
        </select>
      </div>

      {audioError && <p role="alert" className="text-sm text-red-600">{audioError}</p>}
      {/* Grid Table */}
      <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-muted/50 border-b text-muted-foreground font-mono">
                <th className="p-3">Timestamp</th>
                <th className="p-3">Caller Agent</th>
                <th className="p-3">Customer Lead</th>
                <th className="p-3">Phone</th>
                <th className="p-3">Status</th>
                <th className="p-3">Duration</th>
                <th className="p-3">Recording QA</th>
                <th className="p-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={8} className="p-8 text-center animate-pulse">Loading Telemetry...</td></tr>
              ) : calls.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No call logs recorded yet.</td></tr>
              ) : (
                calls.map(cl => (
                  <tr key={cl._id} className="hover:bg-muted/20">
                    <td className="p-3 font-mono text-muted-foreground">{new Date(cl.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                    <td className="p-3 font-bold text-foreground">{cl.callerName || 'Executive'}</td>
                    <td className="p-3">
                      <div className="font-bold">{cl.leadId?.companyName || cl.leadId?.contactPerson || 'Customer'}</div>
                      <div className="text-[10px] font-mono text-primary">{cl.leadId?.leadNumber}</div>
                    </td>
                    <td className="p-3 font-mono">{cl.calleePhone}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded font-semibold ${cl.callStatus === 'Connected' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>{cl.provider==='Exotel'&&!cl.providerConfirmed?'Awaiting provider':cl.callStatus}</span></td>
                    <td className="p-3 font-mono font-bold">{cl.durationSeconds}s</td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        {cl.recordingUrl ? (
                          <>
                            <button onClick={() => toggleAudio(cl)} className="p-1.5 rounded-full bg-primary text-primary-foreground hover:scale-105 transition-all">
                              {activePlayId === cl._id ? (
                                audioLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Pause className="h-3 w-3" />
                              ) : (
                                <Play className="h-3 w-3" />
                              )}
                            </button>
                            {canDownload && (
                              <button onClick={() => handleDownload(cl)} title="Download Audio" className="p-1.5 rounded bg-muted hover:bg-muted/80 text-foreground transition-all">
                                <Download className="h-3 w-3" />
                              </button>
                            )}
                          </>
                        ) : null}
                        <button
                          onClick={() => setQaCall(cl)}
                          className="px-2 py-1 rounded bg-amber-500/10 text-amber-600 hover:bg-amber-500/20 text-xs font-semibold flex items-center gap-1"
                        >
                          <Star className="w-3 h-3 fill-current" /> QA Review
                        </button>
                      </div>
                    </td>
                    <td className="p-3 text-muted-foreground max-w-[200px] truncate">{cl.remarks}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {playingUrl && (
        <audio
          autoPlay
          src={playingUrl}
          onWaiting={() => setAudioLoading(true)}
          onCanPlay={() => setAudioLoading(false)}
          onError={() => { setAudioError('This audio format could not be played in this browser.'); setPlayingUrl(null); setActivePlayId(null); setAudioLoading(false); }}
          onEnded={() => { setPlayingUrl(null); setActivePlayId(null); setAudioLoading(false); }}
          controls className="w-full"
        />
      )}
      <QaReviewModal isOpen={!!qaCall} onClose={() => setQaCall(null)} call={qaCall} token={user?.token} />
    </div>
  );
}
