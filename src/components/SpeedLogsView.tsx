import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { CollisionAlertLog, SpeedViolation, TopSpeedLog } from '../types';

interface SpeedLogsViewProps {
  topSpeedLogs: TopSpeedLog[];
  speedViolations: SpeedViolation[];
  collisionAlerts: CollisionAlertLog[];
}

type LogTab = 'top_speeds' | 'violations' | 'tti_alerts';

export const SpeedLogsView: React.FC<SpeedLogsViewProps> = ({
  topSpeedLogs,
  speedViolations,
  collisionAlerts,
}) => {
  const [tab, setTab] = useState<LogTab>('top_speeds');
  const [search, setSearch] = useState('');

  const filteredTopSpeeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topSpeedLogs
      .filter((l) => !q || l.deviceLabel.toLowerCase().includes(q) || l.zoneName.toLowerCase().includes(q))
      .sort((a, b) => b.speedKmh - a.speedKmh);
  }, [topSpeedLogs, search]);

  const filteredViolations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return speedViolations
      .filter((v) => !q || v.deviceLabel.toLowerCase().includes(q) || v.zoneName.toLowerCase().includes(q))
      .sort((a, b) => b.timestampMs - a.timestampMs);
  }, [speedViolations, search]);

  const filteredTTI = useMemo(() => {
    const q = search.trim().toLowerCase();
    return collisionAlerts
      .filter((c) => !q || c.intersectionName.toLowerCase().includes(q) || c.vehicleSummary.toLowerCase().includes(q))
      .sort((a, b) => b.timestampMs - a.timestampMs);
  }, [collisionAlerts, search]);

  const exportCsv = () => {
    let header = '';
    let rows: string[] = [];

    if (tab === 'top_speeds') {
      header = 'Timestamp,Device,Zone,Speed_kmh,Simulated';
      rows = filteredTopSpeeds.map(
        (l) =>
          `"${new Date(l.timestampMs).toISOString()}","${l.deviceLabel}","${l.zoneName}",${l.speedKmh.toFixed(1)},${l.isSimulated}`
      );
    } else if (tab === 'violations') {
      header = 'Timestamp,Device,Zone,Peak_kmh,Limit_kmh,Duration_s,Acknowledged';
      rows = filteredViolations.map(
        (v) =>
          `"${new Date(v.timestampMs).toISOString()}","${v.deviceLabel}","${v.zoneName}",${v.peakKmh.toFixed(1)},${v.limitKmh},${v.durationSec.toFixed(1)},${v.acknowledged}`
      );
    } else {
      header = 'Timestamp,Intersection,Type,Vehicles,MinTTI_s,MaxDeltaTTI_s,Summary';
      rows = filteredTTI.map(
        (c) =>
          `"${new Date(c.timestampMs).toISOString()}","${c.intersectionName}",${c.intersectionType},${c.vehicleCount},${c.minTtiSec.toFixed(1)},${c.maxDeltaTtiSec.toFixed(1)},"${c.vehicleSummary}"`
      );
    }

    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `road-buddy-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 lg:p-6 pb-20 md:pb-8 max-w-[1400px] mx-auto w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">Speed & Safety Logs</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time peak speeds, 3-second overspeed alerts, and geometry-aware TTI collision warnings.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#0F1725] border border-[#1E293B] hover:border-cyan-400 text-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4">
          <div className="text-xs text-slate-400">Highest Recorded Speed</div>
          <div className="font-display text-2xl font-bold font-mono text-cyan-300 mt-1">
            {topSpeedLogs.length > 0
              ? `${Math.max(...topSpeedLogs.map((l) => l.speedKmh)).toFixed(1)}`
              : '0.0'}{' '}
            <span className="text-xs text-slate-400 font-normal">km/h</span>
          </div>
        </div>
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4">
          <div className="text-xs text-slate-400">Top Speed Entries</div>
          <div className="font-display text-2xl font-bold font-mono text-slate-100 mt-1">
            {topSpeedLogs.length}
          </div>
        </div>
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4">
          <div className="text-xs text-slate-400">3s+ Overspeed Alerts</div>
          <div className="font-display text-2xl font-bold font-mono text-amber-400 mt-1">
            {speedViolations.length}
          </div>
        </div>
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4">
          <div className="text-xs text-slate-400">TTI Intersection Warnings</div>
          <div className="font-display text-2xl font-bold font-mono text-rose-400 mt-1">
            {collisionAlerts.length}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-[#0F1725] border border-[#1E293B] rounded-lg">
          {(
            [
              ['top_speeds', 'Top Speeds'],
              ['violations', 'Overspeed (>3s)'],
              ['tti_alerts', 'TTI Collisions'],
            ] as Array<[LogTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                tab === id ? 'bg-[#141F32] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by vehicle or zone..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#0F1725] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'top_speeds' && (
            <table className="w-full text-xs">
              <thead className="bg-[#0B111C] border-b border-[#1E293B] text-slate-400 text-left">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Vehicle</th>
                  <th className="py-2.5 px-4 font-medium">Zone</th>
                  <th className="py-2.5 px-4 font-medium">Source</th>
                  <th className="py-2.5 px-4 font-medium text-right">Speed</th>
                  <th className="py-2.5 px-4 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {filteredTopSpeeds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No top-speed entries yet. Move above 20 km/h in Live GPS or Simulator mode.
                    </td>
                  </tr>
                ) : (
                  filteredTopSpeeds.map((log) => (
                    <tr key={log.id} className="hover:bg-[#141F32]/50">
                      <td className="py-2.5 px-4 text-slate-100 font-medium">{log.deviceLabel}</td>
                      <td className="py-2.5 px-4 text-slate-400">{log.zoneName}</td>
                      <td className="py-2.5 px-4 text-slate-400">
                        {log.isSimulated ? 'Simulator' : 'Live GPS'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-cyan-300 font-semibold">
                        {log.speedKmh.toFixed(1)} km/h
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-400">
                        {new Date(log.timestampMs).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'violations' && (
            <table className="w-full text-xs">
              <thead className="bg-[#0B111C] border-b border-[#1E293B] text-slate-400 text-left">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Vehicle</th>
                  <th className="py-2.5 px-4 font-medium">Zone</th>
                  <th className="py-2.5 px-4 font-medium text-right">Limit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Peak</th>
                  <th className="py-2.5 px-4 font-medium text-right">Hold</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {filteredViolations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No 3-second overspeed violations logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredViolations.map((v) => (
                    <tr key={v.id} className="hover:bg-[#141F32]/50">
                      <td className="py-2.5 px-4 text-slate-100 font-medium">{v.deviceLabel}</td>
                      <td className="py-2.5 px-4 text-slate-400">{v.zoneName}</td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-300">{v.limitKmh} km/h</td>
                      <td className="py-2.5 px-4 font-mono text-right text-amber-400 font-semibold">
                        {v.peakKmh.toFixed(1)} km/h
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-300">
                        {v.durationSec.toFixed(1)} s
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300">
                        {v.acknowledged ? 'Acknowledged' : '▲ Sent to Admin'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'tti_alerts' && (
            <table className="w-full text-xs">
              <thead className="bg-[#0B111C] border-b border-[#1E293B] text-slate-400 text-left">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Intersection / Turn</th>
                  <th className="py-2.5 px-4 font-medium">Converging Vehicles</th>
                  <th className="py-2.5 px-4 font-medium text-right">Min TTI</th>
                  <th className="py-2.5 px-4 font-medium text-right">Δt Overlap</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {filteredTTI.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No intersection TTI conflict events logged yet. Run the 100m @ 40 km/h scenario from Cockpit to test.
                    </td>
                  </tr>
                ) : (
                  filteredTTI.map((c) => (
                    <tr key={c.id} className="hover:bg-[#141F32]/50">
                      <td className="py-2.5 px-4 text-slate-100 font-medium">
                        {c.intersectionName}
                        <span className="text-slate-500 ml-2 font-normal">
                          · {c.intersectionType === 'blind_turn' ? 'Blind Turn' : 'Intersection'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{c.vehicleSummary}</td>
                      <td className="py-2.5 px-4 font-mono text-right text-rose-400 font-semibold">
                        {c.minTtiSec.toFixed(1)} s
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-amber-300">
                        {c.maxDeltaTtiSec.toFixed(1)} s
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right text-slate-400">
                        {new Date(c.timestampMs).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
