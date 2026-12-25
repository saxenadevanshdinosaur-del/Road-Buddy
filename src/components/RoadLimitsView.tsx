import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Crosshair,
  Gauge,
  LocateFixed,
  Navigation,
  Plus,
  Route,
  Trash2,
} from 'lucide-react';
import {
  BlindSpot,
  CollisionRiskEvaluation,
  DeviceTelemetry,
  EmergencyIncident,
  EmergencyServiceContact,
  IntersectionNode,
  LatLng,
  RoadSpeedSegment,
  SpeedZone,
  UserProfile,
} from '../types';
import { DraftRoadSegment, MapLayerVisibility, RoadMap } from './RoadMap';
import { formatCoords, haversineDistanceM, polylineLengthM } from '../lib/geo';

interface RoadLimitsViewProps {
  center: LatLng;
  speedZones: SpeedZone[];
  roadSegments: RoadSpeedSegment[];
  blindSpots: BlindSpot[];
  intersections: IntersectionNode[];
  collisionEvals: CollisionRiskEvaluation[];
  devices: DeviceTelemetry[];
  selfDeviceId: string;
  emergencyServices: EmergencyServiceContact[];
  activeIncident: EmergencyIncident | null;
  user: UserProfile | null;
  onAddRoadSegment: (segment: Omit<RoadSpeedSegment, 'id' | 'createdAt'>) => void;
  onDeleteRoadSegment: (id: string) => void;
  onLocateMe: () => void;
  recenterSignal: number;
}

const SPEED_PRESETS = [20, 30, 40, 50, 60, 80];

const DEFAULT_LAYERS: MapLayerVisibility = {
  speedZones: true,
  blindSpots: false,
  intersections: true,
  vehicles: true,
  services: false,
  incidents: true,
};

export const RoadLimitsView: React.FC<RoadLimitsViewProps> = ({
  center,
  speedZones,
  roadSegments,
  blindSpots,
  intersections,
  collisionEvals,
  devices,
  selfDeviceId,
  emergencyServices,
  activeIncident,
  user,
  onAddRoadSegment,
  onDeleteRoadSegment,
  onLocateMe,
  recenterSignal,
}) => {
  const [pickStep, setPickStep] = useState<'start' | 'end'>('start');
  const [startPoint, setStartPoint] = useState<LatLng | null>(null);
  const [endPoint, setEndPoint] = useState<LatLng | null>(null);
  const [draftPath, setDraftPath] = useState<LatLng[]>([]);
  const [isSnapped, setIsSnapped] = useState<boolean | null>(null);

  const [name, setName] = useState('');
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(30);
  const [corridorWidthM, setCorridorWidthM] = useState(35);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; seq: number } | null>(
    null
  );

  const draftSegment = useMemo<DraftRoadSegment | null>(() => {
    if (!startPoint && !endPoint) return null;
    return {
      start: startPoint,
      end: endPoint,
      path: draftPath,
      maxSpeedKmh,
    };
  }, [startPoint, endPoint, draftPath, maxSpeedKmh]);

  const draftLengthM = useMemo(() => {
    if (!startPoint || !endPoint) return 0;
    if (draftPath.length >= 2) return Math.round(polylineLengthM(draftPath));
    return Math.round(haversineDistanceM(startPoint, endPoint));
  }, [startPoint, endPoint, draftPath]);

  const handleMapClick = useCallback(
    (pos: LatLng) => {
      if (pickStep === 'start') {
        setStartPoint(pos);
        setDraftPath([]);
        setIsSnapped(null);
        setPickStep('end');
      } else {
        setEndPoint(pos);
        setDraftPath([]);
        setIsSnapped(null);
      }
    },
    [pickStep]
  );

  const handleUseCurrentGps = (target: 'start' | 'end') => {
    const pos = { lat: center.lat, lng: center.lng };
    if (target === 'start') {
      setStartPoint(pos);
      setDraftPath([]);
      setIsSnapped(null);
      if (!endPoint) setPickStep('end');
    } else {
      setEndPoint(pos);
      setDraftPath([]);
      setIsSnapped(null);
    }
  };

  const handleSwapEndpoints = () => {
    const prevStart = startPoint;
    const prevEnd = endPoint;
    setStartPoint(prevEnd);
    setEndPoint(prevStart);
    setDraftPath([]);
    setIsSnapped(null);
  };

  const handleClearDraft = () => {
    setStartPoint(null);
    setEndPoint(null);
    setDraftPath([]);
    setIsSnapped(null);
    setPickStep('start');
  };

  const handleDraftRouteLoaded = useCallback((path: LatLng[], snapped: boolean) => {
    setDraftPath(path);
    setIsSnapped(snapped);
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startPoint || !endPoint) return;
    const finalPath = draftPath.length >= 2 ? draftPath : [startPoint, endPoint];
    const lengthM = Math.round(polylineLengthM(finalPath));
    const trimmedName = name.trim() || `Road Segment (${maxSpeedKmh} km/h)`;

    onAddRoadSegment({
      name: trimmedName,
      startLat: startPoint.lat,
      startLng: startPoint.lng,
      endLat: endPoint.lat,
      endLng: endPoint.lng,
      path: finalPath,
      corridorWidthM: Math.max(15, Math.min(120, corridorWidthM)),
      maxSpeedKmh: Math.max(5, Math.min(200, maxSpeedKmh)),
      lengthM,
      createdBy: user?.uid ?? 'guest',
      createdByRole: user?.role === 'admin' ? 'admin' : 'user',
    });

    setName('');
    handleClearDraft();
  };

  const handleFocusSegment = (seg: RoadSpeedSegment) => {
    const mid =
      seg.path && seg.path.length >= 2
        ? seg.path[Math.floor(seg.path.length / 2)]
        : { lat: (seg.startLat + seg.endLat) / 2, lng: (seg.startLng + seg.endLng) / 2 };
    setFocusTarget({ lat: mid.lat, lng: mid.lng, seq: Date.now() });
  };

  return (
    <div className="p-4 lg:p-5 pb-20 md:pb-6 max-w-[1600px] mx-auto w-full grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-4">
      <aside className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 flex flex-col gap-4 max-h-[calc(100vh-110px)] overflow-y-auto">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100 flex items-center gap-2">
            <Route className="w-4 h-4 text-cyan-400" />
            Road Speed Limits
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Click the map to place a road&apos;s <span className="text-emerald-300 font-medium">Start</span> and{' '}
            <span className="text-rose-300 font-medium">End</span> points, then set its maximum speed.
          </p>
        </div>

        {/* 2-Step Start / End Picker */}
        <form onSubmit={handleSave} className="space-y-3 border-t border-[#1E293B] pt-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPickStep('start')}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                pickStep === 'start'
                  ? 'bg-emerald-950/40 border-emerald-400 text-emerald-200'
                  : 'bg-[#070B12] border-[#1E293B] text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-emerald-500 text-[#070B12] text-[10px] font-bold inline-flex items-center justify-center">
                    S
                  </span>
                  Start Point
                </span>
                {pickStep === 'start' && <Crosshair className="w-3.5 h-3.5 text-emerald-400" />}
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-400 truncate">
                {startPoint ? formatCoords(startPoint.lat, startPoint.lng) : 'Click map to set'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPickStep('end')}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                pickStep === 'end'
                  ? 'bg-rose-950/40 border-rose-400 text-rose-200'
                  : 'bg-[#070B12] border-[#1E293B] text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                    E
                  </span>
                  End Point
                </span>
                {pickStep === 'end' && <Crosshair className="w-3.5 h-3.5 text-rose-400" />}
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-400 truncate">
                {endPoint ? formatCoords(endPoint.lat, endPoint.lng) : 'Click map to set'}
              </div>
            </button>
          </div>

          {/* Quick GPS & Swap / Clear */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleUseCurrentGps('start')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#070B12] border border-[#1E293B] hover:border-emerald-400 text-slate-300 rounded cursor-pointer"
            >
              <LocateFixed className="w-3 h-3 text-emerald-400" />
              Start = My GPS
            </button>
            <button
              type="button"
              onClick={() => handleUseCurrentGps('end')}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#070B12] border border-[#1E293B] hover:border-rose-400 text-slate-300 rounded cursor-pointer"
            >
              <LocateFixed className="w-3 h-3 text-rose-400" />
              End = My GPS
            </button>
            {(startPoint || endPoint) && (
              <>
                <button
                  type="button"
                  onClick={handleSwapEndpoints}
                  title="Swap start and end points"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#070B12] border border-[#1E293B] hover:border-cyan-400 text-slate-300 rounded cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Swap
                </button>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  className="px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}
          </div>

          {/* Draft length & snap status */}
          {startPoint && endPoint && (
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#070B12] border border-cyan-500/30 text-[11px]">
              <span className="text-slate-300 font-mono">
                Length:{' '}
                <strong className="text-cyan-300">
                  {draftLengthM >= 1000
                    ? `${(draftLengthM / 1000).toFixed(2)} km`
                    : `${draftLengthM} m`}
                </strong>
              </span>
              <span className={isSnapped ? 'text-emerald-400 font-medium' : 'text-amber-300'}>
                {isSnapped === null
                  ? 'Tracing road…'
                  : isSnapped
                  ? 'Snapped to road'
                  : 'Direct segment'}
              </span>
            </div>
          )}

          {/* Road name */}
          <label className="block space-y-1 text-xs">
            <span className="text-slate-300 font-medium">Road / Stretch Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Main St (Gate 1 to Bridge)"
              className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </label>

          {/* Max Speed Limit + Presets */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                Max Speed Limit (km/h)
              </span>
              <input
                type="number"
                min={5}
                max={200}
                value={maxSpeedKmh}
                onChange={(e) => setMaxSpeedKmh(Number(e.target.value))}
                className="w-20 px-2.5 py-1 font-mono text-right bg-[#070B12] border border-[#1E293B] rounded-md text-slate-100"
              />
            </div>
            <div className="grid grid-cols-6 gap-1">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMaxSpeedKmh(preset)}
                  className={`py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                    maxSpeedKmh === preset
                      ? 'bg-cyan-400 text-[#070B12] border-cyan-300 font-semibold'
                      : 'bg-[#070B12] border-[#1E293B] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Lateral Corridor Width Tolerance */}
          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Road Width / GPS Tolerance</span>
              <span className="font-mono text-slate-200">{corridorWidthM} m</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={corridorWidthM}
              onChange={(e) => setCorridorWidthM(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <button
            type="submit"
            disabled={!startPoint || !endPoint}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 disabled:bg-[#1E293B] disabled:text-slate-500 text-[#070B12] rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Road Speed Limit
          </button>
        </form>

        {/* Saved Road Segments List */}
        <div className="border-t border-[#1E293B] pt-3 space-y-2">
          <div className="text-xs font-semibold text-slate-200">
            Marked Roads ({roadSegments.length})
          </div>
          {roadSegments.length === 0 ? (
            <p className="text-xs text-slate-500">
              No road stretches marked yet. Pick a Start and End point on the map to add one.
            </p>
          ) : (
            <div className="space-y-2">
              {roadSegments.map((seg) => {
                const canDelete = user?.role === 'admin' || !user || seg.createdBy === user.uid;
                const accent =
                  seg.maxSpeedKmh <= 30
                    ? 'text-rose-300 border-rose-500/40 bg-rose-950/30'
                    : seg.maxSpeedKmh <= 50
                    ? 'text-amber-300 border-amber-500/40 bg-amber-950/30'
                    : 'text-cyan-300 border-cyan-500/40 bg-cyan-950/30';
                return (
                  <div
                    key={seg.id}
                    className="p-2.5 rounded-lg bg-[#070B12] border border-[#1E293B] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {seg.name}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${accent}`}
                          >
                            MAX {seg.maxSpeedKmh} km/h
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {seg.lengthM >= 1000
                              ? `${(seg.lengthM / 1000).toFixed(2)} km`
                              : `${seg.lengthM} m`}{' '}
                            · ±{seg.corridorWidthM}m
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleFocusSegment(seg)}
                          title="Focus road on map"
                          className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteRoadSegment(seg.id)}
                            title="Delete road speed limit"
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between gap-2">
                      <span className="truncate">
                        S: {seg.startLat.toFixed(4)}, {seg.startLng.toFixed(4)}
                      </span>
                      <span className="truncate">
                        E: {seg.endLat.toFixed(4)}, {seg.endLng.toFixed(4)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Interactive Road Segment Map */}
      <div className="relative h-[540px] lg:h-[calc(100vh-110px)]">
        <div className="pointer-events-none absolute top-3 left-3 z-20 px-3 py-1.5 rounded-lg bg-[#070B12]/90 border border-[#1E293B] text-xs text-slate-200 shadow-lg">
          {pickStep === 'start' ? (
            <span>
              Step 1: Click map to place <strong className="text-emerald-400">Start Point (S)</strong>
            </span>
          ) : (
            <span>
              Step 2: Click map to place <strong className="text-rose-400">End Point (E)</strong>
            </span>
          )}
        </div>
        <RoadMap
          center={center}
          zoom={16}
          recenterSignal={recenterSignal}
          focusTarget={focusTarget}
          onLocateMe={onLocateMe}
          speedZones={speedZones}
          roadSegments={roadSegments}
          draftSegment={draftSegment}
          onDraftRouteLoaded={handleDraftRouteLoaded}
          blindSpots={blindSpots}
          intersections={intersections}
          collisionEvals={collisionEvals}
          devices={devices}
          selfDeviceId={selfDeviceId}
          emergencyServices={emergencyServices}
          activeIncident={activeIncident}
          layers={DEFAULT_LAYERS}
          onMapClick={handleMapClick}
        />
      </div>
    </div>
  );
};
