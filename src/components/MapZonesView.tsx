import React, { useState } from 'react';
import { Bell, BellOff, MapPin, Plus, Trash2 } from 'lucide-react';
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
import { MapLayerVisibility, RoadMap } from './RoadMap';
import { formatCoords } from '../lib/geo';

interface MapZonesViewProps {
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
  blindSpotAlertsEnabled: boolean;
  onToggleBlindSpotAlerts: () => void;
  onAddBlindSpot: (spot: Omit<BlindSpot, 'id' | 'createdAt'>) => void;
  onDeleteBlindSpot: (id: string) => void;
  onOpenAdmin: () => void;
  onOpenRoadLimits?: () => void;
}

export const MapZonesView: React.FC<MapZonesViewProps> = ({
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
  blindSpotAlertsEnabled,
  onToggleBlindSpotAlerts,
  onAddBlindSpot,
  onDeleteBlindSpot,
  onOpenAdmin,
  onOpenRoadLimits,
}) => {
  const [layers, setLayers] = useState<MapLayerVisibility>({
    speedZones: true,
    blindSpots: true,
    intersections: true,
    vehicles: true,
    services: true,
    incidents: true,
  });

  const [picked, setPicked] = useState<LatLng | null>(null);
  const [bsName, setBsName] = useState('');
  const [bsRadius, setBsRadius] = useState(120);
  const [bsNote, setBsNote] = useState('');

  const handleSubmitBlindSpot = (e: React.FormEvent) => {
    e.preventDefault();
    const target = picked ?? center;
    if (!bsName.trim()) return;
    onAddBlindSpot({
      name: bsName.trim(),
      lat: target.lat,
      lng: target.lng,
      radiusM: Math.max(40, Math.min(800, bsRadius)),
      note: bsNote.trim() || 'Obstructed visibility — slow down and check mirrors.',
      createdBy: user?.uid ?? 'guest',
      createdByName: user?.displayName ?? 'Driver (Preview)',
      createdByRole: user?.role === 'admin' ? 'admin' : 'user',
      verified: user?.role === 'admin',
    });
    setBsName('');
    setBsNote('');
    setPicked(null);
  };

  const toggleLayer = (key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="p-4 lg:p-5 pb-20 md:pb-6 max-w-[1600px] mx-auto w-full grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4">
      <aside className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 flex flex-col gap-4 max-h-[calc(100vh-110px)] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-100">Map & Safety Zones</h2>
          <button
            type="button"
            onClick={onToggleBlindSpotAlerts}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
              blindSpotAlertsEnabled
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-[#070B12] border-[#1E293B] text-slate-400'
            }`}
          >
            {blindSpotAlertsEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
            Blind Spots {blindSpotAlertsEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Layer Visibility Controls */}
        <div className="border-t border-[#1E293B] pt-3">
          <div className="text-[11px] font-medium text-slate-400 mb-2">Map Layers</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['speedZones', 'Speed Zones'],
                ['blindSpots', 'Blind Spots'],
                ['intersections', 'Intersections'],
                ['vehicles', 'Vehicles'],
                ['services', 'Emergency'],
                ['incidents', 'Incidents'],
              ] as Array<[keyof MapLayerVisibility, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleLayer(key)}
                className={`px-2.5 py-1.5 text-xs rounded-md border text-left transition-colors cursor-pointer ${
                  layers[key]
                    ? 'bg-[#141F32] border-cyan-500/50 text-slate-100'
                    : 'bg-[#070B12] border-[#1E293B] text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Add Blind Spot (User & Admin) */}
        <form onSubmit={handleSubmitBlindSpot} className="border-t border-[#1E293B] pt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Add Blind Spot
            </h3>
            <span className="text-[10px] font-mono text-slate-400">Click map to pin</span>
          </div>

          <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
            <MapPin className="w-3 h-3 text-cyan-400" />
            {picked ? formatCoords(picked.lat, picked.lng) : `${formatCoords(center.lat, center.lng)} (current)`}
          </div>

          <input
            type="text"
            value={bsName}
            onChange={(e) => setBsName(e.target.value)}
            placeholder="Blind spot label (e.g., West Alley Exit)"
            className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            required
          />

          <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
            <input
              type="range"
              min={50}
              max={400}
              step={10}
              value={bsRadius}
              onChange={(e) => setBsRadius(Number(e.target.value))}
              className="accent-amber-400 cursor-pointer"
            />
            <span className="text-[11px] font-mono text-slate-300 w-12 text-right">{bsRadius} m</span>
          </div>

          <input
            type="text"
            value={bsNote}
            onChange={(e) => setBsNote(e.target.value)}
            placeholder="Warning note (optional)"
            className="w-full px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />

          <button
            type="submit"
            className="w-full py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-[#070B12] rounded-lg transition-colors cursor-pointer"
          >
            Save Blind Spot Zone
          </button>
        </form>

        {/* Active Blind Spots List */}
        <div className="border-t border-[#1E293B] pt-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Blind Spots ({blindSpots.length})</span>
            <button type="button" onClick={onOpenAdmin} className="text-[11px] text-cyan-400 hover:underline cursor-pointer">
              Manage Zones
            </button>
          </div>
          {blindSpots.length === 0 ? (
            <p className="text-xs text-slate-500">No blind spots configured yet.</p>
          ) : (
            <div className="space-y-1.5">
              {blindSpots.map((spot) => {
                const canDelete = user?.role === 'admin' || !user || spot.createdBy === user.uid;
                return (
                  <div
                    key={spot.id}
                    className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#070B12] border border-[#1E293B]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-amber-200 truncate">{spot.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {spot.radiusM} m · {spot.verified ? 'Admin Verified' : 'User Reported'}
                      </div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteBlindSpot(spot.id)}
                        className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                        title="Remove blind spot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Configured Speed Zones, Road Limits & Intersections Summary */}
        <div className="border-t border-[#1E293B] pt-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">
              Speed Zones ({speedZones.length}) · Roads ({roadSegments.length})
            </span>
            {onOpenRoadLimits && (
              <button
                type="button"
                onClick={onOpenRoadLimits}
                className="text-[11px] text-cyan-400 hover:underline shrink-0 cursor-pointer"
              >
                Mark Road
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {roadSegments.map((seg) => (
              <div key={seg.id} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{seg.name}</span>
                <span className="font-mono text-rose-300 shrink-0 ml-2">
                  {seg.maxSpeedKmh} km/h · {seg.lengthM} m
                </span>
              </div>
            ))}
            {speedZones.map((z) => (
              <div key={z.id} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{z.name}</span>
                <span className="font-mono text-cyan-300 shrink-0 ml-2">
                  {z.maxSpeedKmh} km/h · {z.radiusM} m
                </span>
              </div>
            ))}
            {intersections.map((n) => (
              <div key={n.id} className="flex items-center justify-between text-slate-300">
                <span className="truncate">{n.name}</span>
                <span className="font-mono text-sky-300 shrink-0 ml-2">
                  {n.approachArms.length} arms · {n.detectionRadiusM} m
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <div className="h-[520px] lg:h-[calc(100vh-110px)]">
        <RoadMap
          center={center}
          zoom={16}
          speedZones={speedZones}
          roadSegments={roadSegments}
          blindSpots={blindSpots}
          intersections={intersections}
          collisionEvals={collisionEvals}
          devices={devices}
          selfDeviceId={selfDeviceId}
          emergencyServices={emergencyServices}
          activeIncident={activeIncident}
          layers={layers}
          pickedLocation={picked}
          onMapClick={(pos) => setPicked(pos)}
        />
      </div>
    </div>
  );
};
