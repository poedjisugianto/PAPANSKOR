
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  Trophy, Users, Calendar, Settings, 
  Plus, ChevronRight, LogOut, 
  Menu, X, Bell, User as UserIcon, 
  HardHat, ShieldCheck, Globe, 
  Zap, Cloud, CloudOff, RefreshCw, 
  AlertCircle, Download, Smartphone 
} from 'lucide-react';
import { 
  initializeApp, 
  getApps 
} from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc, 
  updateDoc,
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  limit, 
  serverTimestamp, 
  writeBatch,
  increment,
  getDocFromServer
} from 'firebase/firestore';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';

import { 
  AppState, 
  ArcheryEvent, 
  UserRole, 
  TournamentSettings, 
  ParticipantRegistration, 
  RegistrationStatus, 
  User, 
  AppNotification, 
  GlobalSettings,
  ScoreEntry,
  ScoreLog,
  CategoryType,
  Archer,
  ScorerAccess,
  TournamentArcheryType,
  TraditionalTournamentConfig
} from './types';
import { STORAGE_KEY, DEFAULT_GLOBAL_SETTINGS } from './constants';
import { generateModernCategoryConfigs, getDefaultModernTournamentConfig } from './lib/worldArcheryPresets';
import { generateTraditionalCategoryConfigs, getDefaultTraditionalTournamentConfig } from './lib/traditionalRuleEngine';

// Clean imports for components
import LandingPage from './components/LandingPage';
import RegistrationPanel from './components/OnlineRegistration';
import AdminDashboard from './components/AdminDashboard';
import MemberDashboard from './components/MemberDashboard';
import AdminPanel from './components/AdminPanel';
import ScoringPanel from './components/ScoringPanel';
import LiveScoreboard from './components/LiveScoreboard';
import LoginPanel from './components/LoginPanel';
import ProfilePanel from './components/ProfilePanel';
import SuperAdminPanel from './components/SuperAdminPanel';
import TournamentCalendar from './components/TournamentCalendar';
import ArcusLogo from './components/ArcusLogo';
import ShareModal from './components/ShareModal';
import QuickScoringPanel from './components/QuickScoringPanel';
import OperatorCenter from './components/OperatorCenter';
import EliminationPanel from './components/EliminationPanel';
import ActivateTournament from './components/ActivateTournament';
import ResultsPanel from './components/ResultsPanel';
import FinancePanel from './components/FinancePanel';
import ArcherList from './components/ArcherList';
import OfficialList from './components/OfficialList';
import EventInfo from './components/EventInfo';
import ScorerLogin from './components/ScorerLogin';
import EntryList from './components/EntryList';
import IdCardEditor from './components/IdCardEditor';
import SelfServiceIdCardPortal from './components/SelfServiceIdCardPortal';
import MedalStandingsPanel from './components/MedalStandingsPanel';
import OfflineIndicator from './components/OfflineIndicator';

import { auth, db, ensureFirebaseClient } from './firebase';
import { getSupabaseClient, ensureSupabaseClient } from './lib/supabaseClient';
import { sanitizeForFirestore, mergeTournamentSettings, mergeCertificateConfig, findCategoryConfig } from './lib/firestoreUtils';
import { migrateSettingsImagesToStorage, stripOversizedDataUrls } from './lib/photoService';
import {
  saveOfflineSnapshot,
  loadOfflineSnapshot,
  enqueueOfflineMutation,
  listPendingMutations,
  getPendingMutationCount,
  removePendingMutation,
  markPendingMutationRetry
} from './lib/offlineDb';
import {
  syncScoresToSupabase,
  syncScoreLogsToSupabase,
  syncEventSnapshotToSupabase
} from './lib/supabaseSync';
const googleProvider = new GoogleAuthProvider();

const getAccurateParticipantCount = (archers: any[] = [], regs: any[] = [], fallbackCount?: number) => {
  const activeArchers = archers.filter(a => {
    const status = (a.status || 'PENDING').toUpperCase();
    return !['REJECTED', 'CANCELLED'].includes(status) && a.category !== CategoryType.OFFICIAL;
  });
  const activeRegs = regs.filter(r => {
    const status = (r.status || 'PENDING').toUpperCase();
    return !['REJECTED', 'CANCELLED'].includes(status) && r.regType !== 'OFFICIAL' && r.category !== CategoryType.OFFICIAL;
  });
  const uniqueIds = new Set([...activeArchers.map(a => a.id), ...activeRegs.map(r => r.id)]);
  if (uniqueIds.size > 0 || archers.length > 0 || regs.length > 0) {
    return uniqueIds.size;
  }
  return fallbackCount || 0;
};

const pickNonEmptyMedia = (incomingVal: any, existingVal: any) => {
  if (typeof incomingVal === 'string' && incomingVal.trim().length > 0) return incomingVal;
  if (typeof existingVal === 'string' && existingVal.trim().length > 0) return existingVal;
  return incomingVal ?? existingVal;
};

const mergeParticipantPreserveMedia = <T extends Record<string, any>>(existing: T | undefined, incoming: T): T => {
  if (!existing) return incoming;
  return {
    ...existing,
    ...incoming,
    paymentProof: pickNonEmptyMedia(incoming.paymentProof, existing.paymentProof),
    paymentProofUrl: pickNonEmptyMedia(incoming.paymentProofUrl, existing.paymentProofUrl),
    photoUrl: pickNonEmptyMedia(incoming.photoUrl, existing.photoUrl),
    checkedIn: incoming.checkedIn ?? existing.checkedIn,
    checkInTimestamp: incoming.checkInTimestamp ?? existing.checkInTimestamp,
  };
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const logFirestoreError = (error: unknown, operationType: OperationType, path: string | null) => {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo: auth?.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
};

const getApiAuthHeaders = async (): Promise<Record<string, string>> => {
  try {
    if (auth) {
      if (typeof auth.authStateReady === 'function') {
        await Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => setTimeout(resolve, 400))
        ]);
      }
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) return { Authorization: `Bearer ${token}` };
      }
    }
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) {
        return { Authorization: `Bearer ${data.session.access_token}` };
      }
    }
  } catch {
    // Proceed unauthenticated if token retrieval fails
  }
  return {};
};

// Helper to parse route from URL search params & session storage
// Helper to parse route from URL search params & session storage
const ADMIN_PROTECTED_VIEWS = new Set([
  'MEMBER_DASHBOARD',
  'EVENT_ADMIN',
  'ADMIN_DASHBOARD',
  'SUPER_ADMIN',
  'ACTIVATE_TOURNAMENT',
  'ELIMINATION_PANEL',
  'RESULTS_PANEL',
  'FINANCE_PANEL',
  'ID_CARD_EDITOR',
  'OPERATOR_CENTER',
  'QUICK_SCORING_PANEL',
  'PROFILE_PANEL',
  'SELF_SERVICE_ID_CARD'
]);

const isSuperAdminUser = (user: User | null | undefined): boolean => {
  if (!user) return false;
  const email = (user.email || '').toLowerCase().trim();
  return (
    user.role === UserRole.SUPERADMIN ||
    user.role === UserRole.MASTER_ADMIN ||
    ['poedji.sugianto@gmail.com', 'poedjisugianto@gmail.com', 'admin@arcus.id', 'arcus.id@gmail.com'].includes(email)
  );
};

const hasActiveScorerSession = (scorer?: ScorerAccess | null): boolean => {
  if (scorer) return true;
  try {
    const raw = localStorage.getItem('arcus_scorer_session');
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.scorer && parsed?.eventId);
  } catch {
    return false;
  }
};

const canAccessProtectedView = (
  targetView: string,
  user: User | null | undefined,
  scorer: ScorerAccess | null | undefined
): boolean => {
  if (!ADMIN_PROTECTED_VIEWS.has(targetView)) return true;

  // Active PIN scorer sessions are strictly blocked from all admin & master dashboards
  if (hasActiveScorerSession(scorer)) return false;

  // Must be authenticated with a non-scorer user account
  if (!user || user.role === UserRole.SCORER) return false;

  // Master / Super Admin panel strictly requires Super Admin privileges
  if (targetView === 'SUPER_ADMIN') {
    return isSuperAdminUser(user);
  }

  return true;
};

const parseRouteFromUrl = (): { view: string; eventId: string | null; club: string; search: string } => {
  try {
    let searchStr = window.location.search;
    if (!searchStr && window.location.hash && window.location.hash.includes('?')) {
      searchStr = window.location.hash.substring(window.location.hash.indexOf('?'));
    }

    const params = new URLSearchParams(searchStr);
    let viewParam = (params.get('view') || '').trim();
    const eventParam = (params.get('event') || params.get('eventId') || params.get('id') || '').trim();
    const clubParam = (params.get('club') || '').trim();
    const searchParam = (params.get('search') || '').trim();

    // Check for registration intents in various common parameter forms
    const isRegister = 
      params.get('register') === 'true' || 
      params.get('register') === '1' ||
      params.get('daftar') === 'true' || 
      params.get('daftar') === '1' ||
      ['REGISTER', 'REGISTRATION', 'REGISTER_PARTICIPANT', 'ONLINE_REGISTRATION', 'DAFTAR'].includes(viewParam.toUpperCase());

    const isLive = 
      params.get('live') === 'true' || 
      ['LIVE', 'LIVE_SCORE', 'LIVE_SCOREBOARD'].includes(viewParam.toUpperCase());

    const isEntry = 
      params.get('entry') === 'true' || 
      params.get('peserta') === 'true' ||
      ['ENTRY', 'ENTRY_LIST', 'PESERTA', 'PARTICIPANTS'].includes(viewParam.toUpperCase());

    const isAdmin = 
      ['ADMIN', 'EVENT_ADMIN', 'PANEL'].includes(viewParam.toUpperCase());

    const isMedals =
      ['MEDAL_STANDINGS', 'KLASEMEN', 'MEDALS', 'JUARA_UMUM'].includes(viewParam.toUpperCase());

    let normalizedView = 'LANDING';
    if (isRegister) {
      normalizedView = 'REGISTER_PARTICIPANT';
    } else if (isLive) {
      normalizedView = 'LIVE_SCOREBOARD';
    } else if (isEntry) {
      normalizedView = 'ENTRY_LIST';
    } else if (isMedals) {
      normalizedView = 'MEDAL_STANDINGS';
    } else if (isAdmin) {
      normalizedView = 'EVENT_ADMIN';
    } else if (viewParam) {
      normalizedView = viewParam.toUpperCase();
    } else if (eventParam) {
      normalizedView = 'PUBLIC_EVENT_INFO';
    }

    // Check if there is an active scorer session in localStorage (for mobile scorer refresh)
    const savedScorerRaw = localStorage.getItem('arcus_scorer_session');
    const parsedScorerSession = (() => {
      if (!savedScorerRaw) return null;
      try {
        const p = JSON.parse(savedScorerRaw);
        return p?.scorer && p?.eventId ? p : null;
      } catch {
        return null;
      }
    })();

    if (eventParam || viewParam || isRegister || isLive || isEntry) {
      if (parsedScorerSession && ADMIN_PROTECTED_VIEWS.has(normalizedView)) {
        return {
          view: 'SCORER_PANEL',
          eventId: parsedScorerSession.eventId,
          club: clubParam,
          search: searchParam
        };
      }
      return {
        view: normalizedView,
        eventId: eventParam || null,
        club: clubParam,
        search: searchParam
      };
    }

    // Fallback to sessionStorage in case query string was empty on normal reload
    const saved = sessionStorage.getItem('arcus_active_route');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed?.view) {
        if (parsedScorerSession && ADMIN_PROTECTED_VIEWS.has(String(parsed.view).toUpperCase())) {
          return {
            view: 'SCORER_PANEL',
            eventId: parsedScorerSession.eventId,
            club: '',
            search: ''
          };
        }
        return {
          view: parsed.view,
          eventId: parsed.eventId || null,
          club: parsed.club || '',
          search: parsed.search || ''
        };
      }
    }

    if (parsedScorerSession) {
      if (!viewParam || viewParam.toUpperCase() === 'SCORER_PANEL' || viewParam.toUpperCase() === 'SCORER_LOGIN') {
        return {
          view: 'SCORER_PANEL',
          eventId: eventParam || parsedScorerSession.eventId,
          club: clubParam,
          search: searchParam
        };
      }
    }
  } catch (e) {
    console.warn("Could not parse route from URL:", e);
  }
  return { view: 'LANDING', eventId: null, club: '', search: '' };
};

// Helper to construct URL from current route
const buildRouteUrl = (v: string, eventId?: string | null, club?: string, search?: string) => {
  const params = new URLSearchParams();
  if (v === 'LANDING' && !eventId) {
    return window.location.pathname || '/';
  }
  
  if (v === 'PUBLIC_EVENT_INFO' && eventId) {
    params.set('event', eventId);
  } else {
    if (v && v !== 'LANDING') {
      params.set('view', v);
    }
    if (eventId) {
      params.set('event', eventId);
    }
    if (club) {
      params.set('club', club);
    }
    if (search) {
      params.set('search', search);
    }
  }
  const qs = params.toString();
  return qs ? `${window.location.pathname}?${qs}` : (window.location.pathname || '/');
};

const getInitialAppState = (initialEventId: string | null): AppState => {
  let savedScorer: ScorerAccess | null = null;
  let savedScorerEventId: string | null = null;
  try {
    const rawScorer = localStorage.getItem('arcus_scorer_session');
    if (rawScorer) {
      const parsedScorer = JSON.parse(rawScorer);
      if (parsedScorer?.scorer) {
        savedScorer = parsedScorer.scorer;
        savedScorerEventId = parsedScorer.eventId || null;
      }
    }
  } catch (e) {
    console.warn("Could not parse scorer session", e);
  }

  try {
    const localData = localStorage.getItem(STORAGE_KEY);
    if (localData) {
      const parsed = JSON.parse(localData);
      return {
        events: parsed.events || [],
        users: parsed.users || [],
        notifications: parsed.notifications || [],
        globalSettings: parsed.globalSettings || DEFAULT_GLOBAL_SETTINGS,
        currentUser: parsed.currentUser || null,
        activeEventId: initialEventId || savedScorerEventId || parsed.activeEventId || null,
        activeScorer: savedScorer || parsed.activeScorer || null,
        isDataLoaded: true
      };
    }
  } catch (e) {
    console.error("Local storage read error:", e);
  }
  return {
    events: [],
    users: [],
    notifications: [],
    globalSettings: DEFAULT_GLOBAL_SETTINGS,
    currentUser: null,
    activeEventId: initialEventId || savedScorerEventId || null,
    activeScorer: savedScorer,
    isDataLoaded: false
  };
};

export default function App() {
  const initialRoute = useMemo(() => parseRouteFromUrl(), []);
  const [view, setView] = useState<string>(initialRoute.view);
  const [medalStandingsReturnView, setMedalStandingsReturnView] = useState<string>('PUBLIC_EVENT_INFO');
  const openMedalStandings = (fromView: string) => {
    setMedalStandingsReturnView(fromView);
    setView('MEDAL_STANDINGS');
  };
  // @ts-ignore
  const dummy: 'ACTIVATE_TOURNAMENT' | 'MEMBER_DASHBOARD' = 'ACTIVATE_TOURNAMENT';
  const [isSplashVisible, setIsSplashVisible] = useState(true);
  const [selfServiceClub, setSelfServiceClub] = useState<string>(initialRoute.club || '');
  const [selfServiceSearch, setSelfServiceSearch] = useState<string>(initialRoute.search || '');
  const [appState, setAppState] = useState<AppState>(() => getInitialAppState(initialRoute.eventId));

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [activatingEventId, setActivatingEventId] = useState<string | null>(null);
  const [activationCode, setActivationCode] = useState<string | null>(null);
  const [shareData, setShareData] = useState<{
    isOpen: boolean;
    url: string;
    name: string;
    registerUrl?: string;
    pamphletUrl?: string;
    location?: string;
    eventDate?: string;
    description?: string;
    eventId?: string;
  }>({
    isOpen: false,
    url: '',
    name: ''
  });
  
  const [isCheckingLink, setIsCheckingLink] = useState(true);
  const [isLoadingTargetEvent, setIsLoadingTargetEvent] = useState<boolean>(Boolean(initialRoute.eventId));
  const isSyncingFromCloud = useRef(false);
  const isCurrentlySyncing = useRef(false);
  const isFlushingQueueRef = useRef(false);
  const [deletedEventIds, setDeletedEventIds] = useState<Set<string>>(new Set());

  const isPopStateRef = useRef(false);
  const isInitialMountRef = useRef(true);

  const refreshPendingQueueCount = useCallback(async () => {
    const count = await getPendingMutationCount();
    setPendingQueueCount(count);
    setHasPendingChanges(count > 0);
  }, []);

  const enqueueEventChangesToDexie = useCallback(async (
    eventId: string,
    updated: Partial<ArcheryEvent>,
    errorReason: string = 'offline'
  ) => {
    if (Array.isArray(updated.scores) && updated.scores.length > 0) {
      const dedupScores = new Map<string, ScoreEntry>();
      updated.scores.forEach(s => {
        if (s && s.archerId) {
          const sess = (s.sessionId === '1' || s.sessionId === '2' || !s.sessionId) ? 'QUAL' : s.sessionId;
          const endIdx = Number(s.endIndex ?? 0);
          dedupScores.set(`${s.archerId}_${sess}_${endIdx}`, s);
        }
      });
      for (const [scoreKey, score] of dedupScores.entries()) {
        await enqueueOfflineMutation(
          eventId,
          'SCORES',
          [score],
          `score_${eventId}_${scoreKey}`,
          errorReason
        );
      }
    }

    if (Array.isArray(updated.scoreLogs) && updated.scoreLogs.length > 0) {
      for (const log of updated.scoreLogs) {
        if (log && log.archerId) {
          const logId = log.id || `${log.archerId}_${log.timestamp || Date.now()}`;
          await enqueueOfflineMutation(
            eventId,
            'SCORE_LOGS',
            [log],
            `log_${eventId}_${logId}`,
            errorReason
          );
        }
      }
    }

    const hasRootChanges = Object.keys(updated).some(k => k !== 'scores' && k !== 'scoreLogs');
    if (hasRootChanges) {
      const rootPatch: Record<string, any> = { ...updated };
      delete rootPatch.scores;
      delete rootPatch.scoreLogs;
      await enqueueOfflineMutation(
        eventId,
        'EVENT_UPDATE',
        rootPatch,
        `event_${eventId}`,
        errorReason
      );
    }

    await refreshPendingQueueCount();
  }, [refreshPendingQueueCount]);

  const flushOfflineQueue = useCallback(async () => {
    if (isFlushingQueueRef.current || !navigator.onLine) return;
    isFlushingQueueRef.current = true;
    try {
      const pending = await listPendingMutations();
      if (pending.length === 0) {
        setPendingQueueCount(0);
        setHasPendingChanges(false);
        return;
      }

      setIsSyncing(true);
      const authHeaders = await getApiAuthHeaders();
      const scorerObj = appStateRef.current?.activeScorer;
      const scorerInfo = scorerObj
        ? { accessCode: scorerObj.accessCode, name: scorerObj.name }
        : undefined;

      let flushedCount = 0;
      for (const rec of pending) {
        if (!navigator.onLine) break;
        let syncedOk = false;
        let lastErr = '';

        try {
          if (rec.kind === 'SCORES') {
            const scoresPayload = Array.isArray(rec.payload) ? rec.payload : [rec.payload];
            let firestoreOk = false;
            if (db) {
              const batch = writeBatch(db);
              scoresPayload.forEach((score: ScoreEntry) => {
                if (score && score.archerId) {
                  const sess = (score.sessionId === '1' || score.sessionId === '2' || !score.sessionId) ? 'QUAL' : score.sessionId;
                  const endIdx = Number(score.endIndex ?? 0);
                  const scoreId = `${score.archerId}_${sess}_${endIdx}`;
                  batch.set(doc(db, 'events', rec.eventId, 'scores', scoreId), score, { merge: true });
                }
              });
              await batch.commit();
              firestoreOk = true;
            }
            const supaRes = await syncScoresToSupabase(rec.eventId, scoresPayload, authHeaders, scorerInfo);
            syncedOk = firestoreOk || supaRes.synced;
          } else if (rec.kind === 'SCORE_LOGS') {
            const logsPayload = Array.isArray(rec.payload) ? rec.payload : [rec.payload];
            let firestoreOk = false;
            if (db) {
              const batch = writeBatch(db);
              logsPayload.forEach((log: ScoreLog) => {
                if (log && log.archerId) {
                  const logId = log.id || `${log.archerId}_${log.timestamp || Date.now()}`;
                  batch.set(doc(db, 'events', rec.eventId, 'scoreLogs', logId), log, { merge: true });
                }
              });
              await batch.commit();
              firestoreOk = true;
            }
            const supaRes = await syncScoreLogsToSupabase(rec.eventId, logsPayload, authHeaders, scorerInfo);
            syncedOk = firestoreOk || supaRes.synced;
          } else if (rec.kind === 'EVENT_UPDATE') {
            const patch = (rec.payload && typeof rec.payload === 'object' ? rec.payload : {}) as Record<string, any>;
            let firestoreOk = false;
            if (db) {
              const safePatch = sanitizeForFirestore(stripOversizedDataUrls(patch, 30000));
              await setDoc(doc(db, 'events', rec.eventId), safePatch, { merge: true });
              firestoreOk = true;
            }
            const cachedEvent = appStateRef.current?.events?.find(e => e.id === rec.eventId);
            const supaRes = cachedEvent
              ? await syncEventSnapshotToSupabase(cachedEvent, authHeaders)
              : { synced: false };
            syncedOk = firestoreOk || supaRes.synced;
          }
        } catch (err: any) {
          lastErr = err?.message || 'flush_error';
        }

        if (syncedOk && rec.id !== undefined) {
          await removePendingMutation(rec.id);
          flushedCount++;
        } else if (rec.id !== undefined) {
          await markPendingMutationRetry(rec.id, lastErr || 'retry_pending');
        }
      }

      if (flushedCount > 0) {
        setLastSync(new Date());
        fetch('/api/cache/invalidate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        }).catch(() => {});
        pushNotification('Sinkronisasi Offline', `${flushedCount} antrean perubahan berhasil dikirim ke cloud.`, 'SUCCESS');
      }

      await refreshPendingQueueCount();
    } finally {
      setIsSyncing(false);
      isFlushingQueueRef.current = false;
    }
  }, [refreshPendingQueueCount]);

  // Listen to browser online/offline transitions and flush Dexie outbox on reconnect
  useEffect(() => {
    void refreshPendingQueueCount();

    const handleOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (navigator.onLine) {
      void flushOfflineQueue();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue, refreshPendingQueueCount]);

  // Synchronize state with Browser History and URL
  useEffect(() => {
    if (isPopStateRef.current) {
      isPopStateRef.current = false;
      return;
    }

    const newUrl = buildRouteUrl(view, appState.activeEventId, selfServiceClub, selfServiceSearch);
    const currentFullUrl = window.location.pathname + window.location.search;

    const stateObj = {
      view,
      eventId: appState.activeEventId,
      club: selfServiceClub,
      search: selfServiceSearch
    };

    // Save to sessionStorage for refresh persistence
    try {
      sessionStorage.setItem('arcus_active_route', JSON.stringify(stateObj));
    } catch (e) {}

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      window.history.replaceState(stateObj, '', newUrl);
    } else if (newUrl !== currentFullUrl) {
      window.history.pushState(stateObj, '', newUrl);
    }
  }, [view, appState.activeEventId, selfServiceClub, selfServiceSearch]);

  // Synchronize browser Back and Forward navigation buttons (with strict scorer/admin guard)
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      isPopStateRef.current = true;

      let targetView = 'LANDING';
      let targetEventId: string | null = null;
      let targetClub = '';
      let targetSearch = '';

      if (e.state && typeof e.state === 'object' && e.state.view) {
        targetView = e.state.view;
        targetEventId = e.state.eventId || null;
        targetClub = e.state.club || '';
        targetSearch = e.state.search || '';
      } else {
        const parsed = parseRouteFromUrl();
        targetView = parsed.view;
        targetEventId = parsed.eventId;
        targetClub = parsed.club || '';
        targetSearch = parsed.search || '';
      }

      const curUser = appStateRef.current?.currentUser;
      const curScorer = appStateRef.current?.activeScorer;

      // Block scorers and unauthorized users from navigating back into admin/master dashboards
      if (!canAccessProtectedView(targetView, curUser, curScorer)) {
        const isScorer = hasActiveScorerSession(curScorer) || curUser?.role === UserRole.SCORER;
        const safeView = isScorer
          ? (curScorer ? 'SCORER_PANEL' : 'SCORER_LOGIN')
          : (curUser ? 'MEMBER_DASHBOARD' : 'LANDING');
        const safeEventId = isScorer ? (appStateRef.current?.activeEventId || targetEventId) : null;
        const safeState = { view: safeView, eventId: safeEventId, club: '', search: '' };
        const safeUrl = buildRouteUrl(safeView, safeEventId);

        isPopStateRef.current = false;
        window.history.replaceState(safeState, '', safeUrl);
        setView(safeView);
        setAppState(prev => ({ ...prev, activeEventId: safeEventId }));
        setSelfServiceClub('');
        setSelfServiceSearch('');
        try {
          sessionStorage.setItem('arcus_active_route', JSON.stringify(safeState));
        } catch (err) {}
        return;
      }

      setView(targetView);
      setAppState(prev => ({ ...prev, activeEventId: targetEventId }));
      setSelfServiceClub(targetClub);
      setSelfServiceSearch(targetSearch);

      try {
        sessionStorage.setItem('arcus_active_route', JSON.stringify({
          view: targetView,
          eventId: targetEventId,
          club: targetClub,
          search: targetSearch
        }));
      } catch (err) {}
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const appStateRef = useRef(appState);
  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  // Reactive guard: prevent any scorer or unauthorized session from staying on admin/master views
  useEffect(() => {
    if (!canAccessProtectedView(view, appState.currentUser, appState.activeScorer)) {
      const isScorer = hasActiveScorerSession(appState.activeScorer) || appState.currentUser?.role === UserRole.SCORER;
      const safeView = isScorer
        ? (appState.activeScorer ? 'SCORER_PANEL' : 'SCORER_LOGIN')
        : (appState.currentUser ? 'MEMBER_DASHBOARD' : 'LANDING');
      const safeEventId = isScorer ? appState.activeEventId : null;
      const safeState = { view: safeView, eventId: safeEventId, club: '', search: '' };
      try {
        window.history.replaceState(safeState, '', buildRouteUrl(safeView, safeEventId));
        sessionStorage.setItem('arcus_active_route', JSON.stringify(safeState));
      } catch {}
      setView(safeView);
    }
  }, [view, appState.currentUser, appState.activeScorer, appState.activeEventId]);

  // Preserve latest certificateConfig from shard or local save so root doc snapshots never wipe it
  const latestCertConfigRef = useRef<Record<string, any>>({});

  // Keep track of participant IDs we've already seen during the current event session
  const seenRegistrantIdsRef = useRef<Record<string, Set<string>>>({});

  // Audio utility to play a gentle notification sound
  const playBellSound = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      
      // Dual-tone chime: G5 (783.99 Hz) -> C6 (1046.50 Hz)
      const playNote = (freq: number, startTime: number, duration: number) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        
        gain.gain.setValueAtTime(0.15, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start(startTime);
        osc.stop(startTime + duration);
      };
      
      const now = audioCtx.currentTime;
      playNote(783.99, now, 0.15);
      playNote(1046.50, now + 0.1, 0.32);
    } catch (err) {
      console.warn("Could not play notification sound:", err);
    }
  };

  // Catch-all to hide splash screen if loading hangs
  useEffect(() => {
    const timer = setTimeout(() => setIsSplashVisible(false), 5000);
    return () => clearTimeout(timer);
  }, []);

  const pushNotification = (title: string, message: string, type: 'INFO' | 'SUCCESS' | 'WARNING' = 'INFO') => {
    const id = `notif_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const newNotif: AppNotification = { 
      id, 
      title, 
      message, 
      type: type === 'ERROR' as any ? 'WARNING' : type, 
      timestamp: Date.now(),
      read: false
    };
    setNotifications(prev => [newNotif, ...prev].slice(0, 5));
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 5000);
  };

  // 1. Initial Data Load (Local + Cloud)
  useEffect(() => {
    const loadInitialData = async () => {
      const targetUrlEventId = initialRoute.eventId;
      let skipCloudFetch = false;
      let localHasTargetEvent = false;

      // 1. Load Local Storage & Dexie.js IndexedDB fallback snapshot
      const localData = localStorage.getItem(STORAGE_KEY);
      let hydratedFromLocal = false;

      if (localData) {
        try {
          const parsed = JSON.parse(localData);
          localHasTargetEvent = targetUrlEventId 
            ? (parsed.events || []).some((e: any) => e.id === targetUrlEventId)
            : false;

          setAppState(prev => ({ 
            ...prev, 
            ...parsed, 
            // CRITICAL: URL target event ID always takes priority and must NEVER be overwritten by parsed.activeEventId
            activeEventId: targetUrlEventId || prev.activeEventId || parsed.activeEventId || null,
            isDataLoaded: true // Show cached data immediately
          }));
          hydratedFromLocal = true;

          const cacheTimestamp = localStorage.getItem(`${STORAGE_KEY}_timestamp`);
          if (cacheTimestamp) {
            const age = Date.now() - parseInt(cacheTimestamp);
            const CACHE_MAX_AGE = 60 * 1000; // 60 seconds of complete relaxation
            // Only skip cloud fetch if data is fresh AND (no target event was requested OR target event is already in local events)
            if (age < CACHE_MAX_AGE && (!targetUrlEventId || localHasTargetEvent)) {
              skipCloudFetch = true;
              console.log(`[LOCAL-CACHE] Data masih segar (${Math.round(age / 1000)} detik). Menghindari fetch cloud.`);
            }
          }
        } catch (e) {
          console.error("Local storage corrupted", e);
        }
      }

      if (!hydratedFromLocal) {
        const dexieCached = await loadOfflineSnapshot<any>(STORAGE_KEY);
        if (dexieCached && typeof dexieCached === 'object') {
          localHasTargetEvent = targetUrlEventId
            ? (dexieCached.events || []).some((e: any) => e.id === targetUrlEventId)
            : false;

          setAppState(prev => ({
            ...prev,
            ...dexieCached,
            activeEventId: targetUrlEventId || prev.activeEventId || dexieCached.activeEventId || null,
            isDataLoaded: true
          }));
          console.log("[DEXIE-CACHE] Hydrated full app snapshot from IndexedDB.");
        }
      }

      // 2. Direct Target Event Fetch: If a specific event is in the URL, fetch it immediately to ensure it is 100% available
      if (targetUrlEventId) {
        try {
          console.log(`[TARGET-EVENT] Direct loading target event: ${targetUrlEventId}`);
          const authHeaders = await getApiAuthHeaders();
          const res = await fetch(`/api/event-details/${targetUrlEventId}?bypassCache=true`, { headers: authHeaders });
          if (res.ok) {
            const body = await res.json();
            if (body.success && body.data) {
              const evData = body.data;
              const isPartial = Boolean(evData.isPartialFallback);
              const rawSubmissions = (evData.registrations || []).map((s: any) => {
                const base = s.archerData || s.officialData || s.participantData || s.data || s;
                const regType = s.regType || base.regType || (s.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
                return { ...base, ...s, regType };
              });
              const cloudArchers = rawSubmissions.filter((s: any) => s.regType !== 'OFFICIAL');
              const cloudOfficials = rawSubmissions.filter((s: any) => s.regType === 'OFFICIAL');

              setAppState(prev => {
                const exists = prev.events.some(e => e.id === targetUrlEventId);
                let updated: ArcheryEvent[];
                if (exists) {
                  updated = prev.events.map(e => {
                    if (e.id !== targetUrlEventId) return e;
                    const archerMap = new Map((e.archers || []).map(a => [a.id, a]));
                    cloudArchers.forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));
                    (evData.archers || []).forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));

                    const officialMap = new Map((e.officials || []).map(o => [o.id, o]));
                    cloudOfficials.forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));
                    (evData.officials || []).forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));

                    const regMap = new Map((e.registrations || []).map(r => [r.id, r]));
                    rawSubmissions.forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

                    const finalArchers = Array.from(archerMap.values());
                    const finalOfficials = Array.from(officialMap.values());
                    const finalRegs = Array.from(regMap.values());
                    const incomingScores = evData.scores || [];
                    const incomingLogs = evData.scoreLogs || [];

                    return {
                      ...e,
                      ...evData,
                      id: targetUrlEventId,
                      settings: mergeTournamentSettings(e.settings, evData.settings),
                      registrations: finalRegs,
                      archers: finalArchers,
                      officials: finalOfficials,
                      registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, evData.registrationCount || e.registrationCount),
                      scores: incomingScores.length ? incomingScores : (e.scores || []),
                      scoreLogs: incomingLogs.length ? incomingLogs : (e.scoreLogs || []),
                      isDetailedLoaded: !isPartial || e.isDetailedLoaded || finalRegs.length > 0
                    };
                  });
                } else {
                  const finalArchers = cloudArchers.length ? cloudArchers : (evData.archers || []);
                  const finalOfficials = cloudOfficials.length ? cloudOfficials : (evData.officials || []);
                  const fullEvent: ArcheryEvent = {
                    ...evData,
                    id: targetUrlEventId,
                    settings: mergeTournamentSettings({}, evData.settings),
                    registrations: rawSubmissions,
                    archers: finalArchers,
                    officials: finalOfficials,
                    registrationCount: getAccurateParticipantCount(finalArchers, rawSubmissions, evData.registrationCount),
                    scores: evData.scores || [],
                    scoreLogs: evData.scoreLogs || [],
                    isDetailedLoaded: !isPartial || rawSubmissions.length > 0
                  };
                  updated = [fullEvent, ...prev.events];
                }
                return {
                  ...prev,
                  activeEventId: targetUrlEventId,
                  events: updated,
                  isDataLoaded: true
                };
              });
            }
          }
        } catch (targetErr) {
          console.warn("[TARGET-EVENT] Direct fetch of target event note:", targetErr);
        } finally {
          setIsLoadingTargetEvent(false);
        }
      } else {
        setIsLoadingTargetEvent(false);
      }

      // 3. Load Cloud Data (Direct Fetch)
      if (isOnline && db && !skipCloudFetch) {
        try {
          await fetchCloudData();
        } catch (err: any) {
          console.warn("Cloud data fetch failed, continuing with local state", err.message);
          if (err.message?.includes('quota exceeded')) {
            setQuotaExceeded(true);
            pushNotification("Quota Firestore Habis", "Limit harian tercapai. Mode offline aktif.", "WARNING");
          }
        }
      }
      
      setAppState(prev => ({ 
        ...prev, 
        activeEventId: targetUrlEventId || prev.activeEventId,
        isDataLoaded: true 
      }));
      setIsCheckingLink(false);

      // Force hide splash screen after a small delay to allow initial render
      setTimeout(() => {
        setIsSplashVisible(false);
      }, 500);
    };

    loadInitialData();
  }, []);

  // 2. Authentication & Real-time Subscriptions
  useEffect(() => {
    if (!auth || !db) {
      void ensureFirebaseClient();
      let supaUnsub: (() => void) | null = null;
      void ensureSupabaseClient().then((supabase) => {
        if (!supabase) return;
        const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
          const sUser = session?.user;
          if (!sUser) return;
          const cleanEmail = (sUser.email || '').toLowerCase().trim();
          const isSuper = ['poedji.sugianto@gmail.com', 'poedjisugianto@gmail.com', 'admin@arcus.id', 'arcus.id@gmail.com'].includes(cleanEmail);
          const restoredUser: User = {
            id: sUser.id,
            email: sUser.email || '',
            name: sUser.user_metadata?.name || cleanEmail.split('@')[0] || 'User',
            phone: sUser.user_metadata?.phone || '',
            isOrganizer: true,
            isVerified: Boolean(sUser.email_confirmed_at),
            isSuperAdmin: isSuper,
            role: isSuper ? UserRole.SUPERADMIN : UserRole.ORGANIZER
          };
          setAppState(prev => (prev.currentUser?.id === restoredUser.id ? prev : { ...prev, currentUser: restoredUser }));
        });
        supaUnsub = () => sub.subscription.unsubscribe();
      });
      return () => {
        if (supaUnsub) supaUnsub();
      };
    }
    
    let unsubUserEvents: (() => void) | null = null;
    let unsubPublicEvents: (() => void) | null = null;

    // A. Global Public Events Listener (always active)
    const publicQ = query(
      collection(db, 'events'),
      limit(200)
    );
    
    unsubPublicEvents = onSnapshot(publicQ, (snapshot) => {
      const publicEvents = snapshot.docs.map(doc => {
        const d = doc.data();
        const base = d.data || d;
        const settings = mergeTournamentSettings(base.settings || base, d.settings);
        return { 
          ...base, 
          ...d,
          id: doc.id, 
          settings,
          status: (d.status || base.status || 'DRAFT').toString().toUpperCase() 
        } as ArcheryEvent;
      }).filter(e => e.status !== 'DELETED' && (e.settings?.isActivated === true || e.status === 'UPCOMING' || e.status === 'ONGOING'));

      setAppState(prev => {
        const eventMap = new Map(prev.events.map(e => [e.id, e]));
        publicEvents.forEach(pe => {
          const existing = eventMap.get(pe.id);
          if (existing) {
            // Keep all rich participant data from existing state
            const archerMap = new Map((existing.archers || []).map(a => [a.id, a]));
            (pe.archers || []).forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a)));

            const officialMap = new Map((existing.officials || []).map(o => [o.id, o]));
            (pe.officials || []).forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o)));

            const regMap = new Map((existing.registrations || []).map(r => [r.id, r]));
            (pe.registrations || []).forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

            const finalArchers = Array.from(archerMap.values());
            const finalOfficials = Array.from(officialMap.values());
            const finalRegs = Array.from(regMap.values());

            eventMap.set(pe.id, {
              ...existing,
              ...pe,
              settings: mergeTournamentSettings(existing.settings, pe.settings) as any,
              registrations: finalRegs,
              archers: finalArchers,
              officials: finalOfficials,
              registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, pe.registrationCount || existing.registrationCount),
              scores: existing.scores?.length ? existing.scores : (pe.scores || []),
              scoreLogs: existing.scoreLogs?.length ? existing.scoreLogs : (pe.scoreLogs || []),
              isDetailedLoaded: existing.isDetailedLoaded || false
            });
          } else {
            eventMap.set(pe.id, pe);
          }
        });
        
        return { 
          ...prev, 
          events: Array.from(eventMap.values()).filter(e => e.status !== 'DELETED') 
        };
      });
    });

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const docRef = doc(db, 'profiles', firebaseUser.uid);
        const docSnap = await getDoc(docRef);
        let userData: User;

        if (docSnap.exists()) {
          const d = docSnap.data();
          userData = { ...(d.data || d), id: firebaseUser.uid };
        } else {
          const isAdmin = ['poedji.sugianto@gmail.com', 'admin@arcus.id'].includes(firebaseUser.email || '');
          userData = {
            id: firebaseUser.uid,
            email: firebaseUser.email || '',
            name: firebaseUser.displayName || 'User',
            role: isAdmin ? UserRole.SUPERADMIN : UserRole.PARTICIPANT,
            photoURL: firebaseUser.photoURL || undefined
          };
          await setDoc(docRef, userData);
        }

        setAppState(prev => ({ ...prev, currentUser: userData }));
        
        // B. Subscribe to user-owned events
        if (unsubUserEvents) unsubUserEvents();
        const userQ = query(
          collection(db, 'events'),
          where('ownerId', 'in', [userData.id, userData.email].filter(Boolean))
        );
        
        unsubUserEvents = onSnapshot(userQ, (snapshot) => {
          const userEvents = snapshot.docs.map(doc => {
            const d = doc.data();
            const base = d.data || d;
            const settings = mergeTournamentSettings(base.settings || base, d.settings);
            return { 
              ...base, 
              ...d, 
              id: doc.id, 
              settings,
              status: (d.status || base.status || 'DRAFT').toString().toUpperCase() 
            } as ArcheryEvent;
          }).filter(e => e.status !== 'DELETED');
          
          setAppState(prev => {
            const eventMap = new Map(prev.events.map(e => [e.id, e]));
            userEvents.forEach(ue => {
              const existing = eventMap.get(ue.id);
              if (existing) {
                const archerMap = new Map((existing.archers || []).map(a => [a.id, a]));
                (ue.archers || []).forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a)));

                const officialMap = new Map((existing.officials || []).map(o => [o.id, o]));
                (ue.officials || []).forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o)));

                const regMap = new Map((existing.registrations || []).map(r => [r.id, r]));
                (ue.registrations || []).forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

                const finalArchers = Array.from(archerMap.values());
                const finalOfficials = Array.from(officialMap.values());
                const finalRegs = Array.from(regMap.values());

                eventMap.set(ue.id, {
                  ...existing,
                  ...ue,
                  settings: mergeTournamentSettings(existing.settings, ue.settings) as any,
                  registrations: finalRegs,
                  archers: finalArchers,
                  officials: finalOfficials,
                  registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, ue.registrationCount || existing.registrationCount),
                  scores: existing.scores?.length ? existing.scores : (ue.scores || []),
                  scoreLogs: existing.scoreLogs?.length ? existing.scoreLogs : (ue.scoreLogs || []),
                  isDetailedLoaded: existing.isDetailedLoaded || false
                });
              } else {
                eventMap.set(ue.id, ue);
              }
            });
            return { ...prev, events: Array.from(eventMap.values()).filter(e => e.status !== 'DELETED') };
          });
        });

        fetchCloudData(userData);
      } else {
        if (unsubUserEvents) unsubUserEvents();
        setAppState(prev => ({ ...prev, currentUser: null }));
        fetchCloudData();
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubUserEvents) unsubUserEvents();
      if (unsubPublicEvents) unsubPublicEvents();
    };
  }, [db]);

  // 3. Active Event & Data Subscriptions
  useEffect(() => {
    if (!appState.activeEventId) return;

    const eventId = appState.activeEventId;
    let unsubActiveEventDoc = () => {};
    let unsubCertShard = () => {};
    let unsubSubmissions = () => {};
    let unsubScores = () => {};
    let unsubScoreLogs = () => {};

    // 1. ALWAYS warm up / fetch detailed event records from our server-side API first (bypasses Firestore Security Rule & indexing errors)
    const fetchDataViaAPI = async () => {
      try {
        console.log(`[API-LOAD] Fetching event details for event: ${eventId} via server API...`);
        const authHeaders = await getApiAuthHeaders();
        const res = await fetch(`/api/event-details/${eventId}?bypassCache=true`, { headers: authHeaders });
        if (res.ok) {
          const body = await res.json();
          if (body.success && body.data) {
            const evData = body.data;
            const isPartial = Boolean(evData.isPartialFallback);
            
            // Correctly flatten each submission, mapping nested properties to the root level
            const rawSubmissions = (evData.registrations || []).map((s: any) => {
              const base = s.archerData || s.officialData || s.participantData || s.data || s;
              const regType = s.regType || base.regType || (s.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
              return { ...base, ...s, regType };
            });
            
            const cloudArchers = rawSubmissions.filter((s: any) => s.regType !== 'OFFICIAL');
            const cloudOfficials = rawSubmissions.filter((s: any) => s.regType === 'OFFICIAL');
            const cloudScores = evData.scores || [];
            const cloudScoreLogs = evData.scoreLogs || [];

            setAppState(prev => {
              if (prev.activeEventId !== eventId) return prev;
              
              const exists = prev.events.some(e => e.id === eventId);
              let updatedEvents;
              
              if (exists) {
                updatedEvents = prev.events.map(e => {
                  if (e.id === eventId) {
                    const archerMap = new Map((e.archers || []).map(a => [a.id, a]));
                    cloudArchers.forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));
                    (evData.archers || []).forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));

                    const officialMap = new Map((e.officials || []).map(o => [o.id, o]));
                    cloudOfficials.forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));
                    (evData.officials || []).forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));

                    const regMap = new Map((e.registrations || []).map(r => [r.id, r]));
                    rawSubmissions.forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));
                    (evData.registrations || []).forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

                    const finalArchers = Array.from(archerMap.values());
                    const finalOfficials = Array.from(officialMap.values());
                    const finalRegs = Array.from(regMap.values());

                    return {
                      ...e,
                      ...evData,
                      id: eventId,
                      settings: mergeTournamentSettings(e.settings, evData.settings),
                      registrations: finalRegs,
                      archers: finalArchers,
                      officials: finalOfficials,
                      registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, evData.registrationCount || e.registrationCount),
                      scores: cloudScores.length ? cloudScores : (e.scores || []),
                      scoreLogs: cloudScoreLogs.length ? cloudScoreLogs : (e.scoreLogs || []),
                      isDetailedLoaded: !isPartial || e.isDetailedLoaded || finalRegs.length > 0
                    };
                  }
                  return e;
                });
              } else {
                const finalArchers = cloudArchers.length ? cloudArchers : (evData.archers || []);
                const finalOfficials = cloudOfficials.length ? cloudOfficials : (evData.officials || []);
                const newEvent = {
                  ...evData,
                  id: eventId,
                  settings: mergeTournamentSettings({}, evData.settings),
                  registrations: rawSubmissions,
                  archers: finalArchers,
                  officials: finalOfficials,
                  registrationCount: getAccurateParticipantCount(finalArchers, rawSubmissions, evData.registrationCount),
                  scores: cloudScores,
                  scoreLogs: cloudScoreLogs,
                  isDetailedLoaded: !isPartial || rawSubmissions.length > 0
                };
                updatedEvents = [newEvent, ...prev.events];
              }
              
              return { ...prev, events: updatedEvents };
            });
          }
        }
      } catch (err) {
        console.warn(`[API-LOAD] Event details pre-fetch via API bypassed for event ${eventId}, using real-time client state.`);
      }
    };

    fetchDataViaAPI();

    // 2. Bind direct Firestore reads and real-time listeners
    if (db) {
      console.log(`[REALTIME-SYNC] Binding direct Firestore queries and listeners for event: ${eventId}`);
      
      // Direct fast query to get instant full data
      const directFetchFromFirestore = async () => {
        try {
          const [eventDocSnap, certShardSnap, submissionsSnap, scoresSnap, logsSnap] = await Promise.all([
            getDoc(doc(db, 'events', eventId)),
            getDoc(doc(db, 'events', eventId, 'shards', 'certificate')).catch(() => null),
            getDocs(collection(db, 'events', eventId, 'submissions')),
            getDocs(collection(db, 'events', eventId, 'scores')),
            getDocs(collection(db, 'events', eventId, 'scoreLogs'))
          ]);

          const certShardData = certShardSnap?.exists() ? certShardSnap.data() : null;
          const shardCertConfig = certShardData?.certificateConfig || certShardData?.data?.certificateConfig || null;
          if (shardCertConfig) {
            latestCertConfigRef.current[eventId] = mergeCertificateConfig(latestCertConfigRef.current[eventId], shardCertConfig);
          }

          if (eventDocSnap.exists()) {
            const d = eventDocSnap.data();
            const base = d.data || d;
            const rawSettings = mergeTournamentSettings(base.settings || base, d.settings);
            const activeShardCert = shardCertConfig || latestCertConfigRef.current[eventId];
            const settings = activeShardCert
              ? {
                  ...rawSettings,
                  certificateConfig: mergeCertificateConfig(rawSettings.certificateConfig, activeShardCert)
                }
              : rawSettings;
            
            const rawSubmissions = submissionsSnap.docs.map(sd => {
              const sdData = sd.data();
              const sBase = sdData.archerData || sdData.officialData || sdData.participantData || sdData.data || sdData;
              const regType = sdData.regType || sBase.regType || (sdData.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
              return { ...sBase, ...sdData, id: sd.id, regType };
            });

            const cloudArchers = rawSubmissions.filter(s => s.regType !== 'OFFICIAL');
            const cloudOfficials = rawSubmissions.filter(s => s.regType === 'OFFICIAL');
            const rawScores = scoresSnap.docs.map(s => ({ ...s.data(), id: s.id }));
            const rawLogs = logsSnap.docs.map(l => ({ ...l.data(), id: l.id }));

            setAppState(prev => {
              if (prev.activeEventId !== eventId) return prev;
              const exists = prev.events.some(e => e.id === eventId);
              let updatedEvents;
              if (exists) {
                updatedEvents = prev.events.map(e => {
                  if (e.id === eventId) {
                    const archerMap = new Map((e.archers || []).map(a => [a.id, a]));
                    cloudArchers.forEach(a => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));

                    const officialMap = new Map((e.officials || []).map(o => [o.id, o]));
                    cloudOfficials.forEach(o => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));

                    const regMap = new Map((e.registrations || []).map(r => [r.id, r]));
                    rawSubmissions.forEach(r => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

                    const finalArchers = Array.from(archerMap.values());
                    const finalOfficials = Array.from(officialMap.values());
                    const finalRegs = Array.from(regMap.values());

                    const mergedDirectSettings = mergeTournamentSettings(e.settings, settings);

                    return {
                      ...base,
                      ...d,
                      ...e,
                      id: eventId,
                      settings: mergedDirectSettings,
                      registrations: finalRegs,
                      archers: finalArchers,
                      officials: finalOfficials,
                      registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, d.registrationCount || e.registrationCount),
                      scores: rawScores.length ? rawScores : (e.scores || []),
                      scoreLogs: rawLogs.length ? rawLogs : (e.scoreLogs || []),
                      isDetailedLoaded: true
                    };
                  }
                  return e;
                });
              } else {
                const newEv = {
                  ...base,
                  ...d,
                  id: eventId,
                  settings,
                  registrations: rawSubmissions,
                  archers: cloudArchers,
                  officials: cloudOfficials,
                  registrationCount: getAccurateParticipantCount(cloudArchers, rawSubmissions, d.registrationCount),
                  scores: rawScores,
                  scoreLogs: rawLogs,
                  isDetailedLoaded: true
                } as any;
                updatedEvents = [newEv, ...prev.events];
              }
              return { ...prev, events: updatedEvents };
            });
          }
        } catch (dbErr: any) {
          console.warn("[DIRECT-FIRESTORE] Direct fetch warning:", dbErr.message);
        }
      };

      directFetchFromFirestore();

      unsubCertShard = onSnapshot(doc(db, 'events', eventId, 'shards', 'certificate'), (shardSnap) => {
        if (!shardSnap.exists()) return;
        const shardData = shardSnap.data();
        const shardCert = shardData?.certificateConfig || shardData?.data?.certificateConfig;
        if (!shardCert) return;

        latestCertConfigRef.current[eventId] = mergeCertificateConfig(latestCertConfigRef.current[eventId], shardCert);

        setAppState(prev => {
          if (prev.activeEventId !== eventId) return prev;
          const exists = prev.events.some(e => e.id === eventId);
          if (!exists) return prev;
          return {
            ...prev,
            events: prev.events.map(e => {
              if (e.id !== eventId) return e;
              return {
                ...e,
                settings: {
                  ...e.settings,
                  certificateConfig: mergeCertificateConfig(e.settings?.certificateConfig, shardCert)
                }
              };
            })
          };
        });
      }, (err) => {
        console.warn("Certificate shard realtime warning:", err.message);
      });

      unsubActiveEventDoc = onSnapshot(doc(db, 'events', eventId), (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const base = d.data || d;
        const settings = mergeTournamentSettings(base.settings || base, d.settings);
        const parentEvent = {
          ...base,
          ...d,
          id: snap.id,
          settings,
          status: (d.status || base.status || 'DRAFT').toString().toUpperCase()
        };

        setAppState(prev => {
          if (prev.activeEventId !== eventId) return prev;
          const exists = prev.events.some(e => e.id === eventId);
          let updatedEvents;
          if (exists) {
            updatedEvents = prev.events.map(e => {
              if (e.id === eventId) {
                const archerMap = new Map((e.archers || []).map(a => [a.id, a] as [string, Archer]));
                (parentEvent.archers || []).forEach((a: any) => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));
                const mergedArchers = Array.from(archerMap.values());

                const officialMap = new Map((e.officials || []).map(o => [o.id, o] as [string, any]));
                (parentEvent.officials || []).forEach((o: any) => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o)));
                const mergedOfficials = Array.from(officialMap.values());

                const regMap = new Map((e.registrations || []).map(r => [r.id, r] as [string, any]));
                (parentEvent.registrations || []).forEach((r: any) => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));
                const mergedRegistrations = Array.from(regMap.values());

                let nextSettings = mergeTournamentSettings(e.settings, parentEvent.settings);
                const preservedShardCert = latestCertConfigRef.current[eventId];
                if (preservedShardCert) {
                  nextSettings = {
                    ...nextSettings,
                    certificateConfig: mergeCertificateConfig(nextSettings.certificateConfig, preservedShardCert)
                  };
                }

                return {
                  ...parentEvent,
                  ...e,
                  settings: nextSettings,
                  registrations: mergedRegistrations,
                  archers: mergedArchers,
                  officials: mergedOfficials,
                  registrationCount: getAccurateParticipantCount(mergedArchers, mergedRegistrations, parentEvent.registrationCount || e.registrationCount),
                  status: parentEvent.status as any
                };
              }
              return e;
            });
          } else {
            updatedEvents = [
              {
                ...parentEvent,
                registrations: parentEvent.registrations || [],
                archers: parentEvent.archers || [],
                officials: parentEvent.officials || [],
                scores: [],
                scoreLogs: [],
                isDetailedLoaded: false
              } as any,
              ...prev.events
            ];
          }
          return { ...prev, events: updatedEvents };
        });
      }, (err) => {
        console.warn("ActiveEventDoc realtime subscription warning (possible rule restriction on client):", err.message);
      });

      unsubSubmissions = onSnapshot(collection(db, 'events', eventId, 'submissions'), (snapshot) => {
        const rawSubmissions = snapshot.docs.map(sd => {
          const d = sd.data();
          const base = d.archerData || d.officialData || d.participantData || d.data || d;
          const regType = d.regType || base.regType || (d.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
          return { ...base, ...d, id: sd.id, regType };
        });

        // Track and alert when a new registration is submitted reactive to database mutations:
        if (!seenRegistrantIdsRef.current[eventId]) {
          // Initialize list with current database registrations to avoid backfilling notices on startup
          seenRegistrantIdsRef.current[eventId] = new Set(rawSubmissions.map(s => s.id));
        } else {
          const seenSet = seenRegistrantIdsRef.current[eventId];
          const newEntries = rawSubmissions.filter(s => !seenSet.has(s.id));

          if (newEntries.length > 0) {
            // Play notification chime
            playBellSound();

            if (newEntries.length > 3) {
              pushNotification(
                "Pendaftar Baru Masuk",
                `Ada ${newEntries.length} pendaftar baru yang terdaftar ke database!`,
                "SUCCESS"
              );
              newEntries.forEach(s => seenSet.add(s.id));
            } else {
              newEntries.forEach(s => {
                const categoryLabel = s.regType === 'OFFICIAL' 
                  ? 'OFFICIAL' 
                  : (s.category || 'Atlit');
                pushNotification(
                  "Pendaftaran Baru!",
                  `${s.name} terdaftar (${categoryLabel})`,
                  "SUCCESS"
                );
                seenSet.add(s.id);
              });
            }
          }
        }
        
        const cloudArchers = rawSubmissions.filter(s => s.regType !== 'OFFICIAL');
        const cloudOfficials = rawSubmissions.filter(s => s.regType === 'OFFICIAL');

        setAppState(prev => {
          if (prev.activeEventId !== eventId) return prev;
          const exists = prev.events.some(e => e.id === eventId);
          let updatedEvents;

          if (exists) {
            updatedEvents = prev.events.map(e => {
              if (e.id === eventId) {
                // Merge cleanly via Map to never lose items or media URLs
                const archerMap = new Map((e.archers || []).map(a => [a.id, a]));
                cloudArchers.forEach(a => archerMap.set(a.id, mergeParticipantPreserveMedia(archerMap.get(a.id), a as Archer)));

                const officialMap = new Map((e.officials || []).map(o => [o.id, o]));
                cloudOfficials.forEach(o => officialMap.set(o.id, mergeParticipantPreserveMedia(officialMap.get(o.id), o as any)));

                const regMap = new Map((e.registrations || []).map(r => [r.id, r]));
                rawSubmissions.forEach(r => regMap.set(r.id, mergeParticipantPreserveMedia(regMap.get(r.id), r)));

                const finalArchers = Array.from(archerMap.values());
                const finalOfficials = Array.from(officialMap.values());
                const finalRegs = Array.from(regMap.values());

                return {
                  ...e,
                  registrations: finalRegs,
                  archers: finalArchers,
                  officials: finalOfficials,
                  registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, e.registrationCount),
                  isDetailedLoaded: true
                };
              }
              return e;
            });
          } else {
            const newEvent = {
              id: eventId,
              settings: { tournamentName: "Memuat Turnamen..." } as any,
              registrations: rawSubmissions,
              archers: cloudArchers,
              officials: cloudOfficials,
              registrationCount: getAccurateParticipantCount(cloudArchers, rawSubmissions),
              scores: [],
              scoreLogs: [],
              isDetailedLoaded: true
            } as any;
            updatedEvents = [newEvent, ...prev.events];
          }
          return { ...prev, events: updatedEvents };
        });
      }, (err) => {
        console.warn("Submissions realtime subscription warning (possible rule restriction on client):", err.message);
      });

      unsubScores = onSnapshot(collection(db, 'events', eventId, 'scores'), (snapshot) => {
        const rawScores = snapshot.docs.map(sd => {
          const d = sd.data();
          return { ...d, id: sd.id } as any;
        });

        setAppState(prev => {
          if (prev.activeEventId !== eventId) return prev;
          const newEvents = prev.events.map(e => {
            if (e.id === eventId) {
              // Avoid wiping cached/optimistic scores when Firestore local cache emits an empty snapshot first
              if (snapshot.metadata.fromCache && rawScores.length === 0 && (e.scores?.length || 0) > 0) {
                return e;
              }
              return {
                ...e,
                scores: rawScores
              };
            }
            return e;
          });
          return { ...prev, events: newEvents };
        });
      }, (err) => {
        console.warn("Scores realtime subscription warning:", err.message);
      });

      unsubScoreLogs = onSnapshot(collection(db, 'events', eventId, 'scoreLogs'), (snapshot) => {
        const rawLogs = snapshot.docs.map(sd => {
          const d = sd.data();
          return { ...d, id: sd.id } as any;
        });

        setAppState(prev => {
          if (prev.activeEventId !== eventId) return prev;
          const newEvents = prev.events.map(e => {
            if (e.id === eventId) {
              if (snapshot.metadata.fromCache && rawLogs.length === 0 && (e.scoreLogs?.length || 0) > 0) {
                return e;
              }
              return {
                ...e,
                scoreLogs: rawLogs
              };
            }
            return e;
          });
          return { ...prev, events: newEvents };
        });
      }, (err) => {
        console.warn("ScoreLogs realtime subscription warning:", err.message);
      });
    }

    return () => {
      unsubActiveEventDoc();
      unsubCertShard();
      unsubSubmissions();
      unsubScores();
      unsubScoreLogs();
    };
  }, [db, appState.activeEventId, appState.currentUser?.id, appState.activeScorer?.id]);

  // 4. SuperAdmin Subscriptions
  useEffect(() => {
    if (!db || appState.currentUser?.role !== UserRole.SUPERADMIN) return;

    const unsubProfiles = onSnapshot(collection(db, 'profiles'), (snapshot) => {
      const users = snapshot.docs.map(d => {
        const data = d.data();
        return data.data || data;
      });
      setAppState(prev => ({ ...prev, users }));
    });

    return () => unsubProfiles();
  }, [db, appState.currentUser?.role]);

  // 5. Auto-persistence to LocalStorage & Dexie.js IndexedDB
  useEffect(() => {
    if (appState.isDataLoaded && appState.events.length > 0) {
      const stateToSave = {
        globalSettings: appState.globalSettings,
        events: appState.events,
        currentUser: appState.currentUser,
        activeEventId: appState.activeEventId,
        activeScorer: appState.activeScorer
      };
      // Save full unstripped snapshot to IndexedDB via Dexie.js (no 5MB localStorage limit)
      void saveOfflineSnapshot(STORAGE_KEY, stateToSave);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
        localStorage.setItem(`${STORAGE_KEY}_timestamp`, Date.now().toString());
      } catch (err) {
        try {
          // Strip giant inline base64 strings while preserving HTTPS Storage URLs and retry
          const stripGiantData = (val: any): any => {
            if (typeof val === 'string') {
              return val.startsWith('data:') && val.length > 20000 ? '' : val;
            }
            if (Array.isArray(val)) return val.map(stripGiantData);
            if (val && typeof val === 'object') {
              const out: any = {};
              for (const k of Object.keys(val)) {
                out[k] = stripGiantData(val[k]);
              }
              return out;
            }
            return val;
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(stripGiantData(stateToSave)));
          localStorage.setItem(`${STORAGE_KEY}_timestamp`, Date.now().toString());
        } catch (retryErr) {
          console.warn("Could not save state to localStorage", retryErr);
        }
      }
    }
  }, [appState.events, appState.globalSettings, appState.currentUser, appState.activeEventId, appState.activeScorer, appState.isDataLoaded]);

  // Dedicated lightweight auto-persistence for scorer session (guarantees survival across mobile browser refreshes)
  useEffect(() => {
    if (appState.activeScorer && appState.activeEventId) {
      try {
        localStorage.setItem('arcus_scorer_session', JSON.stringify({
          eventId: appState.activeEventId,
          scorer: appState.activeScorer,
          accessCode: appState.activeScorer.accessCode,
          timestamp: Date.now()
        }));
      } catch (err) {
        console.warn("Could not save arcus_scorer_session to localStorage", err);
      }
    }
  }, [appState.activeScorer, appState.activeEventId]);

  // Keep scorer targets and permissions up to date when cloud data synchronizes
  useEffect(() => {
    if (appState.activeEventId && appState.activeScorer && appState.events.length > 0) {
      const currentEv = appState.events.find(e => e.id === appState.activeEventId);
      if (currentEv?.scorerAccess) {
        const fresh = currentEv.scorerAccess.find(
          s => s.id === appState.activeScorer?.id || s.accessCode === appState.activeScorer?.accessCode
        );
        if (fresh && JSON.stringify(fresh) !== JSON.stringify(appState.activeScorer)) {
          setAppState(prev => ({ ...prev, activeScorer: fresh }));
        }
      }
    }
  }, [appState.events, appState.activeEventId, appState.activeScorer]);

  const fetchCloudData = async (userOverride?: User) => {
    if (!db || !isOnline || quotaExceeded) return;
    
    try {
      // 1. Fetch Global Settings
      const settingsSnap = await getDoc(doc(db, 'systemConfigs', 'global'));
      let cloudSettings = DEFAULT_GLOBAL_SETTINGS;
      if (settingsSnap.exists()) {
        const d = settingsSnap.data();
        cloudSettings = d.data || d;
      }

      const currentUser = userOverride || appStateRef.current.currentUser;
      let cloudEvents: ArcheryEvent[] = [];
      
      // Fetch public events primarily via API (faster)
      try {
        const authHeaders = await getApiAuthHeaders();
        const res = await fetch('/api/public-events?bypassCache=true', { headers: authHeaders });
        if (res.ok) {
           const data = await res.json();
           cloudEvents = (data.events || []).map((e: any) => {
             const base = e.data || e;
             const settings = mergeTournamentSettings(base.settings || base, e.settings);
             return { 
               ...base, 
               ...e, 
               settings,
               status: (e.status || base.status || 'DRAFT').toString().toUpperCase() 
             };
           });
        }
      } catch (apiErr) {
        // Fallback to minimal public fetch
        const eventsSnap = await getDocs(query(collection(db, 'events'), limit(30)));
        cloudEvents = eventsSnap.docs.map(doc => {
          const d = doc.data();
          const base = d.data || d;
          const settings = mergeTournamentSettings(base.settings || base, d.settings);
          return { ...base, ...d, id: doc.id, settings, status: (d.status || base.status || 'DRAFT').toString().toUpperCase() } as ArcheryEvent;
        });
      }
      
      setAppState(prev => {
        const eventMap = new Map(prev.events.map(e => [e.id, e]));

        // Upsert cloud events
        cloudEvents.forEach(ce => {
          const existing = eventMap.get(ce.id);
          const keepDetailed = existing?.isDetailedLoaded;
          
          const mergedSettings = mergeTournamentSettings(existing?.settings, ce.settings);

          eventMap.set(ce.id, {
            ...(existing || {}),
            ...ce,
            settings: mergedSettings as any,
            registrations: keepDetailed ? existing.registrations : (ce.registrations?.length ? ce.registrations : (existing?.registrations || [])),
            archers: keepDetailed ? existing.archers : (ce.archers?.length ? ce.archers : (existing?.archers || [])),
            officials: keepDetailed ? existing.officials : (ce.officials?.length ? ce.officials : (existing?.officials || [])),
            scores: existing?.scores?.length ? existing.scores : (ce.scores || []),
            scoreLogs: existing?.scoreLogs?.length ? existing.scoreLogs : (ce.scoreLogs || []),
            registrationCount: getAccurateParticipantCount(
              keepDetailed ? existing.archers : (ce.archers?.length ? ce.archers : (existing?.archers || [])),
              keepDetailed ? existing.registrations : (ce.registrations?.length ? ce.registrations : (existing?.registrations || [])),
              ce.registrationCount ?? existing?.registrationCount
            ),
            isDetailedLoaded: keepDetailed || false,
            status: (ce.status || existing?.status || 'DRAFT').toUpperCase() as ArcheryEvent['status']
          });
        });

        return {
          ...prev,
          globalSettings: {
            ...DEFAULT_GLOBAL_SETTINGS,
            ...cloudSettings,
            paymentGatewayEnabled: cloudSettings.paymentGatewayEnabled !== undefined ? cloudSettings.paymentGatewayEnabled : (cloudSettings.paymentGatewayProvider && cloudSettings.paymentGatewayProvider !== 'NONE'),
            paymentGatewayProvider: (cloudSettings.paymentGatewayProvider as any) || 'NONE'
          } as GlobalSettings,
          events: Array.from(eventMap.values()).filter(e => e.status !== 'DELETED'),
          isDataLoaded: true
        };
      });

    } catch (err: any) {
      console.error("Cloud fetch failed:", err.message);
    }
  };

  const refreshActiveEventDetails = async (bypassCache = false) => {
    if (!appState.activeEventId) return;
    
    const eventId = appState.activeEventId;
    const isGuest = !appState.currentUser && !appState.activeScorer;
    
    console.log(`[REFRESH] Memulai refresh data turnamen (BypassCache: ${bypassCache}, isGuest: ${isGuest})`);
    setIsSyncing(true);
    
    try {
      const authHeaders = await getApiAuthHeaders();
      if (isGuest) {
        const url = `/api/event-details/${eventId}${bypassCache ? '?bypassCache=true' : ''}`;
        const res = await fetch(url, { headers: authHeaders });
        if (res.ok) {
          const body = await res.json();
          if (body.success && body.data) {
            const evData = body.data;
            const isPartial = Boolean(evData.isPartialFallback);
            
            const rawSubmissions = (evData.registrations || []).map((s: any) => {
              const base = s.archerData || s.officialData || s.participantData || s.data || s;
              const regType = s.regType || base.regType || (s.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
              return { ...base, ...s, regType };
            });
            
            const cloudArchers = rawSubmissions.filter((s: any) => s.regType !== 'OFFICIAL');
            const cloudOfficials = rawSubmissions.filter((s: any) => s.regType === 'OFFICIAL');
            const cloudScores = evData.scores || [];
            const cloudScoreLogs = evData.scoreLogs || [];

            setAppState(prev => {
              if (prev.activeEventId !== eventId) return prev;
              
              const exists = prev.events.some(e => e.id === eventId);
              let updatedEvents;
              
              if (exists) {
                updatedEvents = prev.events.map(e => {
                  if (e.id === eventId) {
                    const useIncomingRegs = !isPartial || rawSubmissions.length > 0;
                    const existingRegById = new Map((e.registrations || []).map(r => [r.id, r]));
                    const existingArcherById = new Map((e.archers || []).map(a => [a.id, a]));
                    const existingOfficialById = new Map((e.officials || []).map(o => [o.id, o]));
                    const finalRegs = useIncomingRegs
                      ? rawSubmissions.map((r: any) => mergeParticipantPreserveMedia(existingRegById.get(r.id), r))
                      : (e.registrations || []);
                    const finalArchers = useIncomingRegs
                      ? cloudArchers.map((a: any) => mergeParticipantPreserveMedia(existingArcherById.get(a.id), a as Archer))
                      : (e.archers || []);
                    const finalOfficials = useIncomingRegs
                      ? cloudOfficials.map((o: any) => mergeParticipantPreserveMedia(existingOfficialById.get(o.id), o))
                      : (e.officials || []);
                    return {
                      ...e,
                      ...evData,
                      id: eventId,
                      settings: mergeTournamentSettings(e.settings, evData.settings),
                      registrations: finalRegs,
                      archers: finalArchers,
                      officials: finalOfficials,
                      registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, evData.registrationCount || e.registrationCount),
                      scores: (!isPartial || cloudScores.length > 0) ? cloudScores : (e.scores || []),
                      scoreLogs: (!isPartial || cloudScoreLogs.length > 0) ? cloudScoreLogs : (e.scoreLogs || []),
                      isDetailedLoaded: !isPartial || e.isDetailedLoaded || finalRegs.length > 0
                    };
                  }
                  return e;
                });
              } else {
                const newEvent = {
                  ...evData,
                  id: eventId,
                  settings: mergeTournamentSettings({}, evData.settings),
                  registrations: rawSubmissions,
                  archers: cloudArchers,
                  officials: cloudOfficials,
                  registrationCount: getAccurateParticipantCount(cloudArchers, rawSubmissions, evData.registrationCount),
                  scores: cloudScores,
                  scoreLogs: cloudScoreLogs,
                  isDetailedLoaded: !isPartial || rawSubmissions.length > 0
                };
                updatedEvents = [newEvent, ...prev.events];
              }
              
              return { ...prev, events: updatedEvents };
            });
            if (bypassCache) {
              pushNotification("Data Terbaru", "Daftar peserta telah diperbarui dengan data cloud terbaru.", "SUCCESS");
            }
          }
        } else {
          throw new Error("Gagal mengambil data dari API.");
        }
      } else {
        await syncCloudData(true);
        // Force trigger fetch for admin as well to make sure everything is perfect
        const url = `/api/event-details/${eventId}?bypassCache=true`;
        const res = await fetch(url, { headers: authHeaders });
        if (res.ok) {
          const body = await res.json();
          if (body.success && body.data) {
            const evData = body.data;
            const isPartial = Boolean(evData.isPartialFallback);
            const rawSubmissions = (evData.registrations || []).map((s: any) => {
              const base = s.archerData || s.officialData || s.participantData || s.data || s;
              const regType = s.regType || base.regType || (s.category === 'OFFICIAL' ? 'OFFICIAL' : 'ARCHER');
              return { ...base, ...s, regType };
            });
            const cloudArchers = rawSubmissions.filter((s: any) => s.regType !== 'OFFICIAL');
            const cloudOfficials = rawSubmissions.filter((s: any) => s.regType === 'OFFICIAL');
            const cloudScores = evData.scores || [];
            const cloudScoreLogs = evData.scoreLogs || [];
            
            setAppState(prev => {
              const updatedEvents = prev.events.map(e => {
                if (e.id === eventId) {
                  const useIncomingRegs = !isPartial || rawSubmissions.length > 0;
                  const existingRegById = new Map((e.registrations || []).map(r => [r.id, r]));
                  const existingArcherById = new Map((e.archers || []).map(a => [a.id, a]));
                  const existingOfficialById = new Map((e.officials || []).map(o => [o.id, o]));
                  const finalRegs = useIncomingRegs
                    ? rawSubmissions.map((r: any) => mergeParticipantPreserveMedia(existingRegById.get(r.id), r))
                    : (e.registrations || []);
                  const finalArchers = useIncomingRegs
                    ? cloudArchers.map((a: any) => mergeParticipantPreserveMedia(existingArcherById.get(a.id), a as Archer))
                    : (e.archers || []);
                  const finalOfficials = useIncomingRegs
                    ? cloudOfficials.map((o: any) => mergeParticipantPreserveMedia(existingOfficialById.get(o.id), o))
                    : (e.officials || []);
                  return {
                    ...e,
                    ...evData,
                    id: eventId,
                    settings: mergeTournamentSettings(e.settings, evData.settings),
                    registrations: finalRegs,
                    archers: finalArchers,
                    officials: finalOfficials,
                    registrationCount: getAccurateParticipantCount(finalArchers, finalRegs, evData.registrationCount || e.registrationCount),
                    scores: (!isPartial || cloudScores.length > 0) ? cloudScores : (e.scores || []),
                    scoreLogs: (!isPartial || cloudScoreLogs.length > 0) ? cloudScoreLogs : (e.scoreLogs || []),
                    isDetailedLoaded: !isPartial || e.isDetailedLoaded || finalRegs.length > 0
                  };
                }
                return e;
              });
              return { ...prev, events: updatedEvents };
            });
          }
        }
      }
    } catch (err: any) {
      console.error("Gagal melakukan refresh:", err);
      pushNotification("Gagal Refresh", err.message || "Gagal menghubungi server.", "WARNING");
    } finally {
      setIsSyncing(false);
    }
  };

  const syncCloudData = async (manual = false, overrideState?: AppState) => {
    const state = overrideState || appStateRef.current;
    if (!db || !isOnline || (!state?.currentUser && !state?.activeScorer)) return;
    if (!hasPendingChanges && !manual && !overrideState) return;
    
    if (isCurrentlySyncing.current) return;
    isCurrentlySyncing.current = true;
    setIsSyncing(true);

    try {
      // 1. Sync Global Settings
      if (state.currentUser?.role === UserRole.SUPERADMIN) {
        await setDoc(doc(db, 'systemConfigs', 'global'), { 
          id: 'global', 
          data: state.globalSettings, 
          updatedAt: serverTimestamp() 
        }, { merge: true });
      }

      // 2. Sync User Profile
      if (state.currentUser) {
        await setDoc(doc(db, 'profiles', state.currentUser.id), { 
          id: state.currentUser.id,
          email: state.currentUser.email || '',
          name: state.currentUser.name || '',
          role: state.currentUser.role,
          data: state.currentUser, 
          updatedAt: serverTimestamp() 
        }, { merge: true });
      }

      setHasPendingChanges(false);
      setLastSync(new Date());
      if (manual) pushNotification("Sinkronisasi Selesai", "Data berhasil diperbarui.", "SUCCESS");
    } catch (err: any) {
      console.error("Sync error:", err);
      if (manual) pushNotification("Gagal Sinkron", err.message, "WARNING");
    } finally {
      setIsSyncing(false);
      isCurrentlySyncing.current = false;
    }
  };

  const handleOpenScorer = () => {
    try {
      const raw = localStorage.getItem('arcus_scorer_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.scorer && parsed?.eventId) {
          setAppState(prev => ({
            ...prev,
            activeEventId: parsed.eventId,
            activeScorer: parsed.scorer
          }));
          setView('SCORER_PANEL');
          return;
        }
      }
    } catch (e) {}
    setView('SCORER_LOGIN');
  };

  const onLoginSuccess = (user: User) => {
    setAppState(prev => ({ ...prev, currentUser: user }));
    setView('MEMBER_DASHBOARD');
    pushNotification("Selamat Datang", `Halo, ${user.name}!`, "SUCCESS");
    syncCloudData(true);
  };

  const handleLogout = async () => {
    if (auth) await signOut(auth);
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut().catch(() => {});
    setAppState(prev => ({ ...prev, currentUser: null, activeEventId: null, activeScorer: null }));
    try {
      sessionStorage.removeItem('arcus_active_route');
      localStorage.removeItem('arcus_scorer_session');
    } catch (e) {}
    setView('LANDING');
  };

  const handleActivateEvent = (eventId: string, targetPhone?: string) => {
    const event = appState.events.find(e => e.id === eventId);
    if (!event) return;

    // Generate 4-digit code
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    setActivationCode(code);
    setActivatingEventId(eventId);

    const currentUser = appState.currentUser;
    const phone = targetPhone || currentUser?.phone;

    // Send via email
    fetch('/api/send-email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: currentUser?.email || 'admin@arcus.id',
        subject: `Kode Aktivasi Turnamen: ${event.settings.tournamentName}`,
        message: `Halo ${currentUser?.name || 'User'},\n\nKode aktivasi Anda untuk turnamen "${event.settings.tournamentName}" adalah: ${code}\n\nMasukkan kode ini di aplikasi untuk melakukan aktivasi.`
      })
    })
    .then(async (res) => {
      const isJson = res.headers.get('content-type')?.includes('application/json');
      const data = isJson ? await res.json() : null;
      
      if (!res.ok) {
        throw new Error(data?.message || `Server error (${res.status})`);
      }
      return data;
    })
    .then(data => {
      if (data.isSimulated && data.otp) {
        pushNotification('Mode Simulasi', `SMTP tidak aktif. Kode: ${data.otp}`, 'INFO');
      } else {
        pushNotification('Email Dikirim', 'Cek kotak masuk atau spam.', 'SUCCESS');
      }
    })
    .catch((err) => {
      console.error('OTP Email Error:', err);
    });

    // Send via WhatsApp if phone exists
    if (phone) {
      fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phone,
          message: `*KODE AKTIVASI ARCUS*\n\nHalo ${currentUser?.name || 'User'},\n\nKode aktivasi Anda untuk turnamen *${event.settings.tournamentName}* adalah:\n\n*${code}*\n\nMasukkan kode ini di aplikasi untuk mengaktifkan turnamen.\n\n_Salam Arcus Archery_`
        })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          pushNotification('WhatsApp Dikirim', 'Kode aktivasi telah dikirim ke WA.', 'SUCCESS');
        } else {
          console.error('WA Send Error:', data);
          if (!currentUser?.phone) {
             pushNotification('WA Gagal', 'Nomor telepon tidak valid atau token Fonnte belum diset.', 'WARNING');
          }
        }
      })
      .catch(err => console.error('WA Fetch Error:', err));
    }

    setView('ACTIVATE_TOURNAMENT');
  };

  const handleUpdateEvent = async (id: string, updated: Partial<ArcheryEvent>) => {
    setAppState(prev => {
      const existingEvent = prev.events.find(e => e.id === id);
      if (!existingEvent) return prev;

      // Deep merge for settings to protect categoryConfigs
      const newSettings = updated.settings 
        ? mergeTournamentSettings(existingEvent.settings, updated.settings)
        : existingEvent.settings;

      // De-duplicate scores by archerId + sessionId + endIndex cleanly
      let newScores = existingEvent.scores || [];
      if (updated.scores) {
        const incomingScoresMap = new Map<string, ScoreEntry>();
        updated.scores.forEach(s => {
          if (s && s.archerId) {
            const sess = (s.sessionId === '1' || s.sessionId === '2' || !s.sessionId) ? 'QUAL' : s.sessionId;
            const endIdx = Number(s.endIndex ?? 0);
            incomingScoresMap.set(`${s.archerId}_${sess}_${endIdx}`, s);
          }
        });

        const retained = newScores.filter(s => {
          if (!s || !s.archerId) return false;
          const sess = (s.sessionId === '1' || s.sessionId === '2' || !s.sessionId) ? 'QUAL' : s.sessionId;
          const endIdx = Number(s.endIndex ?? 0);
          return !incomingScoresMap.has(`${s.archerId}_${sess}_${endIdx}`);
        });

        newScores = [...retained, ...Array.from(incomingScoresMap.values())];
      }

      let newScoreLogs = existingEvent.scoreLogs || [];
      if (updated.scoreLogs) {
        const logsMap = new Map(updated.scoreLogs.map(l => [l.id || `${l.archerId}_${l.timestamp}`, l]));
        newScoreLogs = [
          ...newScoreLogs.filter(l => !logsMap.has(l.id || `${l.archerId}_${l.timestamp}`)),
          ...updated.scoreLogs
        ];
      }

      const newEvent = { 
        ...existingEvent, 
        ...updated, 
        settings: newSettings,
        scores: newScores,
        scoreLogs: newScoreLogs,
        updatedAt: new Date().toISOString() 
      };

      return {
        ...prev,
        events: prev.events.map(e => e.id === id ? newEvent : e)
      };
    });
    
    if (isOnline && db) {
      let firestoreUpdate: any = null;
      let mergedSettingsForSave: TournamentSettings | null = null;
      let certShardSaved = false;
      const isOnlySettingsUpdate = Boolean(updated.settings) && Object.keys(updated).every(k => k === 'settings' || k === 'updatedAt');
      const isCertOnlyUpdate = isOnlySettingsUpdate && Boolean(updated.settings?.certificateConfig) && Object.keys(updated.settings || {}).every(k => k === 'certificateConfig');

      try {
        const { deleteField } = await import('firebase/firestore');

        // Create a flattened update object for Firestore to avoid overwriting nested objects
        firestoreUpdate = {
          ...updated,
          updatedAt: serverTimestamp()
        };

        // scores, scoreLogs, registrations are stored in subcollections, NEVER duplicated on root event doc
        delete firestoreUpdate.scores;
        delete firestoreUpdate.scoreLogs;
        delete firestoreUpdate["data.scores"];
        delete firestoreUpdate["data.scoreLogs"];
        delete firestoreUpdate.registrations;
        delete firestoreUpdate["data.registrations"];

        firestoreUpdate.registrations = deleteField();
        firestoreUpdate["data.registrations"] = deleteField();
        firestoreUpdate.scores = deleteField();
        firestoreUpdate.scoreLogs = deleteField();
        firestoreUpdate["data.scores"] = deleteField();
        firestoreUpdate["data.scoreLogs"] = deleteField();
        // Never duplicate settings inside data.settings (halves root doc size immediately!)
        firestoreUpdate["data.settings"] = deleteField();
        firestoreUpdate["data.matches"] = deleteField();

        // Helper to strip massive base64 images from archers/officials before saving to root event document
        const isGiantInlineData = (val: any) => typeof val === 'string' && (val.startsWith('data:') || val.length > 1000);
        const slimParticipantForEventDoc = (item: any) => {
          if (!item || typeof item !== 'object') return item;
          const copy = { ...item };
          if (isGiantInlineData(copy.paymentProof)) delete copy.paymentProof;
          if (isGiantInlineData(copy.paymentProofUrl)) delete copy.paymentProofUrl;
          if (isGiantInlineData(copy.photoUrl)) delete copy.photoUrl;
          return copy;
        };

        if (Array.isArray(firestoreUpdate.archers)) {
          firestoreUpdate.archers = firestoreUpdate.archers.map(slimParticipantForEventDoc);
        }
        if (Array.isArray(firestoreUpdate.officials)) {
          firestoreUpdate.officials = firestoreUpdate.officials.map(slimParticipantForEventDoc);
        }
        if (firestoreUpdate["data.archers"] && Array.isArray(firestoreUpdate["data.archers"])) {
          firestoreUpdate["data.archers"] = firestoreUpdate["data.archers"].map(slimParticipantForEventDoc);
        }
        if (firestoreUpdate["data.officials"] && Array.isArray(firestoreUpdate["data.officials"])) {
          firestoreUpdate["data.officials"] = firestoreUpdate["data.officials"].map(slimParticipantForEventDoc);
        }

        // If settings are provided: write certificateConfig shard IMMEDIATELY, then migrate any legacy Base64 images to Storage
        if (updated.settings) {
          delete firestoreUpdate.settings;
          const currentEv = appStateRef.current.events.find(e => e.id === id) || appState.events.find(e => e.id === id);
          const rawMergedSettings = mergeTournamentSettings(
            currentEv?.settings,
            updated.settings
          );

          if (rawMergedSettings.certificateConfig) {
            latestCertConfigRef.current[id] = rawMergedSettings.certificateConfig;
            try {
              await setDoc(
                doc(db, 'events', id, 'shards', 'certificate'),
                sanitizeForFirestore({
                  certificateConfig: rawMergedSettings.certificateConfig,
                  updatedAt: serverTimestamp()
                }),
                { merge: true }
              );
              certShardSaved = true;
            } catch (shardErr) {
              console.warn('[CERT-SHARD] Failed to write shards/certificate:', shardErr);
            }
          }

          // Automatically convert any pre-existing data:image/... Base64 fields to Storage HTTPS URLs
          const migration = await migrateSettingsImagesToStorage(id, rawMergedSettings);
          const fullMergedSettings = migration.settings;
          mergedSettingsForSave = fullMergedSettings;

          if (fullMergedSettings.certificateConfig) {
            latestCertConfigRef.current[id] = fullMergedSettings.certificateConfig;
          }

          if (migration.migratedCount > 0) {
            setAppState(prev => ({
              ...prev,
              events: prev.events.map(ev => ev.id === id ? { ...ev, settings: fullMergedSettings } : ev)
            }));
            if (fullMergedSettings.certificateConfig) {
              setDoc(
                doc(db, 'events', id, 'shards', 'certificate'),
                sanitizeForFirestore({
                  certificateConfig: fullMergedSettings.certificateConfig,
                  updatedAt: serverTimestamp()
                }),
                { merge: true }
              ).catch(() => {});
            }
          }

          try {
            localStorage.setItem(`admin_saved_settings_${id}`, JSON.stringify(fullMergedSettings));
          } catch {}

          Object.entries(fullMergedSettings).forEach(([key, val]) => {
            firestoreUpdate[`settings.${key}`] = val;
          });
        }

        // Write scores as individual subcollection docs to prevent lag and delay
        const scorerObj = appStateRef.current.activeScorer;
        const scorerMeta = scorerObj ? { accessCode: scorerObj.accessCode, name: scorerObj.name } : undefined;

        if (updated.scores && Array.isArray(updated.scores)) {
          const { writeBatch } = await import('firebase/firestore');
          const batch = writeBatch(db);
          const uniqueIncoming = new Map<string, ScoreEntry>();
          updated.scores.forEach(score => {
            if (score && score.archerId) {
              const sess = (score.sessionId === '1' || score.sessionId === '2' || !score.sessionId) ? 'QUAL' : score.sessionId;
              const endIdx = Number(score.endIndex ?? 0);
              uniqueIncoming.set(`${score.archerId}_${sess}_${endIdx}`, score);
            }
          });

          uniqueIncoming.forEach(score => {
            const sess = (score.sessionId === '1' || score.sessionId === '2' || !score.sessionId) ? 'QUAL' : score.sessionId;
            const endIdx = Number(score.endIndex ?? 0);
            const scoreId = `${score.archerId}_${sess}_${endIdx}`;
            const scoreRef = doc(db, 'events', id, 'scores', scoreId);
            batch.set(scoreRef, score, { merge: true });
          });
          await batch.commit();

          // Non-blocking dual-sync to Supabase when configured
          void getApiAuthHeaders()
            .then(headers => syncScoresToSupabase(id, Array.from(uniqueIncoming.values()), headers, scorerMeta))
            .catch(() => {});
        }

        // Write scoreLogs as individual subcollection docs
        if (updated.scoreLogs && Array.isArray(updated.scoreLogs)) {
          const { writeBatch } = await import('firebase/firestore');
          const batch = writeBatch(db);
          updated.scoreLogs.forEach(log => {
            if (log && log.archerId) {
              const logId = log.id || `${log.archerId}_${log.timestamp || Date.now()}`;
              const logRef = doc(db, 'events', id, 'scoreLogs', logId);
              batch.set(logRef, log, { merge: true });
            }
          });
          await batch.commit();

          void getApiAuthHeaders()
            .then(headers => syncScoreLogsToSupabase(id, updated.scoreLogs!, headers, scorerMeta))
            .catch(() => {});
        }

        const hasRootEventChanges = Object.keys(updated).some(
          k => k !== 'scores' && k !== 'scoreLogs'
        );

        if (!hasRootEventChanges) {
          if (auth?.currentUser) {
            updateDoc(doc(db, 'events', id), { updatedAt: serverTimestamp() }).catch(() => {});
          }
          fetch('/api/cache/invalidate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId: id })
          }).catch(() => {});
          pushNotification("Berhasil", "Perubahan disimpan.", "SUCCESS");
          setHasPendingChanges(false);
          return;
        }

        const cleanFirestoreUpdate = sanitizeForFirestore(firestoreUpdate);
        await updateDoc(doc(db, 'events', id), cleanFirestoreUpdate);
        void getApiAuthHeaders()
          .then(headers => {
            const latestEv = appStateRef.current.events.find(e => e.id === id);
            if (latestEv) return syncEventSnapshotToSupabase(latestEv, headers);
          })
          .catch(() => {});
        fetch('/api/cache/invalidate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: id })
        }).catch(() => {});
        pushNotification("Berhasil", "Perubahan disimpan.", "SUCCESS");
        setHasPendingChanges(false);
      } catch (err: any) {
        console.warn("Update sync failed, checking if document size exceeded limit...", err);

        const isSizeOverflow = (err?.message && (err.message.includes("maximum allowed size") || err.message.includes("1,048,576 bytes") || err.message.includes("exceeds"))) ||
          String(err).includes("exceeds the maximum allowed size");

        if (isSizeOverflow) {
          try {
            console.warn("[RECOVERY] Event doc exceeded 1MB limit. Purging bloated fields (incl. data.settings & data) from root document in Firestore...");
            const { deleteField } = await import('firebase/firestore');
            await updateDoc(doc(db, 'events', id), {
              registrations: deleteField(),
              "data.registrations": deleteField(),
              scores: deleteField(),
              scoreLogs: deleteField(),
              "data.scores": deleteField(),
              "data.scoreLogs": deleteField(),
              archers: deleteField(),
              "data.archers": deleteField(),
              officials: deleteField(),
              "data.officials": deleteField(),
              "data.settings": deleteField(),
              "data.matches": deleteField(),
              data: deleteField(),
              updatedAt: serverTimestamp()
            });
            console.log("[RECOVERY] Purged bloated fields successfully. Retrying settings/event update...");
            if (firestoreUpdate) {
              const slimmedUpdate = stripOversizedDataUrls(firestoreUpdate, 30000);
              delete slimmedUpdate.archers;
              delete slimmedUpdate.officials;
              delete slimmedUpdate.data;
              try {
                await updateDoc(doc(db, 'events', id), sanitizeForFirestore(slimmedUpdate));
              } catch (retryErr: any) {
                // If root doc is still tight, offload certificateConfig exclusively to shards/certificate
                const retryOverflow = String(retryErr?.message || retryErr).includes("exceeds");
                if (retryOverflow && certShardSaved) {
                  delete slimmedUpdate["settings.certificateConfig"];
                  await updateDoc(doc(db, 'events', id), sanitizeForFirestore(slimmedUpdate));
                } else {
                  throw retryErr;
                }
              }
            }
            fetch('/api/cache/invalidate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ eventId: id })
            }).catch(() => {});
            pushNotification("Optimalisasi Dokumen", "Data turnamen berhasil dioptimalkan dan perubahan disimpan.", "SUCCESS");
            setHasPendingChanges(false);
            return;
          } catch (purgeErr) {
            console.error("[RECOVERY] Purge/retry attempt failed:", purgeErr);
          }
        }

        // Fallback without duplicating data.settings and with giant inline data stripped
        const fallbackUpdate: any = { ...updated, updatedAt: serverTimestamp() };
        delete fallbackUpdate.scores;
        delete fallbackUpdate.scoreLogs;
        delete fallbackUpdate.registrations;
        delete fallbackUpdate["data.registrations"];
        delete fallbackUpdate["data.scores"];
        delete fallbackUpdate["data.scoreLogs"];
        delete fallbackUpdate["data.settings"];
        delete fallbackUpdate.data;

        if (updated.settings) {
          delete fallbackUpdate.settings;
          const fullMergedSettings = stripOversizedDataUrls(
            mergedSettingsForSave ||
              mergeTournamentSettings(
                (appStateRef.current.events.find(e => e.id === id) || appState.events.find(e => e.id === id))?.settings,
                updated.settings
              ),
            30000
          );
          Object.entries(fullMergedSettings).forEach(([key, val]) => {
            fallbackUpdate[`settings.${key}`] = val;
          });
        }

        try {
          const cleanFallback = sanitizeForFirestore(stripOversizedDataUrls(fallbackUpdate, 30000));
          await setDoc(doc(db, 'events', id), cleanFallback, { merge: true });
          fetch('/api/cache/invalidate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId: id })
          }).catch(() => {});
          pushNotification("Berhasil (Sync)", "Perubahan disimpan.", "SUCCESS");
          setHasPendingChanges(false);
        } catch (setErr: any) {
          const hasFallbackFields = Boolean(
            mergedSettingsForSave ||
            updated.scorerAccess !== undefined ||
            updated.matches !== undefined
          );
          if (hasFallbackFields) {
            try {
              const authHeaders = await getApiAuthHeaders();
              const safePayloadSettings = mergedSettingsForSave ? stripOversizedDataUrls(mergedSettingsForSave, 30000) : undefined;
              const apiRes = await fetch(`/api/events/${id}/settings`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...authHeaders
                },
                body: JSON.stringify({
                  ...(safePayloadSettings ? { settings: safePayloadSettings } : {}),
                  ...(updated.scorerAccess !== undefined ? { scorerAccess: updated.scorerAccess } : {}),
                  ...(updated.matches !== undefined ? { matches: updated.matches } : {}),
                  authEmail: appStateRef.current.currentUser?.email || auth?.currentUser?.email,
                  authUid: appStateRef.current.currentUser?.id || auth?.currentUser?.uid
                })
              });
              if (apiRes.ok) {
                const body = await apiRes.json();
                if (body?.success) {
                  pushNotification("Berhasil (Cloud API)", "Pengaturan turnamen berhasil disimpan.", "SUCCESS");
                  setHasPendingChanges(false);
                  return;
                }
              }
            } catch (apiErr) {
              console.warn("API settings fallback failed:", apiErr);
            }
          }

          if (isCertOnlyUpdate && certShardSaved) {
            console.warn("Root event doc update skipped, certificate saved in shard:", setErr?.message);
            pushNotification("Tersimpan (E-Sertifikat)", "Pengaturan e-sertifikat berhasil disimpan ke cloud.", "SUCCESS");
            setHasPendingChanges(false);
            return;
          }

          logFirestoreError(setErr, OperationType.UPDATE, `events/${id}`);
          await enqueueEventChangesToDexie(id, updated, setErr?.message || 'sync_error');
          const isPermissionDenied = setErr?.code === 'permission-denied' || String(setErr?.message || '').includes('Missing or insufficient permissions');
          const notifMessage = isPermissionDenied && !auth?.currentUser
            ? "Sesi login Anda tidak aktif. Data disimpan lokal dan silakan login ulang untuk sinkronisasi."
            : (isPermissionDenied ? "Izin akses ditolak cloud. Data tersimpan di antrean lokal (Dexie)." : (setErr.message || "Network error — tersimpan lokal (Dexie)"));
          pushNotification("Tersimpan Lokal", notifMessage, "WARNING");
          setHasPendingChanges(true);
        }
      }
    } else {
      await enqueueEventChangesToDexie(id, updated, 'offline');
      setHasPendingChanges(true);
    }
  };

  const onRemoveParticipant = async (participantId: string) => {
    if (!appState.activeEventId) return;

    try {
      const activeEvent = appState.events.find(e => e.id === appState.activeEventId);
      if (!activeEvent) {
        throw new Error("Turnamen tidak ditemukan.");
      }

      // 1. Direct client-side deletion of submission document (Using user's fully authorized session)
      if (db && isOnline) {
        try {
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'events', appState.activeEventId, 'submissions', participantId));
          console.log(`[CLIENT-DELETE] Participant submission ${participantId} deleted via direct SDK`);
        } catch (delSubErr) {
          console.warn("[CLIENT-DELETE] Could not delete submission doc directly (may not exist):", delSubErr);
        }
      }

      // 2. Direct client-side update of main event arrays & counter
      const currentArchers = activeEvent.archers || [];
      const currentOfficials = activeEvent.officials || [];
      const filteredArchers = currentArchers.filter((a: any) => a.id !== participantId).map(a => sanitizeForFirestore(a));
      const filteredOfficials = currentOfficials.filter((o: any) => o.id !== participantId).map(o => sanitizeForFirestore(o));

      const remainingRegs = (activeEvent.registrations || []).filter((r: any) => r.id !== participantId);
      const accurateCount = getAccurateParticipantCount(filteredArchers, remainingRegs);

      const updatePayload: any = {
        archers: filteredArchers,
        officials: filteredOfficials,
        registrations: remainingRegs,
        registrationCount: accurateCount
      };

      const activeEventAny = activeEvent as any;
      if (activeEventAny.data && typeof activeEventAny.data === 'object') {
        updatePayload["data.registrationCount"] = accurateCount;
        updatePayload["data.archers"] = filteredArchers;
        updatePayload["data.officials"] = filteredOfficials;
        updatePayload["data.registrations"] = remainingRegs;
      }

      await handleUpdateEvent(activeEvent.id, updatePayload);
      pushNotification("Dihapus", "Peserta berhasil dihapus.", "SUCCESS");
    } catch (err: any) {
      console.error("Remove participant via Client SDK failed, trying backend-api fallback...", err);
      // Fallback in case client SDK isn't ready
      try {
        const res = await fetch('/api/delete-participant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: appState.activeEventId,
            participantId,
            authEmail: appState.currentUser?.email,
            authUid: appState.currentUser?.id
          })
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Gagal menghapus peserta.");
        }

        pushNotification("Dihapus", "Peserta berhasil dihapus.", "SUCCESS");
      } catch (fallbackErr: any) {
        console.error("Remove participant complete error:", fallbackErr);
        pushNotification("Gagal", fallbackErr.message || "Gagal menghapus peserta", "WARNING");
      }
    }
  };

  const onAddParticipant = async (participant: ParticipantRegistration) => {
    if (!appState.activeEventId) return;
    const activeEvent = appState.events.find(e => e.id === appState.activeEventId);
    if (!activeEvent) return;

    try {
      const cleanParticipant = sanitizeForFirestore({
        ...participant,
        eventId: (participant as any).eventId || activeEvent.id
      });

      if (db && isOnline) {
        const { doc, setDoc } = await import('firebase/firestore');
        const subRef = doc(db, 'events', activeEvent.id, 'submissions', cleanParticipant.id);
        await setDoc(subRef, {
          ...cleanParticipant,
          serverTimestamp: serverTimestamp(),
          updatedAt: new Date().toISOString()
        }, { merge: true });
        console.log(`[CLIENT-ADD] Participant submission ${cleanParticipant.id} added in Firestore`);
      }

      const isOfficial = cleanParticipant.regType === 'OFFICIAL' || cleanParticipant.category === 'OFFICIAL';
      const currentArchers = activeEvent.archers || [];
      const currentOfficials = activeEvent.officials || [];

      let updatedArchers = [...currentArchers];
      let updatedOfficials = [...currentOfficials];

      if (isOfficial) {
        updatedOfficials.push(cleanParticipant);
      } else {
        updatedArchers.push(cleanParticipant as Archer);
      }

      const accurateCount = getAccurateParticipantCount(updatedArchers, activeEvent.registrations || []);
      const updatePayload: any = {
        archers: updatedArchers,
        officials: updatedOfficials,
        registrationCount: accurateCount
      };

      const activeEventAny = activeEvent as any;
      if (activeEventAny.data && typeof activeEventAny.data === 'object') {
        updatePayload["data.archers"] = updatedArchers;
        updatePayload["data.officials"] = updatedOfficials;
        updatePayload["data.registrationCount"] = accurateCount;
      }

      await handleUpdateEvent(activeEvent.id, updatePayload);
      pushNotification("Berhasil", "Peserta berhasil ditambahkan secara manual.", "SUCCESS");
    } catch (err: any) {
      console.error("Manual add participant failed:", err);
      pushNotification("Gagal", err.message, "WARNING");
    }
  };

  const onBulkAddArchers = async (newArchers: Archer[]) => {
    if (!appState.activeEventId || newArchers.length === 0) return;
    const activeEvent = appState.events.find(e => e.id === appState.activeEventId);
    if (!activeEvent) return;

    try {
      if (db && isOnline) {
        const { writeBatch, doc } = await import('firebase/firestore');
        const chunkSize = 400;
        for (let i = 0; i < newArchers.length; i += chunkSize) {
          const chunk = newArchers.slice(i, i + chunkSize);
          const batch = writeBatch(db);
          chunk.forEach(archer => {
            const subRef = doc(db, 'events', activeEvent.id, 'submissions', archer.id);
            batch.set(subRef, {
              ...archer,
              serverTimestamp: serverTimestamp(),
              updatedAt: new Date().toISOString()
            }, { merge: true });
          });
          await batch.commit();
        }
        console.log(`[CLIENT-BULK-ADD] ${newArchers.length} archers added to Firestore submissions`);
      }

      const currentArchers = activeEvent.archers || [];
      const currentOfficials = activeEvent.officials || [];
      const existingIds = new Set(currentArchers.map(a => a.id));
      const filteredNew = newArchers.filter(a => !existingIds.has(a.id));
      const updatedArchers = [...currentArchers, ...filteredNew];

      const accurateCount = getAccurateParticipantCount(updatedArchers, activeEvent.registrations || []);
      const updatePayload: any = {
        archers: updatedArchers,
        registrationCount: accurateCount,
        lastRegistrationAt: new Date().toISOString()
      };

      const activeEventAny = activeEvent as any;
      if (activeEventAny.data && typeof activeEventAny.data === 'object') {
        updatePayload["data.archers"] = updatedArchers;
        updatePayload["data.registrationCount"] = accurateCount;
      }

      await handleUpdateEvent(activeEvent.id, updatePayload);
      pushNotification("Berhasil", `${filteredNew.length} peserta berhasil diimpor ke dalam turnamen.`, "SUCCESS");
    } catch (err: any) {
      console.error("Bulk add archers failed:", err);
      pushNotification("Gagal Impor", err.message || "Gagal mengimpor data peserta", "WARNING");
      throw err;
    }
  };

  const onUpdateParticipant = async (participantId: string, updates: Partial<ParticipantRegistration>) => {
    if (!appState.activeEventId) return;
    const activeEvent = appState.events.find(e => e.id === appState.activeEventId);
    if (!activeEvent) return;

    try {
      // Determine if it's an archer or official
      const archers = activeEvent.archers || [];
      const officials = activeEvent.officials || [];
      
      const isArcher = archers.some(a => a.id === participantId);
      const isOfficial = officials.some(o => o.id === participantId);
      const isRegistration = (activeEvent.registrations || []).some(r => r.id === participantId);

      if (!isArcher && !isOfficial && !isRegistration) {
        throw new Error("Peserta tidak ditemukan.");
      }

      // Sanitize updates to prevent "Unsupported field value: undefined"
      const cleanUpdates = sanitizeForFirestore({
        ...updates,
        updatedAt: new Date().toISOString()
      });

      // Direct client-side update of subcollection submission document so onSnapshot is kept in sync
      if (db && isOnline) {
        try {
          const { doc, setDoc } = await import('firebase/firestore');
          const subRef = doc(db, 'events', activeEvent.id, 'submissions', participantId);
          await setDoc(subRef, cleanUpdates, { merge: true });
          console.log(`[CLIENT-UPDATE] Participant submission ${participantId} updated in Firestore`);
        } catch (subErr) {
          console.warn("[CLIENT-UPDATE] Error updating submissions subcollection doc (continuing):", subErr);
        }
      }

      const payload: any = {};
      if (isArcher) {
        payload.archers = archers.map(a => a.id === participantId ? sanitizeForFirestore({ ...a, ...cleanUpdates }) : sanitizeForFirestore(a));
      } else if (!isOfficial && isRegistration) {
        const foundReg = (activeEvent.registrations || []).find(r => r.id === participantId);
        const newArcherEntry = { ...foundReg, ...cleanUpdates };
        payload.archers = [...archers, sanitizeForFirestore(newArcherEntry)];
      }
      if (isOfficial) {
        payload.officials = officials.map(o => o.id === participantId ? sanitizeForFirestore({ ...o, ...cleanUpdates }) : sanitizeForFirestore(o));
      }
      if (isRegistration) {
        payload.registrations = (activeEvent.registrations || []).map(r => r.id === participantId ? sanitizeForFirestore({ ...r, ...cleanUpdates }) : sanitizeForFirestore(r));
      }

      await handleUpdateEvent(activeEvent.id, payload);
    } catch (err: any) {
      console.error("Update participant error:", err);
      pushNotification("Gagal", err.message, "WARNING");
    }
  };

  const onBulkUpdateArchers = async (updatedArchers: Archer[]) => {
    if (!appState.activeEventId) return;
    const activeEvent = appState.events.find(e => e.id === appState.activeEventId);
    if (!activeEvent) return;

    try {
      if (db && isOnline) {
        const { writeBatch, doc } = await import('firebase/firestore');
        const batch = writeBatch(db);
        
        updatedArchers.forEach((archer) => {
          const subRef = doc(db, 'events', activeEvent.id, 'submissions', archer.id);
          batch.set(subRef, {
            targetNo: archer.targetNo,
            position: archer.position,
            wave: archer.wave,
            sessionName: archer.sessionName || `Sesi ${archer.wave || 1}`,
            updatedAt: new Date().toISOString()
          }, { merge: true });
        });
        
        await batch.commit();
        console.log(`[CLIENT-BULK-UPDATE] Shuffled positions written in batch for ${updatedArchers.length} archers`);
      }

      const updatedById = new Map(updatedArchers.map(a => [a.id, a]));
      const syncedRegs = (activeEvent.registrations || []).map(r => {
        const match = updatedById.get(r.id);
        return match
          ? {
              ...r,
              targetNo: match.targetNo,
              position: match.position,
              wave: match.wave,
              sessionName: match.sessionName || `Sesi ${match.wave || 1}`
            }
          : r;
      });

      const payload = {
        archers: updatedArchers.map(a => sanitizeForFirestore(a)),
        registrations: syncedRegs.map(r => sanitizeForFirestore(r))
      };
      
      await handleUpdateEvent(activeEvent.id, payload);
      pushNotification("Sukses", "Bantalan berhasil diperbarui.", "SUCCESS");
    } catch (err: any) {
      console.error("Bulk update archers error:", err);
      pushNotification("Gagal", err.message, "WARNING");
    }
  };

  const onDeleteEvent = async (id: string) => {
    // Note: Confirmation is already handled by MemberDashboard or AdminPanel modals
    try {
      // 1. Update local state immediately to provide feedback
      setAppState(prev => ({
        ...prev,
        events: prev.events.filter(e => e.id !== id)
      }));

      // 2. Perform robust Direct Client-Side Deletion (Uses user's fully authorized session)
      if (db) {
        const { doc, deleteDoc, collection, getDocs } = await import('firebase/firestore');
        const eventRef = doc(db, 'events', id);

        // a. Delete submissions subcollection
        console.log(`[CLIENT-DELETE] Fetching submissions for ${id}...`);
        const submissionsSnap = await getDocs(collection(db, 'events', id, 'submissions'));
        for (const sDoc of submissionsSnap.docs) {
          await deleteDoc(sDoc.ref);
        }
        console.log(`[CLIENT-DELETE] Deleted ${submissionsSnap.size} submissions`);

        // b. Delete shards subcollection
        const shardsSnap = await getDocs(collection(db, 'events', id, 'shards'));
        for (const sDoc of shardsSnap.docs) {
          await deleteDoc(sDoc.ref);
        }

        // c. Delete the main event doc
        await deleteDoc(eventRef);
        console.log(`[CLIENT-DELETE] Completed direct deletion of event: ${id}`);
        pushNotification("Dihapus", "Turnamen berhasil dihapus total.", "SUCCESS");
      } else {
        throw new Error("Koneksi database klien tidak aktif.");
      }
    } catch (err: any) {
      console.error("Direct SDK deletion failed, falling back to server API...", err);
      // Fallback in case client SDK fails
      try {
        const res = await fetch(`/api/delete-event/${id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            authEmail: appState.currentUser?.email,
            authUid: appState.currentUser?.id 
          })
        });
        
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Gagal menghapus dari server.");
        }

        pushNotification("Dihapus", "Turnamen berhasil dihapus total.", "SUCCESS");
      } catch (fallbackErr: any) {
        console.error("Delete event fallback failed:", fallbackErr);
        fetchCloudData();
        pushNotification("Gagal Menghapus", fallbackErr.message, "WARNING");
      }
    }
  };

  const onResetSystemData = async () => {
    const isAdmin = appState.currentUser?.role === UserRole.SUPERADMIN || 
      ['poedji.sugianto@gmail.com', 'admin@arcus.id'].includes(appState.currentUser?.email || '');
    if (!isAdmin) return;
    if (!confirm("Hapus seluruh data sistem?")) return;

    setIsSyncing(true);
    try {
      const res = await fetch("/api/admin/nuke-database", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authEmail: appState.currentUser.email })
      });
      if (res.ok) {
        pushNotification("Reset Berhasil", "Database dibersihkan.", "SUCCESS");
        window.location.reload();
      } else {
        throw new Error("Gagal nuke database");
      }
    } catch (err: any) {
      pushNotification("Gagal", err.message, "WARNING");
    } finally {
      setIsSyncing(false);
    }
  };

  const activeEvent = useMemo(() => 
    appState.events.find(e => e.id === appState.activeEventId) || null
  , [appState.events, appState.activeEventId]);

  const activeEventArchers = useMemo(() => {
    if (!activeEvent) return [];
    const fromArchers = (activeEvent.archers || []).filter(a => a.category !== CategoryType.OFFICIAL);
    const fromRegs = (activeEvent.registrations || [])
      .filter((r: any) => r.regType !== 'OFFICIAL' && r.category !== CategoryType.OFFICIAL)
      .map((r: any) => ({
        ...r,
        category: r.category as CategoryType,
        targetNo: r.targetNo || 0,
        wave: r.wave || 1
      } as Archer));
    const combined = [...fromRegs, ...fromArchers];
    return Array.from(new Map(combined.map(item => [item.id, item])).values());
  }, [activeEvent]);

  const activeEventOfficials = useMemo(() => {
    if (!activeEvent) return [];
    const isOfficialCat = (cat: any) => {
      if (!cat) return false;
      const s = String(cat).toUpperCase().trim();
      return s === 'OFFICIAL' || s === CategoryType.OFFICIAL || s.includes('OFISIAL') || s.includes('OFFICIAL');
    };
    const fromArchers = (activeEvent.archers || []).filter(a => isOfficialCat(a.category));
    const fromOfficials = activeEvent.officials || [];
    const fromRegs = (activeEvent.registrations || [])
      .filter((r: any) => r.regType === 'OFFICIAL' || isOfficialCat(r.category));
    const combined = [...fromArchers, ...fromOfficials, ...fromRegs];
    return Array.from(new Map(combined.map(item => [item.id || item.name, item])).values()).map(o => ({
      ...o,
      category: CategoryType.OFFICIAL
    }));
  }, [activeEvent]);

  // Main UI Router
  const renderView = () => {
    if (quotaExceeded && !isOnline) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mb-6" />
          <h1 className="text-2xl font-black mb-4">MODE OFFLINE DARURAT</h1>
          <p className="text-slate-600 mb-8 max-w-md">Limit Firestore Arcus telah habis hari ini. Sistem beralih ke mode offline sepenuhnya. Data hanya disimpan di perangkat ini.</p>
          <button onClick={() => setQuotaExceeded(false)} className="px-8 py-3 bg-arcus-red text-white rounded-2xl font-bold uppercase tracking-widest">Lanjutkan Offline</button>
        </div>
      );
    }

    const renderEventNotFoundOrLoading = () => {
      if (!appState.isDataLoaded || isCheckingLink || isLoadingTargetEvent) {
        return (
          <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-10 h-10 border-4 border-arcus-red border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-slate-600 font-bold uppercase tracking-wider text-xs">Memuat Data Turnamen...</p>
          </div>
        );
      }
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
          <AlertCircle className="w-12 h-12 text-slate-400 mb-3" />
          <h2 className="text-lg font-bold text-slate-800 mb-1">Turnamen Tidak Ditemukan</h2>
          <p className="text-slate-500 mb-5 text-xs max-w-sm">Turnamen yang Anda tuju belum tersedia atau tautan salah.</p>
          <button 
            onClick={() => {
              setView('LANDING');
              setAppState(prev => ({ ...prev, activeEventId: null }));
            }} 
            className="px-5 py-2 bg-arcus-red text-white rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-red-700 transition-all shadow-md"
          >
            Kembali ke Beranda
          </button>
        </div>
      );
    };

    const getBaseShareUrl = () => {
      // Prioritize current browser origin when running on production or vercel
      if (typeof window !== 'undefined' && window.location.origin) {
        const origin = window.location.origin;
        if (!origin.includes('localhost') && !origin.includes('127.0.0.1')) {
          return origin.replace(/\/+$/, '');
        }
      }
      const custom = appState.globalSettings?.productionUrl?.trim();
      if (custom) {
        return (custom.startsWith('http') ? custom : `https://${custom}`).replace(/\/+$/, '');
      }
      return (typeof window !== 'undefined' ? window.location.origin : '').replace(/\/+$/, '');
    };

    if (!canAccessProtectedView(view, appState.currentUser, appState.activeScorer)) {
      return null;
    }

    switch(view) {
      case 'LANDING':
        return <LandingPage 
          events={appState.events} 
          currentUser={appState.currentUser}
          onViewLive={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('LIVE_SCOREBOARD');
          }}
          onViewParticipants={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('PUBLIC_EVENT_INFO');
          }}
          onViewInfo={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('PUBLIC_EVENT_INFO');
          }}
          onRegister={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('REGISTER_PARTICIPANT');
          }}
          onLogin={() => setView('LOGIN_PANEL')}
          onScorerLogin={handleOpenScorer}
          onCreateEvent={() => {
            if (!appState.currentUser) {
              setView('LOGIN_PANEL');
            } else {
              setView('MEMBER_DASHBOARD');
            }
          }}
          onShare={(id) => {
            const ev = appState.events.find(e => e.id === id);
            const base = getBaseShareUrl();
            setShareData({
              isOpen: true,
              url: `${base}/?event=${id}`,
              name: ev?.settings.tournamentName || 'Turnamen Panahan',
              registerUrl: `${base}/?event=${id}&view=REGISTER_PARTICIPANT`,
              pamphletUrl: ev?.settings.pamphletUrl || ev?.settings.logoUrl,
              location: ev?.settings.location,
              eventDate: ev?.settings.eventDate,
              description: ev?.settings.description,
              eventId: id
            });
          }}
          onLogout={handleLogout}
          onRefresh={() => syncCloudData(true)}
          isSyncing={isSyncing}
          quotaExceeded={quotaExceeded}
        />;
      
      case 'REGISTER_PARTICIPANT':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <RegistrationPanel 
          event={activeEvent}
          globalSettings={appState.globalSettings}
          onRegister={async (regs) => {
            console.log("App: onRegister called with", regs.length, "registrations");
            
            const newArchers = regs.filter(r => r.regType !== 'OFFICIAL');
            const newOfficials = regs.filter(r => r.regType === 'OFFICIAL');

            // 1. Instantly update React local state so UI updates without lag
            setAppState(prev => {
              const updatedEvents = prev.events.map(e => {
                if (e.id === activeEvent.id) {
                  const existingArchers = e.archers || [];
                  const existingOfficials = e.officials || [];
                  const existingRegs = e.registrations || [];

                  const archerMap = new Map(existingArchers.map(a => [a.id, a]));
                  newArchers.forEach(a => archerMap.set(a.id, a as Archer));

                  const officialMap = new Map(existingOfficials.map(o => [o.id, o]));
                  newOfficials.forEach(o => officialMap.set(o.id, o as any));

                  const regMap = new Map(existingRegs.map(r => [r.id, r]));
                  regs.forEach(r => regMap.set(r.id, r));

                  return {
                    ...e,
                    archers: Array.from(archerMap.values()),
                    officials: Array.from(officialMap.values()),
                    registrations: Array.from(regMap.values()),
                    registrationCount: getAccurateParticipantCount(Array.from(archerMap.values()), Array.from(regMap.values()))
                  };
                }
                return e;
              });
              return { ...prev, events: updatedEvents };
            });

            // 2. Persist to server API
            try {
              const res = await fetch("/api/register-participant", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  eventId: activeEvent.id,
                  registrations: regs,
                  archers: newArchers,
                  officials: newOfficials
                })
              });
              
              if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.message || "Gagal registrasi ke server.");
              }
              
              pushNotification("Berhasil", "Pendaftaran terkirim.", "SUCCESS");
              // We do NOT call setView('LANDING') here to allow OnlineRegistration to show its success screen (Step 3)
            } catch (err: any) {
              console.warn("App: service API registration failed, attempting client-side Direct SDK write fallback...", err);
              if (db) {
                try {
                  const batch = writeBatch(db);
                  regs.forEach((reg: any) => {
                    const subRef = doc(db, 'events', activeEvent.id, 'submissions', reg.id);
                    batch.set(subRef, {
                      ...reg,
                      serverTimestamp: serverTimestamp(),
                      updatedAt: new Date().toISOString()
                    }, { merge: true });
                  });
                  await batch.commit();
                  console.log("App: Client-side Direct SDK write success fallback");
                  pushNotification("Berhasil (Direct Sync)", "Pendaftaran disimpan langsung ke database.", "SUCCESS");
                } catch (fallbackErr: any) {
                  console.error("App: Client-side Direct SDK fallback failed too", fallbackErr);
                  pushNotification("Gagal", `Pendaftaran Gagal: ${err.message}. Error database: ${fallbackErr.message}`, "WARNING");
                  throw fallbackErr;
                }
              } else {
                pushNotification("Gagal", err.message, "WARNING");
                throw err;
              }
            }
          }}
          onBack={() => setView('LANDING')}
          onViewParticipants={() => setView('ENTRY_LIST')}
        />;

      case 'SCORER_LOGIN':
        return <ScorerLogin 
          events={appState.events}
          onLogin={(event, scorer) => {
            try {
              localStorage.setItem('arcus_scorer_session', JSON.stringify({
                eventId: event.id,
                scorer,
                accessCode: scorer.accessCode,
                timestamp: Date.now()
              }));
              // Replace current history entry so pressing Browser Back cannot step back into prior admin pages
              const scorerRoute = { view: 'SCORER_PANEL', eventId: event.id, club: '', search: '' };
              window.history.replaceState(scorerRoute, '', buildRouteUrl('SCORER_PANEL', event.id));
              sessionStorage.setItem('arcus_active_route', JSON.stringify(scorerRoute));
            } catch (storageErr) {
              console.warn("Failed to save arcus_scorer_session", storageErr);
            }
            setAppState(prev => ({ ...prev, activeEventId: event.id, activeScorer: scorer }));
            setView('SCORER_PANEL');
            pushNotification("Akses Diterima", `Pencatat Skor: ${scorer.name}`, "SUCCESS");
          }}
          onBack={() => setView('LANDING')}
        />;

      case 'SCORER_PANEL':
        if (!activeEvent) {
          return (
            <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white text-center select-none font-sans">
              <div className="w-14 h-14 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mb-6"></div>
              <h2 className="text-2xl font-black font-oswald uppercase italic tracking-wide text-white">
                Menghubungkan ke Lapangan...
              </h2>
              <p className="text-purple-300 text-xs mt-2 font-bold uppercase tracking-widest">
                {appState.activeScorer ? `Petugas: ${appState.activeScorer.name}` : 'Sinkronisasi data turnamen...'}
              </p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => setView('LANDING')}
                  className="px-5 py-2.5 bg-slate-800 text-slate-300 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-700 active:scale-95 transition-all"
                >
                  Kembali ke Beranda
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('arcus_scorer_session');
                    } catch (e) {}
                    setAppState(prev => ({ ...prev, activeScorer: null }));
                    setView('SCORER_LOGIN');
                  }}
                  className="px-5 py-2.5 bg-red-950/80 text-red-300 border border-red-800/60 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-red-900 active:scale-95 transition-all"
                >
                  Ganti Akun Petugas
                </button>
              </div>
            </div>
          );
        }
        const isAdminPreviewingScorer = Boolean(!hasActiveScorerSession(appState.activeScorer) && appState.currentUser && appState.currentUser.role !== UserRole.SCORER);
        return <ScoringPanel 
          state={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          currentScorer={appState.activeScorer}
          onLogoutScorer={() => {
            try {
              localStorage.removeItem('arcus_scorer_session');
            } catch (e) {}
            setAppState(prev => ({ ...prev, activeScorer: null }));
            setView('SCORER_LOGIN');
            pushNotification("Sesi Berakhir", "Anda telah keluar dari akses Tim Lapangan.", "INFO");
          }}
          onSaveScore={async (score) => {
            const scores = Array.isArray(score) ? score : [score];
            handleUpdateEvent(activeEvent.id, {
               scores: [...(activeEvent.scores || []), ...scores]
            });
          }}
          onBack={() => {
            if (isAdminPreviewingScorer) {
              setView('EVENT_ADMIN');
            } else {
              setView('LANDING');
            }
          }}
          onOpenElimination={isAdminPreviewingScorer ? (category) => {
            try {
              localStorage.setItem(`elim_cat_${activeEvent.id}`, category);
            } catch {}
            setView('ELIMINATION_PANEL');
          } : undefined}
        />;

      case 'LOGIN_PANEL':
        return <LoginPanel 
          onLogin={onLoginSuccess}
          onRegister={(u) => {}}
          onUpdateUser={(u) => {}}
          users={appState.users}
          onBack={() => setView('LANDING')}
        />;

      case 'MEMBER_DASHBOARD':
        return <MemberDashboard 
          userName={appState.currentUser?.name}
          userId={appState.currentUser?.id || ''}
          userRole={appState.currentUser?.role}
          currentUser={appState.currentUser}
          isSuperAdmin={
            appState.currentUser?.role === UserRole.SUPERADMIN || 
            ['poedji.sugianto@gmail.com', 'admin@arcus.id'].includes(appState.currentUser?.email || '')
          }
          onGoToSuperAdmin={() => setView('SUPER_ADMIN')}
          notifications={notifications}
          onMarkNotifRead={() => setNotifications([])}
          globalSettings={appState.globalSettings}
          events={appState.events.filter(e => {
             if (!e) return false;
             const isOwner = e.settings?.organizerId === appState.currentUser?.id || e.ownerId === appState.currentUser?.id || e.ownerId === appState.currentUser?.email;
             const isScorer = (e as any).scorerAccess?.some((s: any) => s && s.email === appState.currentUser?.email);
             return !!(isOwner || isScorer);
          })}
          onCreateEvent={async (name, isFree, description, promoCode, contactPhone, archeryType, traditionalConfig) => {
             const id = `evt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
             const organizerPhoneNumber = contactPhone || appState.currentUser?.phone || '';
             const resolvedArcheryType: TournamentArcheryType = archeryType || 'TRADITIONAL';
             const initialModernConfig = resolvedArcheryType === 'MODERN_WA' ? getDefaultModernTournamentConfig() : undefined;
             const initialTraditionalConfig = resolvedArcheryType === 'TRADITIONAL'
               ? (traditionalConfig || getDefaultTraditionalTournamentConfig())
               : undefined;
             const initialCatConfigs = initialModernConfig
               ? generateModernCategoryConfigs(initialModernConfig)
               : initialTraditionalConfig
               ? generateTraditionalCategoryConfigs(initialTraditionalConfig)
               : undefined;

             const newEvent: ArcheryEvent = {
               id,
               ownerId: appState.currentUser?.id || appState.currentUser?.email || '',
               status: 'DRAFT',
               settings: {
                 tournamentName: name || 'Turnamen Baru',
                 organizerId: appState.currentUser?.id || appState.currentUser?.email || '',
                 eventDate: new Date().toISOString(),
                 location: '',
                 contactPhone: organizerPhoneNumber,
                 isFreeEvent: !!isFree,
                 usedPromoCode: promoCode || '',
                 description: description || '',
                 archeryType: resolvedArcheryType,
                 ...(initialModernConfig ? { modernConfig: initialModernConfig } : {}),
                 ...(initialTraditionalConfig ? { traditionalConfig: initialTraditionalConfig } : {}),
                 ...(initialCatConfigs ? { categoryConfigs: initialCatConfigs } : {}),
                 archersPerTarget: 2,
                 totalTargets: 1,
                 totalArrows: resolvedArcheryType === 'MODERN_WA' ? 72 : 36,
                 arrowsPerEnd: 6,
                 totalEnds: resolvedArcheryType === 'MODERN_WA' ? 12 : 6,
                 isActivated: false
               },
               archers: [],
               officials: [],
               registrations: [],
               scores: [],
               scoreLogs: [],
               matches: {} as any
             };
             
             // Immediate state update
             setAppState(prev => {
               let updatedGS = prev.globalSettings;
               if (promoCode && prev.globalSettings?.promoCodes) {
                 const upperCode = promoCode.toUpperCase().trim();
                 const updatedPromos = prev.globalSettings.promoCodes.map(p => 
                   p.code.toUpperCase() === upperCode ? { ...p, usedCount: (p.usedCount || 0) + 1 } : p
                 );
                 updatedGS = { ...prev.globalSettings, promoCodes: updatedPromos };
               }
               return { 
                 ...prev, 
                 globalSettings: updatedGS,
                 events: [newEvent, ...prev.events], 
                 activeEventId: id 
               };
             });
             setView('EVENT_ADMIN');
             
             // Aggressive sync to cloud
             if (isOnline && db) {
               try {
                 await setDoc(doc(db, 'events', id), sanitizeForFirestore(newEvent));
                 pushNotification('Draft Event Dibuat', 'Tersimpan di cloud.', 'SUCCESS');
               } catch (err: any) {
                 console.error("Create event sync error:", err);
                 setHasPendingChanges(true);
               }
             } else {
               setHasPendingChanges(true);
             }

             // Trigger Superadmin Email Notification
             try {
               fetch('/api/notify-tournament-created', {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify({
                   tournamentId: id,
                   tournamentName: name || 'Turnamen Baru',
                   organizerName: appState.currentUser?.name || appState.currentUser?.email || 'Penyelenggara',
                   organizerEmail: appState.currentUser?.email || '',
                   organizerPhone: appState.currentUser?.phone || '',
                   location: '',
                   eventDate: new Date().toISOString(),
                   isFreeEvent: !!isFree,
                   description: description || '',
                   appUrl: window.location.origin
                 })
               }).then(async res => {
                 if (res.ok) {
                   const data = await res.json();
                   console.log("[NOTIF] Superadmin email notification result:", data);
                   if (data.success && !data.skipped) {
                     pushNotification('Notifikasi Superadmin', 'Pemberitahuan turnamen dikirim ke email Superadmin.', 'INFO');
                   }
                 }
               }).catch(e => {
                 console.warn("[NOTIF] Failed to trigger superadmin email notification:", e);
               });
             } catch (notifErr) {
               console.warn("[NOTIF] Notification dispatch error:", notifErr);
             }
          }}
          onCreatePractice={() => {}}
          onCreateSelfPractice={() => {}}
          onManageEvent={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('EVENT_ADMIN');
          }}
          onViewLive={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('LIVE_SCOREBOARD');
          }}
          onUpdateEvent={handleUpdateEvent}
          onDeleteEvent={onDeleteEvent}
          onActivateEvent={handleActivateEvent}
          onShare={(id, name) => {
            const ev = appState.events.find(e => e.id === id);
            const base = getBaseShareUrl();
            setShareData({
              isOpen: true,
              url: `${base}/?event=${id}`,
              name: name || ev?.settings.tournamentName || 'Turnamen Panahan',
              registerUrl: `${base}/?event=${id}&view=REGISTER_PARTICIPANT`,
              pamphletUrl: ev?.settings.pamphletUrl || ev?.settings.logoUrl,
              location: ev?.settings.location,
              eventDate: ev?.settings.eventDate,
              description: ev?.settings.description,
              eventId: id
            });
          }}
          onLogout={handleLogout}
          isSyncing={isSyncing}
        />;

      case 'ACTIVATE_TOURNAMENT':
        if (!activatingEventId) {
          setView('MEMBER_DASHBOARD');
          return null;
        }
        const activeEventToActivate = appState.events.find(e => e.id === activatingEventId);
        if (!activeEventToActivate) {
          setView('MEMBER_DASHBOARD');
          return null;
        }
        return <ActivateTournament 
          event={activeEventToActivate}
          userEmail={appState.currentUser?.email || ''}
          onActivate={(code) => {
            const trimmedCode = code.trim();
            const expectedCode = (activationCode || '').trim();
            
            if (!activatingEventId) {
              pushNotification('Error', 'Sesi aktivasi kadaluarsa.', 'WARNING');
              setView('MEMBER_DASHBOARD');
              return;
            }

            if (trimmedCode === expectedCode) {
              const eventToUpdate = appStateRef.current.events.find(e => e.id === activatingEventId);
              if (eventToUpdate) {
                // Ensure we explicitly pass status to UPCOMING and settings.isActivated to true
                handleUpdateEvent(activatingEventId, { 
                  status: 'UPCOMING',
                  settings: { 
                    ...eventToUpdate.settings, 
                    isActivated: true 
                  } 
                }).then(() => {
                  pushNotification('Aktivasi Berhasil', 'Turnamen Anda telah aktif.', 'SUCCESS');
                  setView('MEMBER_DASHBOARD');
                  setActivatingEventId(null);
                  setActivationCode(null);
                });
              } else {
                pushNotification('Error', 'Event tidak ditemukan.', 'WARNING');
                setView('MEMBER_DASHBOARD');
              }
            } else {
              pushNotification('Kode Salah', 'Kode aktivasi tidak valid.', 'WARNING');
            }
          }}
          onBack={() => setView('MEMBER_DASHBOARD')}
          onResend={(phone) => handleActivateEvent(activatingEventId, phone)}
        />;

      case 'EVENT_ADMIN':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <AdminPanel 
          eventId={activeEvent.id}
          settings={activeEvent.settings}
          scorerAccess={activeEvent.scorerAccess || []}
          archers={activeEventArchers}
          officials={activeEventOfficials}
          onSave={async (updatedSettings) => {
            await handleUpdateEvent(activeEvent.id, { settings: updatedSettings });
          }}
          onUpdateScorers={async (scorers) => {
            await handleUpdateEvent(activeEvent.id, { scorerAccess: scorers });
          }}
          onClear={() => {}}
          onDelete={() => onDeleteEvent(activeEvent.id)}
          onRemoveParticipant={onRemoveParticipant}
          onAddParticipant={onAddParticipant}
          onUpdateParticipant={onUpdateParticipant}
          onBulkUpdateArchers={onBulkUpdateArchers}
          onBulkAddParticipants={onBulkAddArchers}
          onBack={() => setView('MEMBER_DASHBOARD')}
          onManageElimination={() => setView('ELIMINATION_PANEL')}
          onManageResults={() => setView('RESULTS_PANEL')}
          onManageMedalStandings={() => openMedalStandings('EVENT_ADMIN')}
          onManageFinance={() => setView('FINANCE_PANEL')}
          onManageIdCards={() => setView('ID_CARD_EDITOR')}
          onGoToOperatorCenter={() => setView('OPERATOR_CENTER')}
          onGoToQuickScoring={() => setView('QUICK_SCORING_PANEL')}
          onGoToFieldScoring={() => setView('SCORER_PANEL')}
          onShare={() => {
            const base = getBaseShareUrl();
            setShareData({
              isOpen: true,
              url: `${base}/?event=${activeEvent.id}`,
              name: activeEvent.settings?.tournamentName || 'Turnamen Panahan',
              registerUrl: `${base}/?event=${activeEvent.id}&view=REGISTER_PARTICIPANT`,
              pamphletUrl: activeEvent.settings?.pamphletUrl || activeEvent.settings?.logoUrl,
              location: activeEvent.settings?.location,
              eventDate: activeEvent.settings?.eventDate,
              description: activeEvent.settings?.description,
              eventId: activeEvent.id
            });
          }}
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          globalSettings={appState.globalSettings}
          isSuperAdmin={
            appState.currentUser?.role === UserRole.SUPERADMIN || 
            appState.currentUser?.role === UserRole.ADMIN || 
            appState.currentUser?.role === UserRole.MASTER_ADMIN ||
            ['poedji.sugianto@gmail.com', 'poedjisugianto@gmail.com', 'admin@arcus.id', 'arcus.id@gmail.com'].includes(appState.currentUser?.email || '')
          }
        />;

      case 'ELIMINATION_PANEL':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <EliminationPanel 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onUpdateMatches={(updatedMatches) => {
            handleUpdateEvent(activeEvent.id, { matches: updatedMatches });
            pushNotification("Bagan Diperbarui", "Data eliminasi & aduan berhasil disimpan.", "SUCCESS");
          }}
          onBack={() => setView('EVENT_ADMIN')}
        />;

      case 'RESULTS_PANEL':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <ResultsPanel 
          state={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onResetScores={() => {
            handleUpdateEvent(activeEvent.id, { scores: [] });
            pushNotification("Skor Direset", "Seluruh data skor event berhasil direset.", "WARNING");
          }}
          onSaveSettings={async (updatedSettings) => {
            await handleUpdateEvent(activeEvent.id, { settings: updatedSettings });
          }}
          onViewMedalStandings={() => openMedalStandings('RESULTS_PANEL')}
          onBack={() => setView('EVENT_ADMIN')}
        />;

      case 'FINANCE_PANEL':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <FinancePanel 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          globalSettings={appState.globalSettings}
          onApproveRegistration={async (regId) => {
            const updatedRegs = (activeEvent.registrations || []).map(r => r.id === regId ? { ...r, status: RegistrationStatus.CONFIRMED } : r);
            const updatedArchers = (activeEvent.archers || []).map(a => a.id === regId ? { ...a, status: RegistrationStatus.CONFIRMED } : a);
            const updatedOfficials = (activeEvent.officials || []).map(o => o.id === regId ? { ...o, status: RegistrationStatus.CONFIRMED } : o);
            handleUpdateEvent(activeEvent.id, { 
              registrations: updatedRegs.map(r => sanitizeForFirestore(r)),
              archers: updatedArchers.map(a => sanitizeForFirestore(a)),
              officials: updatedOfficials.map(o => sanitizeForFirestore(o))
            });
            if (isOnline && db) {
              try {
                await setDoc(
                  doc(db, 'events', activeEvent.id, 'submissions', regId),
                  sanitizeForFirestore({
                    status: RegistrationStatus.CONFIRMED,
                    updatedAt: new Date().toISOString()
                  }),
                  { merge: true }
                );
              } catch (subApproveErr) {
                console.warn('[FINANCE] Failed updating submission status in subcollection:', subApproveErr);
              }
            }
            pushNotification(
              "Status Peserta Diperbarui", 
              "Pendaftaran berhasil dikonfirmasi.", 
              "SUCCESS"
            );
          }}
          onPayPlatformFee={(evtId) => {
            pushNotification("Pembayaran Fee", "Konfirmasi pembayaran platform fee telah diajukan.", "INFO");
          }}
          onBack={() => setView('EVENT_ADMIN')}
          isSuperAdmin={
            appState.currentUser?.role === UserRole.SUPERADMIN || 
            appState.currentUser?.role === UserRole.ADMIN || 
            appState.currentUser?.role === UserRole.MASTER_ADMIN
          }
        />;

      case 'ID_CARD_EDITOR':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <IdCardEditor 
          eventId={activeEvent.id}
          archers={activeEventArchers}
          officials={activeEventOfficials}
          settings={activeEvent.settings}
          onBack={() => setView('EVENT_ADMIN')}
        />;

      case 'OPERATOR_CENTER':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <OperatorCenter 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onSaveScore={async (score, log) => {
            const scores = Array.isArray(score) ? score : [score];
            const logs = log ? (Array.isArray(log) ? log : [log]) : [];
            handleUpdateEvent(activeEvent.id, {
              scores: [...(activeEvent.scores || []), ...scores],
              scoreLogs: [...(activeEvent.scoreLogs || []), ...logs]
            });
            pushNotification("Skor Disimpan", "Koreksi operator berhasil terekam.", "SUCCESS");
          }}
          onBack={() => setView('EVENT_ADMIN')}
        />;

      case 'QUICK_SCORING_PANEL':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <QuickScoringPanel 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          currentScorer={appState.activeScorer}
          onSaveScore={async (score) => {
            const scores = Array.isArray(score) ? score : [score];
            handleUpdateEvent(activeEvent.id, {
              scores
            });
            pushNotification("Skor Disimpan", "Rekapitulasi cepat berhasil disimpan.", "SUCCESS");
          }}
          onBack={() => setView('EVENT_ADMIN')}
          onOpenElimination={(category) => {
            try {
              localStorage.setItem(`elim_cat_${activeEvent.id}`, category);
            } catch {}
            setView('ELIMINATION_PANEL');
          }}
        />;

      case 'ADMIN_DASHBOARD':
        return <AdminDashboard 
          user={appState.currentUser!}
          events={appState.events.filter(e => {
             if (!e) return false;
             const isOwner = e.ownerId === appState.currentUser?.id || e.ownerId === appState.currentUser?.email;
             const isSuperAdmin = appState.currentUser?.role === UserRole.SUPERADMIN;
             return isOwner || isSuperAdmin;
          })}
          onManageEvent={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('EVENT_ADMIN');
          }}
          onCreateEvent={() => {
            setView('MEMBER_DASHBOARD');
            pushNotification("Info", "Pilih 'Buat Event Baru' di dashboard member.", "INFO");
          }}
        />;

      case 'SUPER_ADMIN':
        return <SuperAdminPanel 
          state={appState}
          onUpdateSettings={async (gs) => {
            setAppState(prev => ({ ...prev, globalSettings: gs }));
            if (appStateRef.current) {
              appStateRef.current.globalSettings = gs;
            }
            
            // Save to localStorage immediately
            try {
              const stateToSave = {
                globalSettings: gs,
                events: appState.events
              };
              localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
            } catch (storageErr) {
              console.warn("Error saving to localStorage", storageErr);
            }

            // Save to Firestore client SDK if connected
            if (db) {
              try {
                await setDoc(doc(db, 'systemConfigs', 'global'), { 
                  id: 'global', 
                  data: gs, 
                  updatedAt: serverTimestamp() 
                }, { merge: true });
              } catch (fsErr: any) {
                console.warn("[FIRESTORE] Direct write error:", fsErr.message);
              }
            }

            // Also call server API endpoint to update backend cache & Firestore server-side
            try {
              await fetch('/api/admin/save-settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                  settings: gs, 
                  authEmail: appState.currentUser?.email 
                })
              });
            } catch (apiErr) {
              console.warn("[API] Save settings endpoint error:", apiErr);
            }

            setHasPendingChanges(false);
            pushNotification("Pengaturan Tersimpan", "Konfigurasi master berhasil disimpan.", "SUCCESS");
          }}
          onResetSystemData={() => onResetSystemData()}
          onUpdateEvent={handleUpdateEvent}
          onDeleteEvent={onDeleteEvent}
          onDeleteUser={(uid) => {}}
          onUpdateUser={(u) => {}}
          onSendNotif={(n) => pushNotification(n.title, n.message, n.type as any)}
          onManageEvent={(eventId) => {
            setAppState(prev => ({ ...prev, activeEventId: eventId }));
            setView('EVENT_ADMIN');
          }}
          onBack={() => setView('MEMBER_DASHBOARD')}
        />;

      case 'PUBLIC_EVENT_INFO':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <EventInfo 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onRegister={() => setView('REGISTER_PARTICIPANT')}
          onBack={() => setView('LANDING')}
          onShare={() => {
            const base = getBaseShareUrl();
            setShareData({
              isOpen: true,
              url: `${base}/?event=${activeEvent.id}`,
              name: activeEvent.settings.tournamentName || 'Turnamen Panahan',
              registerUrl: `${base}/?event=${activeEvent.id}&view=REGISTER_PARTICIPANT`,
              pamphletUrl: activeEvent.settings?.pamphletUrl || activeEvent.settings?.logoUrl,
              location: activeEvent.settings?.location,
              eventDate: activeEvent.settings?.eventDate,
              description: activeEvent.settings?.description,
              eventId: activeEvent.id
            });
          }}
          onViewParticipants={() => setView('ENTRY_LIST')}
          onViewLiveScoreboard={() => setView('LIVE_SCOREBOARD')}
          onViewMedalStandings={() => openMedalStandings('PUBLIC_EVENT_INFO')}
        />;

      case 'LIVE_SCOREBOARD':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <LiveScoreboard 
          state={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onViewMedalStandings={() => openMedalStandings('LIVE_SCOREBOARD')}
          onBack={() => {
            if (appState.currentUser) {
              setView('EVENT_ADMIN');
            } else {
              setView('PUBLIC_EVENT_INFO');
            }
          }}
        />;

      case 'MEDAL_STANDINGS':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        return <MedalStandingsPanel
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onBack={() => setView(medalStandingsReturnView || (appState.currentUser ? 'EVENT_ADMIN' : 'PUBLIC_EVENT_INFO'))}
        />;

      case 'ENTRY_LIST':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        const organizerUser = appState.users.find(u => u.id === activeEvent.settings?.organizerId);
        return <EntryList 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          onBack={() => setView('PUBLIC_EVENT_INFO')}
          onRefresh={() => refreshActiveEventDetails(true)}
          isSyncing={isSyncing}
          organizerPhone={activeEvent.settings?.contactPhone || organizerUser?.phone}
        />;

      case 'SELF_SERVICE_ID_CARD':
        if (!activeEvent) return renderEventNotFoundOrLoading();
        if (!appState.currentUser) {
          return (
            <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6 text-center">
              <div className="max-w-md bg-slate-800 p-8 rounded-3xl border border-slate-700 space-y-4">
                <ShieldCheck className="w-12 h-12 text-arcus-red mx-auto" />
                <h3 className="text-xl font-bold font-oswald uppercase tracking-wide">Cetak Kartu Khusus Panitia</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Pencetakan kartu peserta (ID Card) dikelola dan dicetak khusus oleh Panitia Penyelenggara turnamen melalui Menu Kontrol Admin.
                </p>
                <button
                  onClick={() => setView('PUBLIC_EVENT_INFO')}
                  className="px-6 py-3 bg-arcus-red hover:bg-red-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
                >
                  Kembali ke Info Event
                </button>
              </div>
            </div>
          );
        }
        return <SelfServiceIdCardPortal 
          event={{ ...activeEvent, archers: activeEventArchers, officials: activeEventOfficials }}
          initialClub={selfServiceClub}
          initialSearch={selfServiceSearch}
          onBack={() => setView('EVENT_ADMIN')}
        />;

      default:
        return <LandingPage 
          events={appState.events} 
          currentUser={appState.currentUser}
          onViewLive={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('LIVE_SCOREBOARD');
          }}
          onViewParticipants={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('PUBLIC_EVENT_INFO');
          }}
          onViewInfo={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('PUBLIC_EVENT_INFO');
          }}
          onRegister={(id) => {
            setAppState(prev => ({ ...prev, activeEventId: id }));
            setView('REGISTER_PARTICIPANT');
          }}
          onLogin={() => setView('LOGIN_PANEL')}
          onScorerLogin={handleOpenScorer}
          onCreateEvent={() => {
            if (!appState.currentUser) {
              setView('LOGIN_PANEL');
            } else {
              setView('MEMBER_DASHBOARD');
            }
          }}
          onShare={(id) => {
            const ev = appState.events.find(e => e.id === id);
            const base = getBaseShareUrl();
            setShareData({
              isOpen: true,
              url: `${base}/?event=${id}`,
              name: ev?.settings.tournamentName || 'Turnamen Panahan',
              registerUrl: `${base}/?event=${id}&view=REGISTER_PARTICIPANT`,
              pamphletUrl: ev?.settings.pamphletUrl || ev?.settings.logoUrl,
              location: ev?.settings.location,
              eventDate: ev?.settings.eventDate,
              description: ev?.settings.description,
              eventId: id
            });
          }}
          onLogout={handleLogout}
          onRefresh={() => syncCloudData(true)}
          isSyncing={isSyncing}
          quotaExceeded={quotaExceeded}
        />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden font-sans selection:bg-arcus-red/10 selection:text-arcus-red">
      {isSplashVisible && (
        <div className="fixed inset-0 z-[9999] bg-white flex items-center justify-center animate-out fade-out duration-700 delay-1000 fill-mode-forwards">
          <ArcusLogo className="w-48 h-48 animate-pulse text-arcus-red" />
        </div>
      )}

      {/* Network Status Bar */}
      {!isOnline && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-red-600 text-white text-[10px] font-bold uppercase tracking-widest py-1 flex items-center justify-center gap-2 print:hidden">
          <CloudOff className="w-3 h-3" /> BEKERJA OFFLINE (SINKRONISASI AKTIF)
        </div>
      )}

      <main className="relative z-10">{renderView()}</main>

      {/* Persistent Offline & Dexie Sync Indicator */}
      <OfflineIndicator
        pendingCount={pendingQueueCount}
        isSyncing={isSyncing}
        onSyncNow={() => {
          void flushOfflineQueue();
        }}
      />

      {/* Share Modal Dialog */}
      <ShareModal 
        isOpen={shareData.isOpen}
        onClose={() => setShareData(prev => ({ ...prev, isOpen: false }))}
        tournamentName={shareData.name}
        url={shareData.url}
        registerUrl={shareData.registerUrl}
        pamphletUrl={shareData.pamphletUrl}
        location={shareData.location}
        eventDate={shareData.eventDate}
        description={shareData.description}
        eventId={shareData.eventId}
      />

      {notifications.length > 0 && (
        <div className="fixed top-6 right-6 z-[1000] flex flex-col gap-3 max-w-sm w-full print:hidden">
          {notifications.map((n, idx) => (
            <div key={`${n.id || 'notif'}-${idx}`} className={`p-4 rounded-2xl shadow-xl border-l-4 animate-in slide-in-from-right flex gap-3 ${
              n.type === 'SUCCESS' ? 'bg-white border-green-500' : 
              n.type === 'WARNING' ? 'bg-white border-orange-500' : 
              n.type === 'ERROR' ? 'bg-white border-red-500' : 'bg-white border-blue-500'
            }`}>
              <div className="flex-1">
                <p className="text-[10px] font-black uppercase text-slate-700 mb-1">{n.title}</p>
                <p className="text-sm font-medium text-slate-600">{n.message}</p>
              </div>
              <button onClick={() => setNotifications(prev => prev.filter(nn => nn.id !== n.id))} className="text-slate-300 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
