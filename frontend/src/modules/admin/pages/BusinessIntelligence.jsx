import React from 'react';
import { IndianRupee, ShoppingBag, Clock, ShieldCheck, RefreshCw } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { formatINRConcise } from '../../../utils/numberFormatters';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { ChartCard, ChartTooltip, RankedBars, FigureStrip } from '../../../components/ui/viz';
import { SERIES, INK, axisTick, gridProps } from '../../../components/ui/vizTokens';

const inr = (v) => `₹${Math.round(v || 0).toLocaleString('en-IN')}`;

const BusinessIntelligence = () => {
  const { data: apiData, loading, refetch } = useApi('/analytics/stats');
  const stats = apiData?.data || {};
  const f = stats.financials || {};

  if (loading && !apiData) return <div className="flex h-96 items-center justify-center"><RefreshCw className="h-6 w-6 animate-spin text-ink-600" /></div>;

  const clients = (stats.clients || []).map((c) => ({ key: c._id, label: c._id || 'Unnamed client', value: c.revenue || 0, display: formatINRConcise(c.revenue || 0), sub: c.orders != null ? `${c.orders} ${c.orders === 1 ? 'order' : 'orders'}` : undefined }));
  const channels = (stats.platformBreakdown || []).map((r) => ({ key: r.platform, label: r.platform || 'Unknown', value: r.leads || 0 })).sort((a, b) => b.value - a.value);

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] leading-tight text-paper-900">Business intelligence</h1>
          <p className="text-sm text-paper-500 mt-1">Sales, collections and where leads come from, across all time.</p>
        </div>
        <button onClick={refetch} className="btn-icon-sm h-10 px-4 rounded-xl border border-paper-200 bg-white text-sm font-medium text-paper-800 hover:bg-paper-50 flex items-center gap-2 shrink-0">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      <FigureStrip items={[
        { label: 'Total sales', icon: IndianRupee, value: formatINRConcise(f.totalSales || 0), note: 'order value booked' },
        { label: 'Orders', icon: ShoppingBag, value: (f.orderCount || 0).toLocaleString('en-IN'), note: 'all orders' },
        { label: 'Still to collect', icon: Clock, value: formatINRConcise(f.totalPending || 0), note: 'balance due on orders' },
        { label: 'Waiting for approval', icon: ShieldCheck, value: (stats.pendingApprovals || 0).toLocaleString('en-IN'), note: 'need a decision' },
      ]} />

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
        <ChartCard className="lg:col-span-3" title="Revenue by month" subtitle="Order value booked in each of the last months">
          <div className="h-64 -ml-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.monthlyTrends || []} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="name" axisLine={{ stroke: INK.axis }} tickLine={false} tick={axisTick} />
                <YAxis axisLine={false} tickLine={false} width={52} tick={axisTick} tickFormatter={(v) => formatINRConcise(v)} />
                <Tooltip cursor={{ fill: '#F2F3FB' }} content={<ChartTooltip format={inr} extra={(d) => d?.orders != null && <div className="mt-1 text-paper-500">{d.orders} orders</div>} />} />
                <Bar dataKey="revenue" name="Revenue" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard className="lg:col-span-2" title="Top clients" subtitle="Revenue by client, highest first">
          <RankedBars rows={clients} empty="No client revenue yet." />
        </ChartCard>
      </div>

      <ChartCard title="Leads by channel" subtitle="Where new leads were captured">
        <RankedBars rows={channels} color={SERIES[2]} empty="No leads captured yet." />
      </ChartCard>
    </div>
  );
};

export default BusinessIntelligence;
