import {
  BlindSpot,
  DeviceTelemetry,
  EmergencyServiceContact,
  FamilyContact,
  IntersectionNode,
  LatLng,
  RoadSpeedSegment,
  SpeedZone,
  SystemConfig,
} from '../types';
import { haversineDistanceM, offsetLatLng } from './geo';

/** Default corridor center: exact intersection of Van Ness Ave & Geary Blvd (San Francisco). */
export const DEFAULT_CENTER: LatLng = {
  lat: 37.78548,
  lng: -122.42162,
};

/** Real street bearings at Van Ness & Geary (rotated ~9° west of true North). */
export const DEFAULT_STREET_BEARINGS = {
  north: 351,
  east: 81,
  south: 171,
  west: 261,
};

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  crashSpeedThresholdKmh: 60,
  stopWindowSec: 2,
  overspeedGraceSec: 3,
  alarmDurationSec: 120,
  warningRadiusKm: 5,
  ttiConflictWindowSec: 3.0,
  ttiLookaheadSec: 15.0,
};

export function createSeedSpeedZones(center: LatLng = DEFAULT_CENTER, uid = 'seed-admin'): SpeedZone[] {
  const schoolPos = offsetLatLng(center, DEFAULT_STREET_BEARINGS.west, 260);
  const highwayPos = offsetLatLng(center, DEFAULT_STREET_BEARINGS.east, 380);
  return [
    {
      id: 'zone-school-corridor',
      name: 'West Corridor School Zone',
      lat: schoolPos.lat,
      lng: schoolPos.lng,
      radiusM: 200,
      maxSpeedKmh: 30,
      createdBy: uid,
    },
    {
      id: 'zone-market-arterial',
      name: 'Main Arterial Limit',
      lat: center.lat,
      lng: center.lng,
      radiusM: 280,
      maxSpeedKmh: 50,
      createdBy: uid,
    },
    {
      id: 'zone-east-overpass',
      name: 'East Arterial Zone',
      lat: highwayPos.lat,
      lng: highwayPos.lng,
      radiusM: 220,
      maxSpeedKmh: 60,
      createdBy: uid,
    },
  ];
}

export function createSeedBlindSpots(center: LatLng = DEFAULT_CENTER, uid = 'seed-admin'): BlindSpot[] {
  const northCrest = offsetLatLng(center, DEFAULT_STREET_BEARINGS.north, 180);
  const southDriveway = offsetLatLng(center, DEFAULT_STREET_BEARINGS.south, 220);
  return [
    {
      id: 'blind-north-crest',
      name: 'North Crest Blind Entry',
      lat: northCrest.lat,
      lng: northCrest.lng,
      radiusM: 110,
      note: 'Obstructed sightline from parked trucks and uphill crest.',
      optionalBearingDeg: DEFAULT_STREET_BEARINGS.south,
      createdBy: uid,
      createdByName: 'Safety Admin',
      createdByRole: 'admin',
      verified: true,
    },
    {
      id: 'blind-south-alley',
      name: 'South Merge Blind Spot',
      lat: southDriveway.lat,
      lng: southDriveway.lng,
      radiusM: 100,
      note: 'Frequent cyclist and exit merge hidden behind corner wall.',
      optionalBearingDeg: DEFAULT_STREET_BEARINGS.north,
      createdBy: uid,
      createdByName: 'Community Driver',
      createdByRole: 'user',
      verified: false,
    },
  ];
}

export function createSeedIntersections(
  center: LatLng = DEFAULT_CENTER,
  uid = 'seed-admin'
): IntersectionNode[] {
  const blindTurnPos = offsetLatLng(center, DEFAULT_STREET_BEARINGS.east, 360);
  return [
    {
      id: 'int-civic-main',
      name: 'Van Ness & Geary 4-Way',
      type: 'intersection',
      lat: center.lat,
      lng: center.lng,
      detectionRadiusM: 260,
      conflictWindowSec: 3.0,
      lookaheadSec: 15.0,
      approachArms: [
        { id: 'arm-n', label: 'Northbound / N-Arm', bearingDeg: DEFAULT_STREET_BEARINGS.north, lengthM: 220 },
        { id: 'arm-e', label: 'Eastbound / E-Arm', bearingDeg: DEFAULT_STREET_BEARINGS.east, lengthM: 220 },
        { id: 'arm-s', label: 'Southbound / S-Arm', bearingDeg: DEFAULT_STREET_BEARINGS.south, lengthM: 220 },
        { id: 'arm-w', label: 'Westbound / W-Arm', bearingDeg: DEFAULT_STREET_BEARINGS.west, lengthM: 220 },
      ],
      createdBy: uid,
    },
    {
      id: 'int-ridge-blind-turn',
      name: 'East Corridor Blind Turn',
      type: 'blind_turn',
      lat: blindTurnPos.lat,
      lng: blindTurnPos.lng,
      detectionRadiusM: 200,
      conflictWindowSec: 3.5,
      lookaheadSec: 14.0,
      approachArms: [
        { id: 'arm-w2', label: 'W Approach', bearingDeg: DEFAULT_STREET_BEARINGS.west, lengthM: 180 },
        { id: 'arm-n2', label: 'N Approach', bearingDeg: DEFAULT_STREET_BEARINGS.north, lengthM: 180 },
      ],
      createdBy: uid,
    },
  ];
}

export function createSeedEmergencyServices(center: LatLng = DEFAULT_CENTER): EmergencyServiceContact[] {
  const hosp = offsetLatLng(center, 315, 780);
  const fire = offsetLatLng(center, 120, 620);
  const police = offsetLatLng(center, 210, 560);
  return [
    {
      id: 'svc-ambulance-1',
      name: 'Metro Trauma & Ambulance',
      type: 'ambulance',
      phone: '+1-555-0191',
      email: 'dispatch@metrotrauma.example',
      lat: hosp.lat,
      lng: hosp.lng,
      coverageRadiusKm: 15,
      notes: '24/7 Level-1 medical response unit',
    },
    {
      id: 'svc-fire-1',
      name: 'Central Fire & Rescue #4',
      type: 'fire',
      phone: '+1-555-0192',
      email: 'rescue4@cityfire.example',
      lat: fire.lat,
      lng: fire.lng,
      coverageRadiusKm: 12,
      notes: 'Heavy extrication and hazard clearance',
    },
    {
      id: 'svc-police-1',
      name: 'Traffic Command Police',
      type: 'police',
      phone: '+1-555-0193',
      email: 'traffic@citypd.example',
      lat: police.lat,
      lng: police.lng,
      coverageRadiusKm: 18,
      notes: 'Intersection closure and collision patrol',
    },
  ];
}

export const DEFAULT_FAMILY_CONTACTS: FamilyContact[] = [
  {
    id: 'fam-1',
    name: 'Priya Sharma (Example)',
    relation: 'Sister',
    phone: '+1-555-0142',
    email: 'priya@example.com',
  },
];

/**
 * Generates the exact 100 m @ 40 km/h demonstration scenario around the primary intersection:
 * - Vehicle A (You / Self): 100 m East, heading West (270 deg) at 40 km/h -> TTI = 9.0 s
 * - Vehicle B (Peer):       100 m North, heading South (180 deg) at 40 km/h -> TTI = 9.0 s
 * - Vehicle C (Departing):  100 m West, heading West (270 deg) AWAY at 40 km/h -> IGNORED
 * - Responder 2:            210 m South, heading North (0 deg) at 45 km/h (approaching)
 * - Responder 3:            340 m SE, heading NW (315 deg) at 30 km/h
 */
export function createIntersectionScenarioPeers(center: LatLng = DEFAULT_CENTER): {
  self: DeviceTelemetry;
  peers: DeviceTelemetry[];
} {
  const b = DEFAULT_STREET_BEARINGS;
  const posA = offsetLatLng(center, b.east, 100);
  const posB = offsetLatLng(center, b.north, 100);
  const posC = offsetLatLng(center, b.west, 100);
  const posD = offsetLatLng(center, b.south, 190);
  const posE = offsetLatLng(center, b.south, 300);

  return {
    self: {
      id: 'device-self',
      label: 'Vehicle A (You)',
      lat: posA.lat,
      lng: posA.lng,
      headingDeg: b.west, // Traveling west along Geary Blvd toward intersection
      speedKmh: 40,
      peakSpeedKmh: 40,
      isSimulated: true,
      status: 'nominal',
      lastUpdatedMs: Date.now(),
    },
    peers: [
      {
        id: 'peer-b',
        label: 'Vehicle B (Cross Traffic)',
        lat: posB.lat,
        lng: posB.lng,
        headingDeg: b.south, // Traveling south along Van Ness Ave toward intersection
        speedKmh: 40,
        peakSpeedKmh: 40,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
      {
        id: 'peer-c',
        label: 'Vehicle C (Departing)',
        lat: posC.lat,
        lng: posC.lng,
        headingDeg: b.west, // Heading AWAY west along Geary Blvd
        speedKmh: 40,
        peakSpeedKmh: 40,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
      {
        id: 'peer-d',
        label: 'Vehicle D (Approaching)',
        lat: posD.lat,
        lng: posD.lng,
        headingDeg: b.north, // Traveling north along Van Ness Ave
        speedKmh: 42,
        peakSpeedKmh: 42,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
      {
        id: 'peer-e',
        label: 'Vehicle E (Escort)',
        lat: posE.lat,
        lng: posE.lng,
        headingDeg: b.north,
        speedKmh: 28,
        peakSpeedKmh: 28,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
    ],
  };
}

export function createInitialCruiseDevices(center: LatLng = DEFAULT_CENTER): {
  self: DeviceTelemetry;
  peers: DeviceTelemetry[];
} {
  const b = DEFAULT_STREET_BEARINGS;
  const selfPos = offsetLatLng(center, b.east, 200);
  const peerB = offsetLatLng(center, b.north, 175);
  const peerC = offsetLatLng(center, b.west, 180);
  const peerD = offsetLatLng(center, b.south, 240);
  return {
    self: {
      id: 'device-self',
      label: 'Vehicle A (You)',
      lat: selfPos.lat,
      lng: selfPos.lng,
      headingDeg: b.west,
      speedKmh: 38,
      peakSpeedKmh: 38,
      isSimulated: true,
      status: 'nominal',
      lastUpdatedMs: Date.now(),
    },
    peers: [
      {
        id: 'peer-b',
        label: 'Vehicle B (Cross Traffic)',
        lat: peerB.lat,
        lng: peerB.lng,
        headingDeg: b.south,
        speedKmh: 36,
        peakSpeedKmh: 48,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
      {
        id: 'peer-c',
        label: 'Vehicle C (Departing)',
        lat: peerC.lat,
        lng: peerC.lng,
        headingDeg: b.west,
        speedKmh: 44,
        peakSpeedKmh: 52,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
      {
        id: 'peer-d',
        label: 'Vehicle D (Approaching)',
        lat: peerD.lat,
        lng: peerD.lng,
        headingDeg: b.north,
        speedKmh: 46,
        peakSpeedKmh: 62,
        isSimulated: true,
        status: 'nominal',
        lastUpdatedMs: Date.now(),
      },
    ],
  };
}

export function createSeedRoadSegments(
  center: LatLng = DEFAULT_CENTER,
  uid = 'seed-admin'
): RoadSpeedSegment[] {
  const start = offsetLatLng(center, DEFAULT_STREET_BEARINGS.west, 260);
  const end = offsetLatLng(center, DEFAULT_STREET_BEARINGS.east, 260);
  return [
    {
      id: 'road-geary-stretch',
      name: 'Geary Blvd Marked Stretch',
      startLat: start.lat,
      startLng: start.lng,
      endLat: end.lat,
      endLng: end.lng,
      path: [start, center, end],
      corridorWidthM: 35,
      maxSpeedKmh: 30,
      lengthM: Math.round(haversineDistanceM(start, end)),
      createdBy: uid,
      createdByRole: 'admin',
    },
  ];
}

export function rebaseCorridorToCenter(center: LatLng, uid = 'seed-admin') {
  return {
    speedZones: createSeedSpeedZones(center, uid),
    roadSegments: createSeedRoadSegments(center, uid),
    blindSpots: createSeedBlindSpots(center, uid),
    intersections: createSeedIntersections(center, uid),
    emergencyServices: createSeedEmergencyServices(center),
  };
}

