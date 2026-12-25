import React from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Compass,
  Download,
  Navigation,
  OctagonAlert,
  Play,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ActiveSpeedLimit,
  BlindSpot,
  CollisionRiskEvaluation,
  DeviceTelemetry,
  EmergencyIncident,
  EmergencyServiceContact,
  FeedMode,
  IntersectionNode,
  PerspectiveId,
  RoadSpeedSegment,
  SpeedSample,
  SpeedZone,
  SystemConfig,
  TopSpeedLog,
} from '../types';
import { MapLayerVisibility, RoadMap, RoadPaths } from './RoadMap';
import { SpeedChart } from './SpeedChart';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { distanceToPolylineM, haversineDistanceM } from '../lib/geo';

interface CockpitViewProps {
  feedMode: FeedMode;
  onFeedModeChange: (mode: FeedMode) => void;
  gpsError: string | null;
  gpsAccuracyM: number | null;
  deviceLabel: string;
  onDeviceLabelChange: (label: string) => void;
  remoteRealDeviceCount: number;
  isSignedIn: boolean;
  showSimPeers: boolean;
  onToggleShowSimPeers: () => void;
  recenterSignal: number;
  routeAnchor: { lat: number; lng: number };
  roadPaths: RoadPaths | null;
  onRoadPathsLoaded: (paths: RoadPaths) => void;
  onLocateMe: () => void;
  onRebaseZonesHere: () => void;
  selfDevice: DeviceTelemetry;
  devices: DeviceTelemetry[];
  activeZone: ActiveSpeedLimit | null;
  activeBlindSpot: BlindSpot | null;
  overspeedHoldSec: number;
  maxDrop2sKmh: number;
  config: SystemConfig;
  samples: SpeedSample[];
  topSpeedLogs: TopSpeedLog[];
  speedZones: SpeedZone[];
  roadSegments: RoadSpeedSegment[];
  blindSpots: BlindSpot[];
  intersections: IntersectionNode[];
  collisionEvals: CollisionRiskEvaluation[];
  emergencyServices: EmergencyServiceContact[];
  activeIncident: EmergencyIncident | null;
  simTargetSpeed: number;
  simRunning: boolean;
  onSimSpeedChange: (speedKmh: number) => void;
  onSimHeadingChange: (headingDeg: number) => void;
  onToggleSimRunning: () => void;
  onTriggerIntersectionScenario: () => void;
  onResetCruiseScenario: () => void;
  onTriggerSuddenStop: () => void;
  blindSpotAlertsEnabled: boolean;
  onToggleBlindSpotAlerts: () => void;
  voiceAlertsEnabled: boolean;
  onToggleVoiceAlerts: () => void;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotificationPermission: () => void;
  wakeLockEnabled: boolean;
  onToggleWakeLock: () => void;
  perspective: PerspectiveId;
  onPerspectiveChange: (p: PerspectiveId) => void;
  onOpenAdmin: () => void;
}

const DEFAULT_LAYERS: MapLayerVisibility = {
  speedZones: true,
  blindSpots: true,
  intersections: true,
  vehicles: true,
  services: true,
  incidents: true,
};

export const CockpitView: React.FC<CockpitViewProps> = ({
  feedMode,
  onFeedModeChange,
  gpsError,
  gpsAccuracyM,
  deviceLabel,
  onDeviceLabelChange,
  remoteRealDeviceCount,
  isSignedIn,
  showSimPeers,
  onToggleShowSimPeers,
  recenterSignal,
  routeAnchor,
  roadPaths,
  onRoadPathsLoaded,
  onLocateMe,
  onRebaseZonesHere,
  selfDevice,
  devices,
  activeZone,
  activeBlindSpot,
  overspeedHoldSec,
  maxDrop2sKmh,
  config,
  samples,
  topSpeedLogs,
  speedZones,
  roadSegments,
  blindSpots,
  intersections,
  collisionEvals,
  emergencyServices,
  activeIncident,
  simTargetSpeed,
  simRunning,
  onSimSpeedChange,
  onSimHeadingChange,
  onToggleSimRunning,
  onTriggerIntersectionScenario,
  onResetCruiseScenario,
  onTriggerSuddenStop,
  blindSpotAlertsEnabled,
  onToggleBlindSpotAlerts,
  voiceAlertsEnabled,
  onToggleVoiceAlerts,
  notificationPermission,
  onRequestNotificationPermission,
  wakeLockEnabled,
  onToggleWakeLock,
  perspective,
  onPerspectiveChange,
  onOpenAdmin,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = React.useState(false);

  const isOverspeed = activeZone !== null && selfDevice.speedKmh > activeZone.maxSpeedKmh;
  const overspeedAlertTriggered = activeZone !== null && overspeedHoldSec >= config.overspeedGraceSec;
  const overspeedPct = Math.min(100, (overspeedHoldSec / Math.max(0.5, config.overspeedGraceSec)) * 100);
  const stopDropPct = Math.min(100, (maxDrop2sKmh / Math.max(10, config.crashSpeedThresholdKmh)) * 100);

  const nearestZone = React.useMemo(() => {
    if (activeZone) return null;
    let best: { name: string; maxSpeedKmh: number; distM: number } | null = null;
    for (const z of speedZones) {
      const distM = haversineDistanceM(selfDevice, z);
      if (!best || distM < best.distM) {
        best = { name: z.name, maxSpeedKmh: z.maxSpeedKmh, distM };
      }
    }
    for (const seg of roadSegments) {
      const poly =
        seg.path && seg.path.length >= 2
          ? seg.path
          : [
              { lat: seg.startLat, lng: seg.startLng },
              { lat: seg.endLat, lng: seg.endLng },
            ];
      const distM = distanceToPolylineM(selfDevice, poly);
      if (!best || distM < best.distM) {
        best = { name: seg.name, maxSpeedKmh: seg.maxSpeedKmh, distM };
      }
    }
    return best;
  }, [activeZone, speedZones, roadSegments, selfDevice.lat, selfDevice.lng]);

  const primaryEval =
    collisionEvals.find((e) => e.isConflict) ??
    collisionEvals.find((e) => e.vehicles.length > 0) ??
    null;

  const statusTone =
    activeIncident && activeIncident.status !== 'resolved_ok'
      ? { label: '✖ Emergency Active', cls: 'text-rose-400' }
      : primaryEval?.isConflict
      ? { label: '✖ Collision Risk', cls: 'text-rose-400' }
      : isOverspeed
      ? { label: '▲ Overspeeding', cls: 'text-amber-400' }
      : activeBlindSpot && blindSpotAlertsEnabled
      ? { label: '▲ Blind Spot Zone', cls: 'text-amber-300' }
      : { label: '● Nominal', cls: 'text-emerald-400' };

  const perspectives: Array<{ id: PerspectiveId; label: string }> = [
    { id: 'self', label: 'Driver / Self' },
    { id: 'admin', label: 'Admin' },
    { id: 'approaching', label: 'Approaching' },
    { id: 'responder_1', label: 'Closest #1' },
    { id: 'responder_2', label: 'Closest #2' },
    { id: 'responder_3', label: 'Closest #3' },
  ];

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-5 pb-20 md:pb-6 max-w-[1600px] mx-auto w-full">
      {/* Main Asymmetric Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-[356px_minmax(0,1fr)] gap-4 items-stretch">
        {/* Left Precision Telemetry Column */}
        <aside className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 flex flex-col gap-4">
          {/* Feed Mode Segmented Switch */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center p-1 bg-[#070B12] border border-[#1E293B] rounded-lg flex-1">
              <button
                type="button"
                onClick={() => onFeedModeChange('simulator')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  feedMode === 'simulator'
                    ? 'bg-[#141F32] text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Simulator
              </button>
              <button
                type="button"
                onClick={() => onFeedModeChange('gps')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  feedMode === 'gps'
                    ? 'bg-[#141F32] text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Live GPS
              </button>
            </div>
          </div>

          {gpsError && feedMode === 'gps' && (
            <div className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/40 rounded-lg p-2.5 leading-relaxed">
              {gpsError}
            </div>
          )}

          {/* Device Identity & Live GPS / Multi-Device Sync Controls */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={deviceLabel}
                onChange={(e) => onDeviceLabelChange(e.target.value)}
                maxLength={40}
                placeholder="Device name (e.g., Phone 1)"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#070B12] border border-[#1E293B] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={onToggleShowSimPeers}
                className={`px-2 py-1.5 text-[10px] font-medium rounded-md border whitespace-nowrap cursor-pointer ${
                  showSimPeers
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                    : 'bg-[#070B12] border-[#1E293B] text-slate-400'
                }`}
                title="Show or hide simulated test vehicles"
              >
                Sim Cars {showSimPeers ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>
                {selfDevice.lat.toFixed(5)}, {selfDevice.lng.toFixed(5)}
                {gpsAccuracyM !== null && feedMode === 'gps' ? ` (±${Math.round(gpsAccuracyM)}m)` : ''}
              </span>
              <span className={isSignedIn ? 'text-emerald-400' : 'text-slate-500'}>
                {isSignedIn ? `${remoteRealDeviceCount + 1} live` : 'Local'}
              </span>
            </div>
            {feedMode === 'gps' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onLocateMe}
                  className="py-1.5 px-2 text-[11px] font-medium rounded-md bg-[#141F32] border border-[#1E293B] hover:border-cyan-400 text-cyan-300 cursor-pointer"
                >
                  Recenter GPS
                </button>
                <button
                  type="button"
                  onClick={onRebaseZonesHere}
                  className="py-1.5 px-2 text-[11px] font-medium rounded-md bg-[#141F32] border border-[#1E293B] hover:border-amber-400 text-amber-300 cursor-pointer"
                >
                  Move Zones Here
                </button>
              </div>
            )}
          </div>

          {/* Primary Speedometer Readout */}
          <div className="border-t border-b border-[#1E293B] py-4">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className={statusTone.cls + ' font-medium'}>{statusTone.label}</span>
              <span className="font-mono text-slate-400">
                {Math.round(selfDevice.headingDeg)}° HDG
              </span>
            </div>

            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline">
                <span
                  className={`font-display text-6xl font-bold tracking-tight font-mono ${
                    isOverspeed ? 'text-amber-400' : 'text-slate-50'
                  }`}
                >
                  {Math.round(selfDevice.speedKmh).toString().padStart(2, '0')}
                </span>
                <span className="ml-2 text-xs font-mono uppercase tracking-wider text-slate-400">
                  km/h
                </span>
              </div>

              <div className="text-right text-xs font-mono">
                <div className="text-slate-400">
                  Limit{' '}
                  <span className="text-slate-100 font-semibold">
                    {activeZone ? `${activeZone.maxSpeedKmh}` : '—'}
                  </span>
                </div>
                <div className="text-slate-400 mt-0.5">
                  Peak{' '}
                  <span className="text-cyan-300 font-semibold">
                    {selfDevice.peakSpeedKmh.toFixed(0)} km/h
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-2 text-xs text-slate-400 flex items-center justify-between gap-2">
              <span className="truncate">
                {activeZone
                  ? `${activeZone.source === 'road_segment' ? 'Road: ' : ''}${activeZone.name}`
                  : nearestZone
                  ? `Outside zone · nearest ${nearestZone.maxSpeedKmh} km/h (${
                      nearestZone.distM >= 1000
                        ? `${(nearestZone.distM / 1000).toFixed(1)} km`
                        : `${Math.round(nearestZone.distM)} m`
                    })`
                  : 'Open road corridor (no zone set)'}
              </span>
              <span className="font-mono shrink-0 ml-2">
                {(selfDevice.speedKmh / 3.6).toFixed(1)} m/s
              </span>
            </div>
          </div>

          {/* 3-Second Overspeed & 2-Second Sudden-Stop Meters */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">Overspeed Hold ({config.overspeedGraceSec}s rule)</span>
                <span
                  className={`font-mono ${
                    overspeedAlertTriggered
                      ? 'text-amber-400 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {overspeedHoldSec.toFixed(1)}s / {config.overspeedGraceSec.toFixed(1)}s
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#070B12] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    isOverspeed || overspeedAlertTriggered ? 'bg-amber-400' : 'bg-slate-600'
                  }`}
                  style={{ width: `${overspeedPct}%` }}
                />
              </div>
              {overspeedAlertTriggered && activeZone && (
                <div className="mt-1.5 text-[11px] font-medium text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Overspeed alert sent to Admin ({activeZone.name} · {activeZone.maxSpeedKmh} km/h limit)
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300">
                  2s Stop Drop (≥ {config.crashSpeedThresholdKmh} km/h)
                </span>
                <span
                  className={`font-mono ${
                    maxDrop2sKmh >= config.crashSpeedThresholdKmh
                      ? 'text-rose-400 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  -{Math.round(maxDrop2sKmh)} km/h
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#070B12] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    maxDrop2sKmh >= config.crashSpeedThresholdKmh * 0.7
                      ? 'bg-rose-500'
                      : 'bg-cyan-500'
                  }`}
                  style={{ width: `${stopDropPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Background, Blind Spot & Voice Alert Switches */}
          <div className="border-t border-[#1E293B] pt-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 flex items-center gap-2">
                {blindSpotAlertsEnabled ? (
                  <Bell className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-500" />
                )}
                Blind Spot Alerts
              </span>
              <button
                type="button"
                onClick={onToggleBlindSpotAlerts}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  blindSpotAlertsEnabled
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#070B12] border-[#1E293B] text-slate-400'
                }`}
              >
                {blindSpotAlertsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 flex items-center gap-2">
                {voiceAlertsEnabled && perspective !== 'admin' ? (
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                )}
                Voice Warnings
              </span>
              {perspective === 'admin' ? (
                <span
                  title="Voice warnings are disabled in Admin mode and play for vehicle/driver only."
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border bg-[#070B12] border-[#1E293B] text-slate-500"
                >
                  OFF (Admin)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onToggleVoiceAlerts}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    voiceAlertsEnabled
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                      : 'bg-[#070B12] border-[#1E293B] text-slate-400'
                  }`}
                >
                  {voiceAlertsEnabled ? 'ON' : 'OFF'}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Background OS Alerts</span>
              <button
                type="button"
                onClick={onRequestNotificationPermission}
                disabled={notificationPermission === 'granted' || notificationPermission === 'unsupported'}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                  notificationPermission === 'granted'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 cursor-default'
                    : notificationPermission === 'unsupported'
                    ? 'bg-[#070B12] border-[#1E293B] text-slate-500 cursor-not-allowed'
                    : 'bg-[#070B12] border-[#1E293B] text-slate-200 hover:border-cyan-400 cursor-pointer'
                }`}
              >
                {notificationPermission === 'granted'
                  ? 'Enabled'
                  : notificationPermission === 'denied'
                  ? 'Blocked'
                  : notificationPermission === 'unsupported'
                  ? 'N/A'
                  : 'Enable'}
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Screen Wake Lock</span>
              <button
                type="button"
                onClick={onToggleWakeLock}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  wakeLockEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#070B12] border-[#1E293B] text-slate-400 hover:text-slate-200'
                }`}
              >
                {wakeLockEnabled ? 'Awake' : 'Off'}
              </button>
            </div>

            {!isInstalled && (isInstallable || isIOS) && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => (isInstallable ? void install() : setShowIOSGuide(true))}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium bg-[#141F32] border border-[#1E293B] hover:border-cyan-500/60 text-cyan-300 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Install Road Buddy App
                </button>
              </div>
            )}
          </div>

          {/* Simulator Drive & Test Scenarios */}
          {feedMode === 'simulator' && (
            <div className="border-t border-[#1E293B] pt-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Route & Crash Simulator</span>
                <button
                  type="button"
                  onClick={onToggleSimRunning}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#141F32] border border-[#1E293B] hover:border-cyan-400 text-slate-200 cursor-pointer"
                >
                  {simRunning ? 'Pause' : 'Resume'}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Throttle Speed</span>
                  <span className="font-mono text-slate-200">{simTargetSpeed} km/h</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={140}
                  step={1}
                  value={simTargetSpeed}
                  onChange={(e) => onSimSpeedChange(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
                <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                  {[0, 40, 75, 110].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSimSpeedChange(preset)}
                      className={`py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                        simTargetSpeed === preset
                          ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300'
                          : 'bg-[#070B12] border-[#1E293B] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <Compass className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-400">Heading</span>
                <input
                  type="range"
                  min={0}
                  max={359}
                  value={Math.round(selfDevice.headingDeg)}
                  onChange={(e) => onSimHeadingChange(Number(e.target.value))}
                  className="flex-1 accent-cyan-400 cursor-pointer"
                />
                <span className="font-mono text-slate-200 w-9 text-right">
                  {Math.round(selfDevice.headingDeg)}°
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onTriggerIntersectionScenario}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#070B12] bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Test Intersection TTI (100m @ 40 km/h)
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTriggerSuddenStop}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer"
                  >
                    <OctagonAlert className="w-3.5 h-3.5" />
                    Sudden Stop
                  </button>
                  <button
                    type="button"
                    onClick={onResetCruiseScenario}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-[#141F32] border border-[#1E293B] hover:border-slate-500 rounded-lg transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Route
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Perspective Switcher (test Admin, Approaching & 3 Closest Responders live) */}
          <div className="border-t border-[#1E293B] pt-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span>Preview Alert Perspective</span>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-cyan-400 hover:underline cursor-pointer"
              >
                Admin Rules
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {perspectives.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onPerspectiveChange(p.id)}
                  className={`px-2 py-1 text-[10px] font-medium rounded border transition-colors truncate cursor-pointer ${
                    perspective === p.id
                      ? 'bg-[#141F32] border-cyan-500/60 text-cyan-300'
                      : 'bg-[#070B12] border-[#1E293B] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Stage: Live Map + TTI Geometry Watch Table */}
        <section className="flex flex-col gap-4 min-w-0">
          <div className="relative h-[440px] lg:h-[500px] w-full">
            <RoadMap
              center={{ lat: selfDevice.lat, lng: selfDevice.lng }}
              zoom={16}
              followCenter={feedMode === 'gps'}
              recenterSignal={recenterSignal}
              routeAnchor={routeAnchor}
              roadPaths={roadPaths}
              onRoadPathsLoaded={onRoadPathsLoaded}
              onLocateMe={onLocateMe}
              speedZones={speedZones}
              roadSegments={roadSegments}
              blindSpots={blindSpots}
              intersections={intersections}
              collisionEvals={collisionEvals}
              devices={devices}
              selfDeviceId={selfDevice.id}
              emergencyServices={emergencyServices}
              activeIncident={activeIncident}
              layers={DEFAULT_LAYERS}
            />

            {/* Compact corner HUD legend (single clean row, zero decorative dots) */}
            <div className="pointer-events-none absolute top-3 left-3 bg-[#070B12]/90 border border-[#1E293B] rounded-lg px-3 py-1.5 text-[11px] font-mono text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <span className="text-cyan-400">▲</span> Self / Zones
              </span>
              <span>
                <span className="text-amber-400">▲</span> Blind Spot
              </span>
              <span>
                <span className="text-sky-400">◇</span> TTI Arm
              </span>
              <span>
                <span className="text-rose-400">✖</span> Conflict / SOS
              </span>
            </div>
          </div>

          {/* Road-Geometry-Aware TTI Prediction Table */}
          <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-cyan-400" />
                  Intersection Time-to-Intersection (TTI = d / v)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {primaryEval
                    ? `${primaryEval.intersection.name} · ${
                        primaryEval.intersection.type === 'blind_turn' ? 'Blind turn' : 'Intersection'
                      } · Overlap window ≤ ${primaryEval.intersection.conflictWindowSec.toFixed(1)}s`
                    : 'No vehicles inside a configured intersection or blind-turn corridor'}
                </p>
              </div>
              {primaryEval?.isConflict ? (
                <span className="text-xs font-mono font-semibold text-rose-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  ✖ {primaryEval.conflictingVehicles.length} Converging · Δt{' '}
                  {primaryEval.maxDeltaTtiSec?.toFixed(1)}s
                </span>
              ) : (
                <span className="text-xs font-mono text-emerald-400">● No Collision Overlap</span>
              )}
            </div>

            {primaryEval && primaryEval.vehicles.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#1E293B] text-slate-400 text-left">
                      <th className="py-2 pr-3 font-medium">Vehicle</th>
                      <th className="py-2 pr-3 font-medium">Road Arm</th>
                      <th className="py-2 pr-3 font-medium text-right">Distance (m)</th>
                      <th className="py-2 pr-3 font-medium text-right">Speed</th>
                      <th className="py-2 pr-3 font-medium text-right">TTI (d / v)</th>
                      <th className="py-2 font-medium text-right">Assessment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]/60">
                    {primaryEval.vehicles.map((v) => {
                      const inConflict = primaryEval.conflictingVehicles.some(
                        (cv) => cv.deviceId === v.deviceId
                      );
                      return (
                        <tr key={v.deviceId} className="hover:bg-[#141F32]/50">
                          <td className="py-2 pr-3 text-slate-100 font-medium whitespace-nowrap">
                            {v.deviceLabel}
                          </td>
                          <td className="py-2 pr-3 text-slate-400 whitespace-nowrap">
                            {v.armLabel ?? 'Unaligned'}
                          </td>
                          <td className="py-2 pr-3 font-mono text-right text-slate-200">
                            {Math.round(v.distanceM)} m
                          </td>
                          <td className="py-2 pr-3 font-mono text-right text-slate-300">
                            {Math.round(v.speedKmh)} km/h ({v.velocityMs.toFixed(1)} m/s)
                          </td>
                          <td
                            className={`py-2 pr-3 font-mono text-right font-semibold ${
                              inConflict ? 'text-rose-400' : v.isApproaching ? 'text-cyan-300' : 'text-slate-500'
                            }`}
                          >
                            {v.ttiSec !== null ? `${v.ttiSec.toFixed(1)} s` : '—'}
                          </td>
                          <td
                            className={`py-2 text-right font-medium whitespace-nowrap ${
                              inConflict
                                ? 'text-rose-400'
                                : v.isApproaching
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {inConflict
                              ? '✖ Conflict Risk'
                              : v.isApproaching
                              ? '● Approaching'
                              : v.ignoreReason ?? 'Ignored'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-400 border-t border-[#1E293B]">
                Click <span className="text-cyan-300 font-medium">Test Intersection TTI (100m @ 40 km/h)</span> in the Simulator rail to watch Vehicle A and Vehicle B converge at 9.0 s while Vehicle C (departing) is excluded.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Telemetry Tray: Live Speed Chart + Recent Top Speeds */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 min-h-[200px]">
          <SpeedChart samples={samples} crashThresholdKmh={config.crashSpeedThresholdKmh} />
        </div>

        <div className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-100">Top Speeds Log</h3>
            <span className="text-[11px] text-slate-400 font-mono">Real-time peaks</span>
          </div>
          {topSpeedLogs.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-400 border-t border-[#1E293B]">
              <AlertTriangle className="w-4 h-4 text-slate-500 mb-1.5" />
              Drive above 20 km/h in Live GPS or Simulator mode to log top speeds.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E293B] text-slate-400 text-left">
                    <th className="py-1.5 pr-2 font-medium">Device</th>
                    <th className="py-1.5 pr-2 font-medium">Zone</th>
                    <th className="py-1.5 pr-2 font-medium text-right">Speed</th>
                    <th className="py-1.5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {topSpeedLogs.slice(0, 5).map((log) => (
                    <tr key={log.id}>
                      <td className="py-1.5 pr-2 text-slate-200 truncate max-w-[130px]">
                        {log.deviceLabel}
                      </td>
                      <td className="py-1.5 pr-2 text-slate-400 truncate max-w-[130px]">
                        {log.zoneName}
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-right text-cyan-300 font-semibold">
                        {log.speedKmh.toFixed(1)} km/h
                      </td>
                      <td className="py-1.5 font-mono text-right text-slate-500">
                        {new Date(log.timestampMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* iOS Safari Install Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0F1725] border border-[#1E293B] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Install Road Buddy on iOS
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              1. Tap the Share button in Safari.<br />
              2. Select Add to Home Screen for background-ready standalone launch.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 text-xs font-semibold bg-cyan-400 text-[#070B12] rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
