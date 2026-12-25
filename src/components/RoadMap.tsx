import React, { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  MapMouseEvent,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin } from 'lucide-react';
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
} from '../types';
import { downsamplePath, offsetLatLng } from '../lib/geo';

export interface MapLayerVisibility {
  speedZones: boolean;
  blindSpots: boolean;
  intersections: boolean;
  vehicles: boolean;
  services: boolean;
  incidents: boolean;
}

export interface RoadPaths {
  ew: LatLng[]; // East-West road polyline through intersection
  ns: LatLng[]; // North-South road polyline through intersection
}

export interface DraftRoadSegment {
  start: LatLng | null;
  end: LatLng | null;
  path: LatLng[];
  maxSpeedKmh?: number;
}

interface RoadMapProps {
  center: LatLng;
  zoom?: number;
  followCenter?: boolean;
  recenterSignal?: number;
  focusTarget?: { lat: number; lng: number; seq: number } | null;
  routeAnchor?: LatLng;
  roadPaths?: RoadPaths | null;
  onRoadPathsLoaded?: (paths: RoadPaths) => void;
  onLocateMe?: () => void;
  speedZones: SpeedZone[];
  roadSegments?: RoadSpeedSegment[];
  draftSegment?: DraftRoadSegment | null;
  onDraftRouteLoaded?: (path: LatLng[], snapped: boolean) => void;
  blindSpots: BlindSpot[];
  intersections: IntersectionNode[];
  collisionEvals: CollisionRiskEvaluation[];
  devices: DeviceTelemetry[];
  selfDeviceId: string;
  emergencyServices: EmergencyServiceContact[];
  activeIncident: EmergencyIncident | null;
  layers: MapLayerVisibility;
  pickedLocation?: LatLng | null;
  onMapClick?: (pos: LatLng) => void;
  onSelectZone?: (zone: SpeedZone) => void;
  onSelectBlindSpot?: (spot: BlindSpot) => void;
  onSelectIntersection?: (node: IntersectionNode) => void;
  className?: string;
}

const DEFAULT_LAYERS: MapLayerVisibility = {
  speedZones: true,
  blindSpots: true,
  intersections: true,
  vehicles: true,
  services: true,
  incidents: true,
};

interface MapOverlayInstance {
  setMap: (map: unknown) => void;
}

interface GoogleMapsRuntime {
  Circle: new (opts: Record<string, unknown>) => MapOverlayInstance;
  Polyline: new (opts: Record<string, unknown>) => MapOverlayInstance;
}

function getGoogleMapsRuntime(): GoogleMapsRuntime | null {
  const g = (window as unknown as { google?: { maps?: GoogleMapsRuntime } }).google;
  return g?.maps?.Circle && g?.maps?.Polyline ? g.maps : null;
}

/** Fetches real driving road polylines via Routes API (once per anchor, zero retry loops). */
const RoutePathLoader: React.FC<{
  anchor?: LatLng;
  onLoaded?: (paths: RoadPaths) => void;
}> = ({ anchor, onLoaded }) => {
  const routesLib = useMapsLibrary('routes') as unknown as {
    Route?: {
      computeRoutes: (req: Record<string, unknown>) => Promise<{
        routes?: Array<{ path?: Array<{ lat: number | (() => number); lng: number | (() => number) }> }>;
      }>;
    };
  } | null;
  const lastKeyRef = useRef<string | null>(null);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const anchorKey = anchor ? `${anchor.lat.toFixed(4)},${anchor.lng.toFixed(4)}` : '';

  useEffect(() => {
    if (!routesLib?.Route || !anchor || !anchorKey || !onLoadedRef.current) return;
    if (lastKeyRef.current === anchorKey) return;
    lastKeyRef.current = anchorKey;

    let cancelled = false;

    const toPlainPath = (
      raw?: Array<{ lat: number | (() => number); lng: number | (() => number) }>
    ): LatLng[] => {
      if (!Array.isArray(raw)) return [];
      return raw.map((p) => ({
        lat: typeof p.lat === 'function' ? p.lat() : p.lat,
        lng: typeof p.lng === 'function' ? p.lng() : p.lng,
      }));
    };

    const run = async () => {
      try {
        const RouteClass = routesLib.Route!;
        const eastEnd = offsetLatLng(anchor, 81, 360);
        const westEnd = offsetLatLng(anchor, 261, 360);
        const northEnd = offsetLatLng(anchor, 351, 360);
        const southEnd = offsetLatLng(anchor, 171, 360);

        const [ewRes, nsRes] = await Promise.all([
          RouteClass.computeRoutes({
            origin: eastEnd,
            destination: westEnd,
            travelMode: 'DRIVING',
            fields: ['path'],
          }),
          RouteClass.computeRoutes({
            origin: northEnd,
            destination: southEnd,
            travelMode: 'DRIVING',
            fields: ['path'],
          }),
        ]);

        if (cancelled) return;
        const ew = toPlainPath(ewRes.routes?.[0]?.path);
        const ns = toPlainPath(nsRes.routes?.[0]?.path);
        if (ew.length >= 2 && ns.length >= 2) {
          onLoadedRef.current?.({ ew, ns });
        }
      } catch (err) {
        console.warn('Routes API road-snap unavailable, falling back to street-aligned vectors:', err);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [routesLib, anchorKey]);

  return null;
};

/** Snaps a Start -> End draft road speed limit segment onto the real driving road once per pair. */
const DraftRouteLoader: React.FC<{
  start?: LatLng | null;
  end?: LatLng | null;
  onLoaded?: (path: LatLng[], snapped: boolean) => void;
}> = ({ start, end, onLoaded }) => {
  const routesLib = useMapsLibrary('routes') as unknown as {
    Route?: {
      computeRoutes: (req: Record<string, unknown>) => Promise<{
        routes?: Array<{ path?: Array<{ lat: number | (() => number); lng: number | (() => number) }> }>;
      }>;
    };
  } | null;
  const lastPairKeyRef = useRef<string | null>(null);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const pairKey =
    start && end
      ? `${start.lat.toFixed(5)},${start.lng.toFixed(5)}->${end.lat.toFixed(5)},${end.lng.toFixed(5)}`
      : '';

  useEffect(() => {
    if (!start || !end || !pairKey || !onLoadedRef.current) return;
    if (lastPairKeyRef.current === pairKey) return;
    lastPairKeyRef.current = pairKey;

    let cancelled = false;
    const fallback = [start, end];

    if (!routesLib?.Route) {
      onLoadedRef.current(fallback, false);
      return;
    }

    const run = async () => {
      try {
        const res = await routesLib.Route!.computeRoutes({
          origin: start,
          destination: end,
          travelMode: 'DRIVING',
          fields: ['path'],
        });
        if (cancelled) return;
        const raw = res.routes?.[0]?.path;
        if (Array.isArray(raw) && raw.length >= 2) {
          const plain = raw.map((p) => ({
            lat: typeof p.lat === 'function' ? p.lat() : p.lat,
            lng: typeof p.lng === 'function' ? p.lng() : p.lng,
          }));
          onLoadedRef.current?.(downsamplePath(plain, 160), true);
        } else {
          onLoadedRef.current?.(fallback, false);
        }
      } catch (err) {
        console.warn('Draft road snap unavailable, using direct line:', err);
        if (!cancelled) onLoadedRef.current?.(fallback, false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [routesLib, pairKey]);

  return null;
};

function segmentColor(maxSpeedKmh: number): string {
  if (maxSpeedKmh <= 30) return '#F43F5E'; // Rose for strict slow roads
  if (maxSpeedKmh <= 50) return '#F59E0B'; // Amber for urban limits
  return '#06B6D4'; // Cyan for faster corridors
}

/** Manages imperative Google Maps Circle & Polyline overlays via refs (zero state loops). */
const ImperativeOverlays: React.FC<{
  speedZones: SpeedZone[];
  roadSegments: RoadSpeedSegment[];
  draftSegment?: DraftRoadSegment | null;
  blindSpots: BlindSpot[];
  intersections: IntersectionNode[];
  collisionEvals: CollisionRiskEvaluation[];
  activeIncident: EmergencyIncident | null;
  layers: MapLayerVisibility;
  warningRadiusM: number;
  followCenter?: boolean;
  recenterSignal?: number;
  focusTarget?: { lat: number; lng: number; seq: number } | null;
  roadPaths?: RoadPaths | null;
  center: LatLng;
}> = ({
  speedZones,
  roadSegments,
  draftSegment,
  blindSpots,
  intersections,
  collisionEvals,
  activeIncident,
  layers,
  warningRadiusM,
  followCenter,
  recenterSignal,
  focusTarget,
  roadPaths,
  center,
}) => {
  const map = useMap();
  const overlaysRef = useRef<MapOverlayInstance[]>([]);

  useEffect(() => {
    if (!map || !followCenter) return;
    map.panTo(center);
  }, [map, followCenter, center.lat, center.lng]);

  useEffect(() => {
    if (!map || !recenterSignal) return;
    map.panTo(center);
    if (typeof (map as unknown as { setZoom?: (z: number) => void }).setZoom === 'function') {
      (map as unknown as { setZoom: (z: number) => void }).setZoom(17);
    }
  }, [map, recenterSignal]);

  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
    if (typeof (map as unknown as { setZoom?: (z: number) => void }).setZoom === 'function') {
      (map as unknown as { setZoom: (z: number) => void }).setZoom(16);
    }
  }, [map, focusTarget?.seq]);

  useEffect(() => {
    if (!map) return;
    const mapsRuntime = getGoogleMapsRuntime();
    if (!mapsRuntime) return;

    // Clear previous overlays
    for (const ov of overlaysRef.current) {
      ov.setMap(null);
    }
    overlaysRef.current = [];

    const conflictByIntersection: Record<string, boolean> = {};
    for (const ev of collisionEvals) {
      if (ev.isConflict) {
        conflictByIntersection[ev.intersection.id] = true;
      }
    }

    if (layers.speedZones) {
      for (const z of speedZones) {
        const circle = new mapsRuntime.Circle({
          map,
          center: { lat: z.lat, lng: z.lng },
          radius: z.radiusM,
          strokeColor: '#06B6D4',
          strokeOpacity: 0.72,
          strokeWeight: 1.5,
          fillColor: '#06B6D4',
          fillOpacity: 0.08,
          clickable: false,
        });
        overlaysRef.current.push(circle);
      }

      for (const seg of roadSegments) {
        const poly =
          seg.path && seg.path.length >= 2
            ? seg.path
            : [
                { lat: seg.startLat, lng: seg.startLng },
                { lat: seg.endLat, lng: seg.endLng },
              ];
        const color = segmentColor(seg.maxSpeedKmh);
        const halo = new mapsRuntime.Polyline({
          map,
          path: poly,
          strokeColor: color,
          strokeOpacity: 0.24,
          strokeWeight: Math.max(12, Math.min(28, seg.corridorWidthM * 0.45)),
          clickable: false,
        });
        const core = new mapsRuntime.Polyline({
          map,
          path: poly,
          strokeColor: color,
          strokeOpacity: 0.95,
          strokeWeight: 5,
          clickable: false,
        });
        overlaysRef.current.push(halo, core);
      }
    }

    if (draftSegment && draftSegment.start && draftSegment.end) {
      const previewPath =
        draftSegment.path.length >= 2 ? draftSegment.path : [draftSegment.start, draftSegment.end];
      const previewLine = new mapsRuntime.Polyline({
        map,
        path: previewPath,
        strokeColor: '#22D3EE',
        strokeOpacity: 0.95,
        strokeWeight: 6,
        clickable: false,
      });
      overlaysRef.current.push(previewLine);
    }

    if (layers.blindSpots) {
      for (const bs of blindSpots) {
        const circle = new mapsRuntime.Circle({
          map,
          center: { lat: bs.lat, lng: bs.lng },
          radius: bs.radiusM,
          strokeColor: '#F59E0B',
          strokeOpacity: bs.verified ? 0.9 : 0.65,
          strokeWeight: bs.verified ? 2 : 1.5,
          fillColor: '#F59E0B',
          fillOpacity: 0.14,
          clickable: false,
        });
        overlaysRef.current.push(circle);
      }
    }

    if (layers.intersections) {
      for (const node of intersections) {
        const isConflict = Boolean(conflictByIntersection[node.id]);
        const strokeColor = isConflict ? '#EF4444' : '#38BDF8';

        const zoneCircle = new mapsRuntime.Circle({
          map,
          center: { lat: node.lat, lng: node.lng },
          radius: node.detectionRadiusM,
          strokeColor,
          strokeOpacity: isConflict ? 0.85 : 0.35,
          strokeWeight: isConflict ? 2 : 1,
          fillColor: strokeColor,
          fillOpacity: isConflict ? 0.1 : 0.03,
          clickable: false,
        });
        overlaysRef.current.push(zoneCircle);

        for (const arm of node.approachArms) {
          const end = offsetLatLng({ lat: node.lat, lng: node.lng }, arm.bearingDeg, arm.lengthM);
          const line = new mapsRuntime.Polyline({
            map,
            path: [
              { lat: node.lat, lng: node.lng },
              end,
            ],
            strokeColor: isConflict ? '#EF4444' : '#06B6D4',
            strokeOpacity: isConflict ? 0.95 : 0.72,
            strokeWeight: isConflict ? 5 : 3.5,
            clickable: false,
          });
          overlaysRef.current.push(line);
        }
      }
    }

    if (layers.incidents && activeIncident && activeIncident.status !== 'resolved_ok') {
      const blast = new mapsRuntime.Circle({
        map,
        center: { lat: activeIncident.lat, lng: activeIncident.lng },
        radius: 110,
        strokeColor: '#EF4444',
        strokeOpacity: 0.95,
        strokeWeight: 2.5,
        fillColor: '#EF4444',
        fillOpacity: 0.24,
        clickable: false,
      });
      const warn = new mapsRuntime.Circle({
        map,
        center: { lat: activeIncident.lat, lng: activeIncident.lng },
        radius: Math.min(warningRadiusM, 1200),
        strokeColor: '#F59E0B',
        strokeOpacity: 0.45,
        strokeWeight: 1,
        fillColor: '#F59E0B',
        fillOpacity: 0.03,
        clickable: false,
      });
      overlaysRef.current.push(blast, warn);
    }

    if (roadPaths) {
      for (const path of [roadPaths.ew, roadPaths.ns]) {
        if (path.length >= 2) {
          const line = new mapsRuntime.Polyline({
            map,
            path,
            strokeColor: '#38BDF8',
            strokeOpacity: 0.42,
            strokeWeight: 4,
            clickable: false,
          });
          overlaysRef.current.push(line);
        }
      }
    }

    return () => {
      for (const ov of overlaysRef.current) {
        ov.setMap(null);
      }
      overlaysRef.current = [];
    };
  }, [
    map,
    speedZones,
    roadSegments,
    draftSegment,
    blindSpots,
    intersections,
    collisionEvals,
    activeIncident,
    layers,
    warningRadiusM,
    roadPaths,
  ]);

  return null;
};

export const RoadMap: React.FC<RoadMapProps> = ({
  center,
  zoom = 16,
  followCenter = false,
  recenterSignal = 0,
  focusTarget = null,
  routeAnchor,
  roadPaths = null,
  onRoadPathsLoaded,
  onLocateMe,
  speedZones,
  roadSegments = [],
  draftSegment = null,
  onDraftRouteLoaded,
  blindSpots,
  intersections,
  collisionEvals,
  devices,
  selfDeviceId,
  emergencyServices,
  activeIncident,
  layers = DEFAULT_LAYERS,
  pickedLocation = null,
  onMapClick,
  onSelectZone,
  onSelectBlindSpot,
  onSelectIntersection,
  className = '',
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const conflictDeviceSet: Record<string, boolean> = {};
  const conflictIntersectionSet: Record<string, boolean> = {};
  for (const ev of collisionEvals) {
    if (ev.isConflict) {
      conflictIntersectionSet[ev.intersection.id] = true;
      for (const v of ev.conflictingVehicles) {
        conflictDeviceSet[v.deviceId] = true;
      }
    }
  }

  if (!apiKey) {
    return (
      <div
        className={`w-full h-full min-h-[360px] bg-[#0B111C] border border-[#1E293B] rounded-xl flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <MapPin className="w-8 h-8 text-slate-500 mb-3" />
        <h3 className="font-display text-base font-semibold text-slate-200">Map View Unavailable</h3>
        <p className="text-xs text-slate-400 mt-1 max-w-sm">
          Google Maps API key is not configured in this environment. Telemetry, speed logging, TTI prediction, and emergency alerts remain active.
        </p>
      </div>
    );
  }

  const handleClick = (e: MapMouseEvent) => {
    if (onMapClick && e.detail.latLng) {
      onMapClick({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
    }
  };

  return (
    <div className={`relative w-full h-full min-h-[360px] rounded-xl overflow-hidden border border-[#1E293B] bg-[#0B111C] ${className}`}>
      <APIProvider apiKey={apiKey} language="en" region="US">
        <GoogleMap
          style={{ width: '100%', height: '100%' }}
          defaultCenter={center}
          defaultZoom={zoom}
          mapId="DEMO_MAP_ID"
          colorScheme="DARK"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          onClick={handleClick}
        >
          <RoutePathLoader anchor={routeAnchor} onLoaded={onRoadPathsLoaded} />
          <DraftRouteLoader
            start={draftSegment?.start}
            end={draftSegment?.end}
            onLoaded={onDraftRouteLoaded}
          />

          <ImperativeOverlays
            speedZones={speedZones}
            roadSegments={roadSegments}
            draftSegment={draftSegment}
            blindSpots={blindSpots}
            intersections={intersections}
            collisionEvals={collisionEvals}
            activeIncident={activeIncident}
            layers={layers}
            warningRadiusM={850}
            followCenter={followCenter}
            recenterSignal={recenterSignal}
            focusTarget={focusTarget}
            roadPaths={roadPaths}
            center={center}
          />

          {/* Speed Zone label markers */}
          {layers.speedZones &&
            speedZones.map((zone) => (
              <AdvancedMarker
                key={zone.id}
                position={{ lat: zone.lat, lng: zone.lng }}
                onClick={() => onSelectZone?.(zone)}
              >
                <div className="bg-[#070B12]/90 border border-cyan-500/50 text-cyan-300 px-2 py-0.5 rounded text-[10px] font-mono whitespace-nowrap shadow">
                  MAX {zone.maxSpeedKmh} km/h
                </div>
              </AdvancedMarker>
            ))}

          {/* Saved Start-to-End Road Speed Segment markers */}
          {layers.speedZones &&
            roadSegments.map((seg) => {
              const poly =
                seg.path && seg.path.length >= 2
                  ? seg.path
                  : [
                      { lat: seg.startLat, lng: seg.startLng },
                      { lat: seg.endLat, lng: seg.endLng },
                    ];
              const mid = poly[Math.floor(poly.length / 2)];
              const badgeCls =
                seg.maxSpeedKmh <= 30
                  ? 'border-rose-500/80 text-rose-200 bg-rose-950/95'
                  : seg.maxSpeedKmh <= 50
                  ? 'border-amber-500/80 text-amber-200 bg-amber-950/95'
                  : 'border-cyan-500/80 text-cyan-200 bg-[#070B12]/95';
              return (
                <React.Fragment key={seg.id}>
                  <AdvancedMarker position={{ lat: seg.startLat, lng: seg.startLng }} zIndex={18}>
                    <div
                      title={`Start: ${seg.name}`}
                      className="w-5 h-5 rounded-full bg-emerald-500 border-2 border-[#070B12] text-[#070B12] text-[10px] font-bold flex items-center justify-center shadow"
                    >
                      S
                    </div>
                  </AdvancedMarker>
                  <AdvancedMarker position={{ lat: seg.endLat, lng: seg.endLng }} zIndex={18}>
                    <div
                      title={`End: ${seg.name}`}
                      className="w-5 h-5 rounded-full bg-rose-500 border-2 border-[#070B12] text-white text-[10px] font-bold flex items-center justify-center shadow"
                    >
                      E
                    </div>
                  </AdvancedMarker>
                  <AdvancedMarker position={mid} zIndex={19}>
                    <div
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border whitespace-nowrap shadow ${badgeCls}`}
                    >
                      {seg.name} · {seg.maxSpeedKmh} km/h
                    </div>
                  </AdvancedMarker>
                </React.Fragment>
              );
            })}

          {/* Draft Start / End markers when drawing a new road speed limit */}
          {draftSegment?.start && (
            <AdvancedMarker position={draftSegment.start} zIndex={48}>
              <div className="flex flex-col items-center">
                <div className="px-1.5 py-0.5 rounded bg-emerald-950/95 border border-emerald-400 text-emerald-200 text-[9px] font-mono font-semibold mb-0.5 whitespace-nowrap">
                  START
                </div>
                <div className="w-6 h-6 rounded-full bg-emerald-500 border-2 border-white text-[#070B12] text-xs font-bold flex items-center justify-center shadow-lg">
                  S
                </div>
              </div>
            </AdvancedMarker>
          )}
          {draftSegment?.end && (
            <AdvancedMarker position={draftSegment.end} zIndex={48}>
              <div className="flex flex-col items-center">
                <div className="px-1.5 py-0.5 rounded bg-rose-950/95 border border-rose-400 text-rose-200 text-[9px] font-mono font-semibold mb-0.5 whitespace-nowrap">
                  END
                </div>
                <div className="w-6 h-6 rounded-full bg-rose-500 border-2 border-white text-white text-xs font-bold flex items-center justify-center shadow-lg">
                  E
                </div>
              </div>
            </AdvancedMarker>
          )}

          {/* Blind Spot markers */}
          {layers.blindSpots &&
            blindSpots.map((spot) => (
              <AdvancedMarker
                key={spot.id}
                position={{ lat: spot.lat, lng: spot.lng }}
                onClick={() => onSelectBlindSpot?.(spot)}
              >
                <div className="bg-[#070B12]/95 border border-amber-500/70 text-amber-300 px-2 py-0.5 rounded text-[10px] font-mono whitespace-nowrap shadow">
                  ▲ Blind Spot · {spot.name}
                </div>
              </AdvancedMarker>
            ))}

          {/* Intersection & Blind-Turn node markers */}
          {layers.intersections &&
            intersections.map((node) => {
              const isConflict = Boolean(conflictIntersectionSet[node.id]);
              return (
                <AdvancedMarker
                  key={node.id}
                  position={{ lat: node.lat, lng: node.lng }}
                  zIndex={isConflict ? 30 : 12}
                  onClick={() => onSelectIntersection?.(node)}
                >
                  <div
                    className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-mono whitespace-nowrap border shadow ${
                      isConflict
                        ? 'bg-rose-950/95 border-rose-500 text-rose-200 animate-pulse'
                        : 'bg-[#070B12]/90 border-sky-500/60 text-sky-200'
                    }`}
                  >
                    <span>{isConflict ? '✖' : '◇'}</span>
                    <span>{node.name}</span>
                  </div>
                </AdvancedMarker>
              );
            })}

          {/* Emergency Service stations */}
          {layers.services &&
            emergencyServices.map((svc) => (
              <AdvancedMarker key={svc.id} position={{ lat: svc.lat, lng: svc.lng }} zIndex={10}>
                <div className="bg-emerald-950/95 border border-emerald-500/70 text-emerald-200 px-2 py-0.5 rounded text-[10px] font-mono whitespace-nowrap shadow">
                  ✚ {svc.name}
                </div>
              </AdvancedMarker>
            ))}

          {/* Active Crash Incident marker */}
          {layers.incidents && activeIncident && activeIncident.status !== 'resolved_ok' && (
            <AdvancedMarker position={{ lat: activeIncident.lat, lng: activeIncident.lng }} zIndex={50}>
              <div className="flex flex-col items-center">
                <div className="bg-rose-600 text-white border border-rose-200 px-2.5 py-1 rounded text-[11px] font-mono font-semibold whitespace-nowrap shadow-lg">
                  ✖ SOS · {activeIncident.deviceLabel}
                </div>
                <div className="w-3 h-3 rotate-45 bg-rose-600 -mt-1.5" />
              </div>
            </AdvancedMarker>
          )}

          {/* Vehicle directional chevron markers */}
          {layers.vehicles &&
            devices.map((device) => {
              const isSelf = device.id === selfDeviceId;
              const isConflict = Boolean(conflictDeviceSet[device.id]);
              const isEmergency = device.status === 'emergency';
              const isApproachingIncident = activeIncident?.approachingDeviceIds.includes(device.id);
              const isClosest3 = activeIncident?.closestDeviceIds.includes(device.id);

              let fill = '#94A3B8';
              let ring = '#1E293B';
              if (isEmergency || isConflict) {
                fill = '#EF4444';
                ring = '#FCA5A5';
              } else if (isSelf) {
                fill = '#06B6D4';
                ring = '#67E8F9';
              } else if (isApproachingIncident || isClosest3 || device.status === 'overspeed') {
                fill = '#F59E0B';
                ring = '#FDE68A';
              }

              return (
                <AdvancedMarker
                  key={device.id}
                  position={{ lat: device.lat, lng: device.lng }}
                  zIndex={isSelf ? 40 : isConflict ? 35 : 20}
                >
                  <div className="flex flex-col items-center pointer-events-none">
                    <div
                      className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded mb-0.5 bg-[#070B12]/90 border border-[#1E293B] text-slate-100 whitespace-nowrap"
                    >
                      {device.label.replace(' (Cross Traffic)', '').replace(' (Approaching)', '')} · {Math.round(device.speedKmh)} km/h
                    </div>
                    <svg
                      width="28"
                      height="28"
                      viewBox="0 0 28 28"
                      style={{ transform: `rotate(${device.headingDeg}deg)` }}
                    >
                      <polygon
                        points="14,2 24,24 14,19 4,24"
                        fill={fill}
                        stroke={ring}
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </AdvancedMarker>
              );
            })}

          {/* Map pick marker for adding zones / blind spots / intersections */}
          {pickedLocation && (
            <AdvancedMarker position={pickedLocation} zIndex={45}>
              <div className="w-5 h-5 rounded-full border-2 border-cyan-300 bg-cyan-500/40 shadow-lg" />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </APIProvider>

      {onLocateMe && (
        <button
          type="button"
          onClick={onLocateMe}
          title="Center map on my live GPS location"
          className="absolute bottom-4 left-3 z-20 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#070B12]/95 border border-[#1E293B] hover:border-cyan-400 text-slate-100 rounded-lg shadow-lg transition-colors cursor-pointer"
        >
          <LocateFixed className="w-3.5 h-3.5 text-cyan-400" />
          My Location
        </button>
      )}
    </div>
  );
};
