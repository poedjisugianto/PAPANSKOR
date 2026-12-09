
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Save, Calendar, ImageIcon, FileText, Trophy, Target as TargetIcon, 
  Upload, Trash2, Plus, Landmark, CreditCard, X, MapPin, 
  Link as LinkIcon, Info, Hash, Repeat, Compass, Layers, 
  Users as UsersIcon, AlertTriangle, AlertCircle, ShieldCheck, Zap, ToggleRight, ToggleLeft,
  FileDown, ExternalLink, HelpCircle, Check, ChevronLeft, Smartphone, Clock, Swords, Monitor,
  Heart, Youtube, Video, Crosshair, Scale, Sliders, Award, Medal, Printer, GitBranch, Share2, Receipt, RefreshCw, Sparkles, Phone, Lock, ClipboardCheck
} from 'lucide-react';
import {
  TournamentSettings,
  CategoryType,
  TargetType,
  PaymentMethod,
  ScorerAccess,
  CategoryConfig,
  Sponsorship,
  Archer,
  ParticipantRegistration,
  GlobalSettings,
  RundownItem,
  ArcheryEvent,
  TournamentArcheryType,
  ModernDivision,
  ModernAgeClass,
  ModernTeamSource,
  ModernTournamentConfig,
  TraditionalDivision,
  TraditionalTournamentConfig,
  HbaFramework,
  HbaTrackType,
  HbaLocalClass,
  HbaGaitType,
  HbaRuleEngineConfig,
  JemparingRuleConfig
} from '../types';
import { CATEGORY_LABELS, TARGET_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { tryRecoverJSON, mergeTournamentSettings, findCategoryConfig } from '../lib/firestoreUtils';
import { resolveGoogleDriveUrl, uploadImageAsset } from '../lib/photoService';
import {
  MODERN_DIVISION_LABELS,
  MODERN_AGE_LABELS,
  MODERN_TEAM_SOURCE_LABELS,
  generateModernCategoryConfigs,
  getDefaultModernTournamentConfig,
  getDefaultWADistance,
  isModernWACategory,
  isTeamCategory,
  getSetSystemTargetPoints
} from '../lib/worldArcheryPresets';
import {
  TRADITIONAL_DIVISION_META,
  HBA_FRAMEWORK_LABELS,
  HBA_TRACK_LABELS,
  HBA_LOCAL_CLASS_LABELS,
  HBA_GAIT_LABELS,
  JEMPARING_POSTURE_LABELS,
  getDefaultTraditionalTournamentConfig,
  getDefaultHbaRuleConfig,
  getDefaultJemparingRuleConfig,
  generateTraditionalCategoryConfigs,
  getHbaTargetPointValues,
  inferTraditionalDivision,
  isHbaTargetType,
  evaluateHbaRunScore
} from '../lib/traditionalRuleEngine';
import TargetFaceSvg from './TargetFaceSvg';
import ArcherList from './ArcherList';
import OfficialList from './OfficialList';
import PrintRoundReportModal from './PrintRoundReportModal';
import PrintScoreSheetsModal from './PrintScoreSheetsModal';
import PrintEliminationSheetsModal from './PrintEliminationSheetsModal';
import PrintCertificateModal from './PrintCertificateModal';
import BeritaAcaraModal from './BeritaAcaraModal';
import ArcheryTimerPanel from './ArcheryTimerPanel';
import { getGoogleMapsUrl } from '../lib/mapsHelper';
import { TechnicalSupportCard, TechnicalSupportModeBanner } from './TechnicalSupportCard';
import { isSupportAccessActive } from '../lib/supportAccess';
import { isRegistrationDeadlinePassed, isEventFinished, safeFormatDateTime } from '../lib/dateUtils';
import { toast } from 'sonner';
import { useTranslation } from '../lib/i18n';

export const getDefaultHighestScores = (targetType?: TargetType): { high1: string; high2: string } => {
  switch (targetType) {
    case TargetType.BANDUL_JEMPARING:
      return { high1: 'Molo', high2: 'Awak' };
    case TargetType.HBA_ABILASA_10M:
      return { high1: '7', high2: '5' };
    case TargetType.HBA_ABILASA_7_5M:
    case TargetType.HBA_SUPER_SEMAR:
    case TargetType.HBA_TARGET:
      return { high1: '5', high2: '4' };
    case TargetType.PUTA:
    case TargetType.TRADITIONAL_PUTA:
      return { high1: '2', high2: '1' };
    case TargetType.TRADITIONAL_6_RING:
      return { high1: '6', high2: '5' };
    case TargetType.FACE_5_RING:
      return { high1: '5', high2: '4' };
    case TargetType.FACE_MEGA_MENDUNG:
      return { high1: '10', high2: '9' };
    case TargetType.FACE_122:
    case TargetType.FACE_80:
    case TargetType.FACE_60:
    case TargetType.FACE_40:
    case TargetType.FACE_3X20:
    case TargetType.STANDARD:
    default:
      return { high1: '10', high2: 'X' };
  }
};

interface Props {
  eventId: string;
  settings: TournamentSettings;
  scorerAccess?: ScorerAccess[];
  archers: Archer[];
  officials: ParticipantRegistration[];
  event?: ArcheryEvent;
  onSave: (settings: TournamentSettings) => void;
  onUpdateScorers?: (scorers: ScorerAccess[]) => void;
  onClear: () => void;
  onDelete?: () => void;
  onRemoveParticipant?: (id: string) => void;
  onAddParticipant?: (participant: ParticipantRegistration) => void;
  onUpdateParticipant?: (id: string, updates: Partial<ParticipantRegistration>) => void;
  onBulkUpdateArchers?: (updated: Archer[]) => void;
  onBulkAddParticipants?: (newArchers: Archer[]) => Promise<void> | void;
  onBack: () => void;
  onOpenTV?: () => void;
  onShare?: () => void;
  onManageElimination?: () => void;
  onManageResults?: () => void;
  onManageMedalStandings?: () => void;
  onManageFinance?: () => void;
  onManageIdCards?: () => void;
  onGoToOperatorCenter?: () => void;
  onGoToQuickScoring?: () => void;
  onGoToFieldScoring?: () => void;
  onRefreshData?: () => void;
  onPushToCloud?: () => void;
  isPushing?: boolean;
  globalSettings: GlobalSettings;
  isSuperAdmin?: boolean;
}

const AdminPanel: React.FC<Props> = ({ 
  eventId, 
  settings, 
  scorerAccess = [], 
  archers = [],
  officials = [],
  event,
  onSave, 
  onUpdateScorers, 
  onClear, 
  onDelete, 
  onRemoveParticipant,
  onAddParticipant,
  onUpdateParticipant,
  onBulkUpdateArchers,
  onBulkAddParticipants,
  onBack, 
  onOpenTV, 
  onShare,
  onManageElimination,
  onManageResults,
  onManageMedalStandings,
  onManageFinance,
  onManageIdCards,
  onGoToOperatorCenter,
  onGoToQuickScoring,
  onGoToFieldScoring,
  onRefreshData,
  onPushToCloud,
  isPushing,
  globalSettings,
  isSuperAdmin = false 
}) => {
  const { t } = useTranslation();
  const [showPrintReportModal, setShowPrintReportModal] = useState(false);
  const [showPrintScoreSheetsModal, setShowPrintScoreSheetsModal] = useState(false);
  const [showPrintEliminationModal, setShowPrintEliminationModal] = useState(false);
  const [showPrintCertificateModal, setShowPrintCertificateModal] = useState(false);
  const [showBeritaAcaraModal, setShowBeritaAcaraModal] = useState(false);
  const initialDraft = useMemo(() => {
    const savedDraft = localStorage.getItem(`admin_draft_${eventId}`);
    if (savedDraft) {
      try {
        const parsedDraft = tryRecoverJSON(savedDraft);
        if (parsedDraft && typeof parsedDraft === 'object' && Object.keys(parsedDraft).length > 0) {
          return parsedDraft as TournamentSettings;
        }
      } catch (e) { console.error("Draft parse failed", e); }
    }
    return null;
  }, [eventId]);

  const [localSettings, setLocalSettings] = useState<TournamentSettings>(() => {
    const savedBackup = localStorage.getItem(`admin_saved_settings_${eventId}`);
    let backupSettings = null;
    if (savedBackup) {
      try {
        backupSettings = tryRecoverJSON(savedBackup);
      } catch (e) {}
    }
    const baseSettings = (settings || {}) as TournamentSettings;
    if (initialDraft) {
      const draftWithCert = mergeTournamentSettings(
        {
          certificateConfig: baseSettings?.certificateConfig || backupSettings?.certificateConfig
        },
        initialDraft
      );
      return {
        ...draftWithCert,
        categoryConfigs: draftWithCert.categoryConfigs || {}
      } as TournamentSettings;
    }
    const merged = mergeTournamentSettings(backupSettings, baseSettings);
    return {
      ...merged,
      categoryConfigs: merged.categoryConfigs || {}
    } as TournamentSettings;
  });
  const isPractice = localSettings.isPractice;
  const [isDirty, setIsDirty] = useState<boolean>(() => Boolean(initialDraft));
  const [localScorers, setLocalScorers] = useState<ScorerAccess[]>(scorerAccess);

  // Sync draft to localStorage when settings change
  useEffect(() => {
    if (isDirty) {
      try {
        localStorage.setItem(`admin_draft_${eventId}`, JSON.stringify(localSettings));
      } catch (e) {}
    }
  }, [localSettings, eventId, isDirty]);

  const [activeTab, setActiveTabState] = useState<'INFO' | 'CATEGORIES' | 'RUNDOWN' | 'PARTICIPANTS' | 'SCORING' | 'ARCHERY_TIMER' | 'CERTIFICATES_CARDS' | 'PAYMENT' | 'SCORERS' | 'SPONSORSHIP'>(() => {
    try {
      const savedTab = sessionStorage.getItem(`admin_active_tab_${eventId}`);
      if (savedTab && ['INFO', 'CATEGORIES', 'RUNDOWN', 'PARTICIPANTS', 'SCORING', 'ARCHERY_TIMER', 'CERTIFICATES_CARDS', 'PAYMENT', 'SCORERS', 'SPONSORSHIP'].includes(savedTab)) {
        return savedTab as any;
      }
    } catch {}
    return 'INFO';
  });

  const setActiveTab = (tab: 'INFO' | 'CATEGORIES' | 'RUNDOWN' | 'PARTICIPANTS' | 'SCORING' | 'ARCHERY_TIMER' | 'CERTIFICATES_CARDS' | 'PAYMENT' | 'SCORERS' | 'SPONSORSHIP') => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem(`admin_active_tab_${eventId}`, tab);
    } catch {}
  };

  const handleExitAdminPanel = () => {
    try {
      sessionStorage.removeItem(`admin_active_tab_${eventId}`);
    } catch {}
    onBack();
  };
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showUploadGuide, setShowUploadGuide] = useState(false);
  const [showSavedFlag, setShowSavedFlag] = useState(false);
  const [showDraftConfirm, setShowDraftConfirm] = useState(false);
  const [showModeConfirm, setShowModeConfirm] = useState<{ isOpen: boolean; next: boolean; msg: string }>({ isOpen: false, next: false, msg: '' });
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [showAddCustomCategoryModal, setShowAddCustomCategoryModal] = useState(false);
  const [customCatForm, setCustomCatForm] = useState<{
    name: string;
    division: TraditionalDivision;
    distance: string;
    targetType: TargetType;
    arrows: number;
    ends: number;
    matchEnds: number;
    semifinalEnds: number;
    finalEnds: number;
    registrationFee: number;
    quota: string;
  }>({
    name: '',
    division: 'GROUND',
    distance: '20m',
    targetType: TargetType.FACE_MEGA_MENDUNG,
    arrows: 6,
    ends: 7,
    matchEnds: 5,
    semifinalEnds: 5,
    finalEnds: 5,
    registrationFee: 0,
    quota: ''
  });
  const [hbaSimInputs, setHbaSimInputs] = useState<Record<string, { timeSec: number; hitsRaw: string; gaitFaults: number }>>({});
  
  // Safely merge incoming settings when not dirty without wiping out existing categoryConfigs
  useEffect(() => {
    if (!isDirty && settings) {
      setLocalSettings(prev => mergeTournamentSettings(prev, settings));
      setLocalScorers(scorerAccess || []);
    }
  }, [settings, scorerAccess, isDirty]);

  const updateSettings = (updates: Partial<TournamentSettings>) => {
    setLocalSettings(prev => ({ ...prev, ...updates }));
    setIsDirty(true);
  };

  const addRundownItem = () => {
    const newItem: RundownItem = {
      id: Math.random().toString(36).substring(2, 9),
      category: 'ALL',
      activity: '',
      startTime: '08:00',
      endTime: '09:00',
      date: localSettings.eventDate || '',
      notes: ''
    };
    updateSettings({ rundown: [...(localSettings.rundown || []), newItem] });
  };

  const removeRundownItem = (id: string) => {
    const filtered = (localSettings.rundown || []).filter(item => item.id !== id);
    updateSettings({ rundown: filtered });
  };

  const updateRundownItem = (id: string, updates: Partial<RundownItem>) => {
    const updated = (localSettings.rundown || []).map(item => {
      if (item.id === id) {
        return { ...item, ...updates };
      }
      return item;
    });
    updateSettings({ rundown: updated });
  };

  const updateCategoryConfig = (cat: CategoryType | string, field: keyof CategoryConfig, value: any) => {
    setLocalSettings(prev => {
      const existingConfig = prev.categoryConfigs?.[cat] || {
        registrationFee: 0,
        distance: '20m',
        arrows: 36,
        ends: 6,
        targetType: TargetType.STANDARD,
        h2hStartSize: 0,
        eliminationStages: []
      };
      const updatedConfig = {
        ...existingConfig,
        [field]: value
      };
      // Auto-update highest scores & HBA target point values default if targetType changed
      if (field === 'targetType') {
        const nextTarget = value as TargetType;
        const defaults = getDefaultHighestScores(nextTarget);
        updatedConfig.highestScore1 = defaults.high1;
        updatedConfig.highestScore2 = defaults.high2;
        if (isHbaTargetType(nextTarget)) {
          const baseHba = existingConfig.hbaConfig || getDefaultHbaRuleConfig('PANCA_ABILASA', 'AMATIR', 'HYBRID');
          updatedConfig.hbaConfig = {
            ...baseHba,
            targetPointValues: getHbaTargetPointValues(nextTarget, undefined),
            ...(nextTarget === TargetType.HBA_SUPER_SEMAR ? { unlimitedArrows: true, trackType: 'SUPER_SEMAR' } : {})
          };
        }
      }
      if (field === 'h2hStartSize' && Number(value) > 0) {
        const h2hNum = Number(value);
        updatedConfig.eliminationStages = (existingConfig.eliminationStages || []).filter(s => s > h2hNum);
      }
      const updated = {
        ...prev,
        categoryConfigs: {
          ...(prev.categoryConfigs || {}),
          [cat]: updatedConfig
        }
      };
      try {
        localStorage.setItem(`admin_draft_${eventId}`, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setIsDirty(true);
  };

  const addCategory = (cat: CategoryType | string) => {
    if (localSettings.categoryConfigs?.[cat]) return;
    const isTraditional = localSettings.archeryType !== 'MODERN_WA';
    const defaultTarget = isTraditional ? TargetType.FACE_MEGA_MENDUNG : TargetType.STANDARD;
    const defaults = getDefaultHighestScores(defaultTarget);
    setLocalSettings(prev => ({
      ...prev,
      categoryConfigs: {
        ...(prev.categoryConfigs || {}),
        [cat]: {
          registrationFee: 0,
          distance: '20m',
          arrows: isTraditional ? 6 : 36,
          ends: isTraditional ? 7 : 6,
          targetType: defaultTarget,
          ...(isTraditional ? { traditionalDivision: 'GROUND' as TraditionalDivision, ruleAuthority: 'Standar Tradisional' } : {}),
          highestScore1: defaults.high1,
          highestScore2: defaults.high2,
          tieBreakMethod: 'SHOOT_OFF',
          shootOffArrows: 1,
          h2hStartSize: 0,
          eliminationStages: [],
          matchEnds: 5,
          semifinalEnds: 5,
          finalEnds: 5
        }
      }
    }));
    setIsDirty(true);
  };

  const removeCategory = (cat: CategoryType | string) => {
    setLocalSettings(prev => {
      const newConfigs = { ...(prev.categoryConfigs || {}) };
      delete newConfigs[cat];

      if (prev.archeryType === 'MODERN_WA' && prev.modernConfig && String(cat).startsWith('WA_')) {
        const remainingWA = Object.entries(newConfigs).filter(
          ([k, v]) => v && (k.startsWith('WA_') || v.isModernLocked)
        );
        const activeDivs = new Set(remainingWA.map(([, v]) => v?.waDivision).filter(Boolean));
        const activeAges = new Set(remainingWA.map(([, v]) => v?.waAgeClass).filter(Boolean));
        return {
          ...prev,
          categoryConfigs: newConfigs,
          modernConfig: {
            ...prev.modernConfig,
            divisions: prev.modernConfig.divisions.filter(d => activeDivs.has(d)),
            ageClasses: prev.modernConfig.ageClasses.filter(a => activeAges.has(a))
          }
        };
      }

      return { ...prev, categoryConfigs: newConfigs };
    });
    setIsDirty(true);
  };

  const handleSaveCustomCategory = () => {
    const trimmedName = customCatForm.name.trim();
    if (!trimmedName) {
      toast.error('Nama kategori kustom tidak boleh kosong.');
      return;
    }
    const isTrad = localSettings.archeryType !== 'MODERN_WA';
    const divPrefix = isTrad ? `${customCatForm.division}_` : '';
    const slug = trimmedName.toUpperCase().replace(/[^A-Z0-9]/g, '_').substring(0, 16);
    const catKey = `CUSTOM_${divPrefix}${slug}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const defaults = getDefaultHighestScores(customCatForm.targetType);
    const hbaFramework = localSettings.traditionalConfig?.hbaDefaultFramework || 'HYBRID';
    const hbaLocalClass = localSettings.traditionalConfig?.hbaDefaultLocalClass || 'PRO_UMUM';

    setLocalSettings(prev => ({
      ...prev,
      categoryConfigs: {
        ...(prev.categoryConfigs || {}),
        [catKey]: {
          customName: trimmedName,
          isCustom: true,
          registrationFee: Number(customCatForm.registrationFee) || 0,
          distance: customCatForm.distance.trim() || '20m',
          arrows: Number(customCatForm.arrows) || 6,
          ends: Number(customCatForm.ends) || 7,
          targetType: customCatForm.targetType,
          quota: customCatForm.quota ? Number(customCatForm.quota) : undefined,
          ...(isTrad ? {
            archeryMode: 'TRADITIONAL',
            isModernLocked: false,
            traditionalDivision: customCatForm.division,
            ruleAuthority: customCatForm.division === 'HBA' ? 'Standar Nasional HBA + IHAA' : customCatForm.division === 'JEMPARING' ? 'Standar Jemparingan' : 'Standar Tradisional',
            ...(customCatForm.division === 'HBA'
              ? {
                  hbaConfig: {
                    ...getDefaultHbaRuleConfig(
                      customCatForm.targetType === TargetType.HBA_SUPER_SEMAR
                        ? 'SUPER_SEMAR'
                        : customCatForm.targetType === TargetType.HBA_ABILASA_7_5M || customCatForm.targetType === TargetType.HBA_ABILASA_10M
                          ? 'PANCA_ABILASA'
                          : 'RAID_233',
                      hbaLocalClass,
                      hbaFramework
                    ),
                    targetPointValues: getHbaTargetPointValues(customCatForm.targetType, undefined)
                  }
                }
              : {}),
            ...(customCatForm.division === 'JEMPARING'
              ? { jemparingConfig: getDefaultJemparingRuleConfig('BERSILA_PUTRA') }
              : {})
          } : {}),
          highestScore1: defaults.high1,
          highestScore2: defaults.high2,
          tieBreakMethod: 'SHOOT_OFF',
          shootOffArrows: 1,
          h2hStartSize: 0,
          eliminationStages: [],
          matchEnds: Math.max(1, Number(customCatForm.matchEnds) || 5),
          semifinalEnds: Math.max(1, Number(customCatForm.semifinalEnds) || 5),
          finalEnds: Math.max(1, Number(customCatForm.finalEnds) || 5)
        }
      }
    }));
    setIsDirty(true);
    setShowAddCustomCategoryModal(false);
    setCustomCatForm({
      name: '',
      division: 'GROUND',
      distance: '20m',
      targetType: TargetType.FACE_MEGA_MENDUNG,
      arrows: 6,
      ends: 7,
      matchEnds: 5,
      semifinalEnds: 5,
      finalEnds: 5,
      registrationFee: 0,
      quota: ''
    });
    toast.success(`Kategori kustom "${trimmedName}" berhasil ditambahkan!`);
  };

  const addPaymentMethod = () => {
    const newPm: PaymentMethod = {
      id: 'pm_' + Math.random().toString(36).substr(2, 9),
      provider: 'BCA',
      accountName: 'Bendahara',
      accountNumber: ''
    };
    setLocalSettings(prev => ({ ...prev, paymentMethods: [...(prev.paymentMethods || []), newPm] }));
    setIsDirty(true);
  };

  const removePaymentMethod = (id: string) => {
    setLocalSettings(prev => ({ ...prev, paymentMethods: (prev.paymentMethods || []).filter(pm => pm.id !== id) }));
    setIsDirty(true);
  };

  const updatePaymentMethod = (id: string, field: keyof PaymentMethod, value: string) => {
    setLocalSettings(prev => ({
      ...prev,
      paymentMethods: (prev.paymentMethods || []).map(pm => pm.id === id ? { ...pm, [field]: value } : pm)
    }));
    setIsDirty(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowConfirmModal(true);
  };

  const handleFinalSave = () => {
    // Validation for Tournament (not practice)
    if (!localSettings?.isPractice) {
      const missingFields = [];
      if (!localSettings?.tournamentName) missingFields.push('Nama Turnamen');
      if (!localSettings?.description) missingFields.push('Keterangan');
      if (!localSettings?.location) missingFields.push('Lokasi');
      if (!localSettings?.eventDate) missingFields.push('Tanggal');
      if ((localSettings?.paymentMethods || []).length === 0) missingFields.push('Metode Pembayaran');

      if (missingFields.length > 0) {
        setShowDraftConfirm(true);
        setShowConfirmModal(false);
        return;
      }
    }

    executeFinalSave();
  };

  const executeFinalSave = async () => {
    setShowConfirmModal(false);
    setShowDraftConfirm(false);

    try {
      localStorage.setItem(`admin_saved_settings_${eventId}`, JSON.stringify(localSettings));
      localStorage.removeItem(`admin_draft_${eventId}`);
    } catch (e) {
      console.warn("Storage save error:", e);
    }

    const savePromise = onSave
      ? Promise.resolve(onSave(localSettings)).catch(err => console.error("onSave error:", err))
      : Promise.resolve();
    const scorersPromise = onUpdateScorers
      ? Promise.resolve(onUpdateScorers(localScorers)).catch(err => console.error("onUpdateScorers error:", err))
      : Promise.resolve();

    setIsDirty(false);
    setShowSavedFlag(true);
    setTimeout(() => setShowSavedFlag(false), 3000);

    await Promise.all([savePromise, scorersPromise]);
  };

  const addScorer = () => {
    const total = localSettings.totalTargets || 1;
    const newScorer: ScorerAccess = {
      id: 'scr_' + Math.random().toString(36).substr(2, 9),
      name: `Scorer ${localScorers.length + 1}`,
      pin: Math.floor(1000 + Math.random() * 9000).toString(),
      accessCode: Math.floor(1000 + Math.random() * 9000).toString(),
      eventId: '', // Filled by parent
      permissions: ['INPUT_SCORE'],
      assignmentMode: 'ALL',
      assignedTargets: []
    };
    setLocalScorers([...localScorers, newScorer]);
    setIsDirty(true);
  };

  const autoDistributeTargets = () => {
    if (localScorers.length === 0) return;
    const total = localSettings.totalTargets || 1;
    const count = localScorers.length;
    const targetsPerScorer = Math.max(1, Math.ceil(total / count));

    const updated = localScorers.map((s, idx) => {
      const start = (idx * targetsPerScorer) + 1;
      const end = Math.min(total, (idx + 1) * targetsPerScorer);
      
      if (start > total) {
        return {
          ...s,
          assignmentMode: 'RANGE' as const,
          targetRangeStart: total,
          targetRangeEnd: total,
          assignedTargets: [total]
        };
      }
      
      const targets: number[] = [];
      for (let t = start; t <= end; t++) {
        targets.push(t);
      }
      return {
        ...s,
        assignmentMode: 'RANGE' as const,
        targetRangeStart: start,
        targetRangeEnd: end,
        assignedTargets: targets
      };
    });

    setLocalScorers(updated);
    setIsDirty(true);
  };

  const removeScorer = (id: string) => {
    setLocalScorers(localScorers.filter(s => s.id !== id));
    setIsDirty(true);
  };

  const updateScorer = (id: string, field: keyof ScorerAccess, value: any) => {
    setLocalScorers(localScorers.map(s => s.id === id ? { ...s, [field]: value } : s));
    setIsDirty(true);
  };

  const addSponsorship = () => {
    const newSponsor: Sponsorship = {
      id: 'spn_' + Math.random().toString(36).substr(2, 9),
      name: '',
      title: 'OFFICIAL PARTNER',
      videoUrl: ''
    };
    setLocalSettings(prev => ({ 
      ...prev, 
      sponsorships: [...(prev.sponsorships || []), newSponsor] 
    }));
    setIsDirty(true);
  };

  const removeSponsorship = (id: string) => {
    setLocalSettings(prev => ({ 
      ...prev, 
      sponsorships: (prev.sponsorships || []).filter(s => s.id !== id) 
    }));
    setIsDirty(true);
  };

  const updateSponsorship = (id: string, field: keyof Sponsorship, value: string) => {
    setLocalSettings(prev => ({
      ...prev,
      sponsorships: (prev.sponsorships || []).map(s => s.id === id ? { ...s, [field]: value } : s)
    }));
    setIsDirty(true);
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowDeleteConfirm(true);
  };

  const executeDelete = () => {
    if (onDelete) onDelete();
    setShowDeleteConfirm(false);
  };

  return (
    <div className="min-h-screen bg-slate-50" id="settings-form">
      {/* Super Admin Support Mode Banner */}
      <TechnicalSupportModeBanner 
        settings={localSettings} 
        onExit={handleExitAdminPanel} 
        onRevokeAccess={() => updateSettings({ technicalSupport: { enabled: false, expiresAt: Date.now() } })} 
        isSuperAdmin={isSuperAdmin} 
      />

      {/* Saved Success Flag */}
      {showSavedFlag && (
        <div className="fixed top-32 left-1/2 -translate-x-1/2 z-[200] animate-in slide-in-from-top-4 duration-300">
          <div className="bg-emerald-600 text-white px-8 py-4 rounded-[2rem] shadow-2xl flex items-center gap-4 border border-white/20">
            <Check className="w-6 h-6" />
            <span className="text-sm font-black uppercase tracking-widest">{t('admin.savedToast')}</span>
          </div>
        </div>
      )}

      <div className="sticky top-0 z-[100] bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-3 md:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-6">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => {
                if (isDirty) {
                  setShowUnsavedConfirm(true);
                } else {
                  handleExitAdminPanel();
                }
              }}
              className="w-9 h-9 md:w-11 md:h-11 flex items-center justify-center bg-white border border-slate-100 rounded-lg text-slate-700 hover:text-arcus-red transition-all shadow-sm"
            >
              <ChevronLeft className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h1 className="text-lg md:text-xl font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">
                  {isPractice ? t('admin.titleConfig') : t('admin.titleControl')}
                </h1>
                {isDirty && (
                  <span className="bg-amber-100 text-amber-700 text-[6px] md:text-[7px] font-black px-1 py-0.5 rounded uppercase tracking-widest border border-amber-200 animate-pulse">
                    {t('admin.unsaved')}
                  </span>
                )}
                {!isPractice && (
                  <div className={`px-1.5 py-0.5 rounded text-[6px] md:text-[7px] font-black uppercase tracking-widest border ${localSettings.isActivated !== false ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-orange-100 text-orange-700 border-orange-200'}`}>
                    {localSettings.isActivated !== false ? t('common.active').toUpperCase() : t('common.pending').toUpperCase()}
                  </div>
                )}
                {!isPractice && (
                  <div className={`px-2 py-0.5 rounded text-[6px] md:text-[7px] font-black uppercase tracking-widest border ${
                    localSettings.archeryType === 'MODERN_WA'
                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    {localSettings.archeryType === 'MODERN_WA' ? 'MODERN ARCHERY (WA)' : 'TRADISIONAL'}
                  </div>
                )}
                {!isPractice && isSupportAccessActive(localSettings.technicalSupport) && (
                  <div className="px-1.5 py-0.5 rounded text-[6px] md:text-[7px] font-black uppercase tracking-widest border bg-amber-100 text-amber-800 border-amber-300 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    {t('admin.supportActive')}
                  </div>
                )}
              </div>
              <p className="text-[7px] md:text-[9px] font-bold text-slate-900 uppercase tracking-widest mt-0.5 italic truncate max-w-[120px] md:max-w-none">
                {isPractice ? 'Sesi Scoring' : `EVENT: ${localSettings.tournamentName || 'Untitled'}`}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {onManageFinance && !isPractice && (
              <button 
                type="button"
                onClick={onManageFinance}
                className="px-3.5 md:px-5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[8px] md:text-[9px] font-black uppercase tracking-widest flex items-center gap-2 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300 transition-all active:scale-95 shadow-xs"
                title={t('admin.financeBtn')}
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">{t('admin.financeBtn')}</span>
                <span className="sm:hidden">{t('admin.financeShort')}</span>
              </button>
            )}
            {onShare && !isPractice && (
              <button 
                type="button"
                onClick={onShare}
                className="px-3.5 md:px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-[8px] md:text-[9px] font-black uppercase tracking-widest flex items-center gap-2 text-slate-700 hover:text-arcus-red hover:border-red-200 transition-all active:scale-95 shadow-sm"
                title={t('admin.shareBtn')}
              >
                <Share2 className="w-3.5 h-3.5 text-arcus-red" />
                <span className="hidden sm:inline">{t('admin.shareBtn')}</span>
              </button>
            )}
            {onOpenTV && (
              <button 
                onClick={onOpenTV}
                className="hidden lg:flex px-6 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-[8px] md:text-[9px] font-black uppercase tracking-widest items-center gap-3 text-white hover:bg-black transition-all active:scale-95 shadow-lg shadow-slate-200"
              >
                <Monitor className="w-4 h-4 shadow-sm" /> {t('admin.bigScreen')}
              </button>
            )}
            <button 
              onClick={onClear}
              className="hidden sm:flex px-4 py-2.5 text-[8px] font-black uppercase tracking-widest text-slate-600 hover:text-red-600 transition-all font-sans"
            >
              {t('common.reset').toUpperCase()}
            </button>
            <button 
              onClick={handleSubmit}
              disabled={!isDirty}
              className={`flex-1 md:flex-none px-6 md:px-8 py-2.5 md:py-3 rounded-xl text-[8px] md:text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-2 md:gap-3 transition-all active:scale-95 ${isDirty ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 cursor-not-allowed'}`}
            >
              <Save className="w-3.5 h-3.5 md:w-4 md:h-4" /> <span>{t('admin.saveBtn')}</span> <span className="hidden sm:inline">{t('admin.saveConfig')}</span>
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 md:px-8 pb-2 overflow-x-auto no-scrollbar">
          <div className="flex self-start w-fit border-b border-slate-100">
            <button 
              type="button"
              onClick={() => setActiveTab('INFO')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'INFO' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Info className={`w-3.5 h-3.5 ${activeTab === 'INFO' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.info')}</span>
              {activeTab === 'INFO' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab('CATEGORIES')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'CATEGORIES' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Trophy className={`w-3.5 h-3.5 ${activeTab === 'CATEGORIES' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.categories')}</span>
              {activeTab === 'CATEGORIES' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab('RUNDOWN')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'RUNDOWN' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Clock className={`w-3.5 h-3.5 ${activeTab === 'RUNDOWN' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.rundown')}</span>
              {activeTab === 'RUNDOWN' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab('PARTICIPANTS')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'PARTICIPANTS' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <UsersIcon className={`w-3.5 h-3.5 ${activeTab === 'PARTICIPANTS' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.participants')}</span>
              {activeTab === 'PARTICIPANTS' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab('SCORING')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'SCORING' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <TargetIcon className={`w-3.5 h-3.5 ${activeTab === 'SCORING' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.scoring')}</span>
              {activeTab === 'SCORING' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            <button 
              type="button"
              onClick={() => setActiveTab('CERTIFICATES_CARDS')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'CERTIFICATES_CARDS' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Award className={`w-3.5 h-3.5 ${activeTab === 'CERTIFICATES_CARDS' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.certsCards')}</span>
              {activeTab === 'CERTIFICATES_CARDS' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            {!isPractice && (
              <button 
                type="button"
                onClick={() => setActiveTab('PAYMENT')}
                className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'PAYMENT' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
              >
                <Landmark className={`w-3.5 h-3.5 ${activeTab === 'PAYMENT' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.payment')}</span>
                {activeTab === 'PAYMENT' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
              </button>
            )}
            <button 
              type="button"
              onClick={() => setActiveTab('SCORERS')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'SCORERS' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Smartphone className={`w-3.5 h-3.5 ${activeTab === 'SCORERS' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.committee')}</span>
              {activeTab === 'SCORERS' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
            {!isPractice && (
              <button 
                type="button"
                onClick={() => setActiveTab('SPONSORSHIP')}
                className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'SPONSORSHIP' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
              >
                <Heart className={`w-3.5 h-3.5 ${activeTab === 'SPONSORSHIP' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.sponsorship')}</span>
                {activeTab === 'SPONSORSHIP' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
              </button>
            )}
            <button 
              type="button"
              onClick={() => setActiveTab('ARCHERY_TIMER')}
              className={`px-3 md:px-4 py-3.5 text-[9px] font-black uppercase tracking-[0.12em] transition-all flex items-center gap-1.5 whitespace-nowrap relative ${activeTab === 'ARCHERY_TIMER' ? 'text-slate-900' : 'text-slate-600 hover:text-slate-800'}`}
            >
              <Clock className={`w-3.5 h-3.5 ${activeTab === 'ARCHERY_TIMER' ? 'text-arcus-red' : ''}`} /> <span>{t('admin.tab.timer')}</span>
              {activeTab === 'ARCHERY_TIMER' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-arcus-red" />}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6 md:p-10 pb-32">
        {activeTab === 'PARTICIPANTS' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-12">
            <div className="bg-white rounded-[3rem] p-4 md:p-10 border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic flex items-center gap-3">
                  <TargetIcon className="w-6 h-6 text-arcus-red" /> Daftar Archer
                </h3>
              </div>
              <ArcherList 
                archers={archers} 
                onBack={() => setActiveTab('INFO')} 
                onRemove={onRemoveParticipant || (() => {})}
                onAdd={onAddParticipant || (() => {})}
                onBulkAdd={onBulkAddParticipants}
                onUpdate={(a) => onUpdateParticipant?.(a.id, a)}
                onBulkUpdate={onBulkUpdateArchers || (() => {})}
                onGoToIdCardEditor={onManageIdCards || (() => {})}
                onRefreshData={onRefreshData}
                onPushToCloud={onPushToCloud}
                isPushing={isPushing}
                archersPerTarget={localSettings.archersPerTarget || 3}
                totalTargets={localSettings.totalTargets || 20}
                settings={localSettings}
                eventId={eventId}
                globalSettings={globalSettings}
              />
            </div>

            <div className="bg-white rounded-[3rem] p-4 md:p-10 border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic flex items-center gap-3">
                  <ShieldCheck className="w-6 h-6 text-emerald-500" /> Daftar Official
                </h3>
              </div>
              <OfficialList 
                officials={officials} 
                onBack={() => setActiveTab('INFO')} 
                onUpdate={(o) => onUpdateParticipant?.(o.id, o)}
                onRemove={onRemoveParticipant || (() => {})}
                onGoToIdCardEditor={onManageIdCards}
                settings={settings}
              />
            </div>
          </div>
        )}

        {activeTab === 'SCORING' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
            <div className="bg-slate-900 text-white rounded-[2.5rem] p-8 md:p-12 border border-slate-800 shadow-2xl relative overflow-hidden">
              <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 opacity-10 blur-xl">
                <TargetIcon className="w-96 h-96" />
              </div>
              <div className="relative z-10 max-w-3xl space-y-4">
                <span className="bg-arcus-red text-white text-[7px] md:text-[8px] font-black px-2 py-1 rounded uppercase tracking-[0.25em]">
                  Digital scoring center
                </span>
                <h3 className="text-2xl md:text-4xl font-black font-oswald uppercase italic leading-none tracking-tight">
                  {t('admin.scoringTitle')}
                </h3>
                <p className="text-slate-600 text-xs md:text-sm font-medium leading-relaxed italic">
                  Kelola seluruh pencatatan nilai sesi kualifikasi turnamen Anda dari satu tempat. Gunakan metode input cepat grid untuk rekap massal, atau konsol koreksi jika terdapat kesalahan atau komplain atlet.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {/* Option 1: Quick Grid Scoring */}
              <div className="bg-white hover:bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-purple-50 flex items-center justify-center text-purple-600">
                    <TargetIcon className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      1. Quick Scoring Grid
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Input skor super cepat berbasis nomor bantalan kualifikasi. Ideal untuk memasukkan rekap fisik lembar skor secara masif.
                    </p>
                  </div>
                </div>
                <div className="pt-8">
                  <button
                    type="button"
                    onClick={onGoToQuickScoring}
                    className="w-full py-4 text-center bg-purple-600 hover:bg-purple-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95"
                  >
                    Buka Quick Grid
                  </button>
                </div>
              </div>

              {/* Option 2: Operator Center & Audit */}
              <div className="bg-white hover:bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600">
                    <FileText className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      2. Operator &amp; Audit Desk
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Koreksi &amp; audit skor manual resmi. Dilengkapi audit logs (mencatat alasan perubahan) sesuai standar regulasi judge panitia.
                    </p>
                  </div>
                </div>
                <div className="pt-8">
                  <button
                    type="button"
                    onClick={onGoToOperatorCenter}
                    className="w-full py-4 text-center bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95"
                  >
                    Buka Operator Desk
                  </button>
                </div>
              </div>

              {/* Option 3: Direct Scorer Terminal */}
              <div className="bg-white hover:bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-pink-50 flex items-center justify-center text-pink-600">
                    <Smartphone className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      3. Field Scorer Panel
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Tampilan persis dengan gadget yang digunakan oleh Tim Scorer di lapangan atau Atlet di bantalan untuk mencatat skor anak panah.
                    </p>
                  </div>
                </div>
                <div className="pt-8">
                  <button
                    type="button"
                    onClick={onGoToFieldScoring}
                    className="w-full py-4 text-center bg-pink-600 hover:bg-pink-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95"
                  >
                    Buka Terminal Scorer
                  </button>
                </div>
              </div>

              {/* Option 4: Cetak Laporan Skor & Babak (NEW) */}
              <div className="bg-white hover:bg-slate-50 border-2 border-arcus-red/30 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-md transition-all hover:shadow-xl hover:-translate-y-1 duration-300 relative overflow-hidden group">
                <div className="absolute top-0 right-0 bg-arcus-red text-white text-[8px] font-black uppercase tracking-widest px-4 py-1.5 rounded-bl-2xl">
                  FITUR CETAK RESMI
                </div>
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center text-arcus-red group-hover:scale-110 transition-transform">
                    <Printer className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      4. Cetak Skor &amp; Hasil Babak
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Cetak hasil kualifikasi (lolos 32/16/8 besar), hasil per babak eliminasi, rekap skor aduan, hingga daftar juara &amp; podium final lomba.
                    </p>
                  </div>
                </div>
                <div className="pt-8 space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPrintReportModal(true)}
                      className="flex-1 py-3 text-center bg-arcus-red hover:bg-red-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" /> Hasil &amp; Babak
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrintScoreSheetsModal(true)}
                      className="flex-1 py-3 text-center bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-4 h-4 text-amber-400" /> Lembar Skor
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBeritaAcaraModal(true)}
                    className="w-full py-3 text-center bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    <ClipboardCheck className="w-4 h-4" /> Berita Acara Perlombaan (Excel &amp; PDF)
                  </button>
                </div>
              </div>

              {/* Option 5: Bagan Eliminasi & Aduan */}
              <div className="bg-white hover:bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600">
                    <Swords className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      5. Bagan Eliminasi &amp; Aduan
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Kelola bagan gugur (bracket), shoot-off, countback, pemenang pertandingan aduan, hingga perebutan medali emas dan perunggu.
                    </p>
                  </div>
                </div>
                <div className="pt-8 flex gap-2">
                  <button
                    type="button"
                    onClick={onManageElimination}
                    className="flex-1 py-4 text-center bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95"
                  >
                    Kelola Eliminasi
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrintEliminationModal(true)}
                    className="px-3.5 py-4 text-center bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5"
                    title="Cetak Lembar Skoring Babak Aduan Fisik Lapangan"
                  >
                    <Swords className="w-3.5 h-3.5 text-purple-400" /> Lembar Aduan
                  </button>
                </div>
              </div>

              {/* Option 6: Rekapitulasi Hasil Lomba */}
              <div className="bg-white hover:bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 md:p-10 flex flex-col justify-between shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300">
                <div className="space-y-6">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                    <Trophy className="w-7 h-7" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                      6. Hasil Lomba &amp; Podium
                    </h4>
                    <p className="text-slate-800 text-xs font-semibold leading-relaxed">
                      Lihat klasemen akhir, peringkat kualifikasi lengkap dengan tie-break (6/5/X), serta daftar pemenang medali turnamen.
                    </p>
                  </div>
                </div>
                <div className="pt-8 space-y-2">
                  <button
                    type="button"
                    onClick={onManageResults}
                    className="w-full py-4 text-center bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-95"
                  >
                    Lihat Hasil &amp; Podium
                  </button>
                  {onManageMedalStandings && (
                    <button
                      type="button"
                      onClick={onManageMedalStandings}
                      className="w-full py-3.5 text-center bg-slate-900 hover:bg-slate-800 text-amber-400 font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-2"
                    >
                      <Medal className="w-4 h-4" /> Klasemen Medali (Daerah / Klub)
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ARCHERY_TIMER' && (
          <ArcheryTimerPanel tournamentName={localSettings.tournamentName} />
        )}

        {activeTab === 'CERTIFICATES_CARDS' && (() => {
          const validArchers = archers.filter(a => a && a.category !== CategoryType.OFFICIAL);
          const checkedInCount = validArchers.filter(a => Boolean(a.checkedIn) && a.status !== 'REJECTED').length;
          const allowParticipantCert = Boolean(localSettings.certificateConfig?.allowParticipantDownload);
          const certStyleLabel = (() => {
            switch (localSettings.certificateConfig?.templateStyle) {
              case 'MODERN_SPORT': return 'Modern Sport';
              case 'TRADITIONAL_HERITAGE': return 'Traditional Heritage';
              case 'MINIMAL_CLEAN': return 'Minimal Clean';
              case 'CUSTOM_BACKGROUND': return 'Blanko Kustom';
              case 'ROYAL_GOLD':
              default: return 'Royal Gold';
            }
          })();

          const handleToggleParticipantCert = async () => {
            const nextVal = !allowParticipantCert;
            const nextSettings = mergeTournamentSettings(localSettings, {
              certificateConfig: {
                ...(localSettings.certificateConfig || { templateStyle: 'ROYAL_GOLD' }),
                allowParticipantDownload: nextVal
              }
            });
            setLocalSettings(nextSettings);
            try {
              localStorage.setItem(`admin_saved_settings_${eventId}`, JSON.stringify(nextSettings));
              if (localStorage.getItem(`admin_draft_${eventId}`) || isDirty) {
                localStorage.setItem(`admin_draft_${eventId}`, JSON.stringify(nextSettings));
              }
            } catch {}
            await Promise.resolve(onSave(nextSettings));
            toast.success(
              nextVal
                ? 'Akses download E-Sertifikat mandiri peserta hadir diaktifkan.'
                : 'Akses download E-Sertifikat mandiri peserta dinonaktifkan.'
            );
          };

          return (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-6">
              <div className="bg-slate-900 text-white rounded-3xl p-7 md:p-10 border border-slate-800">
                <div className="max-w-3xl space-y-2.5">
                  <p className="text-xs font-bold text-amber-400 tracking-wide">
                    {t('admin.certsSubtitle')}
                  </p>
                  <h2 className="text-2xl md:text-3xl font-black font-oswald uppercase italic tracking-tight text-white">
                    {t('admin.certsTitle')}
                  </h2>
                  <p className="text-slate-300 text-xs md:text-sm leading-relaxed">
                    Pusat pencetakan dan desain E-Sertifikat juara maupun peserta serta Kartu Tanda Peserta (ID Card) atlet dan official.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                {/* Kartu 1: Cetak E-Sertifikat */}
                <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                        <Award className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                          Cetak E-Sertifikat
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Kustomisasi blanko, tanda tangan, nomor sertifikat, dan cetak E-Sertifikat juara podium maupun seluruh peserta (A4 Landscape).
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-600 font-medium">Desain Template Aktif</span>
                        <span className="font-bold text-slate-900">{certStyleLabel}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-600 font-medium">Peserta Hadir (Check-In)</span>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {checkedInCount} / {validArchers.length} Atlet
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <span className="text-slate-800 font-semibold block">Unduh Mandiri Peserta Hadir</span>
                          <span className="text-[11px] text-slate-500">Tampilkan tombol unduh PDF di Daftar Peserta publik</span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={allowParticipantCert}
                          onClick={handleToggleParticipantCert}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                            allowParticipantCert ? 'bg-emerald-600' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                              allowParticipantCert ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPrintCertificateModal(true)}
                    className="w-full py-3.5 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all active:scale-[0.99] flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Buka Studio &amp; Cetak E-Sertifikat</span>
                  </button>
                </div>

                {/* Kartu 2: Cetak Kartu Peserta */}
                <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                        <CreditCard className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-xl font-black font-oswald uppercase italic text-slate-900">
                          Cetak Kartu Peserta &amp; Official
                        </h3>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Atur desain ID Card, ukuran cardcase (B1–B4), foto, target &amp; sesi, serta barcode 1D / QR Code untuk cetak massal.
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-600 font-medium">Total Atlet Siap Cetak</span>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {validArchers.length} Atlet
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-600 font-medium">Total Official Siap Cetak</span>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {officials.length} Official
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-slate-600 font-medium">Standar Ukuran &amp; Barcode</span>
                        <span className="font-semibold text-slate-900">B1 · B2 · B3 · B4 / Barcode 1D &amp; QR</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onManageIdCards?.()}
                    className="w-full py-3.5 px-5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all active:scale-[0.99] flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Buka Studio &amp; Cetak Kartu Peserta</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {activeTab !== 'PARTICIPANTS' && activeTab !== 'SCORING' && activeTab !== 'ARCHERY_TIMER' && activeTab !== 'CERTIFICATES_CARDS' && (
          <form onSubmit={handleSubmit} className="space-y-16">
            {activeTab === 'INFO' && (
            <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {/* Section: Basic Identity */}
              <div className="space-y-8">
             <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                <div className={`p-2 rounded-xl ${isPractice ? 'bg-teal-50' : 'bg-red-50'}`}>
                  <Info className={`w-5 h-5 ${isPractice ? 'text-teal-600' : 'text-arcus-red'}`} />
                </div>
                <h3 className="text-xl font-black font-oswald uppercase italic text-slate-800">Identitas &amp; Info Event</h3>
             </div>
             
             <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                <div className={`${isPractice ? 'lg:col-span-3' : 'lg:col-span-2'} space-y-8`}>
                    <label className="block group">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Nama Sesi / Turnamen</span>
                      <input type="text" value={localSettings.tournamentName} onChange={e => updateSettings({ tournamentName: e.target.value })} className="mt-1 block w-full rounded-lg border-slate-200 p-3 border font-bold text-base outline-none focus:border-arcus-red transition-all text-slate-900" required />
                    </label>

                    <label className="block group">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Keterangan Singkat</span>
                      <textarea 
                        value={localSettings.description} 
                        onChange={e => updateSettings({ description: e.target.value })} 
                        className="mt-1 block w-full rounded-lg border-slate-200 p-3 border font-bold text-sm outline-none focus:border-arcus-red transition-all h-24 resize-none text-slate-900" 
                        placeholder="Deskripsi turnamen..."
                      />
                    </label>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <label className="block group md:col-span-2">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Lokasi / Nama Venue</span>
                        <input type="text" placeholder="Nama Stadion / Lapangan..." value={localSettings.location} onChange={e => updateSettings({ location: e.target.value })} className="block mt-1 w-full rounded-lg border-slate-200 p-3 border font-bold outline-none focus:border-arcus-red text-slate-900" />
                      </label>

                      <label className="block group">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 italic">Tanggal</span>
                          {localSettings.eventDate && isEventFinished({ settings: localSettings }) && (
                            <span className="text-[8px] font-black uppercase text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              Event Selesai
                            </span>
                          )}
                        </div>
                        <input type="text" placeholder="DD - DD MM YYYY" value={localSettings.eventDate} onChange={e => updateSettings({ eventDate: e.target.value })} className="block mt-1 w-full rounded-lg border-slate-200 p-3 border font-bold outline-none focus:border-arcus-red text-slate-900" />
                        {localSettings.eventDate && isEventFinished({ settings: localSettings }) && (
                          <span className="text-[8.5px] font-bold text-amber-800 mt-1 block">
                            Waktu pelaksanaan event telah berakhir. Status lomba ditandai selesai secara otomatis.
                          </span>
                        )}
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <label className="block group">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-red-600" /> Tautan / Pin Google Maps (URL / Share Link)
                          </span>
                          {(localSettings.mapsUrl || localSettings.location) && (
                            <a 
                              href={getGoogleMapsUrl(localSettings.location, localSettings.mapsUrl) || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[9px] font-black text-blue-600 hover:underline flex items-center gap-1"
                            >
                              <ExternalLink className="w-2.5 h-2.5" /> Tes Buka Peta
                            </a>
                          )}
                        </div>
                        <input 
                          type="url" 
                          placeholder="https://maps.app.goo.gl/... (atau kosongkan untuk pencarian otomatis)" 
                          value={localSettings.mapsUrl || ''} 
                          onChange={e => updateSettings({ mapsUrl: e.target.value })} 
                          className="block w-full rounded-lg border-slate-200 p-3 border font-bold text-xs outline-none focus:border-arcus-red text-slate-900" 
                        />
                        <span className="text-[9px] text-slate-500 font-medium mt-1 block">
                          Tip: Buka Google Maps di HP/Laptop &gt; Cari lokasi &gt; Klik Bagikan &gt; Salin tautan.
                        </span>
                      </label>

                      <label className="block group">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 font-sans">Jam Pelaksanaan</span>
                        <input type="text" placeholder="08:00 - Selesai" value={localSettings.executionTime || ''} onChange={e => updateSettings({ executionTime: e.target.value })} className="block mt-1 w-full rounded-lg border-slate-200 p-3 border font-bold outline-none focus:border-arcus-red text-slate-900" />
                      </label>
                    </div>

                    {!isPractice && (
                      <div className="space-y-6 pt-4 border-t border-slate-100">
                        <label className="block group">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <Clock className="w-3.5 h-3.5 text-arcus-red" />
                              <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Batas Akhir Pendaftaran Online</span>
                            </div>
                            {localSettings.registrationDeadline && (
                              <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded border ${
                                isRegistrationDeadlinePassed(localSettings.registrationDeadline)
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}>
                                {isRegistrationDeadlinePassed(localSettings.registrationDeadline) ? 'Pendaftaran Ditutup Otomatis' : 'Pendaftaran Aktif'}
                              </span>
                            )}
                          </div>
                          <input 
                            type="datetime-local" 
                            value={localSettings.registrationDeadline || ''} 
                            onChange={e => updateSettings({ registrationDeadline: e.target.value })} 
                            className="block w-full rounded-lg border-slate-200 p-3 border font-bold text-sm outline-none focus:border-arcus-red transition-all text-slate-900" 
                          />
                          {localSettings.registrationDeadline && (
                            <span className="text-[8.5px] text-slate-600 font-medium mt-1 block">
                              {isRegistrationDeadlinePassed(localSettings.registrationDeadline) ? (
                                <span className="text-rose-600 font-bold">
                                  Batas waktu telah terlewati ({safeFormatDateTime(localSettings.registrationDeadline)}). Formulir online otomatis ditutup & menolak pendaftaran baru.
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">
                                  Pendaftaran online otomatis ditutup pada {safeFormatDateTime(localSettings.registrationDeadline)}.
                                </span>
                              )}
                            </span>
                          )}
                        </label>

                        <label className="block group">
                          <div className="flex items-center gap-2 mb-1">
                            <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Link WhatsApp Group Peserta</span>
                          </div>
                          <input 
                            type="url" 
                            placeholder="https://chat.whatsapp.com/..."
                            value={localSettings.waGroupLink || ''} 
                            onChange={e => updateSettings({ waGroupLink: e.target.value })} 
                            className="block w-full rounded-lg border-slate-200 p-3 border font-bold text-sm outline-none focus:border-emerald-500 transition-all text-slate-900" 
                          />
                          <p className="mt-1.5 text-[8px] font-bold text-slate-700 uppercase tracking-wider italic">
                            * Link ini akan ditampilkan kepada peserta setelah berhasil mendaftar.
                          </p>
                        </label>

                        <label className="block group">
                          <div className="flex items-center gap-2 mb-1">
                            <Phone className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Nomor WhatsApp Panitia / Hotline Lomba</span>
                          </div>
                          <input 
                            type="text" 
                            placeholder="Contoh: 081234567890 atau 6281234567890"
                            value={localSettings.contactPhone || ''} 
                            onChange={e => updateSettings({ contactPhone: e.target.value })} 
                            className="block w-full rounded-lg border-slate-200 p-3 border font-bold text-sm outline-none focus:border-emerald-500 transition-all text-slate-900 font-mono" 
                          />
                          <p className="mt-1.5 text-[8px] font-bold text-slate-700 uppercase tracking-wider italic">
                            * Tombol "Hubungi Panitia" pada Start List dan Halaman Lomba akan langsung membuka WhatsApp ke nomor panitia ini.
                          </p>
                        </label>
                      </div>
                    )}

                    {/* Mode Toggle */}
                    <div className="pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-100 border-l-4 border-l-arcus-red">
                        <div className="flex items-center gap-4">
                          <div className={`p-2 rounded-lg ${localSettings.isPractice ? 'bg-teal-100 text-teal-600' : 'bg-amber-100 text-amber-600'}`}>
                            {localSettings.isPractice ? <Zap className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
                          </div>
                          <div>
                            <p className="text-[10px] font-black uppercase text-slate-900 leading-none">Mode Turnamen</p>
                            <p className="text-[8px] font-bold text-slate-700 uppercase mt-1">
                              {localSettings.isPractice ? 'Latihan' : 'Turnamen'}
                            </p>
                          </div>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => {
                            const next = !localSettings.isPractice;
                            const msg = next 
                              ? "Ubah ke Mode Latihan? Fitur pendaftaran online akan dinonaktifkan." 
                              : "Ubah ke Mode Turnamen? Fitur pendaftaran online akan diaktifkan.";
                            setShowModeConfirm({ isOpen: true, next, msg });
                          }}
                          className="transition-all active:scale-90"
                        >
                           {!localSettings.isPractice ? <ToggleRight className="w-10 h-10 text-arcus-red" /> : <ToggleLeft className="w-10 h-10 text-slate-600" />}
                        </button>
                      </div>
                    </div>
                </div>

                {!isPractice && (
                  <div className="space-y-6">
                    {/* Kebijakan KTA Peserta */}
                    <div className="bg-slate-50 p-6 rounded-[2rem] border border-slate-200 space-y-4">
                       <div className="flex items-center justify-between">
                         <p className="text-[10px] font-black text-slate-700 uppercase tracking-[0.2em]">Syarat Nomor KTA</p>
                         <span className={`text-[8px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                           localSettings.requireKta 
                             ? 'bg-amber-100 text-amber-800 border-amber-300' 
                             : 'bg-slate-200 text-slate-700 border-slate-300'
                         }`}>
                           {localSettings.requireKta ? 'Wajib KTA' : 'Tidak Wajib'}
                         </span>
                       </div>

                       <p className="text-[9px] text-slate-600 font-bold leading-relaxed">
                         Pilih apakah atlet wajib menyertakan nomor KTA saat mendaftar (Event Resmi) atau bisa mengabaikan kolom nomor KTA (Latber / Open / Bebas). Khusus official/pendamping keluarga atlet otomatis dibebaskan dari kewajiban KTA.
                       </p>

                       <div className="grid grid-cols-1 gap-2.5 pt-1">
                         {/* Tombol: Wajib isi Nomer KTA */}
                         <button
                           type="button"
                           onClick={() => updateSettings({ requireKta: true })}
                           className={`p-3.5 rounded-2xl border text-left transition-all relative flex flex-col justify-between ${
                             localSettings.requireKta
                               ? 'bg-arcus-red text-white border-arcus-red shadow-lg shadow-arcus-red/25 ring-2 ring-arcus-red/20'
                               : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-100/60'
                           }`}
                         >
                           <div className="flex items-center justify-between gap-2 mb-1">
                             <div className="flex items-center gap-2">
                               <ShieldCheck className={`w-4 h-4 ${localSettings.requireKta ? 'text-white' : 'text-arcus-red'}`} />
                               <span className="text-[10.5px] font-black uppercase tracking-tight">Wajib isi Nomer KTA</span>
                             </div>
                             {localSettings.requireKta && <Check className="w-4 h-4 text-white shrink-0" />}
                           </div>
                           <p className={`text-[8.5px] leading-tight ${localSettings.requireKta ? 'text-red-100 font-medium' : 'text-slate-500 font-medium'}`}>
                             Event Resmi / Kejuaraan Tertutup. Peserta wajib mengisi nomor KTA pada menu input pendaftaran.
                           </p>
                         </button>

                         {/* Tombol: Tidak wajib isi nomer KTA */}
                         <button
                           type="button"
                           onClick={() => updateSettings({ requireKta: false })}
                           className={`p-3.5 rounded-2xl border text-left transition-all relative flex flex-col justify-between ${
                             !localSettings.requireKta
                               ? 'bg-slate-900 text-white border-slate-900 shadow-lg shadow-slate-900/25 ring-2 ring-slate-900/20'
                               : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-100/60'
                           }`}
                         >
                           <div className="flex items-center justify-between gap-2 mb-1">
                             <div className="flex items-center gap-2">
                               <Zap className={`w-4 h-4 ${!localSettings.requireKta ? 'text-white' : 'text-slate-600'}`} />
                               <span className="text-[10.5px] font-black uppercase tracking-tight">Tidak wajib isi nomer KTA</span>
                             </div>
                             {!localSettings.requireKta && <Check className="w-4 h-4 text-white shrink-0" />}
                           </div>
                           <p className={`text-[8.5px] leading-tight ${!localSettings.requireKta ? 'text-slate-300 font-medium' : 'text-slate-500 font-medium'}`}>
                             Event Tidak Resmi / Latber / Open. Peserta bisa mengabaikan kolom nomor KTA saat mendaftar.
                           </p>
                         </button>
                       </div>
                    </div>
                  </div>
                )}
             </div>
          </div>

          {/* Section: Media & Documents */}
          {!isPractice && (
            <div className="space-y-8 animate-in fade-in">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-4">
                  <div className="p-2 bg-blue-50 rounded-lg">
                    <ImageIcon className="w-5 h-5 text-blue-600" />
                  </div>
                  <h3 className="text-xl font-black font-oswald uppercase text-slate-800 italic">Media & Publikasi</h3>
                </div>
                <button 
                  type="button"
                  onClick={() => setShowUploadGuide(!showUploadGuide)}
                  className="flex items-center gap-2 text-blue-600 text-[9px] font-black uppercase tracking-widest hover:underline"
                >
                  <HelpCircle className="w-3.5 h-3.5" /> Cara Upload
                </button>
              </div>

              {showUploadGuide && (
                <div className="bg-blue-50 border-l-4 border-blue-400 p-6 space-y-4 animate-in slide-in-from-top-4">
                  <h4 className="font-black text-blue-900 uppercase text-xs">Langkah Mendapatkan Link Gambar:</h4>
                  <ol className="text-xs text-blue-700 space-y-2 list-decimal pl-4 font-medium italic">
                    <li><strong>Google Drive:</strong> Upload file gambar ke Google Drive Anda, klik kanan &gt; Bagikan (Share) &gt; Setel ke "Siapa saja yang memiliki link" (Anyone with link), lalu salin link-nya dan tempelkan langsung di bawah ini.</li>
                    <li><strong>Imgur / Postimages:</strong> Upload foto pamflet dari HP/Komputer Anda ke Imgur.com atau Postimages.org, lalu salin "Direct Link" (link berakhiran .jpg, .jpeg, atau .png) dan tempel di bawah.</li>
                  </ol>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                <div className="space-y-6">
                   <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Gambar Pamflet / Poster Turnamen</span>
                        <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          Muncul Otomatis di WA & Medsos
                        </span>
                      </div>
                      
                      {/* URL input */}
                      <div className="relative">
                        <ImageIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                        <input 
                          type="url" 
                          placeholder="Salin link Google Drive atau URL gambar pamflet..."
                          value={localSettings.pamphletUrl || ''} 
                          onChange={e => updateSettings({ pamphletUrl: resolveGoogleDriveUrl(e.target.value) })} 
                          className="w-full pl-10 pr-5 py-3 bg-white border border-slate-200 rounded-lg font-bold text-sm outline-none focus:border-arcus-red transition-all" 
                        />
                      </div>

                      {/* Clear Pamphlet URL button */}
                      {localSettings.pamphletUrl && (
                        <div className="flex items-center justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => updateSettings({ pamphletUrl: '' })}
                            className="px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-all"
                          >
                            Hapus Pamflet
                          </button>
                        </div>
                      )}

                      <p className="text-[10px] text-slate-500 italic leading-relaxed pt-1">
                        *Gambar pamflet ini akan otomatis dimuat sebagai cover banner dan preview card di WhatsApp saat Anda membagikan link turnamen.
                      </p>
                   </div>

                   <label className="block group">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Link Technical Hand Book (THB / PDF URL)</span>
                      <div className="relative mt-2">
                        <FileText className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                        <input 
                          type="url" 
                          placeholder="https://drive.google.com/your-pdf"
                          value={localSettings.thbUrl || ''} 
                          onChange={e => updateSettings({ thbUrl: e.target.value })} 
                          className="w-full pl-10 pr-5 py-3 bg-white border border-slate-200 rounded-lg font-bold text-sm outline-none focus:border-arcus-red transition-all" 
                        />
                      </div>
                   </label>
                </div>

                 <div className="bg-slate-900 border border-slate-800 p-4 flex flex-col items-center justify-center gap-4 min-h-[300px] overflow-hidden relative group">
                   {localSettings?.pamphletUrl ? (
                     <div className="relative w-full h-full flex items-center justify-center">
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.pamphletUrl)} 
                          alt="" 
                          className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-110"
                        />
                        <div className="relative z-10 p-6 flex flex-col items-center gap-4">
                           <p className="text-[9px] font-black text-white/90 uppercase tracking-[0.3em]">Live Preview</p>
                           <img 
                            src={resolveGoogleDriveUrl(localSettings.pamphletUrl)} 
                            alt="Preview" 
                            className="max-h-72 object-contain rounded-xl shadow-2xl border-4 border-white/10" 
                           />
                        </div>
                     </div>
                   ) : (
                     <div className="text-center space-y-4 text-slate-700">
                        <div className="p-8 bg-white/5 rounded-full border border-white/5">
                           <ImageIcon className="w-16 h-16 mx-auto opacity-10" />
                        </div>
                        <p className="text-[10px] font-black uppercase italic tracking-[0.2em]">Belum Ada Preview Pamflet</p>
                     </div>
                   )}
                </div>
              </div>

              {/* Multi-Logo Official Branding for Printed Documents */}
              <div className="pt-8 border-t border-slate-200 space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
                      <Award className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-black font-oswald uppercase italic text-slate-800">
                        Logo Resmi Dokumen Cetak (Multi-Logo INORGA / World Archery)
                      </h4>
                      <p className="text-[10px] text-slate-600 font-semibold">
                        Gunakan tautan Google Drive atau URL gambar (.png transparan disarankan) agar penyimpanan tetap 0 KB dan hasil cetak scoresheet/dokumen beresolusi tinggi.
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 bg-slate-100 text-slate-700 rounded-full text-[9px] font-black uppercase tracking-wider hidden sm:inline-block">
                    Standar Kop 3 Titik
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Logo 1: Event / Tournament Logo */}
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest">
                        Logo 1: Event / Turnamen (Utama)
                      </span>
                      <span className="text-[8px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded uppercase">
                        Kiri Atas
                      </span>
                    </div>
                    <input 
                      type="url" 
                      placeholder="Link Google Drive / URL Logo Event..."
                      value={localSettings.logoUrl || ''} 
                      onChange={e => updateSettings({ logoUrl: resolveGoogleDriveUrl(e.target.value) })} 
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs outline-none focus:border-arcus-red transition-all" 
                    />
                    {localSettings.logoUrl && (
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => updateSettings({ logoUrl: '' })} className="text-[9px] font-bold text-red-600 hover:underline">Hapus</button>
                      </div>
                    )}
                    <div className="h-16 bg-white rounded-xl border border-dashed border-slate-300 flex items-center justify-center p-2">
                      {localSettings.logoUrl ? (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.logoUrl)} 
                          alt="Logo Event" 
                          className="h-12 max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-[9px] text-slate-600 font-bold uppercase italic">Belum Ada Logo Event</span>
                      )}
                    </div>
                  </div>

                  {/* Logo 2: LOGO INORGA */}
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest">
                        Logo 2: LOGO INORGA
                      </span>
                      <span className="text-[8px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded uppercase">
                        Kanan Atas
                      </span>
                    </div>
                    <input 
                      type="url" 
                      placeholder="Link Google Drive / URL Logo INORGA..."
                      value={localSettings.secondaryLogoUrl || ''} 
                      onChange={e => updateSettings({ secondaryLogoUrl: resolveGoogleDriveUrl(e.target.value) })} 
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs outline-none focus:border-blue-600 transition-all" 
                    />
                    {localSettings.secondaryLogoUrl && (
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => updateSettings({ secondaryLogoUrl: '' })} className="text-[9px] font-bold text-red-600 hover:underline">Hapus</button>
                      </div>
                    )}
                    <div className="h-16 bg-white rounded-xl border border-dashed border-slate-300 flex items-center justify-center p-2">
                      {localSettings.secondaryLogoUrl ? (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.secondaryLogoUrl)} 
                          alt="Logo INORGA" 
                          className="h-12 max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-[9px] text-slate-600 font-bold uppercase italic">Belum Ada Logo INORGA</span>
                      )}
                    </div>
                  </div>

                  {/* Logo 3: Host Club / Organizer Logo */}
                  <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest">
                        Logo 3: Klub Penyelenggara / Tuan Rumah
                      </span>
                      <span className="text-[8px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded uppercase">
                        Kiri Pendamping
                      </span>
                    </div>
                    <input 
                      type="url" 
                      placeholder="Link Google Drive / URL Logo Klub..."
                      value={localSettings.clubLogoUrl || ''} 
                      onChange={e => updateSettings({ clubLogoUrl: resolveGoogleDriveUrl(e.target.value) })} 
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs outline-none focus:border-emerald-600 transition-all" 
                    />
                    {localSettings.clubLogoUrl && (
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => updateSettings({ clubLogoUrl: '' })} className="text-[9px] font-bold text-red-600 hover:underline">Hapus</button>
                      </div>
                    )}
                    <div className="h-16 bg-white rounded-xl border border-dashed border-slate-300 flex items-center justify-center p-2">
                      {localSettings.clubLogoUrl ? (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.clubLogoUrl)} 
                          alt="Logo Klub" 
                          className="h-12 max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-[9px] text-slate-600 font-bold uppercase italic">Belum Ada Logo Klub</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Simulated Print Kop Document Preview */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-[9px] font-black text-white/80 uppercase tracking-widest flex items-center gap-1.5">
                      <Printer className="w-3.5 h-3.5 text-amber-400" />
                      Simulasi Kop Dokumen Cetak (Scoresheet, Hasil Lomba & Data Peserta)
                    </span>
                    <span className="text-[8px] font-mono text-slate-400">Ukuran A4 Standar</span>
                  </div>

                  {/* Document Header Representation */}
                  <div className="bg-white text-slate-900 p-4 rounded-xl border-2 border-slate-800 shadow-sm flex items-center justify-between gap-3">
                    {/* Left: Event + Club */}
                    <div className="flex items-center gap-2 max-w-[150px]">
                      {localSettings.logoUrl ? (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.logoUrl)} 
                          alt="Event Logo" 
                          className="h-10 max-w-[65px] object-contain" 
                          referrerPolicy="no-referrer" 
                        />
                      ) : (
                        <div className="w-9 h-9 rounded bg-red-50 border border-red-200 flex items-center justify-center text-[7px] font-black text-red-600 text-center leading-none">
                          LOGO EVENT
                        </div>
                      )}

                      {localSettings.clubLogoUrl && (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.clubLogoUrl)} 
                          alt="Club Logo" 
                          className="h-9 max-w-[55px] object-contain" 
                          referrerPolicy="no-referrer" 
                        />
                      )}
                    </div>

                    {/* Center: Tournament Info */}
                    <div className="text-center flex-1 min-w-0 px-2">
                      <p className="text-[7.5px] font-black uppercase text-red-600 tracking-widest leading-none">
                        DOKUMEN RESMI TURNAMEN
                      </p>
                      <h5 className="text-xs sm:text-sm font-black font-oswald uppercase truncate text-slate-900 mt-0.5">
                        {localSettings.tournamentName || 'NAMA TURNAMEN'}
                      </h5>
                      <p className="text-[8px] font-bold text-slate-500 uppercase">
                        {localSettings.eventDate || 'Tanggal'} • {localSettings.location || 'Lokasi'}
                      </p>
                    </div>

                    {/* Right: INORGA + Arcus */}
                    <div className="flex items-center gap-2 max-w-[150px] justify-end">
                      {localSettings.secondaryLogoUrl && (
                        <img 
                          src={resolveGoogleDriveUrl(localSettings.secondaryLogoUrl)} 
                          alt="Logo INORGA" 
                          className="h-9 max-w-[55px] object-contain" 
                          referrerPolicy="no-referrer" 
                        />
                      )}
                      <div className="w-8 h-8 rounded bg-slate-900 text-white flex items-center justify-center text-[7px] font-black tracking-tighter">
                        ARCUS
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

            </div>
          )}

          {activeTab === 'CATEGORIES' && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Section: Pengaturan Kapasitas Bantalan */}
            <div className="space-y-6">
              <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                <div className="p-2.5 rounded-xl bg-purple-50">
                  <Layers className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-oswald uppercase italic text-slate-800">Pengaturan Kapasitas Bantalan</h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Atur jumlah bantalan lapangan &amp; kapasitas pemanah per target face (pembagian nomor bantalan diatur panitia di daftar peserta)</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                <label className="block group">
                  <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Total Bantalan</span>
                  <input type="number" value={localSettings.totalTargets} onChange={e => updateSettings({ totalTargets: parseInt(e.target.value) || 1 })} className="block mt-1 w-full rounded-lg border-slate-200 p-3 border font-bold outline-none focus:border-arcus-red text-slate-900 tabular-nums" min="1" />
                </label>

                <label className="block group">
                  <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 italic">Archer per Target Face</span>
                  <input
                    type="number"
                    value={localSettings.archersPerTarget || 2}
                    onChange={e => {
                      const val = Math.min(4, Math.max(1, parseInt(e.target.value) || 1));
                      updateSettings({ archersPerTarget: val });
                    }}
                    className="block mt-1 w-full rounded-lg border-slate-200 p-3 border font-bold outline-none focus:border-arcus-red text-slate-900 tabular-nums"
                    min="1"
                    max="4"
                  />
                </label>
              </div>
            </div>

          {/* Section: Event Archery Mode & Modern WA Builder */}
          {!isPractice && (() => {
            const currentArcheryType: TournamentArcheryType = localSettings.archeryType === 'MODERN_WA' ? 'MODERN_WA' : 'TRADITIONAL';
            const modernConf: ModernTournamentConfig = localSettings.modernConfig || getDefaultModernTournamentConfig();

            const updateModernConf = (patch: Partial<ModernTournamentConfig>) => {
              setLocalSettings(prev => {
                const prevConf = prev.modernConfig || getDefaultModernTournamentConfig();
                const nextConf = { ...prevConf, ...patch };

                if (prev.archeryType !== 'MODERN_WA') {
                  return { ...prev, modernConfig: nextConf };
                }

                const prevOverride = prevConf.customDistanceOverride?.trim();
                const clearedOverride =
                  patch.customDistanceOverride !== undefined &&
                  patch.customDistanceOverride.trim() === '';

                const cleanedExisting: Record<string, CategoryConfig> = {};
                Object.entries(prev.categoryConfigs || {}).forEach(([k, v]) => {
                  if (!v) return;
                  if (clearedOverride && prevOverride && v.distance === prevOverride && v.waDefaultDistance) {
                    cleanedExisting[k] = { ...v, distance: v.waDefaultDistance };
                  } else {
                    cleanedExisting[k] = v;
                  }
                });

                const nextConfigs = generateModernCategoryConfigs(nextConf, cleanedExisting);
                return {
                  ...prev,
                  modernConfig: nextConf,
                  categoryConfigs: nextConfigs,
                  ...(patch.isIndoor !== undefined
                    ? {
                        totalArrows: nextConf.isIndoor ? 30 : 72,
                        arrowsPerEnd: nextConf.isIndoor ? 3 : 6,
                        totalEnds: nextConf.isIndoor ? 10 : 12
                      }
                    : {})
                };
              });
              setIsDirty(true);
            };

            const toggleDivision = (div: ModernDivision) => {
              const exists = modernConf.divisions.includes(div);
              const nextDivs = exists
                ? modernConf.divisions.filter(d => d !== div)
                : [...modernConf.divisions, div];
              if (nextDivs.length === 0) {
                toast.error('Pilih minimal 1 divisi panahan.');
                return;
              }
              updateModernConf({ divisions: nextDivs });
            };

            const toggleAgeClass = (age: ModernAgeClass) => {
              const normalizedAges: ModernAgeClass[] = Array.from(
                new Set((modernConf.ageClasses || []).map(a => ((a as string) === 'U9' ? 'U10' : a)))
              );
              const exists = normalizedAges.includes(age);
              const nextAges = exists
                ? normalizedAges.filter(a => a !== age)
                : [...normalizedAges, age];
              if (nextAges.length === 0) {
                toast.error('Pilih minimal 1 kelompok usia.');
                return;
              }
              updateModernConf({ ageClasses: nextAges });
            };

            const handleApplyModernPreset = () => {
              const generated = generateModernCategoryConfigs(modernConf, localSettings.categoryConfigs);
              // Keep non-WA custom categories if organizer intentionally added any
              const nextConfigs: Record<string, CategoryConfig> = {};
              Object.entries(localSettings.categoryConfigs || {}).forEach(([k, v]) => {
                if (v?.isCustom || k === CategoryType.OFFICIAL) {
                  nextConfigs[k] = v;
                }
              });
              Object.assign(nextConfigs, generated);
              updateSettings({
                archeryType: 'MODERN_WA',
                modernConfig: modernConf,
                categoryConfigs: nextConfigs,
                totalArrows: modernConf.isIndoor ? 30 : 72,
                arrowsPerEnd: modernConf.isIndoor ? 3 : 6,
                totalEnds: modernConf.isIndoor ? 10 : 12
              });
              toast.success(`Berhasil menerapkan ${Object.keys(generated).length} kategori Modern Archery (Standar World Archery).`);
            };

            const tradConf: TraditionalTournamentConfig = localSettings.traditionalConfig || getDefaultTraditionalTournamentConfig();

            const updateTraditionalConf = (patch: Partial<TraditionalTournamentConfig>) => {
              setLocalSettings(prev => {
                const prevConf = prev.traditionalConfig || getDefaultTraditionalTournamentConfig();
                const nextConf: TraditionalTournamentConfig = {
                  ...prevConf,
                  ...patch
                };
                return {
                  ...prev,
                  traditionalConfig: nextConf
                };
              });
              setIsDirty(true);
            };

            const toggleTraditionalDivision = (div: TraditionalDivision) => {
              const currentDivs = tradConf.divisions || ['GROUND'];
              const exists = currentDivs.includes(div);
              const nextDivs = exists
                ? currentDivs.filter(d => d !== div)
                : [...currentDivs, div];
              if (nextDivs.length === 0) {
                toast.error('Pilih minimal 1 divisi Tradisional Archery.');
                return;
              }
              updateTraditionalConf({
                divisions: nextDivs,
                includeGroundCategories: nextDivs.includes('GROUND'),
                includeHbaCategories: nextDivs.includes('HBA'),
                includeJemparingCategories: nextDivs.includes('JEMPARING')
              });
            };

            const handleApplyTraditionalPreset = () => {
              const generated = generateTraditionalCategoryConfigs(tradConf, localSettings.categoryConfigs);
              const nextConfigs: Record<string, CategoryConfig> = {};
              // Pertahankan kategori kustom & official yang sudah dibuat panitia
              Object.entries(localSettings.categoryConfigs || {}).forEach(([k, v]) => {
                if (v?.isCustom || k === CategoryType.OFFICIAL) {
                  nextConfigs[k] = v;
                }
              });
              Object.assign(nextConfigs, generated);
              updateSettings({
                archeryType: 'TRADITIONAL',
                traditionalConfig: tradConf,
                categoryConfigs: nextConfigs
              });
              toast.success(`Standar kategori ${tradConf.divisions.join(', ')} berhasil dimuat (${Object.keys(generated).length} kategori) dan tetap bebas diedit.`);
            };

            const handleSwitchArcheryMode = (targetMode: TournamentArcheryType) => {
              if (targetMode === currentArcheryType) return;
              if (targetMode === 'MODERN_WA') {
                const nextConf = localSettings.modernConfig || getDefaultModernTournamentConfig();
                const hasExistingModern = Object.keys(localSettings.categoryConfigs || {}).some(k => k.startsWith('WA_'));
                const nextConfigs = hasExistingModern
                  ? localSettings.categoryConfigs
                  : generateModernCategoryConfigs(nextConf, localSettings.categoryConfigs);
                updateSettings({
                  archeryType: 'MODERN_WA',
                  modernConfig: nextConf,
                  categoryConfigs: nextConfigs
                });
                toast.success('Mode event dialihkan ke Modern Archery (Standar World Archery).');
              } else {
                const nextTradConf = localSettings.traditionalConfig || getDefaultTraditionalTournamentConfig();
                const existingCats = Object.keys(localSettings.categoryConfigs || {}).filter(k => !k.startsWith('WA_'));
                const nextConfigs = existingCats.length > 0
                  ? localSettings.categoryConfigs
                  : generateTraditionalCategoryConfigs(nextTradConf, localSettings.categoryConfigs);
                updateSettings({
                  archeryType: 'TRADITIONAL',
                  traditionalConfig: nextTradConf,
                  categoryConfigs: nextConfigs
                });
                toast.success('Mode event dialihkan ke Tradisional Archery (Ground, HBA Berkuda, Jemparing).');
              }
            };

            return (
              <div className="space-y-6">
                <div className="bg-white rounded-[2rem] border border-slate-200 p-6 md:p-8 shadow-sm space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div className="flex items-start gap-3">
                      <div className={`p-2.5 rounded-xl ${currentArcheryType === 'MODERN_WA' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>
                        <Scale className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg md:text-xl font-black font-oswald uppercase italic text-slate-900">
                          Jenis Panahan &amp; Regulasi Turnamen
                        </h3>
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                          {currentArcheryType === 'MODERN_WA'
                            ? 'Modern Archery: Aturan World Archery (Set System/Compound, 10+X/X, Shoot-Off, Auto-BYE) terkunci otomatis.'
                            : 'Tradisional Archery: Terbuka untuk semua gaya (Ground, Jemparing, & HBA Modular Nasional + IHAA), seluruh kategori tetap dapat diedit.'}
                        </p>
                      </div>
                    </div>

                    <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0 self-start">
                      <button
                        type="button"
                        onClick={() => handleSwitchArcheryMode('MODERN_WA')}
                        className={`px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                          currentArcheryType === 'MODERN_WA'
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        1. Modern Archery (WA)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchArcheryMode('TRADITIONAL')}
                        className={`px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                          currentArcheryType === 'TRADITIONAL'
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        2. Tradisional Archery
                      </button>
                    </div>
                  </div>

                  {currentArcheryType === 'MODERN_WA' && (
                    <div className="space-y-6 bg-slate-50 p-5 md:p-6 rounded-2xl border border-slate-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                        <div>
                          <h4 className="text-sm font-black font-oswald uppercase italic text-slate-900">
                            Builder Divisi, Kategori Usia &amp; Beregu Modern Archery
                          </h4>
                          <p className="text-[10px] font-semibold text-slate-600">
                            Pilih divisi, kelas usia, nomor beregu, serta jarak lapangan (Default WA atau Indoor/Kustom).
                          </p>
                        </div>
                        <span className="px-2.5 py-1 bg-sky-100 text-sky-900 border border-sky-200 rounded text-[9px] font-black uppercase tracking-wider self-start">
                          <Lock className="w-3 h-3 inline mr-1 -mt-0.5" /> Regulasi WA Terkunci
                        </span>
                      </div>

                      {/* 1. Pilih Divisi */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                          1. Divisi yang Dipertandingkan:
                        </span>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                          {(Object.keys(MODERN_DIVISION_LABELS) as ModernDivision[]).map(div => {
                            const selected = modernConf.divisions.includes(div);
                            return (
                              <button
                                key={div}
                                type="button"
                                onClick={() => toggleDivision(div)}
                                className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                                  selected
                                    ? 'bg-sky-600 border-sky-700 text-white shadow-sm'
                                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <div>
                                  <p className="text-xs font-black uppercase">{MODERN_DIVISION_LABELS[div]}</p>
                                  <p className={`text-[9px] font-semibold ${selected ? 'text-sky-100' : 'text-slate-500'}`}>
                                    {div === 'COMPOUND' ? 'Aduan: Total Skor (50m)' : 'Aduan: Set System 2-1-0'}
                                  </p>
                                </div>
                                <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${selected ? 'bg-white text-sky-700' : 'bg-slate-100 text-slate-400'}`}>
                                  <Check className="w-3.5 h-3.5" />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 2. Pilih Kategori Usia */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                          2. Kelompok Usia yang Dipertandingkan:
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {(Object.keys(MODERN_AGE_LABELS) as ModernAgeClass[]).map(age => {
                            const selected =
                              modernConf.ageClasses.includes(age) ||
                              (age === 'U10' && (modernConf.ageClasses as string[]).includes('U9'));
                            return (
                              <button
                                key={age}
                                type="button"
                                onClick={() => toggleAgeClass(age)}
                                className={`px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                                  selected
                                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span>{MODERN_AGE_LABELS[age]}</span>
                                {selected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 3. Format Pertandingan (Individual, Beregu Putra/Putri, Mixed Team) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                            3. Nomor Pertandingan (Perorangan &amp; Beregu):
                          </span>
                          <div className="space-y-2">
                            <label className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-slate-300">
                              <div>
                                <p className="text-xs font-black text-slate-900 uppercase">Perorangan Putra &amp; Putri</p>
                                <p className="text-[9px] text-slate-500 font-semibold">Nomor individu standar (Target 6 poin untuk Set System)</p>
                              </div>
                              <input
                                type="checkbox"
                                checked={modernConf.includeIndividual}
                                onChange={e => updateModernConf({ includeIndividual: e.target.checked })}
                                className="w-4 h-4 accent-sky-600"
                              />
                            </label>
                            <label className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-slate-300">
                              <div>
                                <p className="text-xs font-black text-slate-900 uppercase">Beregu Putra &amp; Beregu Putri (Team 3 Atlet)</p>
                                <p className="text-[9px] text-slate-500 font-semibold">Tim 3 pemanah putra / 3 pemanah putri (Set System target 5 poin)</p>
                              </div>
                              <input
                                type="checkbox"
                                checked={Boolean(modernConf.includeTeamPutraPutri)}
                                onChange={e => updateModernConf({ includeTeamPutraPutri: e.target.checked })}
                                className="w-4 h-4 accent-sky-600"
                              />
                            </label>
                            <label className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-slate-300">
                              <div>
                                <p className="text-xs font-black text-slate-900 uppercase">Beregu Campuran (Mixed Team: 1 Pa + 1 Pi)</p>
                                <p className="text-[9px] text-slate-500 font-semibold">Pasangan 1 pemanah putra &amp; 1 pemanah putri (Set System target 5 poin)</p>
                              </div>
                              <input
                                type="checkbox"
                                checked={modernConf.includeMixedTeam}
                                onChange={e => updateModernConf({ includeMixedTeam: e.target.checked })}
                                className="w-4 h-4 accent-sky-600"
                              />
                            </label>
                          </div>
                        </div>

                        {/* 4. Sumber Tim & Fleksibilitas Jarak Lapangan */}
                        <div className="space-y-4">
                          {(modernConf.includeTeamPutraPutri || modernConf.includeMixedTeam) && (
                            <div className="space-y-1.5">
                              <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                                4. Sumber Tim Beregu &amp; Campuran:
                              </span>
                              <select
                                value={modernConf.teamSource || 'REGISTERED_TEAM'}
                                onChange={e => updateModernConf({ teamSource: e.target.value as ModernTeamSource })}
                                className="w-full p-3 bg-white border border-slate-200 rounded-xl text-xs font-black text-slate-900 focus:border-sky-600 outline-none"
                              >
                                {(Object.keys(MODERN_TEAM_SOURCE_LABELS) as ModernTeamSource[]).map(src => (
                                  <option key={src} value={src}>{MODERN_TEAM_SOURCE_LABELS[src]}</option>
                                ))}
                              </select>
                              <p className="text-[9px] text-slate-600 font-semibold">
                                {(modernConf.teamSource || 'REGISTERED_TEAM') === 'REGISTERED_TEAM'
                                  ? 'Peserta mendaftarkan tim beregu lewat tab Pendaftaran Khusus Beregu.'
                                  : 'Tim dibentuk otomatis dari gabungan skor kualifikasi 3/2 pemanah terbaik per Klub/Daerah.'}
                              </p>
                            </div>
                          )}

                          <div className="space-y-2 p-3.5 bg-white rounded-xl border border-slate-200">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                              Pengaturan Jarak &amp; Lapangan (Indoor / Keterbatasan Lahan):
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => updateModernConf({ isIndoor: false })}
                                className={`py-2 px-3 rounded-lg text-[10px] font-black uppercase border transition-all ${
                                  !modernConf.isIndoor
                                    ? 'bg-slate-900 border-slate-900 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                              >
                                Outdoor (Standar WA)
                              </button>
                              <button
                                type="button"
                                onClick={() => updateModernConf({ isIndoor: true })}
                                className={`py-2 px-3 rounded-lg text-[10px] font-black uppercase border transition-all ${
                                  modernConf.isIndoor
                                    ? 'bg-sky-600 border-sky-700 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                              >
                                Indoor (18m / 12m)
                              </button>
                            </div>
                            <label className="block space-y-1 pt-1">
                              <span className="text-[9px] font-bold text-slate-600 uppercase">
                                Kolom Jarak Kustom Massal (Kosong = Gunakan Default WA):
                              </span>
                              <input
                                type="text"
                                value={modernConf.customDistanceOverride || ''}
                                onChange={e => updateModernConf({ customDistanceOverride: e.target.value })}
                                placeholder="Kosong = Default WA (contoh isi: 18m / 25m / 30m)"
                                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:border-sky-600 outline-none"
                              />
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                        <p className="text-[10px] font-semibold text-slate-600">
                          Setiap divisi, usia, atau nomor yang diaktifkan/dinonaktifkan otomatis memperbarui daftar kategori di bawah. Jangan lupa klik <strong>Simpan Konfigurasi</strong> untuk menyimpan ke server.
                        </p>
                        <button
                          type="button"
                          onClick={handleApplyModernPreset}
                          className="px-5 py-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all shrink-0"
                        >
                          <Zap className="w-4 h-4" />
                          <span>Sinkronkan Ulang Kategori Modern</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {currentArcheryType === 'TRADITIONAL' && (
                    <div className="space-y-6 bg-slate-50 p-5 md:p-6 rounded-2xl border border-slate-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                        <div>
                          <h4 className="text-sm font-black font-oswald uppercase italic text-slate-900">
                            Builder Tradisional Archery · Ground · HBA (Nasional + IHAA) · Jemparing
                          </h4>
                          <p className="text-[10px] font-semibold text-slate-600">
                            Pilih divisi yang dipertandingkan, muat standar kategori nasional secara otomatis, lalu bebas ubah jarak, panah, rambahan, target, atau rule-engine HBA per kategori.
                          </p>
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 self-start">
                          Standar Default · Tetap Dapat Diedit
                        </span>
                      </div>

                      {/* 1. Pilih Divisi Tradisional */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                          1. Divisi Tradisional yang Dibuka:
                        </span>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {(['GROUND', 'HBA', 'JEMPARING'] as TraditionalDivision[]).map((divKey) => {
                            const meta = TRADITIONAL_DIVISION_META[divKey];
                            const selected = (tradConf.divisions || ['GROUND']).includes(divKey);
                            return (
                              <button
                                key={divKey}
                                type="button"
                                onClick={() => toggleTraditionalDivision(divKey)}
                                className={`p-3.5 rounded-xl border text-left transition-all flex items-start justify-between gap-2 ${
                                  selected
                                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                                }`}
                              >
                                <div className="space-y-1">
                                  <p className="text-xs font-black uppercase tracking-wide">{meta.label}</p>
                                  <p className={`text-[10px] font-semibold ${selected ? 'text-amber-300' : 'text-slate-500'}`}>
                                    {meta.authorityLabel}
                                  </p>
                                  <p className={`text-[10px] leading-snug ${selected ? 'text-slate-300' : 'text-slate-600'}`}>
                                    {meta.description}
                                  </p>
                                </div>
                                <div className={`w-5 h-5 rounded flex items-center justify-center shrink-0 mt-0.5 ${selected ? 'bg-arcus-red text-white' : 'bg-slate-100 text-slate-400'}`}>
                                  <Check className="w-3.5 h-3.5" />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 2. Konfigurasi Default HBA jika Divisi HBA aktif */}
                      {(tradConf.divisions || []).includes('HBA') && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200">
                          <label className="block space-y-1.5">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                              2a. Kerangka Rule-Engine HBA Default:
                            </span>
                            <select
                              value={tradConf.hbaDefaultFramework || 'HYBRID'}
                              onChange={e => updateTraditionalConf({ hbaDefaultFramework: e.target.value as HbaFramework })}
                              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:border-arcus-red outline-none"
                            >
                              {(Object.keys(HBA_FRAMEWORK_LABELS) as HbaFramework[]).map(fw => (
                                <option key={fw} value={fw}>{HBA_FRAMEWORK_LABELS[fw]}</option>
                              ))}
                            </select>
                          </label>
                          <label className="block space-y-1.5">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest block">
                              2b. Format Kelas Lokal / Sirkuit Nasional:
                            </span>
                            <select
                              value={tradConf.hbaDefaultLocalClass || 'PRO_UMUM'}
                              onChange={e => updateTraditionalConf({ hbaDefaultLocalClass: e.target.value as HbaLocalClass })}
                              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:border-arcus-red outline-none"
                            >
                              {(Object.keys(HBA_LOCAL_CLASS_LABELS) as HbaLocalClass[]).map(lc => (
                                <option key={lc} value={lc}>{HBA_LOCAL_CLASS_LABELS[lc]}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                        <p className="text-[10px] font-semibold text-slate-600">
                          Kategori yang sudah ada di bawah dapat diedit langsung tanpa terkunci. Gunakan tombol di samping bila ingin memuat ulang template kategori sesuai divisi aktif.
                        </p>
                        <button
                          type="button"
                          onClick={handleApplyTraditionalPreset}
                          className="px-5 py-3 bg-arcus-red hover:bg-red-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all shrink-0"
                        >
                          <Zap className="w-4 h-4" />
                          <span>Terapkan Standar Kategori Otomatis</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Section: Category Rules */}
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-4">
                <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-2xl ${isPractice ? 'bg-teal-50' : localSettings.archeryType === 'MODERN_WA' ? 'bg-sky-50' : 'bg-red-50'}`}>
                      <Trophy className={`w-6 h-6 ${isPractice ? 'text-teal-600' : localSettings.archeryType === 'MODERN_WA' ? 'text-sky-600' : 'text-arcus-red'}`} />
                    </div>
                    <div>
                      <h3 className="text-2xl font-black font-oswald uppercase text-slate-800 italic">
                        {localSettings.archeryType === 'MODERN_WA' ? 'Daftar Kategori Modern Archery (WA)' : 'Aturan Skor Kategori'}
                      </h3>
                      {localSettings.archeryType === 'MODERN_WA' && (
                        <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                          Aturan WA Terkunci • Biaya, Kuota, Jarak Kustom, Ukuran H2H, dan Sumber Tim Tetap Dapat Diatur
                        </p>
                      )}
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAddCustomCategoryModal(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-4 py-3 text-xs font-black uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-indigo-200" />
                    <span>+ Kategori Kustom</span>
                  </button>

                  {localSettings.archeryType !== 'MODERN_WA' && (
                    <div className="relative group">
                      <select 
                        onChange={(e) => {
                          if (e.target.value) {
                            addCategory(e.target.value as CategoryType);
                            e.target.value = '';
                          }
                        }}
                        className="bg-arcus-red text-white border-2 border-arcus-red rounded-xl px-6 py-3 text-xs font-black uppercase tracking-widest cursor-pointer hover:bg-red-700 hover:border-red-700 transition-all shadow-lg active:scale-95 appearance-none"
                      >
                        <option value="" className="bg-white text-slate-900 font-black">+ TAMBAH STANDAR (U9 s/d DEWASA)</option>
                        {sortCategoriesByAge(
                          (Object.keys(CategoryType) as CategoryType[]).filter(cat => !localSettings.categoryConfigs?.[cat]),
                          localSettings.categoryConfigs
                        ).map(cat => (
                          <option key={cat} value={cat} className="bg-white text-slate-900 font-bold">{CATEGORY_LABELS[cat] || cat}</option>
                        ))}
                      </select>
                      <Plus className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white pointer-events-none" />
                    </div>
                  )}
                </div>
            </div>
            
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 bg-white border-y border-slate-100 p-6 md:p-10">
              {Object.keys(localSettings.categoryConfigs || {}).length > 0 ? (
                sortCategoriesByAge(
                  Object.keys(localSettings.categoryConfigs || {}),
                  localSettings.categoryConfigs
                ).map((cat) => {
                  const catConfig = localSettings.categoryConfigs?.[cat];
                  const isCustom = catConfig?.isCustom || (!Object.values(CategoryType).includes(cat as CategoryType) && !isModernWACategory(cat, catConfig, localSettings.archeryType) && !cat.startsWith('FESPATI_') && !cat.startsWith('HBA_') && !cat.startsWith('JEMPARING_'));
                  const isModernWA = isModernWACategory(cat, catConfig, localSettings.archeryType);
                  const isTeamCat = isTeamCategory(cat, catConfig);
                  const waDefaultDist = catConfig?.waDefaultDistance || (catConfig?.waDivision && catConfig?.waAgeClass ? getDefaultWADistance(catConfig.waDivision, catConfig.waAgeClass, localSettings.modernConfig?.isIndoor) : '');
                  const tradDivision = !isModernWA && cat !== CategoryType.OFFICIAL ? inferTraditionalDivision(cat, catConfig) : null;
                  return (
                  <div key={cat} className={`p-6 md:p-8 bg-slate-50 rounded-2xl border ${isModernWA ? 'border-sky-200 ring-1 ring-sky-100' : tradDivision === 'HBA' ? 'border-amber-200' : tradDivision === 'JEMPARING' ? 'border-emerald-200' : isCustom ? 'border-indigo-200' : 'border-slate-200'} space-y-6 relative group transition-all hover:bg-white shadow-sm`}>
                    <button 
                      type="button"
                      onClick={() => removeCategory(cat)}
                      className="absolute top-4 right-4 p-2 text-slate-300 hover:text-red-500 transition-all"
                      title="Hapus Kategori"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-200 pb-4 gap-4">
                      {isCustom ? (
                        <div className="flex-1 pr-4 space-y-1">
                          <div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-wider text-slate-500">
                            <span className="text-indigo-700">Kategori Kustom</span>
                            {tradDivision && (
                              <span>· {TRADITIONAL_DIVISION_META[tradDivision].shortLabel} · {catConfig?.ruleAuthority || TRADITIONAL_DIVISION_META[tradDivision].authorityLabel}</span>
                            )}
                          </div>
                          <input 
                            type="text"
                            value={catConfig?.customName || cat}
                            onChange={e => updateCategoryConfig(cat, 'customName', e.target.value)}
                            className="w-full text-lg sm:text-xl font-black font-oswald uppercase italic text-slate-900 border-b border-dashed border-indigo-300 focus:border-indigo-600 bg-transparent outline-none py-1"
                            placeholder="Nama Kategori Kustom"
                          />
                        </div>
                      ) : isModernWA ? (
                        <div className="flex-1 pr-6 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[8.5px] font-black uppercase text-sky-800 bg-sky-100 border border-sky-200 px-2 py-0.5 rounded">
                              MODERN WA • ATURAN TERKUNCI
                            </span>
                            {isTeamCat && (
                              <span className="text-[8.5px] font-black uppercase text-purple-800 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded">
                                BEREGU / TEAM
                              </span>
                            )}
                          </div>
                          <p className="font-bold text-slate-900 text-lg sm:text-xl uppercase font-oswald italic leading-tight">
                            {getCategoryDisplayName(cat, localSettings.categoryConfigs)}
                          </p>
                        </div>
                      ) : (
                        <div className="flex-1 pr-6 space-y-1">
                          {tradDivision && (
                            <p className="text-[9.5px] font-black uppercase tracking-wider text-slate-500">
                              {TRADITIONAL_DIVISION_META[tradDivision].shortLabel} · {(catConfig?.ruleAuthority || TRADITIONAL_DIVISION_META[tradDivision].authorityLabel).replace(/FESPATI\s*Jemparingan/gi, 'Standar Jemparingan').replace(/FESPATI/gi, 'Standar Tradisional')}
                            </p>
                          )}
                          <p className="font-bold text-slate-900 text-xl uppercase font-oswald italic leading-tight">
                            {getCategoryDisplayName(cat, localSettings.categoryConfigs)}
                          </p>
                        </div>
                      )}
                      {!isPractice && (
                        <div className="relative shrink-0">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-arcus-red opacity-50">Rp</span>
                          <input 
                            type="number" 
                            value={catConfig?.registrationFee || 0} 
                            onChange={e => updateCategoryConfig(cat, 'registrationFee', parseInt(e.target.value) || 0)} 
                            className="w-full sm:w-36 rounded-lg border-slate-200 p-2.5 pl-8 border font-black text-right shadow-sm focus:border-arcus-red transition-all tabular-nums" 
                            placeholder="Biaya"
                          />
                        </div>
                      )}
                    </div>
                    {cat !== CategoryType.OFFICIAL && (
                      isModernWA ? (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <label className="block space-y-1">
                              <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 flex items-center justify-between">
                                <span>Jarak (Kustom)</span>
                                {waDefaultDist && <span className="text-[8px] font-bold text-sky-700">WA: {waDefaultDist}</span>}
                              </span>
                              <input 
                                type="text" 
                                value={localSettings.categoryConfigs?.[cat]?.distance || ''} 
                                onChange={e => updateCategoryConfig(cat, 'distance', e.target.value)} 
                                className="w-full rounded-lg border-slate-200 bg-white p-3 border font-bold text-sm focus:border-sky-600 transition-all text-slate-900" 
                                placeholder={waDefaultDist ? `Default: ${waDefaultDist}` : 'Contoh: 18m'} 
                              />
                            </label>

                            <div className="block space-y-1">
                              <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest px-1 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-sky-700" /> Kualifikasi WA
                              </span>
                              <div className="w-full rounded-lg border border-slate-200 bg-slate-100 p-3 font-bold text-xs text-slate-700 tabular-nums">
                                {catConfig?.ends || 12} Ends × {catConfig?.arrows || 6} Panah
                              </div>
                            </div>

                            <div className="block space-y-1">
                              <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest px-1 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-sky-700" /> Target Face WA
                              </span>
                              <div className="w-full rounded-lg border border-slate-200 bg-slate-100 p-3 font-bold text-xs text-slate-700 truncate">
                                {TARGET_LABELS[catConfig?.targetType || TargetType.FACE_122] || catConfig?.targetType}
                              </div>
                            </div>

                            <label className="block space-y-1">
                              <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 flex items-center justify-between">
                                <span>Kuota</span>
                                <span className="text-[8px] font-normal text-slate-600 lowercase italic">kosong = unlimit</span>
                              </span>
                              <input 
                                type="number" 
                                value={localSettings.categoryConfigs?.[cat]?.quota || ''} 
                                onChange={e => updateCategoryConfig(cat, 'quota', e.target.value ? parseInt(e.target.value) : undefined)} 
                                className="w-full rounded-lg border-slate-200 bg-white p-3 border font-bold text-sm focus:border-sky-600 transition-all text-slate-900" 
                                placeholder="Unlimited" 
                              />
                            </label>
                          </div>

                          {/* Visual Target Face WA */}
                          <div className="flex items-center gap-3.5 bg-white p-3.5 rounded-xl border border-sky-200">
                            <div className="w-20 h-20 rounded-xl bg-slate-50 border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
                              <TargetFaceSvg
                                targetType={catConfig?.targetType || TargetType.FACE_122}
                                className="w-full h-full"
                              />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <span className="text-[9.5px] font-black uppercase tracking-wider text-sky-900 block">
                                Visual Target Face Resmi WA
                              </span>
                              <p className="text-xs sm:text-sm font-black text-slate-900 truncate">
                                {TARGET_LABELS[catConfig?.targetType || TargetType.FACE_122] || catConfig?.targetType}
                              </p>
                              <p className="text-[10px] font-semibold text-slate-600">
                                {catConfig?.targetType === TargetType.FACE_3X20
                                  ? '3-Spot Vertikal (Skor X, 10, 9, 8, 7, 6)'
                                  : '10-Ring Konsentris Standar World Archery (Skor X, 10 s/d 1)'}
                              </p>
                            </div>
                          </div>

                          <div className="bg-white p-5 rounded-2xl border border-sky-200 space-y-4">
                            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                              <div className="flex items-center gap-2">
                                <Lock className="w-4 h-4 text-sky-700" />
                                <p className="text-xs font-black uppercase text-slate-900 tracking-widest font-oswald italic">
                                  Regulasi World Archery (Terkunci)
                                </p>
                              </div>
                              <span className="text-[9px] font-black text-sky-900 bg-sky-100 border border-sky-200 px-2.5 py-0.5 rounded uppercase tracking-wider">
                                Standard WA
                              </span>
                            </div>

                            <div className={`grid grid-cols-1 ${isTeamCat ? 'md:grid-cols-2' : ''} gap-4`}>
                              <label className="block space-y-1.5">
                                <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">
                                  Aduan (H2H) Dimulai Dari:
                                </span>
                                <select 
                                  value={localSettings.categoryConfigs?.[cat]?.h2hStartSize || 0} 
                                  onChange={e => updateCategoryConfig(cat, 'h2hStartSize', parseInt(e.target.value))} 
                                  className="w-full rounded-xl border-slate-200 bg-white p-3 border font-black text-xs focus:border-sky-600 transition-all text-slate-900"
                                >
                                  <option value="0">TIDAK ADA ADUAN (HANYA KUALIFIKASI)</option>
                                  <option value="64">64 BESAR (ADUAN / BRACKET WA)</option>
                                  <option value="32">32 BESAR (ADUAN / BRACKET WA)</option>
                                  <option value="16">16 BESAR (ADUAN / BRACKET WA)</option>
                                  <option value="8">8 BESAR (ADUAN / QUARTER FINAL)</option>
                                  <option value="4">4 BESAR (ADUAN / SEMI FINAL)</option>
                                </select>
                              </label>

                              {isTeamCat && (
                                <label className="block space-y-1.5">
                                  <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">
                                    Sumber Tim Beregu:
                                  </span>
                                  <select 
                                    value={localSettings.categoryConfigs?.[cat]?.waTeamSource || 'REGISTERED_TEAM'} 
                                    onChange={e => updateCategoryConfig(cat, 'waTeamSource', e.target.value as ModernTeamSource)} 
                                    className="w-full rounded-xl border-slate-200 bg-white p-3 border font-black text-xs focus:border-sky-600 transition-all text-slate-900"
                                  >
                                    {(Object.keys(MODERN_TEAM_SOURCE_LABELS) as ModernTeamSource[]).map(src => (
                                      <option key={src} value={src}>{MODERN_TEAM_SOURCE_LABELS[src]}</option>
                                    ))}
                                  </select>
                                </label>
                              )}
                            </div>

                            <div className="p-4 bg-sky-50/70 rounded-xl border border-sky-200 space-y-2 text-[10px] font-bold text-sky-950">
                              <p className="uppercase tracking-wider font-black text-sky-900">Ringkasan Aturan Terkunci World Archery:</p>
                              <ul className="list-disc pl-4 space-y-1 text-slate-700 font-semibold">
                                <li>Tie-Break Kualifikasi: <strong>Total Skor → Jumlah 10+X → Jumlah X</strong></li>
                                <li>
                                  Sistem Aduan H2H:{' '}
                                  <strong>
                                    {catConfig?.scoringSystem === 'TOTAL_SCORE'
                                      ? `Total Cumulative Score Compound (${catConfig?.matchEnds || (isTeamCat ? 4 : 5)} Ends × ${catConfig?.matchArrowsPerEnd || (isTeamCat ? 6 : 3)} Panah)`
                                      : `Set System 2-1-0 Target ${getSetSystemTargetPoints(cat, catConfig)} Poin (${catConfig?.matchEnds || (isTeamCat ? 4 : 5)} Ends × ${catConfig?.matchArrowsPerEnd || (isTeamCat ? 6 : 3)} Panah)`}
                                  </strong>
                                </li>
                                <li>
                                  Rambahan Aduan WA:{' '}
                                  <strong>
                                    Eliminasi {catConfig?.matchEnds || (isTeamCat ? 4 : 5)} Ends • Semifinal {catConfig?.semifinalEnds || catConfig?.matchEnds || (isTeamCat ? 4 : 5)} Ends • Final {catConfig?.finalEnds || catConfig?.matchEnds || (isTeamCat ? 4 : 5)} Ends
                                  </strong>
                                </li>
                                <li>Tie-Break Aduan: <strong>Wajib Shoot-Off {catConfig?.shootOffArrows || 1} Panah (Closest-to-Center)</strong> • Countback H2H dinonaktifkan</li>
                                <li>Bagan Pairing: <strong>Standar World Archery (#1 vs terbawah) + Auto-BYE</strong></li>
                              </ul>
                            </div>
                          </div>
                        </>
                      ) : (
                      <>
                        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                        <label className="block space-y-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Jarak</span>
                          <input 
                            type="text" 
                            value={localSettings.categoryConfigs?.[cat]?.distance || ''} 
                            onChange={e => updateCategoryConfig(cat, 'distance', e.target.value)} 
                            className="w-full rounded-lg border-slate-200 p-3 border font-bold text-sm focus:border-arcus-red transition-all text-slate-900" 
                            placeholder="Jarak" 
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Arrow</span>
                          <input 
                            type="number" 
                            value={localSettings.categoryConfigs?.[cat]?.arrows || 0} 
                            onChange={e => updateCategoryConfig(cat, 'arrows', parseInt(e.target.value) || 0)} 
                            className="w-full rounded-lg border-slate-200 p-3 border font-bold text-sm focus:border-arcus-red transition-all text-slate-900" 
                            placeholder="Arrows" 
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Rambahan</span>
                          <input 
                            type="number" 
                            min="1"
                            value={localSettings.categoryConfigs?.[cat]?.ends || ''} 
                            onChange={e => {
                              const raw = e.target.value;
                              updateCategoryConfig(cat, 'ends', raw === '' ? 0 : (parseInt(raw, 10) || 0));
                            }} 
                            className="w-full rounded-lg border-slate-200 p-3 border font-bold text-sm focus:border-arcus-red transition-all text-slate-900" 
                            placeholder="Ends" 
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Face Target</span>
                          <select 
                            value={localSettings.categoryConfigs?.[cat]?.targetType || TargetType.STANDARD} 
                            onChange={e => updateCategoryConfig(cat, 'targetType', e.target.value as TargetType)} 
                            className="w-full rounded-lg border-slate-200 p-3 border font-bold text-sm focus:border-arcus-red transition-all text-slate-900"
                          >
                            {(Object.values(TargetType) as TargetType[]).map(t => (
                              <option key={t} value={t}>{TARGET_LABELS[t] || t}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1 flex items-center justify-between">
                            <span>Kuota</span>
                            <span className="text-[8px] font-normal text-slate-700 lowercase italic">kosong = unlimit</span>
                          </span>
                          <input 
                            type="number" 
                            value={localSettings.categoryConfigs?.[cat]?.quota || ''} 
                            onChange={e => updateCategoryConfig(cat, 'quota', e.target.value ? parseInt(e.target.value) : undefined)} 
                            className="w-full rounded-lg border-slate-200 p-3 border font-bold text-sm focus:border-arcus-red transition-all text-slate-900 tabular-nums" 
                            placeholder="Unlimited" 
                          />
                        </label>
                      </div>

                      {/* Visual Target Face Preview untuk Ground / Jemparing / Kustom */}
                      {tradDivision !== 'HBA' && (() => {
                        const currentTarget = catConfig?.targetType || TargetType.STANDARD;
                        return (
                          <div className="flex items-center gap-4 bg-white p-3.5 rounded-xl border border-slate-200">
                            <div className={`${currentTarget === TargetType.HBA_SUPER_SEMAR ? 'w-44' : 'w-24'} h-24 rounded-xl bg-slate-50 border border-slate-200 p-1.5 flex items-center justify-center shrink-0`}>
                              <TargetFaceSvg
                                targetType={currentTarget}
                                jemparingConfig={catConfig?.jemparingConfig}
                                hbaConfig={catConfig?.hbaConfig}
                                className={currentTarget === TargetType.HBA_SUPER_SEMAR ? 'w-full h-auto' : 'w-full h-full'}
                              />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-500 block">
                                Pratinjau Visual Target Face
                              </span>
                              <p className="text-xs sm:text-sm font-black text-slate-900 truncate">
                                {TARGET_LABELS[currentTarget] || currentTarget}
                              </p>
                              <p className="text-[10px] font-semibold text-slate-600">
                                {currentTarget === TargetType.BANDUL_JEMPARING
                                  ? `Bandul Gantung · Molo Merah (Kepala) ${catConfig?.jemparingConfig?.moloPoints ?? 3} poin, Jangga Kuning, Awak Putih (Badan) ${catConfig?.jemparingConfig?.awakPoints ?? 1} poin.`
                                  : currentTarget === TargetType.FACE_MEGA_MENDUNG
                                    ? 'Spot Atas (10 Kuning, 9 Merah, 8 Putih, 7 Biru Muda) · Spot Bawah (6 Kuning, 5 Merah, 4 Putih, 3 Biru Muda) · Navy (2) · Luar Putih (1).'
                                    : currentTarget === TargetType.TRADITIONAL_PUTA
                                      ? 'Ring Puta · Zona Pusat Putih-Emas (2 poin) & Ring Luar Maroon (1 poin).'
                                      : currentTarget === TargetType.PUTA
                                        ? 'Puta Ottoman · Roset Pusat (2 poin) & Perisai Badan (1 poin).'
                                        : currentTarget === TargetType.TRADITIONAL_6_RING
                                          ? '6-Ring Tradisional (Kuning 6–4, Merah 3, Putih 2, Biru Muda 1).'
                                          : currentTarget === TargetType.FACE_5_RING
                                            ? '5-Ring Tradisional (Kuning 5–4, Merah 3, Putih 2, Biru Muda 1).'
                                            : currentTarget === TargetType.FACE_3X20
                                              ? '3-Spot Vertikal (Nilai X, 10, 9, 8, 7, 6).'
                                              : isHbaTargetType(currentTarget)
                                                ? `Target HBA (${getHbaTargetPointValues(currentTarget, catConfig?.hbaConfig).join('-')}).`
                                                : 'Target 10-Ring Konsentris Standar (X, 10 s/d 1).'}
                              </p>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Modular Rule-Engine HBA (Standar Nasional + IHAA) */}
                      {tradDivision === 'HBA' && (() => {
                        const hbaCfg: HbaRuleEngineConfig = catConfig?.hbaConfig || getDefaultHbaRuleConfig('PANCA_ABILASA', 'AMATIR', 'HYBRID');
                        const updateHba = (patch: Partial<HbaRuleEngineConfig>) => {
                          updateCategoryConfig(cat, 'hbaConfig', { ...hbaCfg, ...patch });
                        };
                        const activePts = getHbaTargetPointValues(catConfig?.targetType, hbaCfg);
                        const presetPointKeys = ['5-4-3-1', '7-5-3-1', '5-4-3-2-1', '5-3-1', '4-3-2', '3-2-1'];
                        const activePtsStr = activePts.join('-');
                        const simInput = hbaSimInputs[cat] || {
                          timeSec: Math.max(4, hbaCfg.parTimeSec - 2),
                          hitsRaw: activePts.slice(0, 3).join(','),
                          gaitFaults: 0
                        };
                        const parsedHits: (number | 'M')[] = simInput.hitsRaw
                          .split(',')
                          .map(s => s.trim().toUpperCase())
                          .filter(Boolean)
                          .map(s => (s === 'M' || s === '0' ? 'M' : Number(s) || 'M'));
                        const simResult = evaluateHbaRunScore(parsedHits, simInput.timeSec, hbaCfg, { gaitFaultCount: simInput.gaitFaults });
                        const previewTargetType = isHbaTargetType(catConfig?.targetType)
                          ? (catConfig!.targetType as TargetType)
                          : TargetType.HBA_TARGET;

                        return (
                          <div className="bg-white p-5 rounded-2xl border border-amber-200 space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                              <div>
                                <p className="text-xs font-black uppercase text-slate-900 tracking-wider font-oswald italic">
                                  Rule-Engine Modular HBA · Standar Nasional &amp; IHAA
                                </p>
                                <p className="text-[10px] font-semibold text-slate-500">
                                  Atur gaya lintasan (Panca Abilasa, Super Semar, Tabla, Qabaq, IHAA), poin zona, waktu, &amp; penalti secara bebas.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const preset = getDefaultHbaRuleConfig(hbaCfg.trackType, hbaCfg.localClass || 'PRO_UMUM', hbaCfg.framework);
                                  if (catConfig?.targetType === TargetType.HBA_ABILASA_10M) {
                                    preset.targetPointValues = [7, 5, 3, 1];
                                  } else if (catConfig?.targetType === TargetType.HBA_ABILASA_7_5M || catConfig?.targetType === TargetType.HBA_SUPER_SEMAR) {
                                    preset.targetPointValues = [5, 4, 3, 1];
                                  }
                                  updateCategoryConfig(cat, 'hbaConfig', preset);
                                  updateCategoryConfig(cat, 'distance', `${preset.trackLengthMeters}m Track`);
                                  toast.success(`Preset ${HBA_TRACK_LABELS[hbaCfg.trackType]} diterapkan.`);
                                }}
                                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0"
                              >
                                Muat Default Lintasan
                              </button>
                            </div>

                            {/* Preview Face Target SVG + Track Placement Info */}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                              <div className={`${previewTargetType === TargetType.HBA_SUPER_SEMAR ? 'lg:col-span-6' : 'lg:col-span-3'} flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 p-2.5`}>
                                <TargetFaceSvg
                                  targetType={previewTargetType}
                                  hbaConfig={hbaCfg}
                                  className={previewTargetType === TargetType.HBA_SUPER_SEMAR ? 'w-full max-w-[340px] h-auto' : 'w-28 h-28'}
                                />
                                <span className="text-[9px] font-black uppercase tracking-wider text-slate-600 mt-1.5 text-center">
                                  {TARGET_LABELS[previewTargetType]}
                                </span>
                              </div>
                              <div className={`${previewTargetType === TargetType.HBA_SUPER_SEMAR ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-2`}>
                                <label className="block space-y-1">
                                  <span className="text-[9.5px] font-black uppercase text-slate-700">
                                    Catatan Penempatan Sasaran &amp; Teknis Lintasan (Dapat Diedit Panitia)
                                  </span>
                                  <textarea
                                    rows={3}
                                    value={hbaCfg.notes || ''}
                                    onChange={e => updateHba({ notes: e.target.value })}
                                    placeholder="Contoh: Lintasan 90m, jarak sasaran dari inner line, tinggi pusat target..."
                                    className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-800 leading-snug"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-2 cursor-pointer text-[10.5px] font-black text-slate-800 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(hbaCfg.unlimitedArrows)}
                                    onChange={e => updateHba({ unlimitedArrows: e.target.checked })}
                                    className="accent-arcus-red"
                                  />
                                  <span>Anak Panah Tidak Terbatas (Super Semar / Continuous — Tambah Panah Bebas Saat Scoring)</span>
                                </label>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <label className="block space-y-1">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Kerangka Regulasi</span>
                                <select
                                  value={hbaCfg.framework}
                                  onChange={e => {
                                    const nextFw = e.target.value as HbaFramework;
                                    const preset = getDefaultHbaRuleConfig(hbaCfg.trackType, hbaCfg.localClass || 'PRO_UMUM', nextFw);
                                    updateCategoryConfig(cat, 'hbaConfig', preset);
                                  }}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  {(Object.keys(HBA_FRAMEWORK_LABELS) as HbaFramework[]).map(fw => (
                                    <option key={fw} value={fw}>{HBA_FRAMEWORK_LABELS[fw]}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Nomor / Gaya Lintasan HBA</span>
                                <select
                                  value={hbaCfg.trackType}
                                  onChange={e => {
                                    const nextTrack = e.target.value as HbaTrackType;
                                    const preset = getDefaultHbaRuleConfig(nextTrack, hbaCfg.localClass || 'PRO_UMUM', hbaCfg.framework);
                                    updateCategoryConfig(cat, 'hbaConfig', preset);
                                    updateCategoryConfig(cat, 'distance', `${preset.trackLengthMeters}m Track`);
                                    if (nextTrack === 'SUPER_SEMAR') {
                                      updateCategoryConfig(cat, 'targetType', TargetType.HBA_SUPER_SEMAR);
                                    } else if (nextTrack === 'PANCA_ABILASA' && catConfig?.targetType !== TargetType.HBA_ABILASA_10M) {
                                      updateCategoryConfig(cat, 'targetType', TargetType.HBA_ABILASA_7_5M);
                                      updateCategoryConfig(cat, 'arrows', 5);
                                    }
                                  }}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  {(Object.keys(HBA_TRACK_LABELS) as HbaTrackType[]).map(tk => (
                                    <option key={tk} value={tk}>{HBA_TRACK_LABELS[tk]}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Kelas Lomba / Sirkuit</span>
                                <select
                                  value={hbaCfg.localClass || 'NONE'}
                                  onChange={e => {
                                    const nextClass = e.target.value as HbaLocalClass;
                                    const preset = getDefaultHbaRuleConfig(hbaCfg.trackType, nextClass, hbaCfg.framework);
                                    updateCategoryConfig(cat, 'hbaConfig', preset);
                                  }}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  {(Object.keys(HBA_LOCAL_CLASS_LABELS) as HbaLocalClass[]).map(lc => (
                                    <option key={lc} value={lc}>{HBA_LOCAL_CLASS_LABELS[lc]}</option>
                                  ))}
                                </select>
                              </label>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Lintasan (m)</span>
                                <input
                                  type="number"
                                  value={hbaCfg.trackLengthMeters}
                                  onChange={e => updateHba({ trackLengthMeters: parseInt(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Par Time (dtk)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  value={hbaCfg.parTimeSec}
                                  onChange={e => updateHba({ parTimeSec: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Max Time (dtk)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  value={hbaCfg.maxTimeSec}
                                  onChange={e => updateHba({ maxTimeSec: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Bonus (pt/dtk)</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={hbaCfg.timeBonusPerSec}
                                  onChange={e => updateHba({ timeBonusPerSec: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Overtime (pt/dtk)</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={hbaCfg.overtimePenaltyPerSec}
                                  onChange={e => updateHba({ overtimePenaltyPerSec: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Syarat Gait / Langkah Kuda</span>
                                <select
                                  value={hbaCfg.gaitRequirement}
                                  onChange={e => updateHba({ gaitRequirement: e.target.value as HbaGaitType })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  {(Object.keys(HBA_GAIT_LABELS) as HbaGaitType[]).map(g => (
                                    <option key={g} value={g}>{HBA_GAIT_LABELS[g]}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Penalti Gait Fault (pt)</span>
                                <input
                                  type="number"
                                  step="1"
                                  value={hbaCfg.gaitFaultPenaltyPts}
                                  onChange={e => updateHba({ gaitFaultPenaltyPts: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Preset Poin Target Ring</span>
                                <select
                                  value={presetPointKeys.includes(activePtsStr) ? activePtsStr : 'CUSTOM'}
                                  onChange={e => {
                                    if (e.target.value === 'CUSTOM') return;
                                    const pts = e.target.value.split('-').map(Number);
                                    updateHba({ targetPointValues: pts });
                                    updateCategoryConfig(cat, 'highestScore1', String(pts[0] ?? 5));
                                    updateCategoryConfig(cat, 'highestScore2', String(pts[1] ?? 4));
                                  }}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 tabular-nums"
                                >
                                  <option value="5-4-3-1">5-4-3-1 (Abilasa 7.5m / Super Semar)</option>
                                  <option value="7-5-3-1">7-5-3-1 (Abilasa 10m)</option>
                                  <option value="5-4-3-2-1">5-4-3-2-1 (Standar IHAA)</option>
                                  <option value="5-3-1">5-3-1 (Qabaq / 3-Zona)</option>
                                  <option value="4-3-2">4-3-2 (Tower / Turkish)</option>
                                  <option value="3-2-1">3-2-1 (Pemula Lokal)</option>
                                  <option value="CUSTOM">Kustom (Isi Sendiri di Sebelah)</option>
                                </select>
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Poin Zona Kustom (Pisah Koma)</span>
                                <input
                                  type="text"
                                  value={activePts.join(',')}
                                  onChange={e => {
                                    const parsed = e.target.value
                                      .split(',')
                                      .map(v => parseInt(v.trim(), 10))
                                      .filter(v => !isNaN(v) && v > 0);
                                    if (parsed.length > 0) {
                                      const sorted = Array.from(new Set(parsed)).sort((a, b) => b - a);
                                      updateHba({ targetPointValues: sorted });
                                      updateCategoryConfig(cat, 'highestScore1', String(sorted[0] ?? 5));
                                      updateCategoryConfig(cat, 'highestScore2', String(sorted[1] ?? sorted[0] ?? 4));
                                    }
                                  }}
                                  placeholder="Contoh: 5,4,3,1 atau 7,5,3,1"
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Min Hit utk Bonus Waktu</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={hbaCfg.minHitsForTimeBonus}
                                  onChange={e => updateHba({ minHitsForTimeBonus: parseInt(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Bonus Sweep (pts)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={hbaCfg.multiHitBonusPts}
                                  onChange={e => updateHba({ multiHitBonusPts: parseFloat(e.target.value) || 0 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-600">Min Hit Sweep Bonus</span>
                                <input
                                  type="number"
                                  min="1"
                                  value={hbaCfg.multiHitMinHits}
                                  onChange={e => updateHba({ multiHitMinHits: parseInt(e.target.value) || 1 })}
                                  className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <div className="flex flex-col justify-end gap-1.5 text-[10px] font-bold text-slate-700 pb-1">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={hbaCfg.zeroOnOverMaxTime}
                                    onChange={e => updateHba({ zeroOnOverMaxTime: e.target.checked })}
                                    className="accent-arcus-red"
                                  />
                                  <span>0 Poin &gt; Max Time</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(hbaCfg.requireHitForTimeBonus)}
                                    onChange={e => updateHba({ requireHitForTimeBonus: e.target.checked })}
                                    className="accent-arcus-red"
                                  />
                                  <span>Wajib Hit utk Bonus</span>
                                </label>
                              </div>
                            </div>

                            {/* Simulasi Rule-Engine HBA */}
                            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-700">
                                  Simulasi Kalkulasi 1 Run HBA
                                </span>
                                <span className="text-xs font-black text-arcus-red tabular-nums">
                                  Skor Akhir: {simResult.netTotal} pts
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <label className="block">
                                  <span className="text-[8.5px] font-bold text-slate-500 uppercase">Panah (pisah koma)</span>
                                  <input
                                    type="text"
                                    value={simInput.hitsRaw}
                                    onChange={e => setHbaSimInputs(prev => ({ ...prev, [cat]: { ...simInput, hitsRaw: e.target.value } }))}
                                    className="w-full p-1.5 bg-white border border-slate-200 rounded text-[11px] font-bold tabular-nums"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[8.5px] font-bold text-slate-500 uppercase">Waktu Lari (dtk)</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    value={simInput.timeSec}
                                    onChange={e => setHbaSimInputs(prev => ({ ...prev, [cat]: { ...simInput, timeSec: parseFloat(e.target.value) || 0 } }))}
                                    className="w-full p-1.5 bg-white border border-slate-200 rounded text-[11px] font-bold tabular-nums"
                                  />
                                </label>
                                <label className="block">
                                  <span className="text-[8.5px] font-bold text-slate-500 uppercase">Gait Fault</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={simInput.gaitFaults}
                                    onChange={e => setHbaSimInputs(prev => ({ ...prev, [cat]: { ...simInput, gaitFaults: parseInt(e.target.value) || 0 } }))}
                                    className="w-full p-1.5 bg-white border border-slate-200 rounded text-[11px] font-bold tabular-nums"
                                  />
                                </label>
                              </div>
                              <p className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                {simResult.isOverMaxTime
                                  ? `Melebihi Max Time (${hbaCfg.maxTimeSec}s) → ${simResult.netTotal} pts`
                                  : `Target ${simResult.targetPoints} + Bonus Waktu ${simResult.timeBonus} + Sweep ${simResult.multiHitBonus} - Overtime ${simResult.overtimePenalty} - Gait ${simResult.gaitPenalty}`}
                              </p>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Regulasi Jemparing */}
                      {tradDivision === 'JEMPARING' && (() => {
                        const jempCfg: JemparingRuleConfig = catConfig?.jemparingConfig || getDefaultJemparingRuleConfig('BERSILA_PUTRA');
                        const updateJemp = (patch: Partial<JemparingRuleConfig>) => {
                          updateCategoryConfig(cat, 'jemparingConfig', { ...jempCfg, ...patch });
                        };
                        return (
                          <div className="bg-white p-5 rounded-2xl border border-emerald-200 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                              <div>
                                <p className="text-xs font-black uppercase text-slate-900 tracking-wider font-oswald italic">
                                  Aturan Perlombaan Jemparing · Standar Nasional
                                </p>
                                <p className="text-[10px] font-semibold text-slate-500">
                                  Bandul Molo (Kepala) = {jempCfg.moloPoints} poin · Awak (Badan) = {jempCfg.awakPoints} poin · Miss = 0 poin.
                                </p>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              <label className="block space-y-1 sm:col-span-2">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Sikap Duduk Wajib</span>
                                <select
                                  value={jempCfg.posture}
                                  onChange={e => updateJemp({ posture: e.target.value as JemparingRuleConfig['posture'] })}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  {(Object.keys(JEMPARING_POSTURE_LABELS) as JemparingRuleConfig['posture'][]).map(p => (
                                    <option key={p} value={p}>{JEMPARING_POSTURE_LABELS[p]}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Poin Molo (Kepala)</span>
                                <input
                                  type="number"
                                  min="1"
                                  value={jempCfg.moloPoints}
                                  onChange={e => updateJemp({ moloPoints: parseInt(e.target.value) || 3 })}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Poin Awak (Badan)</span>
                                <input
                                  type="number"
                                  min="1"
                                  value={jempCfg.awakPoints}
                                  onChange={e => updateJemp({ awakPoints: parseInt(e.target.value) || 1 })}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1 sm:col-span-2">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Syarat Hit Sandang / Rambahan</span>
                                <input
                                  type="number"
                                  min="2"
                                  value={jempCfg.minSandangHits ?? 2}
                                  onChange={e => updateJemp({ minSandangHits: parseInt(e.target.value) || 2 })}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                              <label className="block space-y-1 sm:col-span-2">
                                <span className="text-[9.5px] font-black uppercase text-slate-700">Bonus Poin Sandang (0 = Gelar Sandang Saja)</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={jempCfg.sandangBonusPts ?? 0}
                                  onChange={e => updateJemp({ sandangBonusPts: parseInt(e.target.value) || 0 })}
                                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-black tabular-nums text-slate-900"
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-6">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                           <div className="flex items-center gap-2">
                              <Swords className="w-5 h-5 text-arcus-red" />
                              <p className="text-xs font-black uppercase text-slate-900 tracking-widest font-oswald italic">Alur Pertandingan &amp; Regulasi Aduan</p>
                           </div>
                           <span className="text-[9px] font-black text-white bg-slate-900 px-2.5 py-1 rounded-md uppercase tracking-wider">
                              Auto Shoot-Off Saat Seri
                           </span>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <label className="block space-y-2">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Aduan (H2H) Dimulai Dari:</span>
                            <select 
                              value={localSettings.categoryConfigs?.[cat]?.h2hStartSize || 0} 
                              onChange={e => updateCategoryConfig(cat, 'h2hStartSize', parseInt(e.target.value))} 
                              className="w-full rounded-xl border-slate-200 p-3 border font-black text-xs focus:border-arcus-red transition-all text-slate-900"
                            >
                              <option value="0">TIDAK ADA ADUAN H2H (SISTEM PERANGKINGAN / KUALIFIKASI)</option>
                              <option value="64">64 BESAR (ADUAN / BRACKET)</option>
                              <option value="32">32 BESAR (ADUAN / BRACKET)</option>
                              <option value="16">16 BESAR (ADUAN / BRACKET)</option>
                              <option value="8">8 BESAR (ADUAN / PEREMPAT FINAL)</option>
                              <option value="4">FINAL 4 (ADUAN / SEMI FINAL)</option>
                            </select>
                            <p className="text-[9px] font-bold text-slate-700 italic">Pilih kapan babak Head-to-Head (bracket bagan) dimulai, atau gunakan sistem perangkingan penuh tanpa bagan aduan.</p>
                          </label>

                          <div className="space-y-2">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">Babak Penyaringan Skor / Eliminasi Perangkingan:</span>
                            <div className="flex flex-wrap gap-2">
                              {[64, 32, 16, 8, 4, 2].map(size => {
                                const stages = localSettings.categoryConfigs?.[cat]?.eliminationStages || [];
                                const isSelected = stages.includes(size);
                                const h2hStart = localSettings.categoryConfigs?.[cat]?.h2hStartSize || 0;
                                
                                // DISABLE jika sudah masuk babak aduan H2H
                                const isDisabled = h2hStart > 0 && size <= h2hStart;
                                const stageBtnLabel =
                                  size === 4
                                    ? 'SEMIFINAL (TOP 4)'
                                    : size === 2
                                      ? 'FINAL (TOP 2)'
                                      : `TOP ${size}`;

                                return (
                                  <button
                                    key={size}
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => {
                                      const currentStages = [...stages];
                                      if (isSelected) {
                                        updateCategoryConfig(cat, 'eliminationStages', currentStages.filter(s => s !== size));
                                      } else {
                                        updateCategoryConfig(cat, 'eliminationStages', [...currentStages, size].sort((a, b) => b - a));
                                      }
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-[9px] font-black border transition-all ${
                                      isSelected 
                                        ? 'bg-slate-900 border-slate-900 text-white' 
                                        : isDisabled 
                                          ? 'bg-slate-50 border-slate-100 text-slate-200 cursor-not-allowed'
                                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                    }`}
                                  >
                                    {stageBtnLabel}
                                  </button>
                                );
                              })}
                            </div>
                            <p className="text-[9px] font-bold text-slate-700 italic">Pilih tahapan babak eliminasi sistem perangkingan (jumlah rambahan mengikuti pengaturan Babak Eliminasi, Semifinal &amp; Final di bawah).</p>
                          </div>
                        </div>

                        {/* Pengaturan Jumlah Rambahan Babak Eliminasi, Semifinal & Final per Kategori */}
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest px-1">
                              Pengaturan Jumlah Rambahan Tiap Babak:
                            </span>
                            <span className="text-[9px] font-bold text-slate-500">
                              Berlaku pada bagan aduan &amp; lembar skor babak kategori ini
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <label className="block space-y-1">
                              <span className="text-[9.5px] font-black uppercase text-slate-700 px-1">
                                Babak Eliminasi (Rambahan)
                              </span>
                              <input
                                type="number"
                                min="1"
                                value={localSettings.categoryConfigs?.[cat]?.matchEnds === 0 ? '' : (localSettings.categoryConfigs?.[cat]?.matchEnds ?? 5)}
                                onChange={e => {
                                  const raw = e.target.value;
                                  updateCategoryConfig(cat, 'matchEnds', raw === '' ? 0 : (parseInt(raw, 10) || 0));
                                }}
                                onBlur={e => {
                                  if (!e.target.value || (parseInt(e.target.value, 10) || 0) < 1) {
                                    updateCategoryConfig(cat, 'matchEnds', 5);
                                  }
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-center font-black text-sm text-slate-900 outline-none focus:border-arcus-red transition-all tabular-nums"
                                placeholder="5"
                              />
                            </label>
                            <label className="block space-y-1">
                              <span className="text-[9.5px] font-black uppercase text-slate-700 px-1">
                                Semifinal (Rambahan)
                              </span>
                              <input
                                type="number"
                                min="1"
                                value={
                                  localSettings.categoryConfigs?.[cat]?.semifinalEnds === 0
                                    ? ''
                                    : (localSettings.categoryConfigs?.[cat]?.semifinalEnds ?? localSettings.categoryConfigs?.[cat]?.matchEnds ?? 5)
                                }
                                onChange={e => {
                                  const raw = e.target.value;
                                  updateCategoryConfig(cat, 'semifinalEnds', raw === '' ? 0 : (parseInt(raw, 10) || 0));
                                }}
                                onBlur={e => {
                                  if (!e.target.value || (parseInt(e.target.value, 10) || 0) < 1) {
                                    updateCategoryConfig(cat, 'semifinalEnds', localSettings.categoryConfigs?.[cat]?.matchEnds || 5);
                                  }
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-center font-black text-sm text-slate-900 outline-none focus:border-arcus-red transition-all tabular-nums"
                                placeholder="5"
                              />
                            </label>
                            <label className="block space-y-1">
                              <span className="text-[9.5px] font-black uppercase text-slate-700 px-1">
                                Final (Rambahan)
                              </span>
                              <input
                                type="number"
                                min="1"
                                value={
                                  localSettings.categoryConfigs?.[cat]?.finalEnds === 0
                                    ? ''
                                    : (localSettings.categoryConfigs?.[cat]?.finalEnds ?? localSettings.categoryConfigs?.[cat]?.matchEnds ?? 5)
                                }
                                onChange={e => {
                                  const raw = e.target.value;
                                  updateCategoryConfig(cat, 'finalEnds', raw === '' ? 0 : (parseInt(raw, 10) || 0));
                                }}
                                onBlur={e => {
                                  if (!e.target.value || (parseInt(e.target.value, 10) || 0) < 1) {
                                    updateCategoryConfig(cat, 'finalEnds', localSettings.categoryConfigs?.[cat]?.matchEnds || 5);
                                  }
                                }}
                                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-center font-black text-sm text-slate-900 outline-none focus:border-arcus-red transition-all tabular-nums"
                                placeholder="5"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-100 flex items-start gap-3">
                          <div className="p-1 bg-emerald-500 rounded-full mt-0.5 shrink-0">
                             <Check className="w-3 h-3 text-white" />
                          </div>
                          <div className="space-y-1.5">
                             <p className="text-[10px] font-black text-emerald-900 uppercase tracking-widest">Alur Pertandingan Kategori Ini:</p>
                             <ol className="text-[9px] font-bold text-emerald-800 space-y-1 list-decimal pl-4 italic">
                                <li>Babak Kualifikasi ({localSettings.categoryConfigs?.[cat]?.ends || 6} Rambahan x {localSettings.categoryConfigs?.[cat]?.arrows || 6} Panah @ {localSettings.categoryConfigs?.[cat]?.distance || '20m'})</li>
                                {localSettings.categoryConfigs?.[cat]?.eliminationStages?.slice().sort((a, b) => b - a).map(stage => {
                                  const catCfg = localSettings.categoryConfigs?.[cat];
                                  const baseEnds = catCfg?.matchEnds || 5;
                                  const stageEnds = stage === 2
                                    ? (catCfg?.finalEnds || baseEnds)
                                    : stage === 4
                                      ? (catCfg?.semifinalEnds || baseEnds)
                                      : baseEnds;
                                  const stageTitle = stage === 2
                                    ? 'Final Perangkingan (Top 2)'
                                    : stage === 4
                                      ? 'Semifinal Perangkingan (Top 4)'
                                      : `Penyaringan / Eliminasi Perangkingan Top ${stage}`;
                                  return (
                                    <li key={stage}>
                                      {stageTitle} ({stageEnds} Rambahan x {catCfg?.arrows || 6} Panah)
                                    </li>
                                  );
                                })}
                                {localSettings.categoryConfigs?.[cat]?.h2hStartSize ? (
                                  <li>
                                    Bagan Aduan {localSettings.categoryConfigs?.[cat]?.h2hStartSize} Besar (Eliminasi: {localSettings.categoryConfigs?.[cat]?.matchEnds || 5} Rambahan • Semifinal: {localSettings.categoryConfigs?.[cat]?.semifinalEnds || localSettings.categoryConfigs?.[cat]?.matchEnds || 5} Rambahan • Final: {localSettings.categoryConfigs?.[cat]?.finalEnds || localSettings.categoryConfigs?.[cat]?.matchEnds || 5} Rambahan)
                                  </li>
                                ) : (localSettings.categoryConfigs?.[cat]?.eliminationStages?.length || 0) > 0 ? (
                                  <li>Penentuan Juara 1–4 Otomatis dari Hasil Akhir Sistem Perangkingan (Tanpa Bagan Aduan H2H)</li>
                                ) : (
                                  <li>Penentuan Juara Langsung dari Akumulasi Skor Kualifikasi Akhir</li>
                                )}
                                <li className="text-amber-800 font-black">
                                  Auto Shoot-Off: Jika ada nilai sama (seri), otomatis muncul penanda wajib Shoot-Off
                                </li>
                             </ol>
                          </div>
                        </div>
                      </div>
                      </>
                      )
                    )}
                  {cat === CategoryType.OFFICIAL && (
                      <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 flex items-center gap-3">
                        <Info className="w-4 h-4 text-blue-500" />
                        <p className="text-[10px] font-bold text-blue-700 uppercase italic">Hanya biaya pendaftaran.</p>
                      </div>
                    )}
                  </div>
                  );
                })
              ) : (
                <div className="col-span-full p-12 text-center bg-slate-50 border border-dashed border-slate-200">
                  <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest">Belum Ada Kategori.</p>
                </div>
              )}
            </div>
          </div>

            </div>
          )}

          {activeTab === 'PAYMENT' && !isPractice && (
            <div className="space-y-12 animate-in fade-in duration-500">
              {/* Card Shortcut to Finance & Proof Verification */}
              {onManageFinance && (
                <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-900 rounded-[2.5rem] p-6 sm:p-8 text-white flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl border border-emerald-500/20">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                      <Receipt className="w-7 h-7 text-emerald-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-lg sm:text-xl font-black font-oswald uppercase italic tracking-wide">
                          Verifikasi Bukti Transfer & Rekap Kas
                        </h4>
                        <span className="bg-emerald-500 text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full text-slate-950">
                          LIVE
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 font-medium mt-1 max-w-xl">
                        Lihat foto struk transfer yang diunggah pendaftar saat registrasi online, konfirmasi pendaftaran peserta, dan cetak invoice / rekap kas.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onManageFinance}
                    className="w-full sm:w-auto px-6 py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/30 active:scale-95 flex items-center justify-center gap-2 shrink-0 font-bold"
                  >
                    <Receipt className="w-4 h-4" /> Buka Panel Bukti Transfer
                  </button>
                </div>
              )}

              {/* Section: Otomatisasi Payment Gateway & Biaya Official */}
              <div className="bg-slate-50 p-6 md:p-8 rounded-[2rem] border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="flex items-center justify-between bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
                  <div className="flex items-center gap-3.5">
                    <div className={`p-2.5 rounded-xl ${localSettings.enableGateway ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-700'}`}>
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-black uppercase text-slate-900 leading-none">Payment Gateway</p>
                      <p className="text-[9px] font-bold text-slate-600 uppercase mt-1">Otomatisasi Status Lunas</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateSettings({ enableGateway: !localSettings.enableGateway })}
                    className="transition-all active:scale-90 shrink-0"
                  >
                    {localSettings.enableGateway ? <ToggleRight className="w-10 h-10 text-blue-600" /> : <ToggleLeft className="w-10 h-10 text-slate-600" />}
                  </button>
                </div>

                <label className="block bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
                  <div className="flex items-center gap-2">
                    <UsersIcon className="w-4 h-4 text-slate-700" />
                    <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest">Biaya Registrasi Official (Pusat)</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-black text-slate-700 italic">Rp</span>
                    <input
                      type="number"
                      value={localSettings.officialFee || 0}
                      onChange={e => updateSettings({ officialFee: parseInt(e.target.value) || 0 })}
                      className="w-full pl-12 pr-6 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black italic text-base text-slate-900 outline-none focus:border-blue-500 transition-all"
                      placeholder="Biaya Official"
                    />
                  </div>
                </label>
              </div>

              {/* Section: Manual Payment Target */}
              <div className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-4">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-green-50 rounded-2xl">
                      <Landmark className="w-6 h-6 text-green-600" />
                    </div>
                    <h3 className="text-2xl font-black font-oswald uppercase text-slate-800 italic">Metode Pembayaran Transfer</h3>
                </div>
                <button type="button" onClick={addPaymentMethod} className="bg-arcus-dark text-white px-5 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2">
                  <Plus className="w-3.5 h-3.5" /> Tambah Rekening
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                {(localSettings.paymentMethods || []).map((pm) => (
                  <div key={pm.id} className="bg-white p-8 rounded-[2.5rem] border-2 border-slate-100 relative group transition-all shadow-sm">
                    <button type="button" onClick={() => removePaymentMethod(pm.id)} className="absolute top-6 right-6 p-2 text-slate-300 hover:text-red-500 rounded-xl transition-all"><X className="w-5 h-5" /></button>
                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-1">
                        <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Nama Bank / Provider</span>
                        <input type="text" placeholder="Contoh: BCA, Mandiri, Dana" value={pm.provider} onChange={e => updatePaymentMethod(pm.id, 'provider', e.target.value)} className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Nomor Rekening</span>
                        <input type="text" placeholder="Masukkan nomor rekening..." value={pm.accountNumber} onChange={e => updatePaymentMethod(pm.id, 'accountNumber', e.target.value)} className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-black tracking-widest" />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Nama Pemilik Akun</span>
                        <input type="text" placeholder="Nama lengkap pemilik rekening..." value={pm.accountName} onChange={e => updatePaymentMethod(pm.id, 'accountName', e.target.value)} className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" />
                      </div>
                    </div>
                  </div>
                ))}
                {(localSettings.paymentMethods || []).length === 0 && (
                  <div className="col-span-full py-16 text-center space-y-6 bg-white rounded-[3rem] border-2 border-dashed border-slate-200">
                    <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center mx-auto">
                      <Landmark className="w-10 h-10 text-slate-200" />
                    </div>
                    <div className="space-y-2">
                       <p className="text-xs font-black text-slate-700 uppercase tracking-widest">Belum Ada Rekening Transfer</p>
                       <p className="text-[10px] text-slate-700 font-medium italic max-w-sm mx-auto">
                         Jika tidak ada rekening yang ditambahkan, sistem akan menggunakan setelan default pusat (jika tersedia).
                       </p>
                    </div>
                    <button type="button" onClick={addPaymentMethod} className="bg-slate-900 text-white px-8 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest mx-auto">
                      Atur Rekening Sekarang
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

          {activeTab === 'SCORERS' && (
            <div className="space-y-16 animate-in fade-in duration-500">
              {/* Delegasi Izin Bantuan Teknis Super Admin */}
              {!isPractice && (
                <TechnicalSupportCard 
                  settings={localSettings} 
                  onUpdateSettings={updateSettings} 
                  isSuperAdmin={isSuperAdmin} 
                  currentUserEmail={(event as any)?.organizerEmail || (localSettings as any)?.organizerEmail || globalSettings?.contactSupport || ''} 
                />
              )}

              <div className="space-y-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-4">
                  <div className="flex items-center gap-4">
                      <div className="p-3 bg-purple-50 rounded-2xl">
                        <UsersIcon className="w-6 h-6 text-purple-600" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-black font-oswald uppercase text-slate-800 italic">Tim Lapangan (Scorer)</h3>
                        <p className="text-[10px] font-bold text-slate-700 uppercase tracking-widest mt-0.5">Atur kode akses & batasan bantalan per petugas agar tidak tabrakan input</p>
                      </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {localScorers.length > 0 && (
                      <button 
                        type="button" 
                        onClick={autoDistributeTargets} 
                        className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2 transition-all"
                        title="Bagi rata total bantalan ke seluruh scorer yang ada"
                      >
                        <Zap className="w-3.5 h-3.5 text-purple-600" /> Otomatis Bagi Rata Bantalan
                      </button>
                    )}
                    <button type="button" onClick={addScorer} className="bg-purple-600 text-white px-5 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2 shadow-md shadow-purple-600/20 hover:bg-purple-700 transition-all">
                      <Plus className="w-3.5 h-3.5" /> Tambah Scorer
                    </button>
                  </div>
                </div>

                {/* Pengaturan Kategori & Sesi Aktif di HP Scorer */}
                {(() => {
                  const activeWaves = localSettings.scorerActiveFilter?.activeWaves || [];
                  const activeCategories = localSettings.scorerActiveFilter?.activeCategories || [];
                  const hasFilter = activeWaves.length > 0 || activeCategories.length > 0;

                  // Collect available waves from archers + waveLabels
                  const waveNumbers = Array.from(new Set<number>([
                    1,
                    ...(archers || []).map(a => Number(a.wave) || 1),
                    ...Object.keys(localSettings.autoTargetConfig?.waveLabels || {}).map(Number).filter(n => !isNaN(n) && n > 0)
                  ])).sort((a, b) => a - b);

                  // Collect available categories (configured + present in archers, excluding OFFICIAL)
                  const configCats = Object.keys(localSettings.categoryConfigs || {}).filter(c => c !== CategoryType.OFFICIAL);
                  const archerCats = Array.from(new Set((archers || []).map(a => a.category).filter((c): c is string => Boolean(c) && c !== CategoryType.OFFICIAL)));
                  const allCategories = sortCategoriesByAge(
                    configCats.length > 0
                      ? Array.from(new Set([...configCats, ...archerCats]))
                      : Array.from(new Set([...(Object.keys(CategoryType) as CategoryType[]).filter(c => c !== CategoryType.OFFICIAL), ...archerCats])),
                    localSettings.categoryConfigs
                  );

                  const updateScorerFilter = (nextWaves: number[], nextCats: string[]) => {
                    updateSettings({
                      scorerActiveFilter: {
                        activeWaves: nextWaves,
                        activeCategories: nextCats
                      }
                    });
                  };

                  const applyFilterNow = async () => {
                    if (!onSave) return;
                    const lid = toast.loading('Menerapkan filter ke semua HP Scorer...');
                    try {
                      localStorage.setItem(`admin_saved_settings_${eventId}`, JSON.stringify(localSettings));
                      await Promise.resolve(onSave(localSettings));
                      setIsDirty(false);
                      toast.success('Pengaturan tampilan HP Scorer berhasil diterapkan!', { id: lid });
                    } catch (err: any) {
                      toast.error('Gagal menerapkan ke server: ' + (err?.message || ''), { id: lid });
                    }
                  };

                  return (
                    <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white rounded-[2rem] p-6 md:p-8 border border-purple-500/20 shadow-xl space-y-6">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
                        <div className="flex items-start gap-3.5">
                          <div className="p-3 bg-purple-500/20 border border-purple-400/30 rounded-2xl shrink-0">
                            <Sliders className="w-5 h-5 text-purple-300" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-lg md:text-xl font-black font-oswald uppercase italic tracking-wide text-white">
                                Filter Kategori &amp; Sesi Aktif di HP Scorer
                              </h4>
                              <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                                hasFilter
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                                  : 'bg-white/10 text-slate-300 border-white/15'
                              }`}>
                                {hasFilter ? 'Mode Fokus Aktif' : 'Semua Tampil (Default)'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                              Atur sesi dan/atau kategori yang sedang bertanding agar HP Scorer di lapangan tidak bingung. Tetap mengikuti pembatasan bantalan per scorer dan tersedia tombol cadangan <strong className="text-white">&quot;Tampilkan Semua&quot;</strong> di HP Scorer.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {hasFilter && (
                            <button
                              type="button"
                              onClick={() => updateScorerFilter([], [])}
                              className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border border-white/10"
                            >
                              Reset (Semua)
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={applyFilterNow}
                            className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-lg shadow-emerald-500/20 active:scale-95"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            Terapkan ke HP Scorer
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Filter Sesi / Gelombang */}
                        <div className="space-y-2.5 bg-white/5 border border-white/10 rounded-2xl p-4">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-purple-300 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" /> 1. Sesi / Gelombang Aktif
                            </span>
                            <span className="text-[9px] text-slate-400 font-bold">
                              {activeWaves.length === 0 ? 'Semua Sesi' : `${activeWaves.length} Sesi Dipilih`}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => updateScorerFilter([], activeCategories)}
                              className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                                activeWaves.length === 0
                                  ? 'bg-white text-slate-900 border-white shadow-sm'
                                  : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                              }`}
                            >
                              Semua Sesi
                            </button>
                            {waveNumbers.map(w => {
                              const sample = (archers || []).find(a => (Number(a.wave) || 1) === w && a.sessionName);
                              const label = localSettings.autoTargetConfig?.waveLabels?.[w] || sample?.sessionName || `Sesi ${w}`;
                              const isSelected = activeWaves.includes(w);
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => {
                                    const next = isSelected
                                      ? activeWaves.filter(x => x !== w)
                                      : [...activeWaves, w].sort((a, b) => a - b);
                                    updateScorerFilter(next, activeCategories);
                                  }}
                                  className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                                    isSelected
                                      ? 'bg-purple-500 text-white border-purple-400 shadow-md shadow-purple-500/30'
                                      : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                                  }`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Filter Kategori Aktif */}
                        <div className="space-y-2.5 bg-white/5 border border-white/10 rounded-2xl p-4">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
                              <Trophy className="w-3.5 h-3.5" /> 2. Kategori yang Dimainkan
                            </span>
                            <span className="text-[9px] text-slate-400 font-bold">
                              {activeCategories.length === 0 ? 'Semua Kategori' : `${activeCategories.length} Kategori Dipilih`}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                            <button
                              type="button"
                              onClick={() => updateScorerFilter(activeWaves, [])}
                              className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                                activeCategories.length === 0
                                  ? 'bg-white text-slate-900 border-white shadow-sm'
                                  : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                              }`}
                            >
                              Semua Kategori
                            </button>
                            {allCategories.map(cat => {
                              const isSelected = activeCategories.includes(cat);
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    const next = isSelected
                                      ? activeCategories.filter(c => c !== cat)
                                      : [...activeCategories, cat];
                                    updateScorerFilter(activeWaves, next);
                                  }}
                                  className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                                    isSelected
                                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-md shadow-amber-400/20'
                                      : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                                  }`}
                                >
                                  {getCategoryDisplayName(cat, localSettings.categoryConfigs)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {localScorers.map((scorer, scorerIdx) => {
                    const totalTargets = localSettings.totalTargets || 1;
                    const mode = scorer.assignmentMode || (scorer.assignedTargets && scorer.assignedTargets.length > 0 ? 'RANGE' : 'ALL');
                    const assigned = scorer.assignedTargets || [];

                    return (
                      <div key={scorer.id} className="bg-white p-8 rounded-[2.5rem] border-2 border-slate-100 relative group transition-all shadow-sm space-y-6">
                        <button type="button" onClick={() => removeScorer(scorer.id)} className="absolute top-6 right-6 p-2 text-slate-300 hover:text-red-500 rounded-xl transition-all"><X className="w-5 h-5" /></button>
                        
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Nama Petugas</span>
                          <input 
                            type="text" 
                            value={scorer.name} 
                            onChange={e => updateScorer(scorer.id, 'name', e.target.value)} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" 
                            placeholder="Contoh: Scorer Lapangan 1"
                          />
                        </div>

                        <div className="flex items-center justify-between bg-slate-900 p-6 rounded-2xl">
                          <div>
                            <span className="text-[9px] font-black text-white/90 uppercase tracking-widest block">Kode Akses</span>
                            <span className="text-2xl font-black font-mono tracking-[0.3em] text-arcus-red">{scorer.accessCode}</span>
                          </div>
                          <button 
                            type="button"
                            onClick={() => updateScorer(scorer.id, 'accessCode', Math.floor(1000 + Math.random() * 9000).toString())}
                            className="p-3 bg-white/10 hover:bg-white/20 rounded-xl text-white transition-all"
                            title="Acak Kode Akses"
                          >
                            <Repeat className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Target Assignment Section */}
                        <div className="space-y-3 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest flex items-center gap-1.5">
                              <TargetIcon className="w-3.5 h-3.5 text-purple-600" /> Alokasi Bantalan Target
                            </span>
                            <span className="text-[8px] font-bold text-slate-700 uppercase tracking-widest">Total: {totalTargets} Bantalan</span>
                          </div>

                          {/* Mode Tabs */}
                          <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-xl border border-slate-200 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                updateScorer(scorer.id, 'assignmentMode', 'ALL');
                                updateScorer(scorer.id, 'assignedTargets', []);
                              }}
                              className={`py-1.5 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all ${mode === 'ALL' ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-800 hover:text-slate-800'}`}
                            >
                              Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const start = scorer.targetRangeStart || 1;
                                const end = scorer.targetRangeEnd || Math.min(2, totalTargets);
                                const targets = [];
                                for (let t = start; t <= end; t++) targets.push(t);
                                setLocalScorers(localScorers.map(s => s.id === scorer.id ? {
                                  ...s,
                                  assignmentMode: 'RANGE',
                                  targetRangeStart: start,
                                  targetRangeEnd: end,
                                  assignedTargets: targets
                                } : s));
                                setIsDirty(true);
                              }}
                              className={`py-1.5 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all ${mode === 'RANGE' ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-800 hover:text-slate-800'}`}
                            >
                              Rentang
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                updateScorer(scorer.id, 'assignmentMode', 'CUSTOM');
                              }}
                              className={`py-1.5 rounded-lg text-[8px] font-black uppercase tracking-wider transition-all ${mode === 'CUSTOM' ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-800 hover:text-slate-800'}`}
                            >
                              Pilih Manual
                            </button>
                          </div>

                          {/* Mode Content */}
                          {mode === 'ALL' && (
                            <div className="p-3 bg-white rounded-xl border border-slate-100 text-slate-600 text-[10px] font-bold">
                              Petugas dapat mengakses <span className="text-purple-700 font-black">Semua Bantalan (1 - {totalTargets})</span> tanpa pembatasan.
                            </div>
                          )}

                          {mode === 'RANGE' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <span className="text-[8px] font-black text-slate-700 uppercase tracking-widest block mb-1">Dari Bantalan</span>
                                  <input 
                                    type="number" 
                                    min={1} 
                                    max={totalTargets}
                                    value={scorer.targetRangeStart || 1}
                                    onChange={e => {
                                      const start = Math.max(1, Math.min(totalTargets, parseInt(e.target.value) || 1));
                                      const end = Math.max(start, scorer.targetRangeEnd || start);
                                      const targets = [];
                                      for (let t = start; t <= end; t++) targets.push(t);
                                      setLocalScorers(localScorers.map(s => s.id === scorer.id ? {
                                        ...s,
                                        targetRangeStart: start,
                                        targetRangeEnd: end,
                                        assignedTargets: targets
                                      } : s));
                                      setIsDirty(true);
                                    }}
                                    className="w-full bg-white rounded-xl border border-slate-200 p-2.5 text-center font-black text-sm"
                                  />
                                </div>
                                <div>
                                  <span className="text-[8px] font-black text-slate-700 uppercase tracking-widest block mb-1">Sampai Bantalan</span>
                                  <input 
                                    type="number" 
                                    min={scorer.targetRangeStart || 1} 
                                    max={totalTargets}
                                    value={scorer.targetRangeEnd || Math.min(2, totalTargets)}
                                    onChange={e => {
                                      const start = scorer.targetRangeStart || 1;
                                      const end = Math.max(start, Math.min(totalTargets, parseInt(e.target.value) || start));
                                      const targets = [];
                                      for (let t = start; t <= end; t++) targets.push(t);
                                      setLocalScorers(localScorers.map(s => s.id === scorer.id ? {
                                        ...s,
                                        targetRangeStart: start,
                                        targetRangeEnd: end,
                                        assignedTargets: targets
                                      } : s));
                                      setIsDirty(true);
                                    }}
                                    className="w-full bg-white rounded-xl border border-slate-200 p-2.5 text-center font-black text-sm"
                                  />
                                </div>
                              </div>
                              <div className="p-2.5 bg-purple-50 rounded-xl border border-purple-100 flex items-center justify-between text-[9px] font-black text-purple-700 uppercase">
                                <span>Akses: Bantalan {(scorer.assignedTargets || []).join(', ') || '-'}</span>
                                <span className="bg-purple-200 text-purple-900 px-2 py-0.5 rounded">{(scorer.assignedTargets || []).length} Bantalan</span>
                              </div>
                            </div>
                          )}

                          {mode === 'CUSTOM' && (
                            <div className="space-y-2">
                              <span className="text-[8px] font-black text-slate-700 uppercase tracking-widest block">Klik untuk memilih bantalan:</span>
                              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto no-scrollbar p-1">
                                {Array.from({ length: totalTargets }, (_, i) => i + 1).map(targetNum => {
                                  const isSelected = (scorer.assignedTargets || []).includes(targetNum);
                                  return (
                                    <button
                                      key={targetNum}
                                      type="button"
                                      onClick={() => {
                                        const current = scorer.assignedTargets || [];
                                        const next = isSelected 
                                          ? current.filter(t => t !== targetNum) 
                                          : [...current, targetNum].sort((a, b) => a - b);
                                        updateScorer(scorer.id, 'assignedTargets', next);
                                      }}
                                      className={`w-9 h-9 rounded-xl font-black text-xs transition-all border ${isSelected ? 'bg-purple-600 text-white border-purple-600 shadow-sm' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                                    >
                                      {targetNum}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="p-2.5 bg-purple-50 rounded-xl border border-purple-100 flex items-center justify-between text-[9px] font-black text-purple-700 uppercase">
                                <span>Akses: {(scorer.assignedTargets || []).length > 0 ? `Bantalan ${(scorer.assignedTargets || []).join(', ')}` : 'Belum dipilih'}</span>
                                <span className="bg-purple-200 text-purple-900 px-2 py-0.5 rounded">{(scorer.assignedTargets || []).length} Bantalan</span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2">
                           <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest block px-1">Izin Akses</span>
                           <div className="flex flex-wrap gap-2">
                              {['INPUT_SCORE', 'EDIT_ARCHER', 'MANAGE_MATCHES'].map(perm => (
                                <button
                                  key={perm}
                                  type="button"
                                  onClick={() => {
                                    const current = scorer.permissions || [];
                                    const next = current.includes(perm as any) 
                                      ? current.filter(p => p !== perm)
                                      : [...current, perm as any];
                                    updateScorer(scorer.id, 'permissions', next);
                                  }}
                                  className={`px-4 py-2 rounded-xl text-[8px] font-black uppercase tracking-widest border transition-all ${(scorer.permissions || []).includes(perm as any) ? 'bg-purple-600 border-purple-600 text-white' : 'bg-white border-slate-200 text-slate-700'}`}
                                >
                                  {perm.replace('_', ' ')}
                                </button>
                              ))}
                           </div>
                        </div>
                      </div>
                    );
                  })}
                  {localScorers.length === 0 && (
                    <div className="md:col-span-2 py-20 text-center space-y-4 bg-slate-50 rounded-[3rem] border-2 border-dashed border-slate-200">
                      <UsersIcon className="w-12 h-12 mx-auto text-slate-600" />
                      <p className="text-xs font-bold text-slate-700 uppercase tracking-widest">Belum ada tim lapangan yang ditambahkan</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'SPONSORSHIP' && !isPractice && (
            <div className="space-y-16 animate-in fade-in duration-500">
               <div className="space-y-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-4">
                  <div className="flex items-center gap-4">
                      <div className="p-3 bg-red-50 rounded-2xl">
                        <Heart className="w-6 h-6 text-arcus-red" />
                      </div>
                      <h3 className="text-2xl font-black font-oswald uppercase text-slate-800 italic">Sponsorship & Liputan</h3>
                  </div>
                  <button type="button" onClick={addSponsorship} className="bg-slate-900 text-white px-5 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2">
                    <Plus className="w-3.5 h-3.5" /> Tambah Sponsor
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {(localSettings.sponsorships || []).map((sponsor) => (
                    <div key={sponsor.id} className="bg-white p-8 rounded-[2.5rem] border-2 border-slate-100 relative group transition-all shadow-sm space-y-6">
                      <button type="button" onClick={() => removeSponsorship(sponsor.id)} className="absolute top-6 right-6 p-2 text-slate-300 hover:text-red-500 rounded-xl transition-all"><X className="w-5 h-5" /></button>
                      
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Tipe / Judul Sponsor</span>
                          <input 
                            type="text" 
                            value={sponsor.title} 
                            onChange={e => updateSponsorship(sponsor.id, 'title', e.target.value)} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-black italic uppercase" 
                            placeholder="Contoh: OFFICIAL PARTNER"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Nama Sponsor</span>
                          <input 
                            type="text" 
                            value={sponsor.name} 
                            onChange={e => updateSponsorship(sponsor.id, 'name', e.target.value)} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" 
                            placeholder="Contoh: PT. Maju Jaya"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1 flex items-center gap-2">
                           <Youtube className="w-3.5 h-3.5 text-red-600" /> Link Video Sponsor (Youtube URL)
                        </span>
                        <input 
                          type="url" 
                          value={sponsor.videoUrl || ''} 
                          onChange={e => updateSponsorship(sponsor.id, 'videoUrl', e.target.value)} 
                          className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" 
                          placeholder="https://www.youtube.com/watch?v=..."
                        />
                        <p className="text-[8px] font-bold text-slate-700 uppercase tracking-widest mt-2 italic">* Video ini akan ditampilkan pada mode TV/LCD.</p>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1 flex items-center gap-2">
                             <ImageIcon className="w-3.5 h-3.5 text-blue-600" /> Logo Sponsor (Upload Gambar / URL)
                          </span>
                          <label className="cursor-pointer px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-xs">
                            <Upload className="w-3 h-3 text-amber-400" />
                            <span>Unggah File Logo</span>
                            <input 
                              type="file" 
                              accept="image/*" 
                              className="hidden" 
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const lid = toast.loading('Mengunggah Logo Sponsor ke Storage...');
                                try {
                                  const folder = eventId || 'general';
                                  const res = await uploadImageAsset(
                                    file,
                                    `tournaments/${folder}/sponsor_${sponsor.id}_${Date.now()}`,
                                    { maxDim: 600, quality: 0.85, preserveAlpha: true, fallbackMaxDim: 350, fallbackQuality: 0.7 }
                                  );
                                  updateSponsorship(sponsor.id, 'logoUrl', res.url);
                                  toast.dismiss(lid);
                                  if (res.storedInCloud) {
                                    toast.success('Logo Sponsor tersimpan di Storage!');
                                  } else {
                                    toast.warning(`Logo Sponsor gagal ke Storage (${res.error || 'koneksi/izin'}), memakai versi kompresi mini.`);
                                  }
                                } catch (err: any) {
                                  toast.dismiss(lid);
                                  console.error('Gagal mengunggah logo sponsor:', err);
                                  toast.error('Gagal mengunggah logo sponsor');
                                } finally {
                                  e.target.value = '';
                                }
                              }} 
                            />
                          </label>
                        </div>
                        <input 
                          type="url" 
                          value={sponsor.logoUrl || ''} 
                          onChange={e => updateSponsorship(sponsor.id, 'logoUrl', resolveGoogleDriveUrl(e.target.value))} 
                          className="w-full rounded-xl border-slate-100 bg-slate-50 p-4 border text-sm font-bold" 
                          placeholder="Atau salin link logo Google Drive / Image URL..."
                        />
                        {/* Live Preview Box */}
                        <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-16 h-12 bg-white rounded-lg border border-slate-200 shadow-xs flex items-center justify-center p-1 shrink-0 overflow-hidden">
                              {sponsor.logoUrl ? (
                                <img 
                                  src={resolveGoogleDriveUrl(sponsor.logoUrl)} 
                                  alt="Preview Logo" 
                                  className="max-h-10 w-auto max-w-full object-contain"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <ImageIcon className="w-5 h-5 text-slate-300" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-black uppercase text-slate-700 truncate">
                                {sponsor.logoUrl ? 'Logo Terpasang (Siap Tampil di Scoreboard)' : 'Belum Ada Logo (Unggah file atau tempel URL)'}
                              </p>
                              <p className="text-[8px] text-slate-600 font-bold uppercase tracking-wider">
                                Ditampilkan dengan jelas & menonjol di bagian bawah live scoreboard
                              </p>
                            </div>
                          </div>
                          {sponsor.logoUrl && (
                            <button
                              type="button"
                              onClick={() => updateSponsorship(sponsor.id, 'logoUrl', '')}
                              className="text-[9px] font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-md transition-colors shrink-0"
                            >
                              Hapus Logo
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {(localSettings.sponsorships || []).length === 0 && (
                    <div className="md:col-span-2 py-20 text-center space-y-4 bg-slate-50 rounded-[3rem] border-2 border-dashed border-slate-200">
                      <Heart className="w-12 h-12 mx-auto text-slate-600 opacity-30" />
                      <div>
                        <p className="text-xs font-black text-slate-700 uppercase tracking-widest">Belum ada sponsor yang ditambahkan</p>
                        <p className="text-[9px] font-bold text-slate-700 uppercase mt-2 italic">Tambahkan sponsor untuk ditampilkan di slideshow livescore & mode TV.</p>
                      </div>
                      <button type="button" onClick={addSponsorship} className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-[9px] font-black uppercase tracking-widest mt-4">
                        Tambah Sponsor Pertama
                      </button>
                    </div>
                  )}
                </div>
               </div>
            </div>
          )}

          {activeTab === 'RUNDOWN' && (
            <div className="space-y-16 animate-in fade-in duration-500">
               <div className="space-y-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-100 pb-4 gap-4">
                  <div className="flex items-center gap-4">
                      <div className="p-3 bg-red-50 rounded-2xl">
                        <Clock className="w-6 h-6 text-arcus-red" />
                      </div>
                      <h3 className="text-2xl font-black font-oswald uppercase text-slate-800 italic">Rundown Kegiatan & Jadwal Lomba</h3>
                  </div>
                  <button type="button" onClick={addRundownItem} className="bg-slate-900 text-white px-5 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-2">
                    <Plus className="w-3.5 h-3.5" /> Tambah Rundown
                  </button>
                </div>

                <div className="space-y-6">
                  {(localSettings.rundown || []).map((item) => (
                    <div key={item.id} className="bg-white p-6 md:p-8 rounded-[2rem] border-2 border-slate-100 relative group transition-all shadow-sm space-y-6">
                      <button type="button" onClick={() => removeRundownItem(item.id)} className="absolute top-6 right-6 p-2 text-slate-300 hover:text-red-500 rounded-xl transition-all">
                        <X className="w-5 h-5" />
                      </button>
                      
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Kegiatan / Aktivitas</span>
                          <input 
                            type="text" 
                            value={item.activity} 
                            onChange={e => updateRundownItem(item.id, { activity: e.target.value })} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-bold text-slate-900" 
                            placeholder="Contoh: Kualifikasi Sesi 1 / Istirahat..."
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Kategori / Sesi</span>
                          <select 
                            value={item.category} 
                            onChange={e => updateRundownItem(item.id, { category: e.target.value })} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-bold text-slate-900"
                          >
                            <option value="ALL">Semua Kategori / Event</option>
                            {sortCategoriesByAge(
                              Object.keys(localSettings.categoryConfigs || {}),
                              localSettings.categoryConfigs
                            ).map((cat) => (
                              <option key={cat} value={cat}>{getCategoryDisplayName(cat, localSettings.categoryConfigs)}</option>
                            ))}
                            <option value="REST">Istirahat / Sholat / Makan</option>
                            <option value="OPENING">Pembukaan / Sambutan</option>
                            <option value="AWARDS">Penyerahan Medali</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3 md:col-span-1">
                          <div className="space-y-1">
                            <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Mulai</span>
                            <input 
                              type="time" 
                              value={item.startTime} 
                              onChange={e => updateRundownItem(item.id, { startTime: e.target.value })} 
                              className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-bold text-slate-900" 
                            />
                          </div>
                          <div className="space-y-1">
                            <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Selesai</span>
                            <input 
                              type="time" 
                              value={item.endTime} 
                              onChange={e => updateRundownItem(item.id, { endTime: e.target.value })} 
                              className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-bold text-slate-900" 
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1 flex items-center justify-between">
                            <span>Hari / Tanggal</span>
                            <span className="text-[7px] text-slate-700 lowercase">Opsional</span>
                          </span>
                          <input 
                            type="text" 
                            placeholder={localSettings.eventDate || "DD-MM-YYYY"}
                            value={item.date || ''} 
                            onChange={e => updateRundownItem(item.id, { date: e.target.value })} 
                            className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-bold text-slate-900" 
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest px-1">Keterangan Tambahan / Catatan</span>
                        <input 
                          type="text" 
                          value={item.notes || ''} 
                          onChange={e => updateRundownItem(item.id, { notes: e.target.value })} 
                          className="w-full rounded-xl border-slate-100 bg-slate-50 p-3.5 border text-sm font-semibold text-slate-900" 
                          placeholder="Tambahkan info / catatan untuk peserta..."
                        />
                      </div>
                    </div>
                  ))}
                  {(localSettings.rundown || []).length === 0 && (
                    <div className="py-20 text-center space-y-4 bg-slate-50 rounded-[3rem] border-2 border-dashed border-slate-200">
                      <Clock className="w-12 h-12 mx-auto text-slate-600 opacity-30" />
                      <div>
                        <p className="text-xs font-black text-slate-700 uppercase tracking-widest">Belum ada rundown yang dibuat</p>
                        <p className="text-[9px] font-bold text-slate-700 uppercase mt-2 italic">Buat jadwal rundown agar peserta mengetahui jam tanding untuk tiap kategori lomba.</p>
                      </div>
                      <button type="button" onClick={addRundownItem} className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-[9px] font-black uppercase tracking-widest mt-4">
                        Buat Rundown Pertama
                      </button>
                    </div>
                  )}
                </div>
               </div>
            </div>
          )}

          {/* DANGER ZONE: DELETE EVENT */}
          {isSuperAdmin && (
            <div className="bg-red-50 rounded-[3rem] p-12 border-2 border-dashed border-red-200 space-y-8">
               <div className="flex items-center gap-4">
                  <div className="p-3 bg-red-600 rounded-2xl text-white shadow-lg">
                     <Trash2 className="w-6 h-6" />
                  </div>
                  <div>
                     <h3 className="text-2xl font-black font-oswald uppercase italic text-red-900 leading-none">Danger Zone</h3>
                     <p className="text-xs font-bold text-red-700 uppercase tracking-widest mt-2">Gunakan dengan sangat hati-hati!</p>
                  </div>
               </div>
               
               <div className="flex flex-col md:flex-row items-center justify-between gap-8">
                  <p className="text-sm font-medium text-red-800 leading-relaxed max-w-2xl italic">
                     Jika turnamen ini tidak jadi dilaksanakan atau terdapat kesalahan fatal, Anda dapat menghapusnya. <strong>Tindakan ini permanen</strong> dan akan menghapus seluruh database peserta serta skor yang sudah terekam.
                  </p>
                  <button 
                    type="button" 
                    onClick={handleDeleteClick}
                    className="bg-red-600 text-white px-6 py-3 rounded-xl font-black uppercase text-[10px] tracking-widest shadow-lg shadow-red-600/20 hover:bg-red-700 active:scale-95 transition-all whitespace-nowrap"
                  >
                     Hapus {isPractice ? 'Latihan' : 'Turnamen'}
                  </button>
               </div>
            </div>
          )}

          <div className="pt-10 sticky bottom-8 z-40 px-12 pb-12 bg-gradient-to-t from-white via-white/95 to-transparent -mx-12">
            <button type="submit" className={`w-full text-white font-black py-5 rounded-[2rem] shadow-xl transition-all flex items-center justify-center gap-4 text-xl font-oswald uppercase tracking-[0.2em] italic ${isPractice ? 'bg-teal-700' : 'bg-arcus-red shadow-arcus-red/30'}`}>
              <Save className="w-6 h-6" /> {isPractice ? 'Simpan Latihan' : 'Simpan Konfigurasi'}
            </button>
          </div>
        </form>
        )}
      </div>

      {showDraftConfirm && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[110] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[3rem] shadow-2xl p-10 text-center space-y-8 animate-in zoom-in-95">
            <div className="w-20 h-20 rounded-3xl bg-amber-50 border-2 border-amber-100 flex items-center justify-center mx-auto shadow-xl">
              <AlertTriangle className="w-10 h-10 text-amber-500" />
            </div>
            <div className="space-y-3">
              <h3 className="text-2xl font-black font-oswald uppercase italic tracking-tight text-slate-900">Pengaturan Belum Lengkap</h3>
              <p className="text-slate-800 font-medium leading-relaxed">
                Beberapa informasi penting belum diisi. Tetap simpan sebagai draft?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <button type="button" onClick={() => setShowDraftConfirm(false)} className="py-4 bg-slate-100 text-slate-800 rounded-2xl font-black uppercase text-[10px]">Lengkapi</button>
              <button type="button" onClick={executeFinalSave} className="py-4 bg-arcus-dark text-white rounded-2xl font-black uppercase text-[10px] shadow-xl">Ya, Simpan Draft</button>
            </div>
          </div>
        </div>
      )}

      {showModeConfirm.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-8 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 flex items-center justify-center mx-auto">
              <Repeat className="w-8 h-8 text-blue-500" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-900">Ubah Mode?</h3>
              <p className="text-slate-800 text-sm">{showModeConfirm.msg}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setShowModeConfirm({ ...showModeConfirm, isOpen: false })} className="py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs">Batal</button>
              <button 
                onClick={() => {
                  updateSettings({ isPractice: showModeConfirm.next });
                  setShowModeConfirm({ ...showModeConfirm, isOpen: false });
                }} 
                className="py-3 bg-blue-600 text-white rounded-xl font-bold text-xs shadow-md"
              >
                Ya, Ubah
              </button>
            </div>
          </div>
        </div>
      )}

      {showUnsavedConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-8 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8 text-amber-500" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-900">Belum Disimpan</h3>
              <p className="text-slate-800 text-sm">
                Perubahan yang Anda buat belum disimpan. Tetap kembali ke dashboard?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setShowUnsavedConfirm(false)} className="py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs">Batal</button>
              <button onClick={handleExitAdminPanel} className="py-3 bg-red-600 text-white rounded-xl font-bold text-xs shadow-md">Ya, Keluar</button>
            </div>
          </div>
        </div>
      )}

      {showConfirmModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-8 text-center space-y-6">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto ${isPractice ? 'bg-teal-50' : 'bg-amber-50'}`}>
              {isPractice ? <Zap className="w-8 h-8 text-teal-500" /> : <AlertTriangle className="w-8 h-8 text-amber-500" />}
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-900">Simpan Perubahan?</h3>
              <p className="text-slate-800 text-sm">Data konfigurasi akan segera diterapkan.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setShowConfirmModal(false)} className="py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs">Batal</button>
              <button type="button" onClick={handleFinalSave} className={`py-3 text-white rounded-xl font-bold text-xs shadow-md ${isPractice ? 'bg-teal-700' : 'bg-slate-900'}`}>Ya, Simpan</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-8 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-red-50 flex items-center justify-center mx-auto">
              <Trash2 className="w-8 h-8 text-red-500" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-900">Hapus {isPractice ? 'Latihan' : 'Turnamen'}?</h3>
              <p className="text-slate-800 text-sm">
                Tindakan ini permanen. Semua data peserta, skor, dan pengaturan akan dihapus selamanya.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setShowDeleteConfirm(false)} className="py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs">Batal</button>
              <button onClick={executeDelete} className="py-3 bg-red-600 text-white rounded-xl font-bold text-xs shadow-md">Ya, Hapus</button>
            </div>
          </div>
        </div>
      )}

      {/* Official Stage & Round Report Print Modal */}
      {showPrintReportModal && (
        <PrintRoundReportModal 
          event={({
            ...(event || {}),
            id: eventId,
            status: event?.status || 'ACTIVE',
            settings: localSettings,
            archers: archers.length > 0 ? archers : (event?.archers || []),
            officials: officials.length > 0 ? officials : (event?.officials || []),
            scores: event?.scores || [],
            matches: event?.matches || {},
            registrations: event?.registrations || [],
            scoreLogs: event?.scoreLogs || []
          } as any)}
          onClose={() => setShowPrintReportModal(false)}
        />
      )}

      {/* Official Berita Acara Modal */}
      {showBeritaAcaraModal && (
        <BeritaAcaraModal
          isOpen={showBeritaAcaraModal}
          event={({
            ...(event || {}),
            id: eventId,
            status: event?.status || 'ACTIVE',
            settings: localSettings,
            archers: archers.length > 0 ? archers : (event?.archers || []),
            officials: officials.length > 0 ? officials : (event?.officials || []),
            scores: event?.scores || [],
            matches: event?.matches || {},
            registrations: event?.registrations || [],
            scoreLogs: event?.scoreLogs || []
          } as any)}
          onClose={() => setShowBeritaAcaraModal(false)}
        />
      )}

      {/* Official Score Sheet Print Modal */}
      {showPrintScoreSheetsModal && (
        <PrintScoreSheetsModal 
          isOpen={showPrintScoreSheetsModal}
          event={({
            ...(event || {}),
            id: eventId,
            status: event?.status || 'ACTIVE',
            settings: localSettings,
            archers: archers.length > 0 ? archers : (event?.archers || []),
            officials: officials.length > 0 ? officials : (event?.officials || []),
            scores: event?.scores || [],
            matches: event?.matches || {},
            registrations: event?.registrations || [],
            scoreLogs: event?.scoreLogs || []
          } as any)}
          onClose={() => setShowPrintScoreSheetsModal(false)}
        />
      )}

      {/* Official Match Play / Elimination Score Sheet Print Modal */}
      {showPrintEliminationModal && (
        <PrintEliminationSheetsModal
          isOpen={showPrintEliminationModal}
          event={({
            ...(event || {}),
            id: eventId,
            status: event?.status || 'ACTIVE',
            settings: localSettings,
            archers: archers.length > 0 ? archers : (event?.archers || []),
            officials: officials.length > 0 ? officials : (event?.officials || []),
            scores: event?.scores || [],
            matches: event?.matches || {},
            registrations: event?.registrations || [],
            scoreLogs: event?.scoreLogs || []
          } as any)}
          onClose={() => setShowPrintEliminationModal(false)}
        />
      )}

      {/* Official E-Sertifikat Turnamen Panahan Modal */}
      {showPrintCertificateModal && (
        <PrintCertificateModal
          isOpen={showPrintCertificateModal}
          initialCategory={(
            archers.find(a => a.category && a.category !== CategoryType.OFFICIAL)?.category ||
            sortCategoriesByAge(
              Object.keys(localSettings.categoryConfigs || {}).filter(c => c !== CategoryType.OFFICIAL),
              localSettings.categoryConfigs
            )[0] ||
            CategoryType.U9_PUTRA
          ) as CategoryType}
          event={({
            ...(event || {}),
            id: eventId,
            status: event?.status || 'ACTIVE',
            settings: localSettings,
            archers: archers.length > 0 ? archers : (event?.archers || []),
            officials: officials.length > 0 ? officials : (event?.officials || []),
            scores: event?.scores || [],
            matches: event?.matches || {},
            registrations: event?.registrations || [],
            scoreLogs: event?.scoreLogs || []
          } as any)}
          onClose={() => setShowPrintCertificateModal(false)}
          onSaveSettings={async (updatedSettings) => {
            const merged = mergeTournamentSettings(localSettings, updatedSettings);
            setLocalSettings(merged);
            try {
              localStorage.setItem(`admin_saved_settings_${eventId}`, JSON.stringify(merged));
              if (localStorage.getItem(`admin_draft_${eventId}`) || isDirty) {
                localStorage.setItem(`admin_draft_${eventId}`, JSON.stringify(merged));
              }
            } catch (e) {}
            await Promise.resolve(onSave(merged));
          }}
        />
      )}

      {/* Tambah Kategori Kustom Modal */}
      {showAddCustomCategoryModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-6 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black font-oswald uppercase italic text-slate-900">
                    Tambah Kategori Kustom
                  </h3>
                  <p className="text-[10px] text-slate-500 font-semibold">
                    Buat kategori khusus sesuai kebutuhan turnamen Anda
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCustomCategoryModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs font-bold text-slate-700">
              {localSettings.archeryType !== 'MODERN_WA' && (
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Divisi Tradisional
                  </label>
                  <select
                    value={customCatForm.division}
                    onChange={e => {
                      const nextDiv = e.target.value as TraditionalDivision;
                      setCustomCatForm(prev => ({
                        ...prev,
                        division: nextDiv,
                        targetType:
                          nextDiv === 'HBA'
                            ? TargetType.HBA_ABILASA_7_5M
                            : nextDiv === 'JEMPARING'
                            ? TargetType.BANDUL_JEMPARING
                            : TargetType.FACE_MEGA_MENDUNG,
                        distance: nextDiv === 'HBA' ? '90m Track' : nextDiv === 'JEMPARING' ? '30m' : '20m',
                        arrows: nextDiv === 'HBA' ? 5 : nextDiv === 'JEMPARING' ? 4 : 6,
                        ends: nextDiv === 'HBA' ? 3 : nextDiv === 'JEMPARING' ? 15 : 7
                      }));
                    }}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  >
                    <option value="GROUND">Ground Archery / On-Foot (Standar Tradisional)</option>
                    <option value="HBA">HBA / Horseback Archery (Standar Nasional + IHAA)</option>
                    <option value="JEMPARING">Jemparing / Jemparingan Bandul (Standar Tradisional)</option>
                  </select>
                </div>
              )}

              {/* Nama Kategori */}
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                  Nama Kategori <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Horsebow Dewasa, HBA Raid 233, Jemparing Putri..."
                  value={customCatForm.name}
                  onChange={e => setCustomCatForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                />
              </div>

              {/* Jarak & Target Face */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Jarak Tembak
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 20m, 30m, 90m Track..."
                    value={customCatForm.distance}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, distance: e.target.value }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Target Face
                  </label>
                  <select
                    value={customCatForm.targetType}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, targetType: e.target.value as TargetType }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  >
                    {(Object.values(TargetType) as TargetType[]).map(t => (
                      <option key={t} value={t}>{TARGET_LABELS[t] || t}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pratinjau Visual Target Face di Modal Kategori Kustom */}
              <div className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div className={`${customCatForm.targetType === TargetType.HBA_SUPER_SEMAR ? 'w-32' : 'w-16'} h-16 bg-white border border-slate-200 rounded-lg p-1 flex items-center justify-center shrink-0`}>
                  <TargetFaceSvg
                    targetType={customCatForm.targetType}
                    className={customCatForm.targetType === TargetType.HBA_SUPER_SEMAR ? 'w-full h-auto' : 'w-full h-full'}
                  />
                </div>
                <div className="min-w-0">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 block">
                    Visual Target Face Terpilih
                  </span>
                  <p className="text-xs font-black text-slate-900 truncate">
                    {TARGET_LABELS[customCatForm.targetType] || customCatForm.targetType}
                  </p>
                </div>
              </div>

              {/* Panah & Rambahan */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Total Panah
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="36"
                    value={customCatForm.arrows}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, arrows: parseInt(e.target.value) || 0 }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Jumlah Rambahan (Kualifikasi)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="6"
                    value={customCatForm.ends}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, ends: parseInt(e.target.value) || 0 }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
              </div>

              {/* Rambahan Babak Eliminasi, Semifinal & Final */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[9.5px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Babak Eliminasi
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="5"
                    value={customCatForm.matchEnds}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, matchEnds: parseInt(e.target.value) || 0 }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold text-center focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Semifinal
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="5"
                    value={customCatForm.semifinalEnds}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, semifinalEnds: parseInt(e.target.value) || 0 }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold text-center focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Final
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="5"
                    value={customCatForm.finalEnds}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, finalEnds: parseInt(e.target.value) || 0 }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold text-center focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
              </div>

              {/* Biaya & Kuota */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Biaya Registrasi (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={customCatForm.registrationFee}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, registrationFee: parseInt(e.target.value) || 0 }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-900 tracking-wider mb-1">
                    Batas Kuota <span className="text-slate-400 font-normal lowercase">(kosong = unlimit)</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={customCatForm.quota}
                    onChange={e => setCustomCatForm(prev => ({ ...prev, quota: e.target.value }))}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-bold focus:border-indigo-600 focus:bg-white outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddCustomCategoryModal(false)}
                className="flex-1 py-3 text-slate-600 font-black text-xs uppercase rounded-xl hover:bg-slate-100 transition-all border border-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveCustomCategory}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-indigo-600/25 active:scale-95"
              >
                Simpan Kategori
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
