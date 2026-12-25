import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { WifiOff, X } from 'lucide-react';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ActiveTab,
  BlindSpot,
  CollisionAlertLog,
  CollisionRiskEvaluation,
  DeviceTelemetry,
  EmergencyBroadcast,
  EmergencyIncident,
  EmergencyServiceContact,
  FamilyContact,
  FeedMode,
  IntersectionNode,
  PerspectiveId,
  RoadSpeedSegment,
  SeverityRating,
  SpeedSample,
  SpeedViolation,
  SpeedZone,
  SystemConfig,
  ToastItem,
  TopSpeedLog,
  UserProfile,
} from './types';
import {
  closestDistanceAlongPolyline,
  evaluateIntersectionTTI,
  findActiveSpeedLimit,
  findApproachingDeviceIds,
  findClosestDeviceIds,
  haversineDistanceM,
  normalizeDeg,
  offsetLatLng,
  polylineLengthM,
  reversePolyline,
  samplePolyline,
} from './lib/geo';
import {
  createInitialCruiseDevices,
  createIntersectionScenarioPeers,
  createSeedBlindSpots,
  createSeedEmergencyServices,
  createSeedIntersections,
  createSeedRoadSegments,
  createSeedSpeedZones,
  DEFAULT_CENTER,
  DEFAULT_FAMILY_CONTACTS,
  DEFAULT_SYSTEM_CONFIG,
  rebaseCorridorToCenter,
} from './lib/seedData';
import { RoadPaths } from './components/RoadMap';
import { alertEngine } from './lib/alerts';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { MobileNavBar, TopBar } from './components/TopBar';
import { CockpitView } from './components/CockpitView';
import { MapZonesView } from './components/MapZonesView';
import { RoadLimitsView } from './components/RoadLimitsView';
import { SpeedLogsView } from './components/SpeedLogsView';
import { EmergencyView } from './components/EmergencyView';
import { AdminView } from './components/AdminView';
import { EmergencyOverlays } from './components/EmergencyOverlays';

const PREFS_KEY = 'road_buddy_prefs_v1';
const DEVICE_ID_KEY = 'road_buddy_device_id';
const DEVICE_LABEL_KEY = 'road_buddy_device_label';

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const created = `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadDeviceLabel(): string {
  try {
    const saved = localStorage.getItem(DEVICE_LABEL_KEY);
    if (saved && saved.trim().length > 0) return saved.trim().slice(0, 80);
  } catch {
    // Ignore storage errors
  }
  return 'Vehicle A (You)';
}

interface LocalPrefs {
  blindSpotAlertsEnabled: boolean;
  voiceAlertsEnabled: boolean;
  familyContacts: FamilyContact[];
}

function loadLocalPrefs(): LocalPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalPrefs>;
      return {
        blindSpotAlertsEnabled: parsed.blindSpotAlertsEnabled ?? true,
        voiceAlertsEnabled: parsed.voiceAlertsEnabled ?? true,
        familyContacts: Array.isArray(parsed.familyContacts)
          ? parsed.familyContacts
          : DEFAULT_FAMILY_CONTACTS,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    blindSpotAlertsEnabled: true,
    voiceAlertsEnabled: true,
    familyContacts: DEFAULT_FAMILY_CONTACTS,
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const myDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const initialDeviceLabel = useMemo(() => loadDeviceLabel(), []);
  const initialPrefs = useMemo(() => loadLocalPrefs(), []);
  const initialFleet = useMemo(() => {
    const fleet = createInitialCruiseDevices(DEFAULT_CENTER);
    return {
      self: { ...fleet.self, id: myDeviceId, label: initialDeviceLabel },
      peers: fleet.peers,
    };
  }, [myDeviceId, initialDeviceLabel]);

  // Auth & Role
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);

  // Navigation & Global Banners
  const [activeTab, setActiveTab] = useState<ActiveTab>('cockpit');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [perspective, setPerspective] = useState<PerspectiveId>('self');

  // Preferences
  const [blindSpotAlertsEnabled, setBlindSpotAlertsEnabled] = useState(initialPrefs.blindSpotAlertsEnabled);
  const [voiceAlertsEnabled, setVoiceAlertsEnabled] = useState(initialPrefs.voiceAlertsEnabled);
  const [familyContacts, setFamilyContacts] = useState<FamilyContact[]>(initialPrefs.familyContacts);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [wakeLockEnabled, setWakeLockEnabled] = useState(false);
  const [sirenMuted, setSirenMuted] = useState(false);

  // Safety Config & Spatial Data
  const [config, setConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [speedZones, setSpeedZones] = useState<SpeedZone[]>(() => createSeedSpeedZones(DEFAULT_CENTER));
  const [roadSegments, setRoadSegments] = useState<RoadSpeedSegment[]>(() =>
    createSeedRoadSegments(DEFAULT_CENTER)
  );
  const [blindSpots, setBlindSpots] = useState<BlindSpot[]>(() => createSeedBlindSpots(DEFAULT_CENTER));
  const [intersections, setIntersections] = useState<IntersectionNode[]>(() => createSeedIntersections(DEFAULT_CENTER));
  const [emergencyServices, setEmergencyServices] = useState<EmergencyServiceContact[]>(() =>
    createSeedEmergencyServices(DEFAULT_CENTER)
  );

  // Telemetry & Simulator State
  const [feedMode, setFeedMode] = useState<FeedMode>('simulator');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [deviceLabel, setDeviceLabel] = useState<string>(initialDeviceLabel);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [showSimPeers, setShowSimPeers] = useState(true);
  const [remoteDevices, setRemoteDevices] = useState<DeviceTelemetry[]>([]);
  const [routeAnchor, setRouteAnchor] = useState(DEFAULT_CENTER);
  const [roadPaths, setRoadPaths] = useState<RoadPaths | null>(null);
  const [simRunning, setSimRunning] = useState(true);
  const [simTargetSpeed, setSimTargetSpeed] = useState(38);
  const [selfDevice, setSelfDevice] = useState<DeviceTelemetry>(initialFleet.self);
  const [peerDevices, setPeerDevices] = useState<DeviceTelemetry[]>(initialFleet.peers);
  const [samples, setSamples] = useState<SpeedSample[]>([]);

  // Logs & Incidents
  const [topSpeedLogs, setTopSpeedLogs] = useState<TopSpeedLog[]>([]);
  const [speedViolations, setSpeedViolations] = useState<SpeedViolation[]>([]);
  const [collisionAlerts, setCollisionAlerts] = useState<CollisionAlertLog[]>([]);
  const [incidents, setIncidents] = useState<EmergencyIncident[]>([]);
  const [ratings, setRatings] = useState<SeverityRating[]>([]);
  const [broadcasts, setBroadcasts] = useState<EmergencyBroadcast[]>([]);
  const [latestLevel3Broadcast, setLatestLevel3Broadcast] = useState<EmergencyBroadcast | null>(null);
  const [dismissedCollisionId, setDismissedCollisionId] = useState<string | null>(null);

  // Derived safety timers
  const [overspeedHoldSec, setOverspeedHoldSec] = useState(0);
  const [maxDrop2sKmh, setMaxDrop2sKmh] = useState(0);

  // Mutable refs for 10Hz physics loop & road-snapped simulator
  const selfRef = useRef(selfDevice);
  const peersRef = useRef(peerDevices);
  const remoteDevicesRef = useRef(remoteDevices);
  const simTargetRef = useRef(simTargetSpeed);
  const routeAnchorRef = useRef(routeAnchor);
  const roadPathsRef = useRef<RoadPaths | null>(roadPaths);
  const roadSnapEnabledRef = useRef(true);
  const roadOffsetsRef = useRef<Record<string, number>>({
    self: 160,
    'peer-b': 180,
    'peer-c': 540,
    'peer-d': 120,
    'peer-e': 40,
  });
  const speedRingRef = useRef<Array<{ t: number; speedKmh: number; mode: FeedMode }>>([]);
  const lastFeedModeRef = useRef<FeedMode>(feedMode);
  const modeSwitchIgnoreUntilRef = useRef<number>(0);
  const overspeedAccumSecRef = useRef<number>(0);
  const overspeedBelowSinceRef = useRef<number | null>(null);
  const overspeedZoneIdRef = useRef<string | null>(null);
  const overspeedFiredZoneRef = useRef<string | null>(null);
  const overspeedPeakRef = useRef<number>(0);
  const lastLoopTickMsRef = useRef<number>(Date.now());
  const prevGpsFixRef = useRef<{ lat: number; lng: number; t: number } | null>(null);
  const localRebasedRef = useRef<boolean>(false);
  const lastLoggedPeakRef = useRef<number>(20);
  const lastBlindSpotIdRef = useRef<string | null>(null);
  const lastCollisionLogRef = useRef<Record<string, number>>({});
  const activeIncidentRef = useRef<EmergencyIncident | null>(null);
  const feedModeRef = useRef(feedMode);
  const deviceLabelRef = useRef(deviceLabel);

  const isAdminView = activeTab === 'admin' || perspective === 'admin';
  const effectiveVoiceEnabled = voiceAlertsEnabled && !isAdminView;
  const effectiveVoiceEnabledRef = useRef(effectiveVoiceEnabled);
  effectiveVoiceEnabledRef.current = effectiveVoiceEnabled;

  selfRef.current = selfDevice;
  peersRef.current = peerDevices;
  remoteDevicesRef.current = remoteDevices;
  simTargetRef.current = simTargetSpeed;
  routeAnchorRef.current = routeAnchor;
  roadPathsRef.current = roadPaths;
  feedModeRef.current = feedMode;
  deviceLabelRef.current = deviceLabel;

  // Cancel any active voice speech immediately when entering Admin view/perspective
  useEffect(() => {
    if (isAdminView) {
      alertEngine.stopVoice();
    }
  }, [isAdminView]);

  const activeIncident = useMemo(
    () => incidents.find((i) => i.status !== 'resolved_ok') ?? null,
    [incidents]
  );
  activeIncidentRef.current = activeIncident;

  const allDevices = useMemo(
    () => [selfDevice, ...remoteDevices, ...(showSimPeers ? peerDevices : [])],
    [selfDevice, remoteDevices, showSimPeers, peerDevices]
  );

  const activeZone = useMemo(
    () => findActiveSpeedLimit({ lat: selfDevice.lat, lng: selfDevice.lng }, speedZones, roadSegments),
    [selfDevice.lat, selfDevice.lng, speedZones, roadSegments]
  );

  const activeBlindSpot = useMemo(() => {
    for (const spot of blindSpots) {
      if (haversineDistanceM(selfDevice, spot) <= spot.radiusM) {
        return spot;
      }
    }
    return null;
  }, [selfDevice.lat, selfDevice.lng, blindSpots]);

  const collisionEvals = useMemo<CollisionRiskEvaluation[]>(
    () => intersections.map((node) => evaluateIntersectionTTI(node, allDevices)),
    [intersections, allDevices]
  );

  const primaryConflict = useMemo(
    () => collisionEvals.find((e) => e.isConflict) ?? null,
    [collisionEvals]
  );

  const closestDistances = useMemo(() => {
    const map: Record<string, number> = {};
    if (activeIncident) {
      for (const d of allDevices) {
        map[d.id] = haversineDistanceM(d, activeIncident);
      }
    }
    return map;
  }, [activeIncident, allDevices]);

  const pushToast = useCallback((tone: ToastItem['tone'], title: string, detail?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, tone, title, detail }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  // Persist local guest preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ blindSpotAlertsEnabled, voiceAlertsEnabled, familyContacts })
      );
    } catch {
      // Ignore storage errors
    }
  }, [blindSpotAlertsEnabled, voiceAlertsEnabled, familyContacts]);

  // Listen for Google Maps Demo Key quota events
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Unlock browser audio on first pointer interaction
  useEffect(() => {
    const unlock = () => alertEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        setAuthLoading(false);
        return;
      }

      const isBootstrapAdmin =
        fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      const role: UserProfile['role'] = isBootstrapAdmin ? 'admin' : 'driver';

      try {
        const ref = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as Partial<UserProfile>;
          const profile: UserProfile = {
            uid: fbUser.uid,
            displayName: fbUser.displayName ?? data.displayName ?? 'Driver',
            email: fbUser.email ?? '',
            role: data.role === 'admin' || isBootstrapAdmin ? 'admin' : 'driver',
            vehicleLabel: data.vehicleLabel ?? 'Vehicle A',
            familyContacts: Array.isArray(data.familyContacts)
              ? data.familyContacts
              : initialPrefs.familyContacts,
            blindSpotAlertsEnabled: data.blindSpotAlertsEnabled ?? initialPrefs.blindSpotAlertsEnabled,
            voiceAlertsEnabled: data.voiceAlertsEnabled ?? initialPrefs.voiceAlertsEnabled,
          };
          setUser(profile);
          setFamilyContacts(profile.familyContacts);
          setBlindSpotAlertsEnabled(profile.blindSpotAlertsEnabled);
          setVoiceAlertsEnabled(profile.voiceAlertsEnabled);
        } else {
          const profile: UserProfile = {
            uid: fbUser.uid,
            displayName: fbUser.displayName ?? 'Driver',
            email: fbUser.email ?? '',
            role,
            vehicleLabel: 'Vehicle A',
            familyContacts: initialPrefs.familyContacts,
            blindSpotAlertsEnabled: initialPrefs.blindSpotAlertsEnabled,
            voiceAlertsEnabled: initialPrefs.voiceAlertsEnabled,
          };
          await setDoc(ref, {
            ...profile,
            updatedAt: new Date().toISOString(),
          });
          setUser(profile);
        }
      } catch (err) {
        console.warn('Could not load Firestore user profile, continuing with local state:', err);
        setUser({
          uid: fbUser.uid,
          displayName: fbUser.displayName ?? 'Driver',
          email: fbUser.email ?? '',
          role,
          vehicleLabel: 'Vehicle A',
          familyContacts: initialPrefs.familyContacts,
          blindSpotAlertsEnabled: initialPrefs.blindSpotAlertsEnabled,
          voiceAlertsEnabled: initialPrefs.voiceAlertsEnabled,
        });
      }

      setAuthReady(true);
      setAuthLoading(false);
    });
    return unsub;
  }, [initialPrefs]);

  // Firestore real-time subscriptions when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    const unsubs: Array<() => void> = [];

    const safeSub = (fn: () => () => void) => {
      try {
        unsubs.push(fn());
      } catch (err) {
        console.warn('Firestore subscription skipped:', err);
      }
    };

    safeSub(() =>
      onSnapshot(
        doc(db, 'systemConfig', 'global'),
        (snap) => {
          if (snap.exists()) {
            setConfig((prev) => ({ ...prev, ...(snap.data() as Partial<SystemConfig>) }));
          }
        },
        (err) => console.warn('systemConfig read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'speedZones'), limit(50)),
        (snap) => {
          if (!snap.empty && !localRebasedRef.current) {
            setSpeedZones(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SpeedZone, 'id'>) })));
          }
        },
        (err) => console.warn('speedZones read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'roadSpeedSegments'), limit(60)),
        (snap) => {
          if (!snap.empty && !localRebasedRef.current) {
            setRoadSegments(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoadSpeedSegment, 'id'>) }))
            );
          }
        },
        (err) => console.warn('roadSpeedSegments read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'blindSpots'), limit(100)),
        (snap) => {
          if (!snap.empty) {
            setBlindSpots(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlindSpot, 'id'>) })));
          }
        },
        (err) => console.warn('blindSpots read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'intersections'), limit(50)),
        (snap) => {
          if (!snap.empty) {
            setIntersections(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IntersectionNode, 'id'>) }))
            );
          }
        },
        (err) => console.warn('intersections read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'emergencyServices'), limit(50)),
        (snap) => {
          if (!snap.empty) {
            setEmergencyServices(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyServiceContact, 'id'>) }))
            );
          }
        },
        (err) => console.warn('emergencyServices read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'topSpeedLogs'), orderBy('timestampMs', 'desc'), limit(40)),
        (snap) => {
          if (!snap.empty) {
            setTopSpeedLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TopSpeedLog, 'id'>) }))
            );
          }
        },
        (err) => console.warn('topSpeedLogs read warning:', err.message)
      )
    );

    safeSub(() => {
      const violQuery =
        user.role === 'admin'
          ? query(collection(db, 'speedViolations'), orderBy('timestampMs', 'desc'), limit(40))
          : query(collection(db, 'speedViolations'), where('userId', '==', user.uid), limit(40));
      return onSnapshot(
        violQuery,
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<SpeedViolation, 'id'>) }))
              .sort((a, b) => b.timestampMs - a.timestampMs);
            setSpeedViolations(list);
          }
        },
        (err) => console.warn('speedViolations read warning:', err.message)
      );
    });

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'collisionAlerts'), orderBy('timestampMs', 'desc'), limit(40)),
        (snap) => {
          if (!snap.empty) {
            setCollisionAlerts(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CollisionAlertLog, 'id'>) }))
            );
          }
        },
        (err) => console.warn('collisionAlerts read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'incidents'), orderBy('alarmStartedAtMs', 'desc'), limit(25)),
        (snap) => {
          if (!snap.empty) {
            setIncidents(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyIncident, 'id'>) }))
            );
          }
        },
        (err) => console.warn('incidents read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'emergencyBroadcasts'), orderBy('timestampMs', 'desc'), limit(30)),
        (snap) => {
          if (!snap.empty) {
            setBroadcasts(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyBroadcast, 'id'>) }))
            );
          }
        },
        (err) => console.warn('emergencyBroadcasts read warning:', err.message)
      )
    );

    safeSub(() =>
      onSnapshot(
        query(collection(db, 'devices'), limit(30)),
        (snap) => {
          const cutoff = Date.now() - 10 * 60 * 1000;
          const remotes: DeviceTelemetry[] = [];
          for (const d of snap.docs) {
            if (d.id === myDeviceId) continue;
            const data = d.data() as Partial<DeviceTelemetry> & { ownerId?: string };
            if (
              typeof data.lat !== 'number' ||
              typeof data.lng !== 'number' ||
              typeof data.lastUpdatedMs !== 'number' ||
              data.lastUpdatedMs < cutoff
            ) {
              continue;
            }
            remotes.push({
              id: d.id,
              label: typeof data.label === 'string' && data.label.trim() ? data.label.trim() : d.id,
              userId: data.ownerId,
              lat: data.lat,
              lng: data.lng,
              headingDeg: typeof data.headingDeg === 'number' ? normalizeDeg(data.headingDeg) : 0,
              speedKmh: typeof data.speedKmh === 'number' ? Math.max(0, data.speedKmh) : 0,
              peakSpeedKmh: typeof data.peakSpeedKmh === 'number' ? Math.max(0, data.peakSpeedKmh) : 0,
              isSimulated: Boolean(data.isSimulated),
              status:
                data.status === 'overspeed' ||
                data.status === 'blind_spot' ||
                data.status === 'collision_risk' ||
                data.status === 'emergency'
                  ? data.status
                  : 'nominal',
              lastUpdatedMs: data.lastUpdatedMs,
            });
          }
          setRemoteDevices(remotes);
        },
        (err) => console.warn('devices read warning:', err.message)
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, user?.uid, myDeviceId]);

  // Firestore write helper (gracefully falls back to local state if not signed in)
  const tryWriteFirestore = useCallback(
    async (op: () => Promise<void>) => {
      if (!user) return;
      try {
        await op();
      } catch (err) {
        console.warn('Cloud sync skipped:', err);
      }
    },
    [user]
  );

  // Publish this device's live telemetry to Firestore /devices/{deviceId} (debounced)
  const publishOwnDevice = useCallback(
    async (dev: DeviceTelemetry) => {
      if (!user || !auth.currentUser?.emailVerified) return;
      const safeLabel = (dev.label || deviceLabelRef.current || 'Driver Device').trim().slice(0, 80) || 'Driver Device';
      try {
        await setDoc(doc(db, 'devices', myDeviceId), {
          id: myDeviceId,
          ownerId: user.uid,
          label: safeLabel,
          lat: Math.max(-90, Math.min(90, dev.lat)),
          lng: Math.max(-180, Math.min(180, dev.lng)),
          headingDeg: normalizeDeg(Number.isFinite(dev.headingDeg) ? dev.headingDeg : 0),
          speedKmh: Math.max(0, Math.min(400, Number.isFinite(dev.speedKmh) ? dev.speedKmh : 0)),
          peakSpeedKmh: Math.max(0, Math.min(400, Number.isFinite(dev.peakSpeedKmh) ? dev.peakSpeedKmh : 0)),
          isSimulated: dev.isSimulated,
          status: dev.status,
          lastUpdatedMs: Date.now(),
        });
      } catch (err) {
        console.warn('Device telemetry sync skipped:', err);
      }
    },
    [user, myDeviceId]
  );

  // Sync own device position every 2.5s while signed in so 2-3+ phones see each other live
  useEffect(() => {
    if (!authReady || !user) return;
    void publishOwnDevice(selfRef.current);
    const id = window.setInterval(() => {
      void publishOwnDevice(selfRef.current);
    }, 2500);
    return () => window.clearInterval(id);
  }, [authReady, user, publishOwnDevice]);

  // Trigger sudden-stop emergency incident
  const createSuddenStopIncident = useCallback(
    (speedBeforeKmh: number, dropDurationSec: number, isSim: boolean) => {
      if (activeIncidentRef.current && activeIncidentRef.current.status === 'ringing') return;
      const cur = selfRef.current;
      const now = Date.now();
      const fleetPeers = [...remoteDevicesRef.current, ...peersRef.current];
      const approachingIds = findApproachingDeviceIds(
        cur,
        cur.id,
        [cur, ...fleetPeers],
        config.warningRadiusKm
      );
      const closestIds = findClosestDeviceIds(cur, cur.id, [cur, ...fleetPeers], 3);
      const inc: EmergencyIncident = {
        id: `inc-${now}`,
        deviceId: cur.id,
        deviceLabel: cur.label,
        userId: user?.uid ?? 'guest',
        lat: cur.lat,
        lng: cur.lng,
        speedBeforeKmh,
        dropDurationSec,
        status: 'ringing',
        alarmStartedAtMs: now,
        alarmExpiresAtMs: now + config.alarmDurationSec * 1000,
        approachingDeviceIds: approachingIds,
        closestDeviceIds: closestIds,
        familyContactsSnapshot: familyContacts,
        highestSeverity: null,
        resolvedAtMs: null,
        isSimulated: isSim,
      };

      const emergencySelf: DeviceTelemetry = { ...cur, speedKmh: 0, status: 'emergency' };
      setIncidents((prev) => [inc, ...prev].slice(0, 25));
      setSelfDevice(emergencySelf);
      setPerspective('self');
      void publishOwnDevice(emergencySelf);

      if (!sirenMuted) {
        alertEngine.startEmergencySiren();
      }
      void alertEngine.sendBackgroundNotification(
        `incident-${inc.id}`,
        'Road Buddy — Sudden Stop Detected!',
        `Stopped from ${Math.round(speedBeforeKmh)} km/h within ${dropDurationSec.toFixed(1)}s. Tap Help Needed or No Problem.`,
        { requireInteraction: true, forceEvenVisible: false }
      );
      pushToast(
        'danger',
        'Sudden-Stop Emergency Triggered',
        `Ringing for ${Math.round(config.alarmDurationSec / 60)} min · Admin and nearby devices alerted.`
      );

      void tryWriteFirestore(() => setDoc(doc(db, 'incidents', inc.id), inc));
    },
    [config.alarmDurationSec, config.warningRadiusKm, familyContacts, publishOwnDevice, pushToast, sirenMuted, tryWriteFirestore, user]
  );

  // Escalate incident when 2-minute countdown expires with no response
  const escalateNoResponse = useCallback(
    (incidentId: string) => {
      alertEngine.stopEmergencySiren();
      const target = activeIncidentRef.current;
      if (!target || target.id !== incidentId || target.status !== 'ringing') return;

      const fleet = [selfRef.current, ...remoteDevicesRef.current, ...peersRef.current];
      const approachingIds = findApproachingDeviceIds(
        target,
        target.deviceId,
        fleet,
        config.warningRadiusKm
      );
      const closestIds = findClosestDeviceIds(target, target.deviceId, fleet, 3);

      const updated: EmergencyIncident = {
        ...target,
        status: 'unresponsive_escalated',
        approachingDeviceIds: approachingIds,
        closestDeviceIds: closestIds,
      };

      setIncidents((prev) => prev.map((i) => (i.id === incidentId ? updated : i)));
      alertEngine.speakWarning(
        `escalate-${incidentId}`,
        'Caution. Possible accident ahead with no driver response. Approaching vehicles reduce speed. Three closest devices please check severity.',
        { enabled: effectiveVoiceEnabledRef.current, cooldownMs: 5000, urgent: true }
      );
      pushToast(
        'warning',
        'No Response — Escalated to Nearby Devices',
        `Warned ${approachingIds.length} approaching device(s) and prompted ${closestIds.length} closest responders.`
      );
      void tryWriteFirestore(() =>
        updateDoc(doc(db, 'incidents', incidentId), {
          status: 'unresponsive_escalated',
          approachingDeviceIds: approachingIds,
          closestDeviceIds: closestIds,
        })
      );
    },
    [config.warningRadiusKm, pushToast, tryWriteFirestore]
  );

  // Monitor 2-minute alarm expiry automatically
  useEffect(() => {
    if (!activeIncident || activeIncident.status !== 'ringing') return;
    const id = window.setInterval(() => {
      if (Date.now() >= activeIncident.alarmExpiresAtMs) {
        escalateNoResponse(activeIncident.id);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [activeIncident, escalateNoResponse]);

  // Manage siren mute changes
  useEffect(() => {
    if (activeIncident && activeIncident.status === 'ringing' && !sirenMuted) {
      alertEngine.startEmergencySiren();
    } else {
      alertEngine.stopEmergencySiren();
    }
    return () => {
      alertEngine.stopEmergencySiren();
    };
  }, [activeIncident?.id, activeIncident?.status, sirenMuted]);

  // Live GPS watcher (when user toggles Live GPS)
  useEffect(() => {
    if (feedMode !== 'gps') {
      setGpsError(null);
      prevGpsFixRef.current = null;
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported in this browser. Switch to Simulator to test.');
      return;
    }

    setGpsError(null);
    prevGpsFixRef.current = null;
    let recenteredOnce = false;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fixNow = Date.now();
        const accuracy =
          typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null;
        let speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
            ? Math.max(0, Math.min(400, pos.coords.speed * 3.6))
            : null;

        // Fallback: derive speed from consecutive GPS positions when browser reports speed = null
        if (speedKmh === null) {
          const prevFix = prevGpsFixRef.current;
          if (prevFix && (accuracy === null || accuracy <= 60)) {
            const dt = (fixNow - prevFix.t) / 1000;
            if (dt >= 0.4 && dt <= 30) {
              const movedM = haversineDistanceM(prevFix, {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
              });
              const derivedKmh = (movedM / dt) * 3.6;
              speedKmh = derivedKmh < 2 ? 0 : Math.min(400, derivedKmh);
            } else {
              speedKmh = selfRef.current.speedKmh;
            }
          } else {
            speedKmh = 0;
          }
        }
        prevGpsFixRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: fixNow };

        const headingDeg =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? normalizeDeg(pos.coords.heading)
            : selfRef.current.headingDeg;
        setGpsAccuracyM(accuracy);
        setGpsError(null);
        setSelfDevice((prev) => ({
          ...prev,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          headingDeg,
          speedKmh,
          peakSpeedKmh: Math.max(prev.peakSpeedKmh, speedKmh),
          isSimulated: false,
          lastUpdatedMs: fixNow,
        }));
        if (!recenteredOnce) {
          recenteredOnce = true;
          setRecenterSignal((n) => n + 1);
        }
      },
      (err) => {
        setGpsError(
          `GPS unavailable (${err.message}). If you are inside a preview frame, open the app URL in its own mobile browser tab and allow location access.`
        );
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [feedMode]);

  // 4 Hz Unified Safety, Road-Snapped Simulator, Overspeed (3s), Sudden-Stop (2s), and Blind-Spot Engine
  useEffect(() => {
    lastLoopTickMsRef.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dtSec = Math.min(2.0, Math.max(0.05, (now - lastLoopTickMsRef.current) / 1000));
      lastLoopTickMsRef.current = now;
      let current = selfRef.current;

      // Advance Simulator vehicles if in simulator mode and running
      if (feedMode === 'simulator' && simRunning) {
        const target = simTargetRef.current;
        const diff = target - current.speedKmh;
        const maxDelta = diff >= 0 ? 12 * dtSec : 18 * dtSec;
        const nextSpeed =
          Math.abs(diff) <= maxDelta ? target : current.speedKmh + Math.sign(diff) * maxDelta;
        const distM = (nextSpeed / 3.6) * dtSec;

        const paths = roadPathsRef.current;
        const ewLen = paths ? polylineLengthM(paths.ew) : 0;
        const nsLen = paths ? polylineLengthM(paths.ns) : 0;
        const canSnap = Boolean(paths && ewLen >= 80 && nsLen >= 80);

        if (canSnap && paths && roadSnapEnabledRef.current) {
          let nextSelfDist = (roadOffsetsRef.current.self ?? 160) + distM;
          if (nextSelfDist > ewLen) nextSelfDist = nextSelfDist - ewLen;
          roadOffsetsRef.current.self = nextSelfDist;
          const sampled = samplePolyline(paths.ew, nextSelfDist);
          if (sampled) {
            current = {
              ...current,
              lat: sampled.lat,
              lng: sampled.lng,
              headingDeg: normalizeDeg(sampled.headingDeg),
              speedKmh: Math.max(0, nextSpeed),
              peakSpeedKmh: Math.max(current.peakSpeedKmh, nextSpeed),
              isSimulated: true,
              lastUpdatedMs: now,
            };
          }
        } else {
          const moved = distM > 0.01 ? offsetLatLng(current, current.headingDeg, distM) : current;
          current = {
            ...current,
            lat: moved.lat,
            lng: moved.lng,
            speedKmh: Math.max(0, nextSpeed),
            peakSpeedKmh: Math.max(current.peakSpeedKmh, nextSpeed),
            isSimulated: true,
            lastUpdatedMs: now,
          };
        }
        setSelfDevice(current);

        // Advance peer vehicles strictly along real road polylines when available
        const anchor = routeAnchorRef.current;
        setPeerDevices((prevPeers) =>
          prevPeers.map((p) => {
            const dM = (p.speedKmh / 3.6) * dtSec;
            if (canSnap && paths) {
              const nsRev = reversePolyline(paths.ns);
              let lanePath = paths.ew;
              let laneLen = ewLen;
              if (p.id === 'peer-b') {
                lanePath = paths.ns;
                laneLen = nsLen;
              } else if (p.id === 'peer-d' || p.id === 'peer-e') {
                lanePath = nsRev;
                laneLen = nsLen;
              }
              let nextOff = (roadOffsetsRef.current[p.id] ?? 100) + dM;
              if (nextOff > laneLen) nextOff = nextOff - laneLen;
              roadOffsetsRef.current[p.id] = nextOff;
              const sampled = samplePolyline(lanePath, nextOff);
              if (sampled) {
                return {
                  ...p,
                  lat: sampled.lat,
                  lng: sampled.lng,
                  headingDeg: normalizeDeg(sampled.headingDeg),
                  lastUpdatedMs: now,
                };
              }
            }

            const nextPos = dM > 0.01 ? offsetLatLng(p, p.headingDeg, dM) : p;
            const fromCenter = haversineDistanceM(nextPos, anchor);
            if (fromCenter > 650) {
              const respawn = offsetLatLng(anchor, (p.headingDeg + 180) % 360, 260);
              return { ...p, lat: respawn.lat, lng: respawn.lng, lastUpdatedMs: now };
            }
            return { ...p, lat: nextPos.lat, lng: nextPos.lng, lastUpdatedMs: now };
          })
        );
      }

      // Append sample for live Speed vs Limit chart (checks both Road Segments & Circular Zones)
      const zone = findActiveSpeedLimit(current, speedZones, roadSegments);
      setSamples((prev) => [
        ...prev.slice(-119),
        { t: now, speedKmh: current.speedKmh, limitKmh: zone?.maxSpeedKmh ?? null },
      ]);

      // Log real-time Top Speed when beating previous logged peak by >= 3 km/h
      if (current.speedKmh >= 20 && current.speedKmh >= lastLoggedPeakRef.current + 3) {
        lastLoggedPeakRef.current = current.speedKmh;
        const logEntry: TopSpeedLog = {
          id: `spd-${now}`,
          deviceId: current.id,
          deviceLabel: current.label,
          userId: user?.uid ?? 'guest',
          speedKmh: current.speedKmh,
          zoneName: zone?.name ?? 'Open Road',
          lat: current.lat,
          lng: current.lng,
          isSimulated: current.isSimulated,
          timestampMs: now,
        };
        setTopSpeedLogs((prev) => [logEntry, ...prev].slice(0, 60));
        void tryWriteFirestore(() => setDoc(doc(db, 'topSpeedLogs', logEntry.id), logEntry));
      }

      // Reset overspeed & sudden-stop buffers cleanly whenever feed mode changes
      if (lastFeedModeRef.current !== feedMode) {
        lastFeedModeRef.current = feedMode;
        speedRingRef.current = [];
        modeSwitchIgnoreUntilRef.current = now + 2500;
        overspeedAccumSecRef.current = 0;
        overspeedBelowSinceRef.current = null;
        overspeedZoneIdRef.current = null;
        overspeedFiredZoneRef.current = null;
        overspeedPeakRef.current = 0;
        setOverspeedHoldSec(0);
        setMaxDrop2sKmh(0);
      }

      // 3-Second Cumulative Overspeed Rule (supports varying speeds above limit, e.g. 52 -> 53 -> 52 km/h)
      if (!zone) {
        overspeedAccumSecRef.current = 0;
        overspeedBelowSinceRef.current = null;
        overspeedZoneIdRef.current = null;
        overspeedFiredZoneRef.current = null;
        overspeedPeakRef.current = 0;
        setOverspeedHoldSec(0);
      } else {
        if (overspeedZoneIdRef.current !== zone.id) {
          overspeedZoneIdRef.current = zone.id;
          overspeedAccumSecRef.current = 0;
          overspeedBelowSinceRef.current = null;
          overspeedFiredZoneRef.current = null;
          overspeedPeakRef.current = 0;
        }

        if (current.speedKmh > zone.maxSpeedKmh) {
          overspeedBelowSinceRef.current = null;
          overspeedAccumSecRef.current += dtSec;
          overspeedPeakRef.current = Math.max(overspeedPeakRef.current, current.speedKmh);
          const heldSec = overspeedAccumSecRef.current;
          setOverspeedHoldSec(heldSec);

          if (heldSec >= config.overspeedGraceSec && overspeedFiredZoneRef.current !== zone.id) {
            overspeedFiredZoneRef.current = zone.id;
            const violation: SpeedViolation = {
              id: `viol-${now}`,
              deviceId: current.id,
              deviceLabel: current.label,
              userId: user?.uid ?? 'guest',
              zoneId: zone.id,
              zoneName: zone.name,
              limitKmh: zone.maxSpeedKmh,
              peakKmh: overspeedPeakRef.current,
              durationSec: heldSec,
              lat: current.lat,
              lng: current.lng,
              acknowledged: false,
              isSimulated: current.isSimulated,
              timestampMs: now,
            };
            setSpeedViolations((prev) => [violation, ...prev].slice(0, 60));
            pushToast(
              'warning',
              `Admin Notified — Overspeed ≥ ${config.overspeedGraceSec}s`,
              `${zone.name}: peaked at ${violation.peakKmh.toFixed(0)} km/h in ${zone.maxSpeedKmh} km/h zone.`
            );
            alertEngine.speakWarning(
              `overspeed-${zone.id}`,
              `Speed limit exceeded in ${zone.name}. Maximum speed is ${zone.maxSpeedKmh} kilometers per hour. Admin has been notified.`,
              { enabled: effectiveVoiceEnabledRef.current, cooldownMs: 18_000 }
            );
            void alertEngine.sendBackgroundNotification(
              `overspeed-${zone.id}`,
              'Road Buddy — Speed Limit Alert',
              `${zone.name}: exceeding ${zone.maxSpeedKmh} km/h for ${heldSec.toFixed(1)}s.`
            );
            void tryWriteFirestore(() => setDoc(doc(db, 'speedViolations', violation.id), violation));
          }
        } else {
          // Allow brief sub-1.5s fluctuations around the limit without erasing accumulated overspeed time
          if (overspeedBelowSinceRef.current === null) {
            overspeedBelowSinceRef.current = now;
          } else if (now - overspeedBelowSinceRef.current >= 1500) {
            overspeedAccumSecRef.current = 0;
            overspeedFiredZoneRef.current = null;
            overspeedPeakRef.current = 0;
            overspeedBelowSinceRef.current = null;
            setOverspeedHoldSec(0);
          }
        }
      }

      // 2-Second Sudden-Stop Rolling Ring Buffer (isolated per feed mode with switch cooldown)
      const windowMs = config.stopWindowSec * 1000;
      if (now < modeSwitchIgnoreUntilRef.current) {
        speedRingRef.current = [{ t: now, speedKmh: current.speedKmh, mode: feedMode }];
        setMaxDrop2sKmh(0);
      } else {
        speedRingRef.current.push({ t: now, speedKmh: current.speedKmh, mode: feedMode });
        speedRingRef.current = speedRingRef.current.filter(
          (entry) => entry.mode === feedMode && now - entry.t <= windowMs
        );
        const maxRecent = speedRingRef.current.reduce(
          (best, item) => (item.speedKmh > best.speedKmh ? item : best),
          { t: now, speedKmh: current.speedKmh, mode: feedMode }
        );
        const drop = Math.max(0, maxRecent.speedKmh - current.speedKmh);
        setMaxDrop2sKmh(drop);

        if (
          speedRingRef.current.length >= 2 &&
          maxRecent.speedKmh >= config.crashSpeedThresholdKmh &&
          current.speedKmh <= 5 &&
          now - maxRecent.t <= windowMs &&
          (!activeIncidentRef.current || activeIncidentRef.current.status === 'resolved_ok')
        ) {
          const dropSec = Math.max(0.2, (now - maxRecent.t) / 1000);
          createSuddenStopIncident(maxRecent.speedKmh, dropSec, current.isSimulated);
          speedRingRef.current = [];
        }
      }

      // Blind Spot Notification (honors user ON/OFF toggle; voice restricted to vehicle/driver)
      if (blindSpotAlertsEnabled) {
        const entered = blindSpots.find((bs) => haversineDistanceM(current, bs) <= bs.radiusM) ?? null;
        if (entered && lastBlindSpotIdRef.current !== entered.id) {
          lastBlindSpotIdRef.current = entered.id;
          pushToast('warning', `Blind Spot Ahead: ${entered.name}`, entered.note);
          alertEngine.speakWarning(
            `blind-${entered.id}`,
            `Caution, blind spot ahead: ${entered.name}. ${entered.note}`,
            { enabled: effectiveVoiceEnabledRef.current, cooldownMs: 25_000 }
          );
          void alertEngine.sendBackgroundNotification(
            `blind-${entered.id}`,
            `Blind Spot Alert — ${entered.name}`,
            entered.note
          );
        } else if (!entered) {
          lastBlindSpotIdRef.current = null;
        }
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [
    feedMode,
    simRunning,
    speedZones,
    roadSegments,
    blindSpots,
    blindSpotAlertsEnabled,
    voiceAlertsEnabled,
    config,
    user,
    createSuddenStopIncident,
    pushToast,
    tryWriteFirestore,
  ]);

  // Road-Geometry-Aware Intersection TTI Voice Warning & Alert Logger
  useEffect(() => {
    if (!primaryConflict || !primaryConflict.isConflict) return;
    const node = primaryConflict.intersection;
    const now = Date.now();
    const last = lastCollisionLogRef.current[node.id] ?? 0;
    if (now - last < 14_000) return;
    lastCollisionLogRef.current[node.id] = now;
    setDismissedCollisionId(null);

    const summary = primaryConflict.conflictingVehicles
      .map(
        (v) =>
          `${v.deviceLabel} (${Math.round(v.distanceM)}m @ ${Math.round(v.speedKmh)} km/h → ${(
            v.ttiSec ?? 0
          ).toFixed(1)}s)`
      )
      .join(', ');

    const alertLog: CollisionAlertLog = {
      id: `tti-${now}`,
      intersectionId: node.id,
      intersectionName: node.name,
      intersectionType: node.type,
      vehicleCount: primaryConflict.conflictingVehicles.length,
      minTtiSec: primaryConflict.minTtiSec ?? 0,
      maxDeltaTtiSec: primaryConflict.maxDeltaTtiSec ?? 0,
      vehicleSummary: summary,
      timestampMs: now,
      isSimulated: selfRef.current.isSimulated,
    };

    setCollisionAlerts((prev) => [alertLog, ...prev].slice(0, 60));
    alertEngine.speakWarning(
      `tti-${node.id}`,
      `Caution! ${primaryConflict.conflictingVehicles.length} vehicles are approaching ${node.name} at the same time. Please slow down and prepare to yield.`,
      { enabled: effectiveVoiceEnabled, cooldownMs: 12_000, urgent: true }
    );
    void alertEngine.sendBackgroundNotification(
      `tti-${node.id}`,
      `Intersection Collision Warning — ${node.name}`,
      `${primaryConflict.conflictingVehicles.length} vehicles converging within ${(
        primaryConflict.maxDeltaTtiSec ?? 0
      ).toFixed(1)}s. Reduce speed.`,
      { requireInteraction: true }
    );
    pushToast(
      'danger',
      `TTI Collision Alert: ${node.name}`,
      `${primaryConflict.conflictingVehicles.length} vehicles arriving within ${(
        primaryConflict.maxDeltaTtiSec ?? 0
      ).toFixed(1)}s.`
    );
    void tryWriteFirestore(() => setDoc(doc(db, 'collisionAlerts', alertLog.id), alertLog));
  }, [primaryConflict, pushToast, tryWriteFirestore, effectiveVoiceEnabled]);

  // Actions
  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      pushToast('success', 'Signed in to Road Buddy');
    } catch (err) {
      pushToast('warning', 'Sign-in canceled or blocked', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    pushToast('info', 'Signed out — continuing in local preview mode');
  };

  const handleDeviceLabelChange = useCallback((nextLabel: string) => {
    const trimmed = nextLabel.slice(0, 80);
    setDeviceLabel(trimmed);
    setSelfDevice((prev) => ({ ...prev, label: trimmed || 'Driver Device' }));
    try {
      localStorage.setItem(DEVICE_LABEL_KEY, trimmed);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleLocateMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported in this browser.');
      pushToast('warning', 'GPS unsupported in this browser');
      return;
    }
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
            ? Math.max(0, Math.min(400, pos.coords.speed * 3.6))
            : feedModeRef.current === 'gps'
            ? 0
            : selfRef.current.speedKmh;
        const headingDeg =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? normalizeDeg(pos.coords.heading)
            : selfRef.current.headingDeg;
        const updatedSelf: DeviceTelemetry = {
          ...selfRef.current,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          headingDeg,
          speedKmh,
          peakSpeedKmh: Math.max(selfRef.current.peakSpeedKmh, speedKmh),
          isSimulated: feedModeRef.current !== 'gps',
          lastUpdatedMs: Date.now(),
        };
        setSelfDevice(updatedSelf);
        setGpsAccuracyM(
          typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null
        );
        speedRingRef.current = [];
        modeSwitchIgnoreUntilRef.current = Date.now() + 2500;
        setMaxDrop2sKmh(0);
        setRecenterSignal((n) => n + 1);
        void publishOwnDevice(updatedSelf);
        pushToast(
          'success',
          'Centered on Your Location',
          `Accuracy ±${Math.round(pos.coords.accuracy ?? 0)} m`
        );
      },
      (err) => {
        setGpsError(
          `GPS unavailable (${err.message}). If you are inside a preview frame, open the app URL in its own mobile browser tab and allow location access.`
        );
        pushToast('warning', 'Could not get GPS fix', err.message);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [publishOwnDevice, pushToast]);

  const handleFeedModeChange = useCallback(
    (mode: FeedMode) => {
      // Clear speed drop & overspeed buffers so mode switching never triggers a false emergency
      speedRingRef.current = [];
      lastFeedModeRef.current = mode;
      modeSwitchIgnoreUntilRef.current = Date.now() + 2500;
      overspeedAccumSecRef.current = 0;
      overspeedBelowSinceRef.current = null;
      overspeedZoneIdRef.current = null;
      overspeedFiredZoneRef.current = null;
      overspeedPeakRef.current = 0;
      lastLoggedPeakRef.current = 20;
      setOverspeedHoldSec(0);
      setMaxDrop2sKmh(0);
      setFeedMode(mode);
      if (mode === 'gps') {
        setShowSimPeers(false);
        setGpsError(null);
        setSelfDevice((prev) => ({ ...prev, speedKmh: 0, isSimulated: false }));
        handleLocateMe();
      } else {
        setShowSimPeers(true);
        setGpsError(null);
        setGpsAccuracyM(null);
        roadSnapEnabledRef.current = true;
      }
    },
    [handleLocateMe]
  );

  const handleRoadPathsLoaded = useCallback((paths: RoadPaths) => {
    setRoadPaths(paths);
    roadPathsRef.current = paths;
    const anchor = routeAnchorRef.current;
    const ewLen = polylineLengthM(paths.ew);
    const nsLen = polylineLengthM(paths.ns);
    if (ewLen < 80 || nsLen < 80) return;

    const ewCross = closestDistanceAlongPolyline(paths.ew, anchor);
    const nsCross = closestDistanceAlongPolyline(paths.ns, anchor);
    const nsRev = reversePolyline(paths.ns);
    const nsRevCross = closestDistanceAlongPolyline(nsRev, anchor);

    roadOffsetsRef.current = {
      self: Math.max(0, Math.min(ewLen, ewCross - 180)),
      'peer-b': Math.max(0, Math.min(nsLen, nsCross - 165)),
      'peer-c': Math.max(0, Math.min(ewLen, ewCross + 160)),
      'peer-d': Math.max(0, Math.min(nsLen, nsRevCross - 210)),
      'peer-e': Math.max(0, Math.min(nsLen, nsRevCross - 300)),
    };

    if (feedModeRef.current === 'simulator' && roadSnapEnabledRef.current) {
      const selfSample = samplePolyline(paths.ew, roadOffsetsRef.current.self);
      if (selfSample) {
        setSelfDevice((prev) => ({
          ...prev,
          lat: selfSample.lat,
          lng: selfSample.lng,
          headingDeg: normalizeDeg(selfSample.headingDeg),
        }));
      }
      setPeerDevices((prevPeers) =>
        prevPeers.map((p) => {
          const lane = p.id === 'peer-b' ? paths.ns : p.id === 'peer-d' || p.id === 'peer-e' ? nsRev : paths.ew;
          const sampled = samplePolyline(lane, roadOffsetsRef.current[p.id] ?? 120);
          return sampled
            ? { ...p, lat: sampled.lat, lng: sampled.lng, headingDeg: normalizeDeg(sampled.headingDeg) }
            : p;
        })
      );
    }
  }, []);

  const handleRebaseZonesHere = useCallback(() => {
    const center = { lat: selfRef.current.lat, lng: selfRef.current.lng };
    const rebased = rebaseCorridorToCenter(center, user?.uid ?? 'seed-admin');
    localRebasedRef.current = true;
    setSpeedZones(rebased.speedZones);
    setRoadSegments(rebased.roadSegments);
    setBlindSpots(rebased.blindSpots);
    setIntersections(rebased.intersections);
    setEmergencyServices(rebased.emergencyServices);
    setRouteAnchor(center);
    routeAnchorRef.current = center;
    setRoadPaths(null);
    roadPathsRef.current = null;
    overspeedAccumSecRef.current = 0;
    overspeedBelowSinceRef.current = null;
    overspeedZoneIdRef.current = null;
    overspeedFiredZoneRef.current = null;
    overspeedPeakRef.current = 0;
    setOverspeedHoldSec(0);
    lastBlindSpotIdRef.current = null;
    lastCollisionLogRef.current = {};
    setRecenterSignal((n) => n + 1);
    pushToast(
      'success',
      'Demo Zones Moved to Your Location',
      'Speed zones, blind spots, and road paths will reload around your current GPS spot.'
    );
  }, [user, pushToast]);

  const handleTriggerIntersectionScenario = () => {
    alertEngine.unlock();
    const primaryNode = intersections[0];
    const center = primaryNode ? { lat: primaryNode.lat, lng: primaryNode.lng } : routeAnchorRef.current;
    const scenario = createIntersectionScenarioPeers(center);
    const paths = roadPathsRef.current;

    let nextSelf: DeviceTelemetry = {
      ...scenario.self,
      id: myDeviceId,
      label: deviceLabelRef.current || scenario.self.label,
    };
    let nextPeers = scenario.peers;

    if (paths && polylineLengthM(paths.ew) >= 80 && polylineLengthM(paths.ns) >= 80) {
      const ewLen = polylineLengthM(paths.ew);
      const nsLen = polylineLengthM(paths.ns);
      const ewCross = closestDistanceAlongPolyline(paths.ew, center);
      const nsCross = closestDistanceAlongPolyline(paths.ns, center);
      const nsRev = reversePolyline(paths.ns);
      const nsRevCross = closestDistanceAlongPolyline(nsRev, center);

      roadOffsetsRef.current = {
        self: Math.max(0, Math.min(ewLen, ewCross - 100)),
        'peer-b': Math.max(0, Math.min(nsLen, nsCross - 100)),
        'peer-c': Math.max(0, Math.min(ewLen, ewCross + 100)),
        'peer-d': Math.max(0, Math.min(nsLen, nsRevCross - 190)),
        'peer-e': Math.max(0, Math.min(nsLen, nsRevCross - 300)),
      };

      const sA = samplePolyline(paths.ew, roadOffsetsRef.current.self);
      if (sA) {
        nextSelf = { ...nextSelf, lat: sA.lat, lng: sA.lng, headingDeg: normalizeDeg(sA.headingDeg) };
      }
      nextPeers = scenario.peers.map((p) => {
        const lane = p.id === 'peer-b' ? paths.ns : p.id === 'peer-d' || p.id === 'peer-e' ? nsRev : paths.ew;
        const s = samplePolyline(lane, roadOffsetsRef.current[p.id] ?? 100);
        return s ? { ...p, lat: s.lat, lng: s.lng, headingDeg: normalizeDeg(s.headingDeg) } : p;
      });
    }

    roadSnapEnabledRef.current = true;
    speedRingRef.current = [];
    modeSwitchIgnoreUntilRef.current = Date.now() + 2500;
    setMaxDrop2sKmh(0);
    setFeedMode('simulator');
    setShowSimPeers(true);
    setSimRunning(true);
    setSimTargetSpeed(40);
    setSelfDevice(nextSelf);
    setPeerDevices(nextPeers);
    setRecenterSignal((n) => n + 1);
    // Reset cooldown so voice warning speaks cleanly right away
    lastCollisionLogRef.current = {};
    setDismissedCollisionId(null);
    pushToast(
      'info',
      '100m @ 40 km/h Intersection Scenario Loaded',
      'Vehicle A & B converge at 9.0s TTI on real roads. Vehicle C is moving away and ignored.'
    );
  };

  const handleResetCruiseScenario = () => {
    const anchor = routeAnchorRef.current;
    const fleet = createInitialCruiseDevices(anchor);
    const paths = roadPathsRef.current;
    let nextSelf: DeviceTelemetry = {
      ...fleet.self,
      id: myDeviceId,
      label: deviceLabelRef.current || fleet.self.label,
    };
    let nextPeers = fleet.peers;

    if (paths && polylineLengthM(paths.ew) >= 80 && polylineLengthM(paths.ns) >= 80) {
      const ewLen = polylineLengthM(paths.ew);
      const nsLen = polylineLengthM(paths.ns);
      const ewCross = closestDistanceAlongPolyline(paths.ew, anchor);
      const nsCross = closestDistanceAlongPolyline(paths.ns, anchor);
      const nsRev = reversePolyline(paths.ns);
      const nsRevCross = closestDistanceAlongPolyline(nsRev, anchor);

      roadOffsetsRef.current = {
        self: Math.max(0, Math.min(ewLen, ewCross - 180)),
        'peer-b': Math.max(0, Math.min(nsLen, nsCross - 165)),
        'peer-c': Math.max(0, Math.min(ewLen, ewCross + 160)),
        'peer-d': Math.max(0, Math.min(nsLen, nsRevCross - 210)),
        'peer-e': Math.max(0, Math.min(nsLen, nsRevCross - 300)),
      };

      const sA = samplePolyline(paths.ew, roadOffsetsRef.current.self);
      if (sA) {
        nextSelf = { ...nextSelf, lat: sA.lat, lng: sA.lng, headingDeg: normalizeDeg(sA.headingDeg) };
      }
      nextPeers = fleet.peers.map((p) => {
        const lane = p.id === 'peer-b' ? paths.ns : p.id === 'peer-d' || p.id === 'peer-e' ? nsRev : paths.ew;
        const s = samplePolyline(lane, roadOffsetsRef.current[p.id] ?? 120);
        return s ? { ...p, lat: s.lat, lng: s.lng, headingDeg: normalizeDeg(s.headingDeg) } : p;
      });
    }

    roadSnapEnabledRef.current = true;
    speedRingRef.current = [];
    modeSwitchIgnoreUntilRef.current = Date.now() + 2500;
    setMaxDrop2sKmh(0);
    setFeedMode('simulator');
    setShowSimPeers(true);
    setSimRunning(true);
    setSimTargetSpeed(38);
    setSelfDevice(nextSelf);
    setPeerDevices(nextPeers);
    setOverspeedHoldSec(0);
    setRecenterSignal((n) => n + 1);
    overspeedAccumSecRef.current = 0;
    overspeedBelowSinceRef.current = null;
    overspeedZoneIdRef.current = null;
    overspeedFiredZoneRef.current = null;
    overspeedPeakRef.current = 0;
    lastBlindSpotIdRef.current = null;
    pushToast('info', 'Simulator route reset');
  };

  const handleTriggerSuddenStop = () => {
    alertEngine.unlock();
    const preSpeed = Math.max(selfRef.current.speedKmh, config.crashSpeedThresholdKmh + 15);
    setSimTargetSpeed(0);
    createSuddenStopIncident(preSpeed, 1.4, true);
  };

  const handleHelpNeeded = (incidentId: string) => {
    alertEngine.stopEmergencySiren();
    const inc = incidents.find((i) => i.id === incidentId);
    if (!inc) return;
    setIncidents((prev) =>
      prev.map((i) => (i.id === incidentId ? { ...i, status: 'help_requested' } : i))
    );
    const bc: EmergencyBroadcast = {
      id: `bc-${Date.now()}`,
      incidentId,
      deviceLabel: inc.deviceLabel,
      trigger: 'help_needed',
      level: 3,
      lat: inc.lat,
      lng: inc.lng,
      message: `Driver pressed Help Needed after sudden stop from ${Math.round(
        inc.speedBeforeKmh
      )} km/h. Calling emergency services and family contacts.`,
      recipientServices: emergencyServices.map((s) => ({
        name: s.name,
        type: s.type,
        phone: s.phone,
      })),
      recipientFamily: familyContacts.map((f) => ({
        name: f.name,
        relation: f.relation,
        phone: f.phone,
      })),
      timestampMs: Date.now(),
      isSimulated: inc.isSimulated,
    };
    setBroadcasts((prev) => [bc, ...prev].slice(0, 30));
    pushToast('danger', 'Help Needed — Dispatch Contacts Opened', 'Tap Call buttons to dial services and family.');
    void tryWriteFirestore(async () => {
      await updateDoc(doc(db, 'incidents', incidentId), { status: 'help_requested' });
      await setDoc(doc(db, 'emergencyBroadcasts', bc.id), bc);
    });
  };

  const handleNoProblem = (incidentId: string) => {
    alertEngine.stopEmergencySiren();
    setIncidents((prev) =>
      prev.map((i) =>
        i.id === incidentId ? { ...i, status: 'resolved_ok', resolvedAtMs: Date.now() } : i
      )
    );
    const clearedSelf: DeviceTelemetry = { ...selfRef.current, status: 'nominal' };
    setSelfDevice(clearedSelf);
    void publishOwnDevice(clearedSelf);
    pushToast('success', 'Incident Marked No Problem', 'Emergency alarm stopped and nearby alert cleared.');
    void tryWriteFirestore(() =>
      updateDoc(doc(db, 'incidents', incidentId), {
        status: 'resolved_ok',
        resolvedAtMs: Date.now(),
      })
    );
  };

  const handleSubmitSeverityRating = (incidentId: string, level: 1 | 2 | 3, note: string) => {
    const inc = incidents.find((i) => i.id === incidentId);
    if (!inc) return;
    const responderIdx =
      perspective === 'responder_1' ? 0 : perspective === 'responder_2' ? 1 : perspective === 'responder_3' ? 2 : 0;
    const raterDeviceId = inc.closestDeviceIds[responderIdx] ?? selfDevice.id;
    const raterDevice = allDevices.find((d) => d.id === raterDeviceId);
    const distM = raterDevice ? haversineDistanceM(raterDevice, inc) : 0;

    const rating: SeverityRating = {
      id: `rat-${Date.now()}`,
      incidentId,
      raterDeviceId,
      raterLabel: raterDevice?.label ?? `Responder #${responderIdx + 1}`,
      raterUserId: user?.uid ?? 'guest',
      distanceM: distM,
      level,
      note: note.trim(),
      timestampMs: Date.now(),
    };

    setRatings((prev) => [rating, ...prev].slice(0, 60));

    const nextStatus = level === 3 ? 'level3_dispatched' : 'rated';
    setIncidents((prev) =>
      prev.map((i) =>
        i.id === incidentId
          ? {
              ...i,
              status: i.status === 'level3_dispatched' ? 'level3_dispatched' : nextStatus,
              highestSeverity: Math.max(i.highestSeverity ?? 0, level) as 1 | 2 | 3,
            }
          : i
      )
    );

    if (level === 3) {
      const bc: EmergencyBroadcast = {
        id: `bc-l3-${Date.now()}`,
        incidentId,
        deviceLabel: inc.deviceLabel,
        trigger: 'level_3_severity',
        level: 3,
        lat: inc.lat,
        lng: inc.lng,
        message: `IMMEDIATE MEDICAL DISPATCH: ${rating.raterLabel} (${Math.round(
          distM
        )} m away) rated ${inc.deviceLabel} as Level 3 Severe Accident.${
          note.trim() ? ` Note: ${note.trim()}` : ''
        }`,
        recipientServices: emergencyServices.map((s) => ({
          name: s.name,
          type: s.type,
          phone: s.phone,
        })),
        recipientFamily: inc.familyContactsSnapshot.map((f) => ({
          name: f.name,
          relation: f.relation,
          phone: f.phone,
        })),
        reporterLabel: rating.raterLabel,
        reporterDistanceM: distM,
        timestampMs: Date.now(),
        isSimulated: inc.isSimulated,
      };
      setBroadcasts((prev) => [bc, ...prev].slice(0, 30));
      setLatestLevel3Broadcast(bc);
      alertEngine.speakWarning(
        `l3-${incidentId}`,
        'Level 3 severe accident confirmed. Emergency broadcast sent immediately to all nearby emergency services.',
        { enabled: effectiveVoiceEnabled, cooldownMs: 1000, urgent: true }
      );
      void alertEngine.sendBackgroundNotification(
        `l3-${bc.id}`,
        'LEVEL 3 EMERGENCY BROADCAST',
        bc.message,
        { requireInteraction: true }
      );
      pushToast('danger', 'Level 3 Broadcast Sent Immediately', `Dispatched to ${emergencyServices.length} nearby service(s).`);
      void tryWriteFirestore(() => setDoc(doc(db, 'emergencyBroadcasts', bc.id), bc));
    } else {
      pushToast(
        level === 2 ? 'warning' : 'success',
        `Severity Level ${level} Submitted`,
        level === 2 ? 'Minor damage logged for admin review.' : 'No damage recorded.'
      );
    }

    void tryWriteFirestore(async () => {
      await setDoc(doc(db, 'incidents', incidentId, 'severityRatings', rating.id), rating);
      await updateDoc(doc(db, 'incidents', incidentId), { status: nextStatus, highestSeverity: level });
    });
  };

  const handleToggleBlindSpotAlerts = () => {
    const next = !blindSpotAlertsEnabled;
    setBlindSpotAlertsEnabled(next);
    pushToast('info', `Blind Spot Alerts turned ${next ? 'ON' : 'OFF'}`);
    if (user) {
      void tryWriteFirestore(() =>
        updateDoc(doc(db, 'users', user.uid), { blindSpotAlertsEnabled: next, updatedAt: new Date().toISOString() })
      );
    }
  };

  const handleToggleVoiceAlerts = () => {
    alertEngine.unlock();
    const next = !voiceAlertsEnabled;
    setVoiceAlertsEnabled(next);
    pushToast('info', `Voice Warnings turned ${next ? 'ON' : 'OFF'}`);
    if (user) {
      void tryWriteFirestore(() =>
        updateDoc(doc(db, 'users', user.uid), { voiceAlertsEnabled: next, updatedAt: new Date().toISOString() })
      );
    }
  };

  const handleRequestNotifications = async () => {
    const res = await alertEngine.requestNotificationPermission();
    setNotificationPermission(res);
    pushToast(
      res === 'granted' ? 'success' : 'warning',
      res === 'granted' ? 'Background OS Notifications Enabled' : 'Notification Permission Not Granted'
    );
  };

  const handleToggleWakeLock = async () => {
    const target = !wakeLockEnabled;
    const active = await alertEngine.setWakeLock(target);
    setWakeLockEnabled(active);
    pushToast(
      active ? 'success' : 'info',
      active ? 'Screen Wake Lock Active' : target ? 'Wake Lock unsupported on this device' : 'Screen Wake Lock Released'
    );
  };

  const handleSaveFamilyContacts = (next: FamilyContact[]) => {
    setFamilyContacts(next);
    pushToast('success', 'Family emergency contacts saved');
    if (user) {
      void tryWriteFirestore(() =>
        updateDoc(doc(db, 'users', user.uid), { familyContacts: next, updatedAt: new Date().toISOString() })
      );
    }
  };

  const handleAddBlindSpot = (spot: Omit<BlindSpot, 'id' | 'createdAt'>) => {
    const created: BlindSpot = {
      ...spot,
      id: `blind-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setBlindSpots((prev) => [created, ...prev]);
    pushToast('success', `Blind spot "${created.name}" saved`);
    void tryWriteFirestore(() => setDoc(doc(db, 'blindSpots', created.id), created));
  };

  const handleDeleteBlindSpot = (id: string) => {
    setBlindSpots((prev) => prev.filter((b) => b.id !== id));
    void tryWriteFirestore(() => deleteDoc(doc(db, 'blindSpots', id)));
  };

  const handleVerifyBlindSpot = (id: string, verified: boolean) => {
    setBlindSpots((prev) => prev.map((b) => (b.id === id ? { ...b, verified } : b)));
    void tryWriteFirestore(() => updateDoc(doc(db, 'blindSpots', id), { verified }));
  };

  const handleSaveConfig = (next: SystemConfig) => {
    setConfig(next);
    pushToast('success', 'Safety thresholds updated');
    void tryWriteFirestore(() =>
      setDoc(doc(db, 'systemConfig', 'global'), { ...next, updatedAt: new Date().toISOString() })
    );
  };

  const handleAddSpeedZone = (zone: Omit<SpeedZone, 'id' | 'createdAt'>) => {
    localRebasedRef.current = false;
    const created: SpeedZone = { ...zone, id: `zone-${Date.now()}`, createdAt: new Date().toISOString() };
    setSpeedZones((prev) => [created, ...prev]);
    overspeedFiredZoneRef.current = null;
    overspeedAccumSecRef.current = 0;
    overspeedBelowSinceRef.current = null;
    pushToast('success', `Speed zone "${created.name}" (${created.maxSpeedKmh} km/h · ${created.radiusM}m) created`);
    void tryWriteFirestore(() => setDoc(doc(db, 'speedZones', created.id), created));
  };

  const handleDeleteSpeedZone = (id: string) => {
    localRebasedRef.current = false;
    setSpeedZones((prev) => prev.filter((z) => z.id !== id));
    void tryWriteFirestore(() => deleteDoc(doc(db, 'speedZones', id)));
  };

  const handleAddRoadSegment = (segment: Omit<RoadSpeedSegment, 'id' | 'createdAt'>) => {
    localRebasedRef.current = false;
    const created: RoadSpeedSegment = {
      ...segment,
      id: `road-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setRoadSegments((prev) => [created, ...prev]);
    overspeedFiredZoneRef.current = null;
    overspeedAccumSecRef.current = 0;
    overspeedBelowSinceRef.current = null;
    pushToast(
      'success',
      `Road Limit "${created.name}" Saved`,
      `Max ${created.maxSpeedKmh} km/h over ${created.lengthM >= 1000 ? `${(created.lengthM / 1000).toFixed(2)} km` : `${created.lengthM} m`}.`
    );
    void tryWriteFirestore(() => setDoc(doc(db, 'roadSpeedSegments', created.id), created));
  };

  const handleDeleteRoadSegment = (id: string) => {
    localRebasedRef.current = false;
    setRoadSegments((prev) => prev.filter((s) => s.id !== id));
    void tryWriteFirestore(() => deleteDoc(doc(db, 'roadSpeedSegments', id)));
  };

  const handleAddIntersection = (node: Omit<IntersectionNode, 'id' | 'createdAt'>) => {
    const created: IntersectionNode = { ...node, id: `int-${Date.now()}`, createdAt: new Date().toISOString() };
    setIntersections((prev) => [created, ...prev]);
    pushToast('success', `Geometry node "${created.name}" added`);
    void tryWriteFirestore(() => setDoc(doc(db, 'intersections', created.id), created));
  };

  const handleDeleteIntersection = (id: string) => {
    setIntersections((prev) => prev.filter((n) => n.id !== id));
    void tryWriteFirestore(() => deleteDoc(doc(db, 'intersections', id)));
  };

  const handleAddService = (svc: Omit<EmergencyServiceContact, 'id' | 'createdAt'>) => {
    const created: EmergencyServiceContact = { ...svc, id: `svc-${Date.now()}`, createdAt: new Date().toISOString() };
    setEmergencyServices((prev) => [created, ...prev]);
    pushToast('success', `Emergency service "${created.name}" added`);
    void tryWriteFirestore(() => setDoc(doc(db, 'emergencyServices', created.id), created));
  };

  const handleDeleteService = (id: string) => {
    setEmergencyServices((prev) => prev.filter((s) => s.id !== id));
    void tryWriteFirestore(() => deleteDoc(doc(db, 'emergencyServices', id)));
  };

  const handleAcknowledgeViolation = (id: string) => {
    setSpeedViolations((prev) => prev.map((v) => (v.id === id ? { ...v, acknowledged: true } : v)));
    void tryWriteFirestore(() => updateDoc(doc(db, 'speedViolations', id), { acknowledged: true }));
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 flex flex-col">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className="flex-1">
        {activeTab === 'cockpit' && (
          <CockpitView
            feedMode={feedMode}
            onFeedModeChange={handleFeedModeChange}
            gpsError={gpsError}
            gpsAccuracyM={gpsAccuracyM}
            deviceLabel={deviceLabel}
            onDeviceLabelChange={handleDeviceLabelChange}
            remoteRealDeviceCount={remoteDevices.length}
            isSignedIn={Boolean(user)}
            showSimPeers={showSimPeers}
            onToggleShowSimPeers={() => setShowSimPeers((v) => !v)}
            recenterSignal={recenterSignal}
            routeAnchor={routeAnchor}
            roadPaths={roadPaths}
            onRoadPathsLoaded={handleRoadPathsLoaded}
            onLocateMe={handleLocateMe}
            onRebaseZonesHere={handleRebaseZonesHere}
            selfDevice={selfDevice}
            devices={allDevices}
            activeZone={activeZone}
            activeBlindSpot={activeBlindSpot}
            overspeedHoldSec={overspeedHoldSec}
            maxDrop2sKmh={maxDrop2sKmh}
            config={config}
            samples={samples}
            topSpeedLogs={topSpeedLogs}
            speedZones={speedZones}
            roadSegments={roadSegments}
            blindSpots={blindSpots}
            intersections={intersections}
            collisionEvals={collisionEvals}
            emergencyServices={emergencyServices}
            activeIncident={activeIncident}
            simTargetSpeed={simTargetSpeed}
            simRunning={simRunning}
            onSimSpeedChange={setSimTargetSpeed}
            onSimHeadingChange={(hdg) => {
              roadSnapEnabledRef.current = false;
              setSelfDevice((prev) => ({ ...prev, headingDeg: normalizeDeg(hdg) }));
            }}
            onToggleSimRunning={() => setSimRunning((v) => !v)}
            onTriggerIntersectionScenario={handleTriggerIntersectionScenario}
            onResetCruiseScenario={handleResetCruiseScenario}
            onTriggerSuddenStop={handleTriggerSuddenStop}
            blindSpotAlertsEnabled={blindSpotAlertsEnabled}
            onToggleBlindSpotAlerts={handleToggleBlindSpotAlerts}
            voiceAlertsEnabled={voiceAlertsEnabled}
            onToggleVoiceAlerts={handleToggleVoiceAlerts}
            notificationPermission={notificationPermission}
            onRequestNotificationPermission={handleRequestNotifications}
            wakeLockEnabled={wakeLockEnabled}
            onToggleWakeLock={handleToggleWakeLock}
            perspective={perspective}
            onPerspectiveChange={setPerspective}
            onOpenAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'map' && (
          <MapZonesView
            center={{ lat: selfDevice.lat, lng: selfDevice.lng }}
            speedZones={speedZones}
            roadSegments={roadSegments}
            blindSpots={blindSpots}
            intersections={intersections}
            collisionEvals={collisionEvals}
            devices={allDevices}
            selfDeviceId={selfDevice.id}
            emergencyServices={emergencyServices}
            activeIncident={activeIncident}
            user={user}
            blindSpotAlertsEnabled={blindSpotAlertsEnabled}
            onToggleBlindSpotAlerts={handleToggleBlindSpotAlerts}
            onAddBlindSpot={handleAddBlindSpot}
            onDeleteBlindSpot={handleDeleteBlindSpot}
            onOpenAdmin={() => setActiveTab('admin')}
            onOpenRoadLimits={() => setActiveTab('road_limits')}
          />
        )}

        {activeTab === 'road_limits' && (
          <RoadLimitsView
            center={{ lat: selfDevice.lat, lng: selfDevice.lng }}
            speedZones={speedZones}
            roadSegments={roadSegments}
            blindSpots={blindSpots}
            intersections={intersections}
            collisionEvals={collisionEvals}
            devices={allDevices}
            selfDeviceId={selfDevice.id}
            emergencyServices={emergencyServices}
            activeIncident={activeIncident}
            user={user}
            onAddRoadSegment={handleAddRoadSegment}
            onDeleteRoadSegment={handleDeleteRoadSegment}
            onLocateMe={handleLocateMe}
            recenterSignal={recenterSignal}
          />
        )}

        {activeTab === 'logs' && (
          <SpeedLogsView
            topSpeedLogs={topSpeedLogs}
            speedViolations={speedViolations}
            collisionAlerts={collisionAlerts}
          />
        )}

        {activeTab === 'emergency' && (
          <EmergencyView
            familyContacts={familyContacts}
            emergencyServices={emergencyServices}
            incidents={incidents}
            ratings={ratings}
            broadcasts={broadcasts}
            onSaveFamilyContacts={handleSaveFamilyContacts}
          />
        )}

        {activeTab === 'admin' && (
          <AdminView
            user={user}
            config={config}
            center={{ lat: selfDevice.lat, lng: selfDevice.lng }}
            speedZones={speedZones}
            blindSpots={blindSpots}
            intersections={intersections}
            emergencyServices={emergencyServices}
            speedViolations={speedViolations}
            broadcasts={broadcasts}
            onSaveConfig={handleSaveConfig}
            onAddSpeedZone={handleAddSpeedZone}
            onDeleteSpeedZone={handleDeleteSpeedZone}
            onAddIntersection={handleAddIntersection}
            onDeleteIntersection={handleDeleteIntersection}
            onVerifyBlindSpot={handleVerifyBlindSpot}
            onDeleteBlindSpot={handleDeleteBlindSpot}
            onAddService={handleAddService}
            onDeleteService={handleDeleteService}
            onAcknowledgeViolation={handleAcknowledgeViolation}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      <MobileNavBar activeTab={activeTab} onSelectTab={setActiveTab} />

      <EmergencyOverlays
        activeIncident={activeIncident}
        perspective={perspective}
        selfDeviceId={selfDevice.id}
        closestDistances={closestDistances}
        familyContacts={familyContacts}
        emergencyServices={emergencyServices}
        activeCollision={
          primaryConflict && dismissedCollisionId !== primaryConflict.intersection.id
            ? primaryConflict
            : null
        }
        activeBlindSpot={activeBlindSpot}
        blindSpotAlertsEnabled={blindSpotAlertsEnabled}
        latestLevel3Broadcast={latestLevel3Broadcast}
        sirenMuted={sirenMuted}
        onToggleMuteSiren={() => setSirenMuted((m) => !m)}
        onHelpNeeded={handleHelpNeeded}
        onNoProblem={handleNoProblem}
        onFastForwardTimeout={escalateNoResponse}
        onSubmitSeverityRating={handleSubmitSeverityRating}
        onDismissLevel3={() => setLatestLevel3Broadcast(null)}
        onDismissCollisionBanner={() =>
          setDismissedCollisionId(primaryConflict?.intersection.id ?? null)
        }
      />

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 text-white px-3 py-1.5 text-xs font-medium shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          Offline Mode — Local monitoring & cached assets active
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-16 md:bottom-4 left-4 z-40 flex flex-col gap-2 w-[calc(100%-32px)] max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border px-3.5 py-2.5 shadow-xl flex items-start justify-between gap-2 text-xs ${
              t.tone === 'danger'
                ? 'bg-rose-950/95 border-rose-500 text-rose-100'
                : t.tone === 'warning'
                ? 'bg-amber-950/95 border-amber-500 text-amber-100'
                : t.tone === 'success'
                ? 'bg-emerald-950/95 border-emerald-500 text-emerald-100'
                : 'bg-[#0F1725]/95 border-[#1E293B] text-slate-200'
            }`}
          >
            <div>
              <div className="font-semibold">{t.title}</div>
              {t.detail && <div className="opacity-85 mt-0.5">{t.detail}</div>}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="opacity-70 hover:opacity-100 p-0.5 cursor-pointer"
              aria-label="Close notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
