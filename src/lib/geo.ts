import {
  ActiveSpeedLimit,
  CollisionRiskEvaluation,
  DeviceTelemetry,
  IntersectionNode,
  LatLng,
  RoadSpeedSegment,
  SpeedZone,
  VehicleTTIEvaluation,
} from '../types';

const EARTH_RADIUS_M = 6_371_000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Smallest angular difference between two compass bearings (0..180 degrees). */
export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return diff > 180 ? 360 - diff : diff;
}

/** Haversine distance in meters between two lat/lng coordinates. */
export function haversineDistanceM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing (0..360 deg) from point a to point b. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeDeg(toDeg(Math.atan2(y, x)));
}

/** Offset a coordinate by a given distance (m) and compass bearing (deg). */
export function offsetLatLng(origin: LatLng, bearingDegrees: number, distanceM: number): LatLng {
  const brng = toRad(bearingDegrees);
  const angDist = distanceM / EARTH_RADIUS_M;
  const lat1 = toRad(origin.lat);
  const lng1 = toRad(origin.lng);

  const sinLat2 = Math.sin(lat1) * Math.cos(angDist) + Math.cos(lat1) * Math.sin(angDist) * Math.cos(brng);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const y = Math.sin(brng) * Math.sin(angDist) * Math.cos(lat1);
  const x = Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2);
  const lng2 = lng1 + Math.atan2(y, x);
  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

export function kmhToMs(kmh: number): number {
  return Math.max(0, kmh) / 3.6;
}

export function findActiveSpeedZone(pos: LatLng, zones: SpeedZone[]): SpeedZone | null {
  let strictest: SpeedZone | null = null;
  for (const zone of zones) {
    const dist = haversineDistanceM(pos, { lat: zone.lat, lng: zone.lng });
    if (dist <= zone.radiusM) {
      if (!strictest || zone.maxSpeedKmh < strictest.maxSpeedKmh) {
        strictest = zone;
      }
    }
  }
  return strictest;
}

/** Perpendicular distance in meters from `point` to segment `a`–`b` (equirectangular projection). */
export function distanceToSegmentM(point: LatLng, a: LatLng, b: LatLng): number {
  const cosLat = Math.cos(toRad((a.lat + b.lat + point.lat) / 3));
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * cosLat;

  const px = (point.lng - a.lng) * mPerDegLng;
  const py = (point.lat - a.lat) * mPerDegLat;
  const vx = (b.lng - a.lng) * mPerDegLng;
  const vy = (b.lat - a.lat) * mPerDegLat;

  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    return Math.hypot(px, py);
  }
  const t = Math.max(0, Math.min(1, (px * vx + py * vy) / lenSq));
  const cx = t * vx;
  const cy = t * vy;
  return Math.hypot(px - cx, py - cy);
}

/** Minimum distance in meters from `point` to any segment of a polyline. */
export function distanceToPolylineM(point: LatLng, path: LatLng[]): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversineDistanceM(point, path[0]);
  let minDist = Infinity;
  for (let i = 1; i < path.length; i++) {
    const d = distanceToSegmentM(point, path[i - 1], path[i]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/** Downsample a road polyline while always keeping exact start and end points. */
export function downsamplePath(path: LatLng[], maxPoints = 160): LatLng[] {
  if (path.length <= maxPoints) return path;
  const step = (path.length - 1) / (maxPoints - 1);
  const out: LatLng[] = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    out.push(path[Math.round(i * step)]);
  }
  out.push(path[path.length - 1]);
  return out;
}

/** Match the strictest active speed limit across both circular speed zones and Start→End road segments. */
export function findActiveSpeedLimit(
  pos: LatLng,
  zones: SpeedZone[],
  segments: RoadSpeedSegment[]
): ActiveSpeedLimit | null {
  let strictest: ActiveSpeedLimit | null = null;

  for (const seg of segments) {
    const poly =
      seg.path && seg.path.length >= 2
        ? seg.path
        : [
            { lat: seg.startLat, lng: seg.startLng },
            { lat: seg.endLat, lng: seg.endLng },
          ];
    const dist = distanceToPolylineM(pos, poly);
    if (dist <= seg.corridorWidthM) {
      if (!strictest || seg.maxSpeedKmh < strictest.maxSpeedKmh) {
        strictest = {
          id: seg.id,
          name: seg.name,
          maxSpeedKmh: seg.maxSpeedKmh,
          source: 'road_segment',
        };
      }
    }
  }

  for (const zone of zones) {
    const dist = haversineDistanceM(pos, { lat: zone.lat, lng: zone.lng });
    if (dist <= zone.radiusM) {
      if (!strictest || zone.maxSpeedKmh < strictest.maxSpeedKmh) {
        strictest = {
          id: zone.id,
          name: zone.name,
          maxSpeedKmh: zone.maxSpeedKmh,
          source: 'zone',
        };
      }
    }
  }

  return strictest;
}

/**
 * Determine which devices are moving toward an incident within a +/-60 deg cone
 * and within the configured warning radius.
 */
export function findApproachingDeviceIds(
  incidentPos: LatLng,
  driverDeviceId: string,
  devices: DeviceTelemetry[],
  warningRadiusKm: number
): string[] {
  const maxDistM = warningRadiusKm * 1000;
  return devices
    .filter((d) => {
      if (d.id === driverDeviceId) return false;
      const dist = haversineDistanceM(d, incidentPos);
      if (dist > maxDistM || dist < 5) return false;
      if (d.speedKmh < 5) return false;
      const toIncident = bearingDeg(d, incidentPos);
      return angularDiffDeg(d.headingDeg, toIncident) <= 60;
    })
    .map((d) => d.id);
}

/** Select the N closest devices (excluding the alerting device). */
export function findClosestDeviceIds(
  incidentPos: LatLng,
  driverDeviceId: string,
  devices: DeviceTelemetry[],
  count = 3
): string[] {
  return devices
    .filter((d) => d.id !== driverDeviceId)
    .map((d) => ({
      id: d.id,
      dist: haversineDistanceM(d, incidentPos),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, count)
    .map((item) => item.id);
}

/**
 * Road-Geometry-Aware Time-to-Intersection (TTI) Collision Prediction.
 *
 * Unlike naive vehicle-to-vehicle distance checks, each vehicle is checked for:
 * 1. Proximity within the intersection's detectionRadiusM.
 * 2. Alignment with a configured road approach arm (when arms are defined),
 *    projecting distance along the corridor vector.
 * 3. Heading pointing TOWARD the intersection node (delta <= 45 deg).
 * 4. Positive velocity (speed > 2 km/h).
 *
 * For approaching vehicles:
 *   TTI (s) = distanceToIntersection (m) / velocity (m/s)
 *
 * A conflict is predicted whenever >= 2 approaching vehicles have TTI <= lookaheadSec
 * and |TTI_i - TTI_j| <= conflictWindowSec.
 */
export function evaluateIntersectionTTI(
  node: IntersectionNode,
  devices: DeviceTelemetry[]
): CollisionRiskEvaluation {
  const nodePos: LatLng = { lat: node.lat, lng: node.lng };
  const evaluations: VehicleTTIEvaluation[] = [];

  for (const device of devices) {
    const rawDistM = haversineDistanceM(device, nodePos);
    if (rawDistM > node.detectionRadiusM) {
      continue;
    }

    const velMs = kmhToMs(device.speedKmh);
    const bearingToNode = rawDistM < 1 ? device.headingDeg : bearingDeg(device, nodePos);
    const bearingFromNode = normalizeDeg(bearingToNode + 180);
    const headingDelta = angularDiffDeg(device.headingDeg, bearingToNode);

    // Check which road approach arm best matches the vehicle's position relative to the node
    let matchedArmLabel: string | null = null;
    let armAligned = true;
    let distanceAlongRoadM = rawDistM;

    if (node.approachArms.length > 0) {
      let bestArmDiff = 999;
      for (const arm of node.approachArms) {
        const diff = angularDiffDeg(bearingFromNode, arm.bearingDeg);
        if (diff < bestArmDiff) {
          bestArmDiff = diff;
          matchedArmLabel = arm.label;
        }
      }
      // Allow vehicle within +/- 38 deg of a road arm corridor (or right inside center box < 22m)
      armAligned = bestArmDiff <= 38 || rawDistM < 22;
      if (armAligned && bestArmDiff <= 38) {
        // Project distance onto the arm axis
        distanceAlongRoadM = Math.max(0, rawDistM * Math.cos(toRad(bestArmDiff)));
      }
    }

    const isMovingTowardNode = headingDelta <= 45;
    let isApproaching = false;
    let ttiSec: number | null = null;
    let ignoreReason: string | undefined;

    if (device.speedKmh < 2) {
      ignoreReason = 'Stationary';
    } else if (!armAligned) {
      ignoreReason = 'Off road corridor';
    } else if (!isMovingTowardNode) {
      ignoreReason = 'Departing — moving away';
    } else {
      isApproaching = true;
      ttiSec = distanceAlongRoadM / velMs;
      if (ttiSec > node.lookaheadSec) {
        ignoreReason = `Outside ${node.lookaheadSec}s window`;
      }
    }

    evaluations.push({
      deviceId: device.id,
      deviceLabel: device.label,
      intersectionId: node.id,
      distanceM: distanceAlongRoadM,
      speedKmh: device.speedKmh,
      velocityMs: velMs,
      headingDeg: device.headingDeg,
      bearingToNodeDeg: bearingToNode,
      headingDeltaDeg: headingDelta,
      armLabel: matchedArmLabel,
      isApproaching,
      ttiSec,
      ignoreReason,
    });
  }

  // Vehicles eligible for simultaneous arrival comparison
  const candidates = evaluations
    .filter((v) => v.isApproaching && v.ttiSec !== null && v.ttiSec <= node.lookaheadSec)
    .sort((a, b) => (a.ttiSec ?? 999) - (b.ttiSec ?? 999));

  // Find the largest overlapping cluster where vehicles arrive within conflictWindowSec
  const conflictSet = new Set<string>();
  let maxDeltaTti: number | null = null;
  let minTti: number | null = null;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      if (a.ttiSec === null || b.ttiSec === null) continue;
      const delta = Math.abs(a.ttiSec - b.ttiSec);
      if (delta <= node.conflictWindowSec) {
        conflictSet.add(a.deviceId);
        conflictSet.add(b.deviceId);
        if (maxDeltaTti === null || delta > maxDeltaTti) maxDeltaTti = delta;
        const localMin = Math.min(a.ttiSec, b.ttiSec);
        if (minTti === null || localMin < minTti) minTti = localMin;
      }
    }
  }

  const conflictingVehicles = candidates.filter((v) => conflictSet.has(v.deviceId));

  return {
    intersection: node,
    vehicles: evaluations.sort((a, b) => {
      if (a.isApproaching !== b.isApproaching) return a.isApproaching ? -1 : 1;
      return (a.ttiSec ?? 999) - (b.ttiSec ?? 999);
    }),
    conflictingVehicles,
    isConflict: conflictingVehicles.length >= 2,
    maxDeltaTtiSec: maxDeltaTti,
    minTtiSec: minTti,
  };
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatBearing(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(normalizeDeg(deg) / 45) % 8;
  return `${Math.round(normalizeDeg(deg))}° ${dirs[idx]}`;
}

export function polylineLengthM(path: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += haversineDistanceM(path[i - 1], path[i]);
  }
  return total;
}

/**
 * Sample a position and forward tangent heading at `distM` meters along a road polyline.
 * Returns null if path has fewer than 2 points.
 */
export function samplePolyline(
  path: LatLng[],
  distM: number
): { lat: number; lng: number; headingDeg: number } | null {
  if (path.length < 2) return null;
  const totalLen = polylineLengthM(path);
  if (totalLen < 1) {
    return { lat: path[0].lat, lng: path[0].lng, headingDeg: 0 };
  }

  let target = Math.max(0, Math.min(totalLen, distM));
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const segLen = haversineDistanceM(a, b);
    if (segLen < 0.01) continue;
    if (target <= segLen || i === path.length - 1) {
      const t = Math.max(0, Math.min(1, target / segLen));
      return {
        lat: a.lat + (b.lat - a.lat) * t,
        lng: a.lng + (b.lng - a.lng) * t,
        headingDeg: bearingDeg(a, b),
      };
    }
    target -= segLen;
  }

  const last = path[path.length - 1];
  const prev = path[path.length - 2];
  return { lat: last.lat, lng: last.lng, headingDeg: bearingDeg(prev, last) };
}

/** Reverse a polyline for driving in the opposite lane direction. */
export function reversePolyline(path: LatLng[]): LatLng[] {
  return [...path].reverse();
}

/** Find the index/distance along a polyline closest to a given target point. */
export function closestDistanceAlongPolyline(path: LatLng[], target: LatLng): number {
  if (path.length < 2) return 0;
  let bestDist = Infinity;
  let bestOffset = 0;
  let accum = 0;
  for (let i = 0; i < path.length; i++) {
    if (i > 0) accum += haversineDistanceM(path[i - 1], path[i]);
    const d = haversineDistanceM(path[i], target);
    if (d < bestDist) {
      bestDist = d;
      bestOffset = accum;
    }
  }
  return bestOffset;
}

