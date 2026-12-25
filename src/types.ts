export type UserRole = 'admin' | 'driver';

export type ActiveTab = 'cockpit' | 'map' | 'road_limits' | 'logs' | 'emergency' | 'admin';

export type FeedMode = 'simulator' | 'gps';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface FamilyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  vehicleLabel: string;
  familyContacts: FamilyContact[];
  blindSpotAlertsEnabled: boolean;
  voiceAlertsEnabled: boolean;
  updatedAt?: string;
}

export interface SystemConfig {
  crashSpeedThresholdKmh: number;
  stopWindowSec: number;
  overspeedGraceSec: number;
  alarmDurationSec: number;
  warningRadiusKm: number;
  ttiConflictWindowSec: number;
  ttiLookaheadSec: number;
  updatedAt?: string;
}

export interface SpeedZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  maxSpeedKmh: number;
  createdBy: string;
  createdAt?: string;
}

export interface RoadSpeedSegment {
  id: string;
  name: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  path: LatLng[];
  corridorWidthM: number;
  maxSpeedKmh: number;
  lengthM: number;
  createdBy: string;
  createdByRole: 'admin' | 'user';
  createdAt?: string;
}

export interface ActiveSpeedLimit {
  id: string;
  name: string;
  maxSpeedKmh: number;
  source: 'zone' | 'road_segment';
}

export interface BlindSpot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  note: string;
  optionalBearingDeg?: number | null;
  createdBy: string;
  createdByName: string;
  createdByRole: 'admin' | 'user';
  verified: boolean;
  createdAt?: string;
}

export interface ApproachArm {
  id: string;
  label: string;
  bearingDeg: number; // Direction OUT from intersection center along this road arm (0=N, 90=E, 180=S, 270=W)
  lengthM: number;
}

export interface IntersectionNode {
  id: string;
  name: string;
  type: 'intersection' | 'blind_turn';
  lat: number;
  lng: number;
  detectionRadiusM: number;
  approachArms: ApproachArm[];
  conflictWindowSec: number;
  lookaheadSec: number;
  createdBy: string;
  createdAt?: string;
}

export type EmergencyServiceType = 'ambulance' | 'police' | 'fire' | 'highway_rescue' | 'hospital';

export interface EmergencyServiceContact {
  id: string;
  name: string;
  type: EmergencyServiceType;
  phone: string;
  email?: string;
  lat: number;
  lng: number;
  coverageRadiusKm: number;
  notes?: string;
  createdAt?: string;
}

export interface DeviceTelemetry {
  id: string;
  label: string;
  userId?: string;
  lat: number;
  lng: number;
  headingDeg: number;
  speedKmh: number;
  peakSpeedKmh: number;
  isSimulated: boolean;
  status: 'nominal' | 'overspeed' | 'blind_spot' | 'collision_risk' | 'emergency';
  lastUpdatedMs: number;
}

export interface TopSpeedLog {
  id: string;
  deviceId: string;
  deviceLabel: string;
  userId: string;
  speedKmh: number;
  zoneName: string;
  lat: number;
  lng: number;
  isSimulated: boolean;
  timestampMs: number;
}

export interface SpeedViolation {
  id: string;
  deviceId: string;
  deviceLabel: string;
  userId: string;
  zoneId: string;
  zoneName: string;
  limitKmh: number;
  peakKmh: number;
  durationSec: number;
  lat: number;
  lng: number;
  acknowledged: boolean;
  isSimulated: boolean;
  timestampMs: number;
}

export interface VehicleTTIEvaluation {
  deviceId: string;
  deviceLabel: string;
  intersectionId: string;
  distanceM: number;
  speedKmh: number;
  velocityMs: number;
  headingDeg: number;
  bearingToNodeDeg: number;
  headingDeltaDeg: number;
  armLabel: string | null;
  isApproaching: boolean;
  ttiSec: number | null; // null when departing or stationary
  ignoreReason?: string;
}

export interface CollisionRiskEvaluation {
  intersection: IntersectionNode;
  vehicles: VehicleTTIEvaluation[];
  conflictingVehicles: VehicleTTIEvaluation[];
  isConflict: boolean;
  maxDeltaTtiSec: number | null;
  minTtiSec: number | null;
}

export interface CollisionAlertLog {
  id: string;
  intersectionId: string;
  intersectionName: string;
  intersectionType: 'intersection' | 'blind_turn';
  vehicleCount: number;
  minTtiSec: number;
  maxDeltaTtiSec: number;
  vehicleSummary: string;
  timestampMs: number;
  isSimulated: boolean;
}

export type IncidentStatus =
  | 'ringing'
  | 'help_requested'
  | 'resolved_ok'
  | 'unresponsive_escalated'
  | 'rated'
  | 'level3_dispatched';

export interface SeverityRating {
  id: string;
  incidentId: string;
  raterDeviceId: string;
  raterLabel: string;
  raterUserId: string;
  distanceM: number;
  level: 1 | 2 | 3;
  note: string;
  timestampMs: number;
}

export interface EmergencyIncident {
  id: string;
  deviceId: string;
  deviceLabel: string;
  userId: string;
  lat: number;
  lng: number;
  speedBeforeKmh: number;
  dropDurationSec: number;
  status: IncidentStatus;
  alarmStartedAtMs: number;
  alarmExpiresAtMs: number;
  approachingDeviceIds: string[];
  closestDeviceIds: string[];
  familyContactsSnapshot: FamilyContact[];
  highestSeverity?: 1 | 2 | 3 | null;
  resolvedAtMs?: number | null;
  isSimulated: boolean;
}

export interface EmergencyBroadcast {
  id: string;
  incidentId: string;
  deviceLabel: string;
  trigger: 'help_needed' | 'level_3_severity';
  level: 1 | 2 | 3;
  lat: number;
  lng: number;
  message: string;
  recipientServices: Array<{ name: string; type: EmergencyServiceType; phone: string }>;
  recipientFamily: Array<{ name: string; phone: string; relation: string }>;
  reporterLabel?: string;
  reporterDistanceM?: number;
  timestampMs: number;
  isSimulated: boolean;
}

export interface SpeedSample {
  t: number; // ms
  speedKmh: number;
  limitKmh: number | null;
}

export interface ToastItem {
  id: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
  title: string;
  detail?: string;
}

export type PerspectiveId =
  | 'self'
  | 'admin'
  | 'approaching'
  | 'responder_1'
  | 'responder_2'
  | 'responder_3';
