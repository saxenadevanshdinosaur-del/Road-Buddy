import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FastForward,
  MessageSquare,
  OctagonAlert,
  Phone,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BlindSpot,
  CollisionRiskEvaluation,
  EmergencyBroadcast,
  EmergencyIncident,
  EmergencyServiceContact,
  FamilyContact,
  PerspectiveId,
} from '../types';
import { formatCoords } from '../lib/geo';

interface EmergencyOverlaysProps {
  activeIncident: EmergencyIncident | null;
  perspective: PerspectiveId;
  selfDeviceId: string;
  closestDistances: Record<string, number>;
  familyContacts: FamilyContact[];
  emergencyServices: EmergencyServiceContact[];
  activeCollision: CollisionRiskEvaluation | null;
  activeBlindSpot: BlindSpot | null;
  blindSpotAlertsEnabled: boolean;
  latestLevel3Broadcast: EmergencyBroadcast | null;
  sirenMuted: boolean;
  onToggleMuteSiren: () => void;
  onHelpNeeded: (incidentId: string) => void;
  onNoProblem: (incidentId: string) => void;
  onFastForwardTimeout: (incidentId: string) => void;
  onSubmitSeverityRating: (incidentId: string, level: 1 | 2 | 3, note: string) => void;
  onDismissLevel3: () => void;
  onDismissCollisionBanner: () => void;
}

export const EmergencyOverlays: React.FC<EmergencyOverlaysProps> = ({
  activeIncident,
  perspective,
  selfDeviceId,
  closestDistances,
  familyContacts,
  emergencyServices,
  activeCollision,
  activeBlindSpot,
  blindSpotAlertsEnabled,
  latestLevel3Broadcast,
  sirenMuted,
  onToggleMuteSiren,
  onHelpNeeded,
  onNoProblem,
  onFastForwardTimeout,
  onSubmitSeverityRating,
  onDismissLevel3,
  onDismissCollisionBanner,
}) => {
  const [remainingSec, setRemainingSec] = useState(120);
  const [ratingNote, setRatingNote] = useState('');
  const [submittedForIncident, setSubmittedForIncident] = useState<string | null>(null);

  useEffect(() => {
    if (!activeIncident || activeIncident.status !== 'ringing') return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((activeIncident.alarmExpiresAtMs - Date.now()) / 1000));
      setRemainingSec(left);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [activeIncident]);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const countdownText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const showAlarmModal =
    activeIncident && activeIncident.status === 'ringing' && perspective === 'self';

  const showHelpDispatch =
    activeIncident &&
    activeIncident.status === 'help_requested' &&
    (perspective === 'self' || perspective === 'admin');

  const showApproachingBanner =
    activeIncident &&
    (activeIncident.status === 'unresponsive_escalated' || activeIncident.status === 'level3_dispatched') &&
    perspective === 'approaching';

  const responderIndex =
    perspective === 'responder_1'
      ? 0
      : perspective === 'responder_2'
      ? 1
      : perspective === 'responder_3'
      ? 2
      : -1;

  const isResponderView =
    activeIncident &&
    (activeIncident.status === 'unresponsive_escalated' ||
      activeIncident.status === 'rated' ||
      activeIncident.status === 'level3_dispatched') &&
    (responderIndex >= 0 ||
      (perspective === 'self' && activeIncident.closestDeviceIds.includes(selfDeviceId)));

  const assignedResponderId =
    responderIndex >= 0
      ? activeIncident?.closestDeviceIds[responderIndex] ?? null
      : activeIncident?.closestDeviceIds.includes(selfDeviceId)
      ? selfDeviceId
      : null;

  return (
    <>
      {/* Top Non-Blocking Banners (Collision TTI, Blind Spot, Approaching, Level 3) */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-3xl flex flex-col gap-2 pointer-events-none">
        {latestLevel3Broadcast && (
          <div className="pointer-events-auto bg-rose-950/95 border border-rose-500 rounded-xl p-3.5 shadow-2xl flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Radio className="w-5 h-5 text-rose-400 shrink-0 mt-0.5 animate-pulse" />
              <div>
                <div className="text-xs font-mono font-semibold text-rose-300">
                  ✖ LEVEL 3 EMERGENCY BROADCAST DISPATCHED
                </div>
                <p className="text-xs text-rose-100 mt-0.5 leading-relaxed">
                  {latestLevel3Broadcast.message}
                </p>
                <div className="text-[11px] font-mono text-rose-300/90 mt-1">
                  {formatCoords(latestLevel3Broadcast.lat, latestLevel3Broadcast.lng)} · Notified{' '}
                  {latestLevel3Broadcast.recipientServices.length} emergency service(s) immediately
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissLevel3}
              className="text-rose-300 hover:text-white p-1 cursor-pointer"
              aria-label="Dismiss Level 3 alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeCollision && activeCollision.isConflict && !showAlarmModal && (
          <div className="pointer-events-auto bg-rose-950/95 border border-rose-500/90 rounded-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-semibold text-rose-200">
                  Intersection Collision Warning · {activeCollision.intersection.name}
                </div>
                <div className="text-rose-100/90 mt-0.5 font-mono">
                  {activeCollision.conflictingVehicles
                    .map(
                      (v) =>
                        `${v.deviceLabel.split(' ')[0]} ${v.deviceLabel.split(' ')[1] ?? ''}: ${Math.round(
                          v.distanceM
                        )}m @ ${Math.round(v.speedKmh)} km/h (TTI ${(v.ttiSec ?? 0).toFixed(1)}s)`
                    )
                    .join(' · ')}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissCollisionBanner}
              className="text-rose-300 hover:text-white p-1 cursor-pointer shrink-0"
              aria-label="Dismiss collision banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showApproachingBanner && activeIncident && (
          <div className="pointer-events-auto bg-amber-950/95 border border-amber-500 rounded-xl px-4 py-3 shadow-2xl flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-semibold text-amber-200">
                ▲ Possible Accident Ahead — Reduce Speed Immediately
              </div>
              <p className="text-amber-100/90 mt-0.5">
                {activeIncident.deviceLabel} stopped abruptly and has not responded to the 2-minute check. You are approaching the incident corridor at {formatCoords(activeIncident.lat, activeIncident.lng)}.
              </p>
            </div>
          </div>
        )}

        {activeBlindSpot && blindSpotAlertsEnabled && !showAlarmModal && (
          <div className="pointer-events-auto bg-[#0F1725]/95 border border-amber-500/80 rounded-xl px-4 py-2.5 shadow-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-amber-400 font-semibold">▲ Blind Spot Ahead</span>
              <span className="text-slate-200 font-medium">{activeBlindSpot.name}</span>
              <span className="text-slate-400 hidden sm:inline">· {activeBlindSpot.note}</span>
            </div>
            <span className="text-[11px] font-mono text-amber-300 shrink-0">
              {activeBlindSpot.verified ? 'Admin Verified' : 'User Reported'}
            </span>
          </div>
        )}
      </div>

      {/* 2-MINUTE SUDDEN-STOP EMERGENCY ALARM MODAL */}
      {showAlarmModal && activeIncident && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sudden stop emergency alert"
          className="fixed inset-0 z-50 bg-[#070B12]/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-[#0F1725] border-2 border-rose-500 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-semibold text-rose-400 flex items-center gap-1.5">
                  <OctagonAlert className="w-4 h-4" />
                  POSSIBLE ACCIDENT DETECTED
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-1">
                  Sudden Stop from {Math.round(activeIncident.speedBeforeKmh)} km/h
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Stopped within {activeIncident.dropDurationSec.toFixed(1)}s. Admin and nearby devices have been alerted. Respond before the timer expires.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleMuteSiren}
                className="p-2 rounded-lg bg-[#070B12] border border-[#1E293B] text-slate-200 hover:text-white cursor-pointer"
                title={sirenMuted ? 'Unmute alarm siren' : 'Mute alarm siren'}
              >
                {sirenMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-rose-400" />}
              </button>
            </div>

            <div className="flex items-center justify-center py-3">
              <div className="w-36 h-36 rounded-full border-4 border-rose-500/80 bg-rose-950/30 flex flex-col items-center justify-center">
                <span className="font-display text-4xl font-bold font-mono text-white">
                  {countdownText}
                </span>
                <span className="text-[11px] text-rose-300 mt-1">Auto-escalates</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onHelpNeeded(activeIncident.id)}
                className="py-4 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display text-lg font-bold tracking-wide transition-colors cursor-pointer"
              >
                Help Needed
              </button>
              <button
                type="button"
                onClick={() => onNoProblem(activeIncident.id)}
                className="py-4 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display text-lg font-bold tracking-wide transition-colors cursor-pointer"
              >
                No Problem
              </button>
            </div>

            {activeIncident.isSimulated && (
              <div className="pt-2 border-t border-[#1E293B] flex items-center justify-between text-xs">
                <span className="text-slate-400">Simulator testing shortcut:</span>
                <button
                  type="button"
                  onClick={() => onFastForwardTimeout(activeIncident.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141F32] border border-[#1E293B] hover:border-amber-400 text-amber-300 font-medium cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  Skip to No-Response
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* HELP NEEDED CONTACT DISPATCH DRAWER */}
      {showHelpDispatch && activeIncident && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl bg-[#0F1725] border border-rose-500 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono font-semibold text-rose-400">
                  ✖ HELP REQUESTED — EMERGENCY DISPATCH READY
                </div>
                <h2 className="font-display text-xl font-bold text-white mt-1">
                  Contact Emergency Services & Family
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 font-mono">
                  Location: {formatCoords(activeIncident.lat, activeIncident.lng)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNoProblem(activeIncident.id)}
                className="text-xs px-3 py-1.5 rounded-lg bg-[#141F32] border border-[#1E293B] text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                Mark Resolved
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#1E293B]">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">Admin Emergency Services</h3>
                {emergencyServices.length === 0 ? (
                  <p className="text-xs text-slate-500">No service numbers configured.</p>
                ) : (
                  emergencyServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#070B12] border border-[#1E293B]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">{svc.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{svc.phone}</div>
                      </div>
                      <a
                        href={`tel:${svc.phone}`}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-md"
                      >
                        <Phone className="w-3 h-3" />
                        Call
                      </a>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">Emergency Family Contacts</h3>
                {familyContacts.length === 0 ? (
                  <p className="text-xs text-slate-500">Add family contacts in the Emergency tab.</p>
                ) : (
                  familyContacts.map((fc) => (
                    <div
                      key={fc.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#070B12] border border-[#1E293B]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {fc.name} · {fc.relation}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{fc.phone}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={`tel:${fc.phone}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-cyan-600 hover:bg-cyan-500 text-white rounded-md"
                        >
                          <Phone className="w-3 h-3" />
                        </a>
                        <a
                          href={`sms:${fc.phone}?body=${encodeURIComponent(
                            `Road Buddy Emergency Alert: I need help near ${formatCoords(
                              activeIncident.lat,
                              activeIncident.lng
                            )}`
                          )}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-[#141F32] border border-[#1E293B] text-slate-200 rounded-md"
                        >
                          <MessageSquare className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3-CLOSEST DEVICES SEVERITY ASSESSMENT PROMPT */}
      {isResponderView && activeIncident && assignedResponderId && submittedForIncident !== `${activeIncident.id}:${assignedResponderId}` && (
        <div
          role="dialog"
          aria-modal="false"
          className="fixed bottom-16 md:bottom-5 right-4 z-40 w-[calc(100%-32px)] max-w-md bg-[#0F1725] border border-amber-500 rounded-2xl p-5 shadow-2xl space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono font-semibold text-amber-400">
                CLOSEST RESPONDER CHECK ({responderIndex >= 0 ? `#${responderIndex + 1} of 3` : 'Top 3 Nearby'})
              </div>
              <h3 className="font-display text-base font-bold text-white mt-0.5">
                Rate Accident Severity if Safe
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                {activeIncident.deviceLabel} · {Math.round(closestDistances[assignedResponderId] ?? 0)} m away
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
          </div>

          <input
            type="text"
            value={ratingNote}
            onChange={(e) => setRatingNote(e.target.value)}
            placeholder="Optional note (e.g., airbag deployed, lane blocked)"
            className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => {
                onSubmitSeverityRating(activeIncident.id, 1, ratingNote);
                setSubmittedForIncident(`${activeIncident.id}:${assignedResponderId}`);
                setRatingNote('');
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#070B12] border border-emerald-500/50 hover:bg-emerald-950/40 transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-emerald-300">Level 1 — No Damage</div>
              <div className="text-[11px] text-slate-400">Driver safe, no vehicle or road damage visible.</div>
            </button>

            <button
              type="button"
              onClick={() => {
                onSubmitSeverityRating(activeIncident.id, 2, ratingNote);
                setSubmittedForIncident(`${activeIncident.id}:${assignedResponderId}`);
                setRatingNote('');
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#070B12] border border-amber-500/60 hover:bg-amber-950/40 transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-amber-300">Level 2 — Minor Damage</div>
              <div className="text-[11px] text-slate-400">Fender/body damage, non-critical assistance helpful.</div>
            </button>

            <button
              type="button"
              onClick={() => {
                onSubmitSeverityRating(activeIncident.id, 3, ratingNote);
                setSubmittedForIncident(`${activeIncident.id}:${assignedResponderId}`);
                setRatingNote('');
              }}
              className="w-full text-left px-3.5 py-2.5 rounded-lg bg-rose-600/20 border border-rose-500 hover:bg-rose-600/35 transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-rose-200">
                Level 3 — Severe Accident & Medical Needs
              </div>
              <div className="text-[11px] text-rose-200/80">
                Broadcasts immediately to all nearby emergency services.
              </div>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
