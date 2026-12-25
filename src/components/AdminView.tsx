import React, { useState } from 'react';
import { CheckCircle2, Plus, Shield, Trash2 } from 'lucide-react';
import {
  BlindSpot,
  EmergencyBroadcast,
  EmergencyServiceContact,
  EmergencyServiceType,
  IntersectionNode,
  LatLng,
  SpeedViolation,
  SpeedZone,
  SystemConfig,
  UserProfile,
} from '../types';
import { formatCoords } from '../lib/geo';

interface AdminViewProps {
  user: UserProfile | null;
  config: SystemConfig;
  center: LatLng;
  speedZones: SpeedZone[];
  blindSpots: BlindSpot[];
  intersections: IntersectionNode[];
  emergencyServices: EmergencyServiceContact[];
  speedViolations: SpeedViolation[];
  broadcasts: EmergencyBroadcast[];
  onSaveConfig: (next: SystemConfig) => void;
  onAddSpeedZone: (zone: Omit<SpeedZone, 'id' | 'createdAt'>) => void;
  onDeleteSpeedZone: (id: string) => void;
  onAddIntersection: (node: Omit<IntersectionNode, 'id' | 'createdAt'>) => void;
  onDeleteIntersection: (id: string) => void;
  onVerifyBlindSpot: (id: string, verified: boolean) => void;
  onDeleteBlindSpot: (id: string) => void;
  onAddService: (svc: Omit<EmergencyServiceContact, 'id' | 'createdAt'>) => void;
  onDeleteService: (id: string) => void;
  onAcknowledgeViolation: (id: string) => void;
  onSignIn: () => void;
}

type AdminSection = 'thresholds' | 'zones' | 'intersections' | 'blind_spots' | 'services' | 'inbox';

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  config,
  center,
  speedZones,
  blindSpots,
  intersections,
  emergencyServices,
  speedViolations,
  broadcasts,
  onSaveConfig,
  onAddSpeedZone,
  onDeleteSpeedZone,
  onAddIntersection,
  onDeleteIntersection,
  onVerifyBlindSpot,
  onDeleteBlindSpot,
  onAddService,
  onDeleteService,
  onAcknowledgeViolation,
  onSignIn,
}) => {
  const [section, setSection] = useState<AdminSection>('thresholds');
  const [draftCfg, setDraftCfg] = useState<SystemConfig>(config);

  // Speed Zone form
  const [zName, setZName] = useState('');
  const [zLimit, setZLimit] = useState(50);
  const [zRadius, setZRadius] = useState(220);

  // Intersection / Blind Turn form
  const [iName, setIName] = useState('');
  const [iType, setIType] = useState<'intersection' | 'blind_turn'>('intersection');
  const [iRadius, setIRadius] = useState(240);
  const [iArmsCsv, setIArmsCsv] = useState('0,90,180,270');

  // Emergency Service form
  const [sName, setSName] = useState('');
  const [sType, setSType] = useState<EmergencyServiceType>('ambulance');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sRadiusKm, setSRadiusKm] = useState(15);
  const [sNotes, setSNotes] = useState('');

  const unackCount = speedViolations.filter((v) => !v.acknowledged).length;

  const isSignedNonAdmin = user !== null && user.role !== 'admin';

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig(draftCfg);
  };

  const handleCreateZone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!zName.trim()) return;
    onAddSpeedZone({
      name: zName.trim(),
      lat: center.lat,
      lng: center.lng,
      radiusM: zRadius,
      maxSpeedKmh: zLimit,
      createdBy: user?.uid ?? 'admin',
    });
    setZName('');
  };

  const handleCreateIntersection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!iName.trim()) return;
    const bearings = iArmsCsv
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 359);
    const arms = (bearings.length > 0 ? bearings : [0, 90, 180, 270]).map((b, idx) => ({
      id: `arm-${Date.now()}-${idx}`,
      label: `${b}° Arm`,
      bearingDeg: b,
      lengthM: Math.max(100, Math.round(iRadius * 0.85)),
    }));
    onAddIntersection({
      name: iName.trim(),
      type: iType,
      lat: center.lat,
      lng: center.lng,
      detectionRadiusM: iRadius,
      approachArms: arms,
      conflictWindowSec: config.ttiConflictWindowSec,
      lookaheadSec: config.ttiLookaheadSec,
      createdBy: user?.uid ?? 'admin',
    });
    setIName('');
  };

  const handleCreateService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sPhone.trim()) return;
    onAddService({
      name: sName.trim(),
      type: sType,
      phone: sPhone.trim(),
      email: sEmail.trim() || undefined,
      lat: center.lat,
      lng: center.lng,
      coverageRadiusKm: sRadiusKm,
      notes: sNotes.trim() || undefined,
    });
    setSName('');
    setSPhone('');
    setSEmail('');
    setSNotes('');
  };

  return (
    <div className="p-4 lg:p-6 pb-20 md:pb-8 max-w-[1400px] mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Shield className="w-5 h-5 text-cyan-400" />
            Admin Command Console
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {user?.role === 'admin'
              ? `Synced as Admin (${user.email}) · Changes broadcast live to all connected devices.`
              : isSignedNonAdmin
              ? 'Signed in as Driver · Viewing read-only safety configuration.'
              : 'Preview Mode · Sign in with your Admin Google account to persist changes globally across devices.'}
          </p>
        </div>
        {!user && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-[#070B12] rounded-lg cursor-pointer"
          >
            Sign In as Admin
          </button>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#0F1725] border border-[#1E293B] rounded-lg overflow-x-auto">
        {(
          [
            ['thresholds', 'Thresholds'],
            ['zones', `Speed Zones (${speedZones.length})`],
            ['intersections', `Intersections (${intersections.length})`],
            ['blind_spots', `Blind Spots (${blindSpots.length})`],
            ['services', `Emergency Services (${emergencyServices.length})`],
            ['inbox', `Alerts Inbox (${unackCount})`],
          ] as Array<[AdminSection, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              section === id ? 'bg-[#141F32] text-cyan-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="text-[11px] text-slate-400 -mt-2">
        Admin mode receives visual dashboard alerts only — voice warnings are restricted to vehicle and driver views.
      </p>

      {/* Thresholds Panel */}
      {section === 'thresholds' && (
        <form
          onSubmit={handleSaveThresholds}
          className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">High-Speed Crash Threshold (km/h)</span>
            <input
              type="number"
              min={20}
              max={200}
              value={draftCfg.crashSpeedThresholdKmh}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, crashSpeedThresholdKmh: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">Sudden-Stop Window (seconds)</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={5}
              value={draftCfg.stopWindowSec}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, stopWindowSec: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">Overspeed Admin Notification (seconds)</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={30}
              value={draftCfg.overspeedGraceSec}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, overspeedGraceSec: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">Alarm Ring Duration (seconds)</span>
            <input
              type="number"
              min={30}
              max={300}
              value={draftCfg.alarmDurationSec}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, alarmDurationSec: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">TTI Overlap Conflict Window (seconds)</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={10}
              value={draftCfg.ttiConflictWindowSec}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, ttiConflictWindowSec: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-300 font-medium">Approaching Warning Radius (km)</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={20}
              value={draftCfg.warningRadiusKm}
              disabled={isSignedNonAdmin}
              onChange={(e) => setDraftCfg({ ...draftCfg, warningRadiusKm: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 disabled:opacity-50"
            />
          </label>
          {!isSignedNonAdmin && (
            <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2 border-t border-[#1E293B]">
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-[#070B12] rounded-lg cursor-pointer"
              >
                Save Thresholds
              </button>
            </div>
          )}
        </form>
      )}

      {/* Speed Zones CRUD */}
      {section === 'zones' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-100">Active Speed-Limit Zones</h2>
            {speedZones.map((z) => (
              <div key={z.id} className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#070B12] border border-[#1E293B] text-xs">
                <div>
                  <div className="font-semibold text-slate-100">{z.name}</div>
                  <div className="font-mono text-slate-400 mt-0.5">
                    Max {z.maxSpeedKmh} km/h · Radius {z.radiusM} m · {formatCoords(z.lat, z.lng)}
                  </div>
                </div>
                {!isSignedNonAdmin && (
                  <button type="button" onClick={() => onDeleteSpeedZone(z.id)} className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {!isSignedNonAdmin && (
            <form onSubmit={handleCreateZone} className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-100">Create Speed-Limit Zone</h2>
              <p className="text-[11px] font-mono text-slate-400">Centered at current vehicle position: {formatCoords(center.lat, center.lng)}</p>
              <input
                type="text"
                value={zName}
                onChange={(e) => setZName(e.target.value)}
                placeholder="Zone name (e.g., Harbor Hospital Zone)"
                className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1">
                  <span className="text-slate-400">Max Speed (km/h)</span>
                  <input type="number" min={10} max={180} value={zLimit} onChange={(e) => setZLimit(Number(e.target.value))} className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100" />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-400">Radius (m)</span>
                  <input type="number" min={50} max={2000} value={zRadius} onChange={(e) => setZRadius(Number(e.target.value))} className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100" />
                </label>
              </div>
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-[#070B12] rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Add Speed Zone
              </button>
            </form>
          )}
        </div>
      )}

      {/* Intersections & Blind Turns CRUD */}
      {section === 'intersections' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-100">Geometry-Aware Nodes</h2>
            {intersections.map((node) => (
              <div key={node.id} className="flex items-start justify-between gap-2 p-3 rounded-lg bg-[#070B12] border border-[#1E293B] text-xs">
                <div>
                  <div className="font-semibold text-slate-100">
                    {node.name}{' '}
                    <span className="text-cyan-400 font-normal">
                      · {node.type === 'blind_turn' ? 'Blind Turn' : 'Intersection'}
                    </span>
                  </div>
                  <div className="font-mono text-slate-400 mt-0.5">
                    Radius {node.detectionRadiusM} m · Overlap ≤ {node.conflictWindowSec}s · Arms:{' '}
                    {node.approachArms.map((a) => `${a.bearingDeg}°`).join(', ')}
                  </div>
                </div>
                {!isSignedNonAdmin && (
                  <button type="button" onClick={() => onDeleteIntersection(node.id)} className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {!isSignedNonAdmin && (
            <form onSubmit={handleCreateIntersection} className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-100">Add Intersection / Blind Turn</h2>
              <input
                type="text"
                value={iName}
                onChange={(e) => setIName(e.target.value)}
                placeholder="Junction name (e.g., Oak & Pine Crossing)"
                className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1">
                  <span className="text-slate-400">Type</span>
                  <select value={iType} onChange={(e) => setIType(e.target.value as 'intersection' | 'blind_turn')} className="w-full px-3 py-2 bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100">
                    <option value="intersection">Intersection</option>
                    <option value="blind_turn">Blind Turn</option>
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-400">Detection Radius (m)</span>
                  <input type="number" min={80} max={800} value={iRadius} onChange={(e) => setIRadius(Number(e.target.value))} className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100" />
                </label>
              </div>
              <label className="text-xs space-y-1 block">
                <span className="text-slate-400">Road Approach Arm Bearings (deg, comma-separated)</span>
                <input
                  type="text"
                  value={iArmsCsv}
                  onChange={(e) => setIArmsCsv(e.target.value)}
                  placeholder="0,90,180,270"
                  className="w-full px-3 py-2 font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                />
              </label>
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-[#070B12] rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Add Geometry Node
              </button>
            </form>
          )}
        </div>
      )}

      {/* Blind Spots Moderation */}
      {section === 'blind_spots' && (
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-100">Blind Spot Reports & Verification</h2>
          {blindSpots.length === 0 ? (
            <p className="text-xs text-slate-400">No blind spots reported yet.</p>
          ) : (
            blindSpots.map((spot) => (
              <div key={spot.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#070B12] border border-[#1E293B] text-xs">
                <div>
                  <div className="font-semibold text-amber-200">
                    {spot.name}{' '}
                    <span className="text-slate-400 font-normal">
                      · {spot.createdByRole === 'admin' ? 'Admin' : 'User'} ({spot.createdByName})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{spot.note} · {spot.radiusM} m</div>
                </div>
                {!isSignedNonAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onVerifyBlindSpot(spot.id, !spot.verified)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                        spot.verified
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                          : 'bg-[#141F32] border-[#1E293B] text-slate-300'
                      }`}
                    >
                      {spot.verified ? 'Verified' : 'Verify'}
                    </button>
                    <button type="button" onClick={() => onDeleteBlindSpot(spot.id)} className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Emergency Services CRUD */}
      {section === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-100">Configured Emergency Services</h2>
            {emergencyServices.map((svc) => (
              <div key={svc.id} className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#070B12] border border-[#1E293B] text-xs">
                <div>
                  <div className="font-semibold text-slate-100">
                    {svc.name} <span className="text-emerald-400 font-normal">· {svc.type.replace('_', ' ')}</span>
                  </div>
                  <div className="font-mono text-slate-400 mt-0.5">
                    {svc.phone} · Coverage {svc.coverageRadiusKm} km
                  </div>
                </div>
                {!isSignedNonAdmin && (
                  <button type="button" onClick={() => onDeleteService(svc.id)} className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {!isSignedNonAdmin && (
            <form onSubmit={handleCreateService} className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-100">Add Emergency Service Contact</h2>
              <input
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Station / Service name"
                className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <select value={sType} onChange={(e) => setSType(e.target.value as EmergencyServiceType)} className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100">
                  <option value="ambulance">Ambulance</option>
                  <option value="police">Police</option>
                  <option value="fire">Fire & Rescue</option>
                  <option value="highway_rescue">Highway Rescue</option>
                  <option value="hospital">Hospital / Trauma</option>
                </select>
                <input
                  type="tel"
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  placeholder="Dispatch phone"
                  className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                />
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={sRadiusKm}
                  onChange={(e) => setSRadiusKm(Number(e.target.value))}
                  placeholder="Radius (km)"
                  className="px-3 py-2 text-xs font-mono bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
                />
              </div>
              <input
                type="text"
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100"
              />
              <button type="submit" className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-[#070B12] rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Add Emergency Service
              </button>
            </form>
          )}
        </div>
      )}

      {/* Alerts Inbox */}
      {section === 'inbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-100">
              3-Second Overspeed Notifications
            </h2>
            {speedViolations.length === 0 ? (
              <p className="text-xs text-slate-400">No overspeed violations recorded.</p>
            ) : (
              speedViolations.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#070B12] border border-[#1E293B] text-xs">
                  <div>
                    <div className="font-semibold text-amber-300">
                      {v.deviceLabel} · {v.peakKmh.toFixed(1)} km/h (Limit {v.limitKmh})
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      {v.zoneName} · {v.durationSec.toFixed(1)}s over limit
                    </div>
                  </div>
                  {!v.acknowledged && !isSignedNonAdmin ? (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeViolation(v.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-[#141F32] border border-[#1E293B] hover:border-emerald-400 text-slate-200 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Acknowledge
                    </button>
                  ) : (
                    <span className="text-[11px] text-emerald-400">Done</span>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Level 3 & Emergency Dispatches
            </h2>
            {broadcasts.length === 0 ? (
              <p className="text-xs text-slate-400">No emergency broadcasts dispatched yet.</p>
            ) : (
              broadcasts.map((b) => (
                <div key={b.id} className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs space-y-1">
                  <div className="font-semibold text-rose-300">
                    {b.trigger === 'level_3_severity' ? '✖ LEVEL 3 BROADCAST' : '✖ HELP NEEDED'} · {b.deviceLabel}
                  </div>
                  <div className="text-slate-200">{b.message}</div>
                  <div className="font-mono text-[11px] text-rose-200/80">
                    {new Date(b.timestampMs).toLocaleTimeString()} · {formatCoords(b.lat, b.lng)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
