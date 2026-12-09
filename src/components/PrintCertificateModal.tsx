import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Printer, Download, Award, Trophy, Medal, Target, 
  Settings2, Image as ImageIcon, Upload, Trash2, Check, 
  X, ChevronLeft, ChevronRight, RefreshCw, Sliders, 
  Palette, Eye, Sparkles, ShieldCheck, FileText, CheckCircle2,
  Users, Layers, ExternalLink, HelpCircle, Loader2, AlertTriangle
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ArcheryEvent, CategoryType, Archer, Match, TournamentSettings, CertificateConfig, CertificateTemplateStyle, CertificateSignatory } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { findCategoryConfig } from '../lib/firestoreUtils';
import { getNormalizedScoreSession, resolveCategoryPodiumAndFinalStandings } from '../lib/bracketSeeding';
import { resolveGoogleDriveUrl, uploadImageAsset } from '../lib/photoService';
import { toast } from 'sonner';

interface Props {
  isOpen?: boolean;
  onClose: () => void;
  event: ArcheryEvent;
  initialCategory?: CategoryType;
  onSaveSettings?: (settings: TournamentSettings) => void;
}

export interface CertificateRecipient {
  id: string;
  archerId: string;
  archerName: string;
  club: string;
  category: CategoryType;
  categoryLabel: string;
  targetNo?: number;
  position?: string;
  awardType: 'PODIUM' | 'PARTICIPANT';
  predicate: string; // e.g. "JUARA 1 (MEDALI EMAS)", "PESERTA RESMI", dll.
  medalType?: 'GOLD' | 'SILVER' | 'BRONZE' | 'FOURTH' | 'PARTICIPANT';
  scoreTotal?: number;
  rank?: number;
  certificateNumber: string;
}

const DEFAULT_CERT_TITLE = 'SERTIFIKAT PENGHARGAAN';
const DEFAULT_CERT_SUBTITLE = 'Diberikan dengan penuh kehormatan dan apresiasi kepada:';
const DEFAULT_BODY_TEMPLATE =
  'Atas dedikasi, sportivitas, dan partisipasi gemilang dalam kejuaraan {TOURNAMENT_NAME} Kategori {CATEGORY}, yang diselenggarakan pada {DATE} di {LOCATION}.';

const getDefaultSignatories = (): CertificateSignatory[] => [
  {
    id: '1',
    name: 'Ketua Panitia Pelaksana',
    role: 'Ketua Panitia',
    signatureUrl: ''
  },
  {
    id: '2',
    name: 'Technical Delegate / Wasit',
    role: 'Technical Delegate',
    signatureUrl: ''
  }
];

const normalizeParticipantLabel = (raw?: string) => {
  if (raw && /resmi/i.test(raw)) return 'Peserta';
  return raw || 'Peserta';
};

export default function PrintCertificateModal({
  isOpen = true,
  onClose,
  event,
  initialCategory = CategoryType.ADULT_PUTRA,
  onSaveSettings
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType | 'ALL'>(initialCategory);
  const [recipientFilter, setRecipientFilter] = useState<'WINNERS_ONLY' | 'ALL_PARTICIPANTS' | 'CUSTOM_SELECTION'>('WINNERS_ONLY');
  const [selectedArcherIds, setSelectedArcherIds] = useState<string[]>([]);
  const [currentPreviewIndex, setCurrentPreviewIndex] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<'PREVIEW' | 'SETTINGS'>('PREVIEW');
  const [isPrintingNow, setIsPrintingNow] = useState(false);
  const [printScope, setPrintScope] = useState<'ALL' | 'SINGLE'>('ALL');
  const [saveStatus, setSaveStatus] = useState<'IDLE' | 'SAVING' | 'SAVED'>('IDLE');

  // Load existing certificate config or establish robust defaults
  const existingConfig = event.settings?.certificateConfig;
  const [templateStyle, setTemplateStyle] = useState<CertificateTemplateStyle>(existingConfig?.templateStyle || 'ROYAL_GOLD');
  const [customBgUrl, setCustomBgUrl] = useState<string>(existingConfig?.customBackgroundUrl || '');
  const [useCustomBgOnly, setUseCustomBgOnly] = useState<boolean>(existingConfig?.useCustomBackgroundOnly || false);
  const [printTextOnlyMode, setPrintTextOnlyMode] = useState<boolean>(existingConfig?.printTextOnlyMode || false);
  const [certTitle, setCertTitle] = useState<string>(existingConfig?.title || DEFAULT_CERT_TITLE);
  const [certSubtitle, setCertSubtitle] = useState<string>(existingConfig?.subtitle || DEFAULT_CERT_SUBTITLE);
  const [bodyTemplate, setBodyTemplate] = useState<string>(existingConfig?.bodyTextTemplate || DEFAULT_BODY_TEMPLATE);
  const [showTournamentLogo, setShowTournamentLogo] = useState<boolean>(existingConfig?.showTournamentLogo ?? true);
  const [showClubLogo, setShowClubLogo] = useState<boolean>(existingConfig?.showClubLogo ?? true);
  const [showSecondaryLogo, setShowSecondaryLogo] = useState<boolean>(existingConfig?.showSecondaryLogo ?? true);
  const [showMedalBadge, setShowMedalBadge] = useState<boolean>(existingConfig?.showMedalBadge ?? true);
  const [showQrVerification, setShowQrVerification] = useState<boolean>(existingConfig?.showQrVerification ?? true);
  const [showDateLocation, setShowDateLocation] = useState<boolean>(existingConfig?.showDateLocation ?? true);
  const [nameOffsetY, setNameOffsetY] = useState<number>(existingConfig?.nameOffsetY ?? 0);
  const [nameFontSize, setNameFontSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(existingConfig?.nameFontSize || 'lg');
  const [titleFontSize, setTitleFontSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(existingConfig?.titleFontSize || 'lg');
  const [bodyFontSize, setBodyFontSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(existingConfig?.bodyFontSize || 'lg');
  const [logoSize, setLogoSize] = useState<'sm' | 'md' | 'lg' | 'xl' | '2xl'>((existingConfig?.logoSize as any) || 'lg');
  const [qrCodeSize, setQrCodeSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(existingConfig?.qrCodeSize || 'lg');
  const [fontFamily, setFontFamily] = useState<'PLAYFAIR' | 'CINZEL' | 'GARAMOND' | 'OSWALD' | 'MONTSERRAT'>(
    existingConfig?.fontFamily || 'PLAYFAIR'
  );
  const [sectionSpacing, setSectionSpacing] = useState<'COMPACT' | 'BALANCED' | 'SPREAD'>(
    existingConfig?.sectionSpacing || 'COMPACT'
  );
  const [sectionGap, setSectionGap] = useState<number>(existingConfig?.sectionGap ?? 14);
  const [manualCertNumbers, setManualCertNumbers] = useState<Record<string, string>>(
    existingConfig?.manualCertNumbers || {}
  );
  const [manualCertNumberFormat, setManualCertNumberFormat] = useState<string>(
    existingConfig?.manualCertNumberFormat || ''
  );
  const [primaryTextColor, setPrimaryTextColor] = useState<string>(existingConfig?.primaryTextColor || '#0f172a');
  const [customStampUrl, setCustomStampUrl] = useState<string>(existingConfig?.customStampUrl || '');
  const [participantPredicateStyle, setParticipantPredicateStyle] = useState<'PESERTA_ONLY' | 'WITH_RANK'>(
    existingConfig?.participantPredicateStyle || 'PESERTA_ONLY'
  );
  const [participantCustomLabel, setParticipantCustomLabel] = useState<string>(() =>
    normalizeParticipantLabel(existingConfig?.participantCustomLabel)
  );
  const [centerOffsetY, setCenterOffsetY] = useState<number>(existingConfig?.centerOffsetY ?? 0);
  const [allowParticipantDownload, setAllowParticipantDownload] = useState<boolean>(
    Boolean(existingConfig?.allowParticipantDownload)
  );
  const [isUploadingBg, setIsUploadingBg] = useState<boolean>(false);
  const [isUploadingStamp, setIsUploadingStamp] = useState<boolean>(false);
  const [uploadingSigIndex, setUploadingSigIndex] = useState<number | null>(null);
  const isUploadingAnyRef = useRef<boolean>(false);
  isUploadingAnyRef.current = isUploadingBg || isUploadingStamp || uploadingSigIndex !== null;
  const [bgRetryStage, setBgRetryStage] = useState<number>(0);
  const [bgLoadError, setBgLoadError] = useState<boolean>(false);
  const [bgLoaded, setBgLoaded] = useState<boolean>(false);

  useEffect(() => {
    setBgRetryStage(0);
    setBgLoadError(false);
    setBgLoaded(false);
  }, [customBgUrl]);

  const extractGoogleDriveId = (rawUrl: string): string | null => {
    const cleaned = rawUrl.trim();
    const m1 = cleaned.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m1?.[1]) return m1[1];
    const m2 = cleaned.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m2?.[1]) return m2[1];
    const m3 = cleaned.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
    if (m3?.[1]) return m3[1];
    const m4 = cleaned.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (m4?.[1] && (cleaned.includes('drive.google.com') || cleaned.includes('docs.google.com'))) return m4[1];
    return null;
  };

  const getCustomBgSrc = (rawUrl: string): string | null => {
    const cleaned = (rawUrl || '').trim();
    if (!cleaned) return null;

    // Handle Google Drive URLs with multi-stage reliable CDN fallbacks
    const driveId = extractGoogleDriveId(cleaned);
    if (driveId) {
      if (bgRetryStage === 0) {
        return `https://drive.google.com/thumbnail?id=${driveId}&sz=w2000`;
      }
      if (bgRetryStage === 1) {
        return `https://lh3.googleusercontent.com/d/${driveId}`;
      }
      if (bgRetryStage === 2) {
        return `https://drive.usercontent.google.com/download?id=${driveId}&export=view&authuser=0`;
      }
      return `https://drive.google.com/uc?export=view&id=${driveId}`;
    }

    // Handle Dropbox share links (?dl=0 or ?dl=1 -> ?raw=1)
    if (cleaned.includes('dropbox.com')) {
      return cleaned.replace(/([?&])dl=[01]\b/, '$1raw=1');
    }

    return resolveGoogleDriveUrl(cleaned);
  };

  const handleCustomBgError = (failedStage: number) => {
    const cleaned = (customBgUrl || '').trim();
    const isDrive = Boolean(extractGoogleDriveId(cleaned));
    if (isDrive && failedStage < 3) {
      setBgRetryStage(prev => (prev === failedStage ? failedStage + 1 : prev));
    } else {
      setBgLoaded(false);
      setBgLoadError(true);
    }
  };

  // Helper font family styling
  const getFontFamilyStyle = (font: string) => {
    switch (font) {
      case 'CINZEL':
        return "'Cinzel', Georgia, serif";
      case 'GARAMOND':
        return "'Cormorant Garamond', Georgia, serif";
      case 'OSWALD':
        return "'Oswald', sans-serif";
      case 'MONTSERRAT':
        return "'Montserrat', sans-serif";
      case 'PLAYFAIR':
      default:
        return "'Playfair Display', Georgia, serif";
    }
  };

  const handleUpdateRecipientCertNumber = (archerId: string, newNumber: string) => {
    setManualCertNumbers(prev => ({
      ...prev,
      [archerId]: newNumber
    }));
  };

  // Signatories
  const [signatories, setSignatories] = useState<CertificateSignatory[]>(() => {
    if (existingConfig?.signatories && existingConfig.signatories.length > 0) {
      return existingConfig.signatories.map(s => ({ ...s }));
    }
    return getDefaultSignatories();
  });

  const fileBgInputRef = useRef<HTMLInputElement>(null);
  const fileStampInputRef = useRef<HTMLInputElement>(null);

  const normalizeCertificateConfig = (cfg?: CertificateConfig): CertificateConfig => ({
    templateStyle: cfg?.templateStyle || 'ROYAL_GOLD',
    customBackgroundUrl: (cfg?.customBackgroundUrl || '').trim(),
    useCustomBackgroundOnly: Boolean(cfg?.useCustomBackgroundOnly),
    printTextOnlyMode: Boolean(cfg?.printTextOnlyMode),
    title: cfg?.title || DEFAULT_CERT_TITLE,
    subtitle: cfg?.subtitle || DEFAULT_CERT_SUBTITLE,
    bodyTextTemplate: cfg?.bodyTextTemplate || DEFAULT_BODY_TEMPLATE,
    showTournamentLogo: cfg?.showTournamentLogo ?? true,
    showClubLogo: cfg?.showClubLogo ?? true,
    showSecondaryLogo: cfg?.showSecondaryLogo ?? true,
    showMedalBadge: cfg?.showMedalBadge ?? true,
    showQrVerification: cfg?.showQrVerification ?? true,
    showDateLocation: cfg?.showDateLocation ?? true,
    signatories:
      cfg?.signatories && cfg.signatories.length > 0
        ? cfg.signatories.map(s => ({ ...s }))
        : getDefaultSignatories(),
    customStampUrl: cfg?.customStampUrl || '',
    nameOffsetY: cfg?.nameOffsetY ?? 0,
    nameFontSize: cfg?.nameFontSize || 'lg',
    titleFontSize: cfg?.titleFontSize || 'lg',
    bodyFontSize: cfg?.bodyFontSize || 'lg',
    logoSize: (cfg?.logoSize as any) || 'lg',
    qrCodeSize: cfg?.qrCodeSize || 'lg',
    fontFamily: cfg?.fontFamily || 'PLAYFAIR',
    sectionSpacing: cfg?.sectionSpacing || 'COMPACT',
    sectionGap: cfg?.sectionGap ?? 14,
    manualCertNumbers: cfg?.manualCertNumbers || {},
    manualCertNumberFormat: cfg?.manualCertNumberFormat || '',
    primaryTextColor: cfg?.primaryTextColor || '#0f172a',
    participantPredicateStyle: cfg?.participantPredicateStyle || 'PESERTA_ONLY',
    participantCustomLabel: normalizeParticipantLabel(cfg?.participantCustomLabel),
    centerOffsetY: cfg?.centerOffsetY ?? 0,
    allowParticipantDownload: Boolean(cfg?.allowParticipantDownload)
  });

  const currentConfig: CertificateConfig = useMemo(
    () => ({
      templateStyle,
      customBackgroundUrl: customBgUrl.trim(),
      useCustomBackgroundOnly: useCustomBgOnly,
      printTextOnlyMode,
      title: certTitle,
      subtitle: certSubtitle,
      bodyTextTemplate: bodyTemplate,
      showTournamentLogo,
      showClubLogo,
      showSecondaryLogo,
      showMedalBadge,
      showQrVerification,
      showDateLocation,
      signatories,
      customStampUrl,
      nameOffsetY,
      nameFontSize,
      titleFontSize,
      bodyFontSize,
      logoSize,
      qrCodeSize,
      fontFamily,
      sectionSpacing,
      sectionGap,
      manualCertNumbers,
      manualCertNumberFormat,
      primaryTextColor,
      participantPredicateStyle,
      participantCustomLabel,
      centerOffsetY,
      allowParticipantDownload
    }),
    [
      templateStyle,
      customBgUrl,
      useCustomBgOnly,
      printTextOnlyMode,
      certTitle,
      certSubtitle,
      bodyTemplate,
      showTournamentLogo,
      showClubLogo,
      showSecondaryLogo,
      showMedalBadge,
      showQrVerification,
      showDateLocation,
      signatories,
      customStampUrl,
      nameOffsetY,
      nameFontSize,
      titleFontSize,
      bodyFontSize,
      logoSize,
      qrCodeSize,
      fontFamily,
      sectionSpacing,
      sectionGap,
      manualCertNumbers,
      manualCertNumberFormat,
      primaryTextColor,
      participantPredicateStyle,
      participantCustomLabel,
      centerOffsetY,
      allowParticipantDownload
    ]
  );

  const currentConfigJson = useMemo(() => JSON.stringify(currentConfig), [currentConfig]);

  const onSaveSettingsRef = useRef(onSaveSettings);
  onSaveSettingsRef.current = onSaveSettings;
  const eventRef = useRef(event);
  eventRef.current = event;
  const latestConfigRef = useRef<CertificateConfig>(currentConfig);
  latestConfigRef.current = currentConfig;

  const isSyncingFromPropsRef = useRef(false);
  const isDirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEventIdRef = useRef<string>(event.id);
  const lastSyncedJsonRef = useRef<string>(
    JSON.stringify(normalizeCertificateConfig(event.settings?.certificateConfig))
  );

  // Sync local state whenever event.id changes or cloud certificateConfig loads externally
  useEffect(() => {
    const incomingNormalized = normalizeCertificateConfig(event.settings?.certificateConfig);
    const incomingJson = JSON.stringify(incomingNormalized);
    const eventChanged = event.id !== lastEventIdRef.current;

    if (eventChanged) {
      lastEventIdRef.current = event.id;
      isDirtyRef.current = false;
    }

    if (incomingJson !== lastSyncedJsonRef.current && (!isDirtyRef.current || eventChanged) && !isUploadingAnyRef.current) {
      isSyncingFromPropsRef.current = true;
      lastSyncedJsonRef.current = incomingJson;
      isDirtyRef.current = false;

      setTemplateStyle(incomingNormalized.templateStyle || 'ROYAL_GOLD');
      setCustomBgUrl(incomingNormalized.customBackgroundUrl || '');
      setUseCustomBgOnly(Boolean(incomingNormalized.useCustomBackgroundOnly));
      setPrintTextOnlyMode(Boolean(incomingNormalized.printTextOnlyMode));
      setCertTitle(incomingNormalized.title || DEFAULT_CERT_TITLE);
      setCertSubtitle(incomingNormalized.subtitle || DEFAULT_CERT_SUBTITLE);
      setBodyTemplate(incomingNormalized.bodyTextTemplate || DEFAULT_BODY_TEMPLATE);
      setShowTournamentLogo(incomingNormalized.showTournamentLogo ?? true);
      setShowClubLogo(incomingNormalized.showClubLogo ?? true);
      setShowSecondaryLogo(incomingNormalized.showSecondaryLogo ?? true);
      setShowMedalBadge(incomingNormalized.showMedalBadge ?? true);
      setShowQrVerification(incomingNormalized.showQrVerification ?? true);
      setShowDateLocation(incomingNormalized.showDateLocation ?? true);
      setNameOffsetY(incomingNormalized.nameOffsetY ?? 0);
      setNameFontSize(incomingNormalized.nameFontSize || 'lg');
      setTitleFontSize(incomingNormalized.titleFontSize || 'lg');
      setBodyFontSize(incomingNormalized.bodyFontSize || 'lg');
      setLogoSize((incomingNormalized.logoSize as any) || 'lg');
      setQrCodeSize(incomingNormalized.qrCodeSize || 'lg');
      setFontFamily(incomingNormalized.fontFamily || 'PLAYFAIR');
      setSectionSpacing(incomingNormalized.sectionSpacing || 'COMPACT');
      setSectionGap(incomingNormalized.sectionGap ?? 14);
      setManualCertNumbers(incomingNormalized.manualCertNumbers || {});
      setManualCertNumberFormat(incomingNormalized.manualCertNumberFormat || '');
      setPrimaryTextColor(incomingNormalized.primaryTextColor || '#0f172a');
      setCustomStampUrl(incomingNormalized.customStampUrl || '');
      setParticipantPredicateStyle(incomingNormalized.participantPredicateStyle || 'PESERTA_ONLY');
      setParticipantCustomLabel(normalizeParticipantLabel(incomingNormalized.participantCustomLabel));
      setCenterOffsetY(incomingNormalized.centerOffsetY ?? 0);
      setAllowParticipantDownload(Boolean(incomingNormalized.allowParticipantDownload));
      setSignatories(
        incomingNormalized.signatories && incomingNormalized.signatories.length > 0
          ? incomingNormalized.signatories.map(s => ({ ...s }))
          : getDefaultSignatories()
      );
      setSaveStatus(event.settings?.certificateConfig ? 'SAVED' : 'IDLE');
    }
  }, [event.id, event.settings?.certificateConfig, isOpen]);

  // Sync category if initialCategory changes
  useEffect(() => {
    if (initialCategory) setSelectedCategory(initialCategory);
  }, [initialCategory]);

  // Handle printing isolation
  useEffect(() => {
    const handleBeforePrint = () => {
      document.body.classList.add('printing-certificate-active');
      setIsPrintingNow(true);
    };
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-certificate-active');
      setIsPrintingNow(false);
      const styleEl = document.getElementById('arcus-cert-print-landscape-style');
      if (styleEl) styleEl.remove();
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-certificate-active');
      const styleEl = document.getElementById('arcus-cert-print-landscape-style');
      if (styleEl) styleEl.remove();
    };
  }, []);

  // Calculate Winners & Recipients per category (Juara Podium and Participants)
  const recipients = useMemo(() => {
    const archers = event.archers || [];
    const scores = event.scores || [];
    const matchesObj = event.matches || {};
    const availableCertCats = sortCategoriesByAge(
      Array.from(new Set([
        ...Object.keys(CATEGORY_LABELS),
        ...Object.keys(event.settings?.categoryConfigs || {}),
        ...archers.map(a => a.category)
      ].filter((c): c is string => Boolean(c) && c !== CategoryType.OFFICIAL))),
      event.settings?.categoryConfigs
    );
    const categoriesToProcess: CategoryType[] = selectedCategory === 'ALL' 
      ? (availableCertCats as CategoryType[]).filter(c => archers.some(a => a.category === c))
      : [selectedCategory];

    const resultList: CertificateRecipient[] = [];

    categoriesToProcess.forEach(cat => {
      const catArchers = archers.filter(a => a.category === cat);
      if (catArchers.length === 0) return;

      const eventCode = (event.settings?.tournamentName || 'ARCUS').replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase();
      const catCode = cat.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase();

      const catConfig = findCategoryConfig(cat, event.settings?.categoryConfigs);

      // 1. Calculate qualification scores & ranking for participant certificates
      const rankedArchers = catArchers.map(archer => {
        const archerScores = scores.filter(
          s => s.archerId === archer.id && getNormalizedScoreSession(s.sessionId) === 'QUAL' && !s.isDeleted
        );
        const total = archerScores.reduce((acc, curr) => acc + (curr.total || 0), 0);
        return { ...archer, total };
      }).sort((a, b) => (b.total || 0) - (a.total || 0));

      // 2. Resolve podium across H2H Bracket, Ranking Elimination stages, or Qualification fallback
      const catMatches = (matchesObj[cat] || []) as Match[];
      const podium = resolveCategoryPodiumAndFinalStandings(catArchers, scores, catMatches, catConfig);

      // Build Podium Recipients
      const podiumList: CertificateRecipient[] = [];
      const podiumDefs = [
        { id: podium.goldId, predicate: 'JUARA 1 (MEDALI EMAS)', medalType: 'GOLD' as const, rank: 1 },
        { id: podium.silverId, predicate: 'JUARA 2 (MEDALI PERAK)', medalType: 'SILVER' as const, rank: 2 },
        { id: podium.bronzeId, predicate: 'JUARA 3 (MEDALI PERUNGGU)', medalType: 'BRONZE' as const, rank: 3 },
        { id: podium.fourthId, predicate: 'JUARA 4 / HARAPAN 1', medalType: 'FOURTH' as const, rank: 4 },
      ];

      podiumDefs.forEach(p => {
        if (!p.id) return;
        const archer = podium.finalStandings.find(a => a.id === p.id) || rankedArchers.find(a => a.id === p.id);
        const scoreVal = archer ? (podium.scoreByArcherId[archer.id] ?? archer.total ?? 0) : 0;
        if (!archer || scoreVal <= 0) return;

        const defaultPodiumNum = `CERT/${eventCode}/${catCode}/POD-${String(p.rank).padStart(2, '0')}`;
        const finalCertNum = manualCertNumbers[archer.id]
          ? manualCertNumbers[archer.id]
          : manualCertNumberFormat && manualCertNumberFormat.trim()
          ? manualCertNumberFormat.replace('{NUMBER}', String(p.rank).padStart(3, '0')).replace('{NUM}', String(p.rank))
          : defaultPodiumNum;

        podiumList.push({
          id: `${cat}-pod-${archer.id}`,
          archerId: archer.id,
          archerName: archer.name,
          club: archer.club || 'Individu / Bebas',
          category: cat,
          categoryLabel: getCategoryDisplayName(cat, event.settings?.categoryConfigs) || CATEGORY_LABELS[cat] || cat,
          targetNo: archer.targetNo,
          position: archer.position,
          awardType: 'PODIUM',
          predicate: p.predicate,
          medalType: p.medalType,
          scoreTotal: scoreVal,
          rank: p.rank,
          certificateNumber: finalCertNum
        });
      });

      // Build Participant list
      const participantList: CertificateRecipient[] = rankedArchers.map((archer, idx) => {
        const numStr = String(idx + 1).padStart(3, '0');
        const defaultLabel = participantCustomLabel?.trim() || 'Peserta';
        const cleanLabel = defaultLabel.replace(/\bresmi\b/gi, '').trim() || 'Peserta';
        const participantPredicate = participantPredicateStyle === 'WITH_RANK' && archer.total > 0
          ? `${cleanLabel} (Peringkat ke-${idx + 1})`
          : cleanLabel;

        const defaultPartNum = `CERT/${eventCode}/${catCode}/${numStr}`;
        const finalCertNum = manualCertNumbers[archer.id]
          ? manualCertNumbers[archer.id]
          : manualCertNumberFormat && manualCertNumberFormat.trim()
          ? manualCertNumberFormat.replace('{NUMBER}', numStr).replace('{NUM}', String(idx + 1))
          : defaultPartNum;

        return {
          id: `${cat}-part-${archer.id}`,
          archerId: archer.id,
          archerName: archer.name,
          club: archer.club || 'Individu / Bebas',
          category: cat,
          categoryLabel: CATEGORY_LABELS[cat] || cat,
          targetNo: archer.targetNo,
          position: archer.position,
          awardType: 'PARTICIPANT',
          predicate: participantPredicate,
          medalType: 'PARTICIPANT',
          scoreTotal: archer.total,
          rank: idx + 1,
          certificateNumber: finalCertNum
        };
      });

      // Filter based on recipientFilter
      if (recipientFilter === 'WINNERS_ONLY') {
        resultList.push(...podiumList);
      } else if (recipientFilter === 'ALL_PARTICIPANTS') {
        resultList.push(...participantList);
      } else if (recipientFilter === 'CUSTOM_SELECTION') {
        const customSelected = participantList.filter(p => selectedArcherIds.includes(p.archerId));
        resultList.push(...customSelected);
      }
    });

    return resultList;
  }, [event, selectedCategory, recipientFilter, selectedArcherIds, participantPredicateStyle, participantCustomLabel, manualCertNumbers, manualCertNumberFormat]);

  // Ensure current preview index is safe
  useEffect(() => {
    if (currentPreviewIndex >= recipients.length) {
      setCurrentPreviewIndex(Math.max(0, recipients.length - 1));
    }
  }, [recipients.length, currentPreviewIndex]);

  // Active recipient being viewed in preview
  const currentRecipient = recipients[currentPreviewIndex] || null;

  // Handle Save Settings
  const saveCertificateConfig = (
    overrides?: Partial<CertificateConfig>,
    options: { silent?: boolean } = {}
  ) => {
    const saveFn = onSaveSettingsRef.current;
    if (!saveFn) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    const baseConfig = latestConfigRef.current;
    const newConfig: CertificateConfig = normalizeCertificateConfig({
      ...baseConfig,
      ...overrides,
      customBackgroundUrl: (overrides?.customBackgroundUrl ?? baseConfig.customBackgroundUrl ?? '').trim()
    });

    latestConfigRef.current = newConfig;
    lastSyncedJsonRef.current = JSON.stringify(newConfig);
    isDirtyRef.current = false;
    setSaveStatus('SAVED');

    saveFn({
      ...eventRef.current.settings,
      certificateConfig: newConfig
    });

    if (!options.silent) {
      toast.success('Pengaturan & desain sertifikat berhasil disimpan!');
    }
  };

  // Debounced auto-save when any certificate setting or signatory changes
  useEffect(() => {
    if (!isOpen || !onSaveSettingsRef.current) return;

    if (isSyncingFromPropsRef.current) {
      isSyncingFromPropsRef.current = false;
      return;
    }

    if (currentConfigJson === lastSyncedJsonRef.current) {
      isDirtyRef.current = false;
      return;
    }

    isDirtyRef.current = true;
    setSaveStatus('SAVING');

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      saveCertificateConfig(undefined, { silent: true });
    }, 600);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [currentConfigJson, isOpen]);

  // Flush pending edits automatically if component unmounts or browser refreshes/navigates
  useEffect(() => {
    const flushIfDirty = () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (isDirtyRef.current && onSaveSettingsRef.current) {
        saveCertificateConfig(undefined, { silent: true });
      }
    };
    window.addEventListener('beforeunload', flushIfDirty);
    window.addEventListener('pagehide', flushIfDirty);
    return () => {
      window.removeEventListener('beforeunload', flushIfDirty);
      window.removeEventListener('pagehide', flushIfDirty);
      flushIfDirty();
    };
  }, []);

  const handleCloseModal = () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (isDirtyRef.current && onSaveSettingsRef.current) {
      saveCertificateConfig(undefined, { silent: true });
    }
    onClose();
  };

  const handleSaveCertificateConfig = () => saveCertificateConfig();

  // Apply batch manual certificate numbering
  const handleApplyManualNumberFormat = () => {
    if (!manualCertNumberFormat || !manualCertNumberFormat.trim()) {
      toast.warning('Masukkan format nomor sertifikat terlebih dahulu (contoh: {NUMBER}/PAN-KEBUMEN/2026)');
      return;
    }
    const newNumbers: Record<string, string> = {};
    recipients.forEach((rec, idx) => {
      const numStr = String(idx + 1).padStart(3, '0');
      newNumbers[rec.archerId] = manualCertNumberFormat
        .replace('{NUMBER}', numStr)
        .replace('{NUM}', String(idx + 1))
        .replace('{YEAR}', String(new Date().getFullYear()));
    });
    setManualCertNumbers(newNumbers);
    toast.success(`Format nomor manual diterapkan ke ${recipients.length} sertifikat!`);
  };

  const handleResetCertNumbers = () => {
    setManualCertNumbers({});
    setManualCertNumberFormat('');
    toast.info('Nomor sertifikat dikembalikan ke penomoran otomatis sistem.');
  };

  // Upload Custom Background Handlers
  const handleBgFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingBg(true);
    setBgLoadError(false);
    setBgRetryStage(0);

    try {
      const folder = event.id || 'temp';
      const { url, storedInCloud, error } = await uploadImageAsset(
        file,
        `tournaments/${folder}/cert_blanko_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        { maxDim: 1600, quality: 0.85, preserveAlpha: true, fallbackMaxDim: 650, fallbackQuality: 0.6 }
      );

      setCustomBgUrl(url);
      setUseCustomBgOnly(true);
      setPrintTextOnlyMode(false);
      setTemplateStyle('CUSTOM_BACKGROUND');
      if (onSaveSettingsRef.current) {
        saveCertificateConfig(
          {
            customBackgroundUrl: url,
            useCustomBackgroundOnly: true,
            printTextOnlyMode: false,
            templateStyle: 'CUSTOM_BACKGROUND'
          },
          { silent: true }
        );
      }
      if (storedInCloud) {
        toast.success('Desain blanko diunggah ke Firebase Storage & otomatis tersimpan!');
      } else {
        toast.warning(`Upload ke Storage gagal (${error || 'koneksi/izin'}), memakai versi kompresi mini sementara.`);
      }
    } catch (err: any) {
      console.error('Upload custom blanko error:', err);
      toast.error('Gagal memproses file desain: ' + (err?.message || 'format tidak didukung'));
    } finally {
      setIsUploadingBg(false);
      e.target.value = '';
    }
  };

  // Upload Stamp Handler
  const handleStampUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingStamp(true);
    const toastId = toast.loading('Mengunggah stempel resmi...');
    try {
      const folder = event.id || 'temp';
      const { url, storedInCloud, error } = await uploadImageAsset(
        file,
        `tournaments/${folder}/cert_stamp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        { maxDim: 500, quality: 0.85, preserveAlpha: true, fallbackMaxDim: 360, fallbackQuality: 0.65 }
      );
      setCustomStampUrl(url);
      if (onSaveSettingsRef.current) {
        saveCertificateConfig({ customStampUrl: url }, { silent: true });
      }
      if (storedInCloud) {
        toast.success('Stempel resmi diunggah ke Storage & otomatis tersimpan!', { id: toastId });
      } else {
        toast.warning(`Stempel dipasang & disimpan (kompresi lokal: ${error || 'Storage belum aktif'})`, { id: toastId });
      }
    } catch (err: any) {
      toast.error('Gagal mengunggah stempel: ' + (err?.message || 'error'), { id: toastId });
    } finally {
      setIsUploadingStamp(false);
      e.target.value = '';
    }
  };

  // Upload Signatory Signature Handler
  const handleSignatureUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSigIndex(index);
    const toastId = toast.loading('Memproses & mengunggah tanda tangan...');
    try {
      const folder = event.id || 'temp';
      const { url, storedInCloud, error } = await uploadImageAsset(
        file,
        `tournaments/${folder}/cert_sig_${index}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        { maxDim: 500, quality: 0.82, preserveAlpha: true, fallbackMaxDim: 360, fallbackQuality: 0.65 }
      );
      if (!url) {
        throw new Error('Hasil gambar tanda tangan kosong.');
      }
      const currentList = latestConfigRef.current.signatories || signatories;
      const nextSignatories = currentList.map((item, i) =>
        i === index ? { ...item, signatureUrl: url } : item
      );
      setSignatories(nextSignatories);
      if (onSaveSettingsRef.current) {
        saveCertificateConfig({ signatories: nextSignatories }, { silent: true });
      }
      if (storedInCloud) {
        toast.success('Tanda tangan berhasil diunggah ke Storage & disimpan!', { id: toastId });
      } else {
        toast.success('Tanda tangan berhasil dipasang & disimpan!', { id: toastId });
        if (error) {
          console.info('[Signature Upload] Stored via compact fallback:', error);
        }
      }
    } catch (err: any) {
      toast.error('Gagal mengunggah tanda tangan: ' + (err?.message || 'format tidak didukung'), { id: toastId });
    } finally {
      setUploadingSigIndex(null);
      e.target.value = '';
    }
  };

  // Print Execution
  const handlePrint = (scope: 'ALL' | 'SINGLE') => {
    setPrintScope(scope);
    // Inject print page orientation rule directly into head for landscape A4 guarantee
    let styleEl = document.getElementById('arcus-cert-print-landscape-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'arcus-cert-print-landscape-style';
      document.head.appendChild(styleEl);
    }
    styleEl.innerHTML = `@page { size: 297mm 210mm landscape !important; margin: 0 !important; } @media print { @page { size: 297mm 210mm landscape !important; margin: 0 !important; } }`;

    document.body.classList.add('printing-certificate-active');
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Render a Single Certificate Page Sheet (used for both Preview and Print Portal)
  const renderCertificateSheet = (recipient: CertificateRecipient, isSinglePrintMode = false) => {
    const tournamentName = event.settings?.tournamentName || 'TURNAMEN PANAHAN RESMI';
    const location = event.settings?.location || 'Lapangan Panahan';
    const eventDate = event.settings?.eventDate 
      ? new Date(event.settings.eventDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
      : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    // Sanitize participant display predicate strictly: Never show "Peserta Resmi", only "Peserta"
    const isParticipant = recipient.awardType === 'PARTICIPANT';
    const displayPredicate = isParticipant
      ? (recipient.predicate.replace(/\bresmi\b/gi, '').trim() || 'Peserta').toUpperCase()
      : recipient.predicate;

    // Format body text
    const renderedBody = bodyTemplate
      .replace('{PREDICATE}', displayPredicate)
      .replace('{CATEGORY}', recipient.categoryLabel)
      .replace('{TOURNAMENT_NAME}', tournamentName)
      .replace('{DATE}', eventDate)
      .replace('{LOCATION}', location);

    const isGold = recipient.medalType === 'GOLD';
    const isSilver = recipient.medalType === 'SILVER';
    const isBronze = recipient.medalType === 'BRONZE';
    const isFourth = recipient.medalType === 'FOURTH';

    // Logo URLs
    const tournamentLogo = event.settings?.logoUrl ? resolveGoogleDriveUrl(event.settings.logoUrl) : null;
    const clubLogo = event.settings?.clubLogoUrl ? resolveGoogleDriveUrl(event.settings.clubLogoUrl) : null;
    const secondaryLogo = event.settings?.secondaryLogoUrl ? resolveGoogleDriveUrl(event.settings.secondaryLogoUrl) : null;
    const customBg = getCustomBgSrc(customBgUrl);

    // Font size classes for name - substantial and commanding
    const nameSizeClass = {
      sm: 'text-2xl sm:text-3xl md:text-4xl print:text-4xl',
      md: 'text-3xl sm:text-4xl md:text-5xl print:text-5xl',
      lg: 'text-4xl sm:text-5xl md:text-6xl print:text-5xl',
      xl: 'text-5xl sm:text-6xl md:text-7xl print:text-6xl'
    }[nameFontSize];

    // Font size classes for title
    const titleSizeClass = {
      sm: 'text-2xl sm:text-3xl md:text-4xl print:text-4xl',
      md: 'text-3xl sm:text-4xl md:text-5xl print:text-5xl',
      lg: 'text-4xl sm:text-5xl md:text-6xl print:text-6xl',
      xl: 'text-5xl sm:text-6xl md:text-7xl print:text-7xl'
    }[titleFontSize];

    // Logo size classes - enlarged, 1 baris di tengah atas
    const logoHeightClass = {
      sm: 'h-10 sm:h-12 md:h-14 max-w-[100px]',
      md: 'h-14 sm:h-16 md:h-18 max-w-[130px]',
      lg: 'h-16 sm:h-20 md:h-24 max-w-[170px]',
      xl: 'h-20 sm:h-24 md:h-28 max-w-[210px]',
      '2xl': 'h-24 sm:h-28 md:h-32 max-w-[250px]'
    }[logoSize] || 'h-16 sm:h-20 md:h-24 max-w-[170px]';

    // QR code / barcode size in pixels - enlarged
    const qrPixelSize = {
      sm: 56,
      md: 68,
      lg: 84,
      xl: 104
    }[qrCodeSize] || 84;

    // Body font size classes for deskripsi & keterangan - enlarged
    const bodySizeClass = {
      sm: 'text-xs sm:text-sm md:text-base leading-relaxed',
      md: 'text-sm sm:text-base md:text-lg leading-relaxed',
      lg: 'text-base sm:text-lg md:text-xl leading-relaxed',
      xl: 'text-lg sm:text-xl md:text-2xl leading-relaxed'
    }[bodyFontSize] || 'text-base sm:text-lg md:text-xl leading-relaxed';

    return (
      <div 
        key={recipient.id}
        className={`certificate-sheet-page relative w-full aspect-[297/210] flex flex-col overflow-hidden select-none ${
          printTextOnlyMode ? 'bg-transparent text-slate-900' : 'bg-white'
        }`}
        style={{
          fontFamily: getFontFamilyStyle(fontFamily),
          boxSizing: 'border-box'
        }}
      >
        {/* Print Landscape Orientation Style Injector */}
        <style dangerouslySetInnerHTML={{ __html: `
          @page {
            size: 297mm 210mm landscape !important;
            margin: 0 !important;
          }
        `}} />

        {/* 1. BACKGROUND LAYER */}
        {!printTextOnlyMode && (
          <>
            {/* Custom Uploaded / Linked Background Image */}
            {customBg && (
              <img 
                key={`${customBg}-${bgRetryStage}`}
                src={customBg} 
                alt="Certificate Blanko" 
                className="absolute inset-0 w-full h-full object-cover object-center z-0" 
                referrerPolicy="no-referrer"
                onError={() => handleCustomBgError(bgRetryStage)}
                onLoad={() => {
                  setBgLoadError(false);
                  setBgLoaded(true);
                }}
              />
            )}

            {/* If NOT using custom background ONLY, render built-in frames (transparent fill when customBg exists so custom blanko is never hidden!) */}
            {(!useCustomBgOnly || !customBg) && (
              <>
                {/* Style: ROYAL GOLD */}
                {templateStyle === 'ROYAL_GOLD' && (
                  <div className="absolute inset-0 pointer-events-none z-[1]">
                    {!customBg && (
                      <div className="absolute inset-0 bg-gradient-to-b from-[#FAF8F5] via-[#FFFDF9] to-[#F5EFEB]" />
                    )}
                    {/* Outer Gold Border */}
                    <div className="absolute inset-3 sm:inset-4 md:inset-5 border-[3px] sm:border-[4px] border-[#D4AF37]" />
                    {/* Inner Fine Border */}
                    <div className="absolute inset-5 sm:inset-6 md:inset-7 border border-[#B8860B]/50" />
                    {/* Corner Ornaments */}
                    <div className="absolute top-4 left-4 w-12 h-12 border-t-4 border-l-4 border-[#B8860B]" />
                    <div className="absolute top-4 right-4 w-12 h-12 border-t-4 border-r-4 border-[#B8860B]" />
                    <div className="absolute bottom-4 left-4 w-12 h-12 border-b-4 border-l-4 border-[#B8860B]" />
                    <div className="absolute bottom-4 right-4 w-12 h-12 border-b-4 border-r-4 border-[#B8860B]" />
                  </div>
                )}

                {/* Style: MODERN SPORT */}
                {templateStyle === 'MODERN_SPORT' && (
                  <div className={`absolute inset-0 pointer-events-none z-[1] ${!customBg ? 'bg-gradient-to-br from-slate-50 via-white to-red-50/40' : ''}`}>
                    <div className="absolute top-0 left-0 right-0 h-4 bg-gradient-to-r from-red-600 via-amber-500 to-slate-900" />
                    <div className="absolute bottom-0 left-0 right-0 h-4 bg-gradient-to-r from-slate-900 via-amber-500 to-red-600" />
                    <div className="absolute inset-4 sm:inset-6 border-2 border-slate-900/15" />
                    <div className="absolute top-6 left-6 w-8 h-8 bg-red-600/10 rotate-45" />
                    <div className="absolute top-6 right-6 w-8 h-8 bg-slate-900/10 rotate-45" />
                    <div className="absolute bottom-6 left-6 w-8 h-8 bg-slate-900/10 rotate-45" />
                    <div className="absolute bottom-6 right-6 w-8 h-8 bg-red-600/10 rotate-45" />
                  </div>
                )}

                {/* Style: TRADITIONAL HERITAGE */}
                {templateStyle === 'TRADITIONAL_HERITAGE' && (
                  <div className={`absolute inset-0 pointer-events-none z-[1] ${!customBg ? 'bg-[#FDFBF7]' : ''}`}>
                    <div className="absolute inset-4 sm:inset-6 border-4 border-[#78350F]/70" />
                    <div className="absolute inset-6 sm:inset-8 border border-dashed border-[#B45309]/50" />
                    {/* Vintage Corner Brackets */}
                    <div className="absolute top-7 left-7 w-10 h-10 border-t-2 border-l-2 border-[#78350F]" />
                    <div className="absolute top-7 right-7 w-10 h-10 border-t-2 border-r-2 border-[#78350F]" />
                    <div className="absolute bottom-7 left-7 w-10 h-10 border-b-2 border-l-2 border-[#78350F]" />
                    <div className="absolute bottom-7 right-7 w-10 h-10 border-b-2 border-r-2 border-[#78350F]" />
                  </div>
                )}

                {/* Style: MINIMAL CLEAN */}
                {templateStyle === 'MINIMAL_CLEAN' && (
                  <div className={`absolute inset-0 pointer-events-none z-[1] ${!customBg ? 'bg-white' : ''}`}>
                    <div className="absolute inset-6 sm:inset-8 border border-slate-900" />
                    <div className="absolute inset-7 sm:inset-9 border border-slate-300" />
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* 2. FOREGROUND CONTENT LAYER - CLOSE, DENSE & PROPORTIONAL */}
        <div 
          className={`relative z-10 w-full h-full flex flex-col items-center px-8 sm:px-12 md:px-14 print:px-10 transition-all ${
            sectionSpacing === 'SPREAD'
              ? 'justify-between py-6 sm:py-8 md:py-9 print:py-7'
              : 'justify-center py-4 print:py-4'
          }`}
          style={{
            rowGap: sectionSpacing === 'SPREAD' ? undefined : `${sectionGap}px`,
            transform: centerOffsetY ? `translateY(${centerOffsetY}px)` : undefined
          }}
        >
          
          {/* HEADER: BADGE MEDALI TERPISAH PALING ATAS SENDIRI (DI TENGAH & LEBIH BESAR), DIIKUTI BARIS LOGO */}
          <div className="w-full flex flex-col items-center justify-center shrink-0">
            
            {/* 1. BADGE MEDALI JUARA: Terpisah paling atas sendiri, di tengah, lebih besar & mencolok */}
            {showMedalBadge && (isGold || isSilver || isBronze || isFourth) && (
              <div className="flex flex-col items-center justify-center shrink-0 mb-2 transition-all">
                <div className="relative flex items-center justify-center">
                  {/* Outer Subtle Glow Effect */}
                  <div className={`absolute -inset-1.5 rounded-full blur-xs opacity-70 ${
                    isGold ? 'bg-amber-400' :
                    isSilver ? 'bg-slate-300' :
                    isBronze ? 'bg-amber-600' :
                    'bg-indigo-400'
                  }`} />
                  
                  {/* Large Medallion Circle */}
                  <div className={`relative w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-full flex flex-col items-center justify-center shadow-xl border-3 sm:border-4 ${
                    isGold 
                      ? 'bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-600 border-yellow-100 ring-2 ring-amber-500/50 text-amber-950' 
                      : isSilver 
                      ? 'bg-gradient-to-br from-white via-slate-200 to-slate-400 border-slate-100 ring-2 ring-slate-400/50 text-slate-900' 
                      : isBronze 
                      ? 'bg-gradient-to-br from-amber-400 via-amber-600 to-amber-900 border-amber-300 ring-2 ring-amber-800/50 text-amber-50' 
                      : 'bg-gradient-to-br from-indigo-400 via-indigo-600 to-purple-800 border-indigo-200 ring-2 ring-indigo-500/50 text-white'
                  }`}>
                    {/* Inner Fine Accent Ring */}
                    <div className="absolute inset-1.5 sm:inset-2 rounded-full border border-white/40 pointer-events-none" />
                    
                    {isGold ? (
                      <Trophy className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 drop-shadow-md stroke-[2.2]" />
                    ) : (
                      <Medal className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 drop-shadow-md stroke-[2.2]" />
                    )}
                  </div>
                </div>

                {/* Banner Label Medali Juara */}
                <div className={`mt-1.5 px-3 sm:px-4 py-0.5 rounded-full shadow-sm border font-sans font-black uppercase tracking-wider text-[10px] sm:text-xs md:text-[13px] flex items-center gap-1.5 ${
                  isGold ? 'bg-amber-100/95 border-amber-300 text-amber-950' :
                  isSilver ? 'bg-slate-100/95 border-slate-300 text-slate-900' :
                  isBronze ? 'bg-amber-900/90 border-amber-700 text-amber-100' :
                  'bg-indigo-900/90 border-indigo-500 text-white'
                }`}>
                  <span className="text-amber-500 font-bold">★</span>
                  <span>
                    {isGold ? 'MEDALI EMAS • JUARA 1' : 
                     isSilver ? 'MEDALI PERAK • JUARA 2' : 
                     isBronze ? 'MEDALI PERUNGGU • JUARA 3' : 
                     'PODIUM 4'}
                  </span>
                  <span className="text-amber-500 font-bold">★</span>
                </div>
              </div>
            )}

            {/* 2. BARIS LOGO TURNAMEN, KLUB & ORGANISASI (1 BARIS DI TENGAH PERSIS) */}
            {((showTournamentLogo && tournamentLogo) || (showClubLogo && clubLogo) || (showSecondaryLogo && secondaryLogo)) && (
              <div className="flex items-center justify-center gap-6 sm:gap-8 md:gap-10 mb-2 shrink-0 flex-wrap">
                {showTournamentLogo && tournamentLogo && (
                  <img 
                    src={tournamentLogo} 
                    alt="Tournament Logo" 
                    className={`${logoHeightClass} w-auto object-contain drop-shadow-xs transition-all`} 
                    referrerPolicy="no-referrer"
                  />
                )}
                {showClubLogo && clubLogo && (
                  <img 
                    src={clubLogo} 
                    alt="Club Logo" 
                    className={`${logoHeightClass} w-auto object-contain drop-shadow-xs transition-all`} 
                    referrerPolicy="no-referrer"
                  />
                )}
                {showSecondaryLogo && secondaryLogo && (
                  <img 
                    src={secondaryLogo} 
                    alt="Organization Logo" 
                    className={`${logoHeightClass} w-auto object-contain drop-shadow-xs transition-all`} 
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>
            )}

            {/* KOP EVENT, JUDUL SERTIFIKAT, DAN NOMOR SERTIFIKAT */}
            <div className="text-center w-full px-2">
              <p className="text-xs sm:text-sm md:text-base tracking-[0.24em] font-black uppercase text-amber-950/90 mb-1 font-sans">
                {tournamentName}
              </p>
              <h1 
                className={`${titleSizeClass} font-black tracking-wider text-slate-900 uppercase leading-none drop-shadow-2xs`}
                style={{ fontFamily: getFontFamilyStyle(fontFamily) }}
              >
                {certTitle}
              </h1>
              {/* Nomor Sertifikat tepat di bawah tulisan SERTIFIKAT */}
              <p className="text-xs sm:text-sm md:text-base font-sans font-bold text-slate-700 tracking-wider mt-1.5">
                Nomor : <span className="font-mono font-black text-slate-900">{recipient.certificateNumber}</span>
              </p>
              <div className="flex items-center justify-center gap-2 mt-1.5">
                <div className="w-20 sm:w-36 h-0.5 bg-gradient-to-r from-transparent to-amber-600" />
                <div className="w-2 h-2 bg-amber-600 rotate-45 shrink-0 shadow-xs" />
                <div className="w-20 sm:w-36 h-0.5 bg-gradient-to-l from-transparent to-amber-600" />
              </div>
            </div>
          </div>

          {/* MAIN BODY: Center Page Focused, Dense, Close to Header and Footer */}
          <div className="w-full max-w-2xl sm:max-w-3xl mx-auto flex flex-col items-center justify-center text-center px-4 shrink-0">
            {/* Kalimat Pengantar */}
            <p className="text-sm sm:text-base md:text-lg font-serif italic text-slate-800 tracking-wide mb-1 leading-snug font-medium">
              {certSubtitle}
            </p>

            {/* Nama Atlet - Besar, Gagah, Berwibawa */}
            <div className="w-full max-w-2xl px-2 my-1">
              <h2 
                className={`${nameSizeClass} font-black tracking-wide uppercase px-2 truncate leading-tight drop-shadow-xs`}
                style={{ 
                  fontFamily: getFontFamilyStyle(fontFamily),
                  color: primaryTextColor
                }}
              >
                {recipient.archerName}
              </h2>
              {/* Garis tegas di bawah nama atlet */}
              <div className="w-48 sm:w-72 h-[1.5px] bg-slate-900/80 mx-auto mt-1" />
            </div>

            {/* Asal Klub / Kontingen - Menempel Rapat & Rapi */}
            {recipient.club && recipient.club !== 'Individu / Bebas' && (
              <p className="text-xs sm:text-sm md:text-base font-bold text-slate-700 uppercase tracking-widest font-sans mb-1.5 leading-none">
                {`Klub : ${recipient.club}`}
              </p>
            )}

            {/* Teks Sebagai */}
            <p className="text-xs sm:text-sm md:text-base font-serif italic text-slate-700 mb-0.5 leading-none font-medium">
              Sebagai :
            </p>

            {/* Predikat - Murni Tipografi Tanpa Pill, Bersih & Gagah (Contoh: PESERTA / JUARA 1) */}
            <p className="text-2xl sm:text-3xl md:text-4xl font-black tracking-[0.16em] text-slate-950 uppercase font-sans mb-2 leading-none">
              {displayPredicate}
            </p>

            {/* Kalimat Narasi Turnamen (Deskripsi & Keterangan) - Ukuran font diperbesar agar jelas & mantap */}
            <p className={`max-w-2xl sm:max-w-3xl ${bodySizeClass} text-slate-800 font-serif px-2 text-center italic font-medium`}>
              {renderedBody}
            </p>
          </div>

          {/* FOOTER: Tanggal/Kota di atas tanda tangan kanan, 2 Penandatangan, Stempel, dan Barcode/QR Verifikasi */}
          <div className="w-full shrink-0 flex items-end justify-between gap-6 pt-1 font-sans">
            
            {/* Kiri: Barcode / QR Verification (Ukuran Diperbesar) & Keaslian Dokumen */}
            <div className="flex items-center gap-3">
              {showQrVerification && (
                <div className="p-2 bg-white rounded-xl border border-slate-300 shadow-sm shrink-0">
                  <QRCodeSVG 
                    value={`https://arcus-archery.web.app/verify?cert=${encodeURIComponent(recipient.certificateNumber)}&archer=${encodeURIComponent(recipient.archerName)}`}
                    size={qrPixelSize}
                    level="M"
                  />
                </div>
              )}
              <div className="text-left font-sans">
                <p className="text-[9.5px] sm:text-xs text-slate-600 font-bold uppercase tracking-wider">
                  Verifikasi Sertifikat Resmi:
                </p>
                <p className="text-xs sm:text-sm md:text-base font-mono font-black text-slate-900 uppercase">
                  {recipient.certificateNumber}
                </p>
                <p className="text-[9px] sm:text-[10px] text-slate-500 font-medium max-w-[170px] sm:max-w-[210px]">
                  Scan QR untuk cek keaslian data atlet, peringkat &amp; skor
                </p>
              </div>
            </div>

            {/* Kanan: Titik Mangsa (Kota, Tanggal) & Kolom Tanda Tangan */}
            <div className="flex flex-col items-end">
              {showDateLocation && (
                <p className="text-xs sm:text-sm font-serif italic text-slate-800 mb-2 font-medium">
                  {location}, {eventDate}
                </p>
              )}

              <div className="relative flex items-end justify-end gap-10 sm:gap-16">
                {/* Stempel Panitia menimpa tanda tangan secara otentik */}
                {customStampUrl && (
                  <div className="absolute right-12 sm:right-20 bottom-3 w-20 h-20 sm:w-28 sm:h-28 pointer-events-none opacity-85 -rotate-12 z-20">
                    <img 
                      src={resolveGoogleDriveUrl(customStampUrl)} 
                      alt="Official Stamp" 
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                {/* Kolom Penandatangan */}
                {signatories.map((sig, idx) => (
                  <div key={sig.id || idx} className="text-center w-36 sm:w-44 shrink-0 flex flex-col items-center">
                    <p className="text-[9px] sm:text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      {sig.role}
                    </p>
                    
                    {/* Gambar Tanda Tangan */}
                    <div className="h-12 sm:h-16 w-full flex items-center justify-center overflow-hidden">
                      {sig.signatureUrl ? (
                        <img 
                          src={resolveGoogleDriveUrl(sig.signatureUrl)} 
                          alt={`Signature ${sig.name}`} 
                          className="max-h-12 sm:max-h-16 w-auto max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-end justify-center pb-1">
                          <span className="text-[8.5px] text-slate-300 font-sans italic">(Tanda Tangan)</span>
                        </div>
                      )}
                    </div>

                    {/* Garis & Nama Penandatangan */}
                    <div className="w-full border-t border-slate-900 pt-1 mt-0.5">
                      <p className="text-[10px] sm:text-xs font-black uppercase text-slate-900 truncate">
                        {sig.name}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>
      </div>
    );
  };

  if (!isOpen) return null;

  return (
    <>
      {/* 1. INTERACTIVE MODAL (Screen Display) */}
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-2 sm:p-4 md:p-6 print-hidden">
        <div className="w-full max-w-7xl h-[94vh] bg-slate-900 rounded-3xl border border-white/10 shadow-2xl flex flex-col overflow-hidden text-white animate-in fade-in zoom-in-95 duration-200">
          
          {/* TOP BAR */}
          <div className="p-4 sm:px-6 bg-slate-950 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black font-oswald uppercase tracking-wider text-white flex items-center gap-2">
                  <span>E-Sertifikat Turnamen Panahan</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-mono border border-amber-400/30">
                    A4 Landscape
                  </span>
                </h3>
                <p className="text-xs text-slate-400 font-medium truncate max-w-md">
                  {event.settings?.tournamentName} • Cetak &amp; Personalisasi E-Sertifikat per Kategori
                </p>
              </div>
            </div>

            {/* Navigation & Action Buttons */}
            <div className="flex items-center gap-2">
              {/* Tab Selector: Preview vs Settings */}
              <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-white/10 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveTab('PREVIEW')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
                    activeTab === 'PREVIEW' ? 'bg-amber-400 text-slate-950 font-black shadow-xs' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Pratinjau</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('SETTINGS')}
                  className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
                    activeTab === 'SETTINGS' ? 'bg-amber-400 text-slate-950 font-black shadow-xs' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Desain &amp; Blanko</span>
                </button>
              </div>

              {/* Print Single Button */}
              {currentRecipient && (
                <button
                  type="button"
                  onClick={() => handlePrint('SINGLE')}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all border border-white/10 active:scale-95 flex items-center gap-1.5"
                  title="Cetak hanya 1 sertifikat atlet yang sedang tampil"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Cetak Atlet Ini</span>
                </button>
              )}

              {/* Print All Button */}
              <button
                type="button"
                onClick={() => handlePrint('ALL')}
                disabled={recipients.length === 0}
                className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 text-xs font-black uppercase tracking-wider rounded-xl transition-all shadow-lg active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Semua ({recipients.length})</span>
              </button>

              <button
                type="button"
                onClick={handleCloseModal}
                className="p-2 hover:bg-white/10 rounded-xl transition-colors text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* MAIN MODAL CONTAINER */}
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
            
            {/* SIDEBAR: Category Selector & Recipient Controls */}
            <div className="w-full md:w-80 lg:w-96 bg-slate-950/60 border-r border-white/10 p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto shrink-0">
              
              {/* 1. Pilih Kategori Pertandingan */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1.5 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-amber-400" /> 1. Kategori Pertandingan
                </label>
                <select
                  value={selectedCategory}
                  onChange={e => setSelectedCategory(e.target.value as any)}
                  className="w-full bg-slate-900 border border-white/15 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:ring-2 focus:ring-amber-400 focus:outline-hidden"
                >
                  <option value="ALL">🌟 SEMUA KATEGORI (CETAK BATCH)</option>
                  {sortCategoriesByAge(
                    Array.from(new Set([
                      ...Object.keys(event.settings?.categoryConfigs || {}),
                      ...Object.keys(CATEGORY_LABELS),
                      ...(event.archers || []).map(a => a.category)
                    ].filter((c): c is string => Boolean(c) && c !== CategoryType.OFFICIAL))),
                    event.settings?.categoryConfigs
                  ).map(cat => (
                    <option key={cat} value={cat}>
                      {getCategoryDisplayName(cat, event.settings?.categoryConfigs)}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Filter Penerima Sertifikat */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1.5 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-400" /> 2. Target Penerima Sertifikat
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRecipientFilter('WINNERS_ONLY')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center justify-between transition-all ${
                      recipientFilter === 'WINNERS_ONLY'
                        ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Trophy className="w-3.5 h-3.5 text-amber-400" />
                      <span>Hanya Juara / Podium</span>
                    </span>
                    {recipientFilter === 'WINNERS_ONLY' && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRecipientFilter('ALL_PARTICIPANTS')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center justify-between transition-all ${
                      recipientFilter === 'ALL_PARTICIPANTS'
                        ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Seluruh Peserta (Partisipasi)</span>
                    </span>
                    {recipientFilter === 'ALL_PARTICIPANTS' && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRecipientFilter('CUSTOM_SELECTION')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold text-left flex items-center justify-between transition-all ${
                      recipientFilter === 'CUSTOM_SELECTION'
                        ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
                      <span>Pilih Atlet Tertentu (Manual)</span>
                    </span>
                    {recipientFilter === 'CUSTOM_SELECTION' && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Recipient List Navigation / Selection */}
              <div className="flex-1 flex flex-col min-h-[160px] bg-slate-900/90 rounded-2xl border border-white/10 p-3 overflow-hidden">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Daftar Sertifikat ({recipients.length})
                  </span>
                  {recipientFilter === 'CUSTOM_SELECTION' && (
                    <button
                      type="button"
                      onClick={() => {
                        const catArchers = (event.archers || []).filter(a => selectedCategory === 'ALL' || a.category === selectedCategory);
                        setSelectedArcherIds(selectedArcherIds.length === catArchers.length ? [] : catArchers.map(a => a.id));
                      }}
                      className="text-[9px] text-amber-400 font-bold hover:underline"
                    >
                      Pilih Semua
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                  {recipients.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500 font-medium">
                      Tidak ada pemanah pada filter ini.
                    </div>
                  ) : (
                    recipients.map((rec, idx) => (
                      <div
                        key={rec.id}
                        onClick={() => setCurrentPreviewIndex(idx)}
                        className={`p-2 rounded-xl cursor-pointer text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
                          currentPreviewIndex === idx
                            ? 'bg-amber-400 text-slate-950 font-bold shadow-xs'
                            : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold leading-tight">
                            {idx + 1}. {rec.archerName}
                          </p>
                          <p className={`text-[9px] truncate ${currentPreviewIndex === idx ? 'text-slate-800' : 'text-slate-400'}`}>
                            {rec.predicate} • {rec.club}
                          </p>
                          <p className={`text-[8.5px] font-mono truncate ${currentPreviewIndex === idx ? 'text-slate-900 font-bold' : 'text-amber-400/80'}`}>
                            No: {rec.certificateNumber}
                          </p>
                        </div>
                        <span className={`text-[8px] font-black px-1.5 py-0.5 rounded font-mono shrink-0 ${
                          rec.medalType === 'GOLD' ? 'bg-amber-400/30 text-amber-950 border border-amber-500/40' :
                          rec.medalType === 'SILVER' ? 'bg-slate-200 text-slate-800 border border-slate-300' :
                          rec.medalType === 'BRONZE' ? 'bg-orange-200 text-orange-950 border border-orange-300' :
                          rec.awardType === 'PODIUM' ? 'bg-indigo-100 text-indigo-900 border border-indigo-200' :
                          'bg-slate-700/50 text-slate-400'
                        }`}>
                          {rec.awardType === 'PODIUM' 
                            ? `Podium ${rec.rank}` 
                            : 'Peserta'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Quick Summary Box */}
              <div className="p-3 bg-amber-400/10 border border-amber-400/20 rounded-xl text-[10px] text-amber-200 leading-relaxed">
                💡 <strong>Tips Cetak:</strong> Sertifikat didesain presisi untuk kertas <strong>A4 Landscape</strong>. Klik <em>"Cetak Semua"</em> untuk langsung menyimpan satu file PDF berisi seluruh sertifikat.
              </div>

            </div>

            {/* MAIN CONTENT AREA */}
            <div className="flex-1 bg-slate-950 flex flex-col overflow-hidden">
              
              {/* TAB 1: PREVIEW DISPLAY */}
              {activeTab === 'PREVIEW' && (
                <div className="flex-1 flex flex-col p-4 sm:p-6 overflow-hidden">
                  
                  {/* Preview Toolbar */}
                  <div className="flex items-center justify-between gap-3 mb-3 shrink-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPreviewIndex(prev => Math.max(0, prev - 1))}
                        disabled={currentPreviewIndex === 0}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white transition-colors"
                        title="Sertifikat Sebelumnya"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono font-bold text-slate-300">
                        {recipients.length > 0 ? `${currentPreviewIndex + 1} / ${recipients.length}` : '0 / 0'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPreviewIndex(prev => Math.min(recipients.length - 1, prev + 1))}
                        disabled={currentPreviewIndex >= recipients.length - 1}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white transition-colors"
                        title="Sertifikat Selanjutnya"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      {/* Manual Cert Number Editor for Currently Viewed Archer */}
                      {currentRecipient && (
                        <div className="hidden sm:flex items-center gap-1.5 ml-2 bg-slate-900 border border-white/10 rounded-xl px-2.5 py-1">
                          <span className="text-[10px] text-slate-400 font-bold uppercase shrink-0">No. Sertifikat:</span>
                          <input
                            type="text"
                            value={currentRecipient.certificateNumber}
                            onChange={e => handleUpdateRecipientCertNumber(currentRecipient.archerId, e.target.value)}
                            className="bg-slate-950 border border-white/20 rounded-md px-2 py-0.5 text-xs font-mono font-bold text-amber-300 w-44 md:w-56 focus:outline-hidden focus:border-amber-400"
                            placeholder="Nomor manual..."
                            title="Edit langsung nomor sertifikat untuk pemanah ini"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider hidden sm:inline">
                        Gaya Desain: <strong className="text-amber-400 font-mono">{templateStyle}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('SETTINGS')}
                        className="text-xs font-black text-amber-400 hover:text-amber-300 flex items-center gap-1 transition-colors"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Kustomisasi Desain &amp; Blanko</span>
                      </button>
                    </div>
                  </div>

                  {/* Banner Peringatan jika Text-Only Mode Aktif atau URL Gagal Dimuat */}
                  {printTextOnlyMode && (
                    <div className="mb-3 p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-between gap-3 shrink-0">
                      <span className="text-[11px] font-bold text-amber-200 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        Mode "Cetak Teks Saja" sedang aktif sehingga latar/blanko sertifikat disembunyikan.
                      </span>
                      <button
                        type="button"
                        onClick={() => setPrintTextOnlyMode(false)}
                        className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0"
                      >
                        Tampilkan Latar / Blanko
                      </button>
                    </div>
                  )}

                  {!printTextOnlyMode && customBgUrl.trim() && bgLoadError && (
                    <div className="mb-3 p-2.5 rounded-xl bg-red-500/15 border border-red-400/40 flex items-center justify-between gap-3 shrink-0">
                      <span className="text-[11px] font-bold text-red-200 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        Link gambar blanko tidak bisa dimuat. Pastikan link Google Drive diset publik ("Siapa saja yang memiliki link") atau gunakan link langsung gambar (.jpg/.png).
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('SETTINGS')}
                        className="px-3 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0"
                      >
                        Perbaiki Link
                      </button>
                    </div>
                  )}

                  {/* Certificate Paper Sheet Canvas (Interactive Zoom / Fit) */}
                  <div className="flex-1 overflow-auto bg-slate-900/60 rounded-2xl border border-white/10 p-2 sm:p-6 flex items-center justify-center">
                    {currentRecipient ? (
                      <div className="w-full max-w-4xl shadow-2xl rounded-xl overflow-hidden ring-1 ring-white/10 my-auto">
                        {renderCertificateSheet(currentRecipient)}
                      </div>
                    ) : (
                      <div className="text-center py-16">
                        <Award className="w-12 h-12 text-slate-600 mx-auto mb-2" />
                        <p className="text-sm font-bold text-slate-400">Tidak ada sertifikat untuk ditampilkan.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: SETTINGS & CUSTOM BLANKO UPLOAD */}
              {activeTab === 'SETTINGS' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 space-y-8 max-w-4xl mx-auto w-full">
                  
                  {/* Header */}
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <div>
                      <h4 className="text-lg font-black font-oswald uppercase text-white flex items-center gap-2">
                        <Palette className="w-5 h-5 text-amber-400" />
                        <span>Pengaturan Desain &amp; Blanko Sertifikat</span>
                      </h4>
                      <p className="text-xs text-slate-400">
                        Pilih template bawaan resmi atau unggah file desain sertifikat buatan panitia sendiri.
                      </p>
                    </div>
                    {onSaveSettings && (
                      <div className="flex items-center gap-2.5">
                        {saveStatus === 'SAVING' && (
                          <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Menyimpan...</span>
                          </span>
                        )}
                        {saveStatus === 'SAVED' && (
                          <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Tersimpan</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveCertificateConfig}
                          className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          <span>Simpan Desain</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* SAKLAR AKSES DOWNLOAD MANDIRI PESERTA (DEFAULT: NON-AKTIF) */}
                  <div className={`p-5 sm:p-6 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    allowParticipantDownload
                      ? 'bg-emerald-500/10 border-emerald-400/40'
                      : 'bg-slate-900 border-white/10'
                  }`}>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h5 className="text-sm font-black uppercase tracking-wider text-white">
                          Akses Download E-Sertifikat Peserta
                        </h5>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                          allowParticipantDownload
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                            : 'bg-slate-800 text-slate-400 border-white/10'
                        }`}>
                          {allowParticipantDownload ? 'AKTIF (DIBUKA)' : 'NON-AKTIF (TERTUTUP)'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {allowParticipantDownload
                          ? 'Peserta yang tercatat HADIR (sudah Check-In / Registrasi Ulang) dapat mengunduh file PDF E-Sertifikat langsung dari halaman Daftar Peserta.'
                          : 'Non-aktif (default). Tombol E-Sertifikat disembunyikan di Daftar Peserta sehingga hanya tampil tombol Tiket.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowParticipantDownload}
                      onClick={() => {
                        const nextVal = !allowParticipantDownload;
                        setAllowParticipantDownload(nextVal);
                        if (onSaveSettings) {
                          saveCertificateConfig({ allowParticipantDownload: nextVal });
                        }
                      }}
                      className={`relative inline-flex h-8 w-16 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-200 focus:outline-hidden ${
                        allowParticipantDownload
                          ? 'bg-emerald-500 border-emerald-400'
                          : 'bg-slate-700 border-slate-600'
                      }`}
                      title={allowParticipantDownload ? 'Klik untuk menonaktifkan download mandiri' : 'Klik untuk mengaktifkan download mandiri peserta hadir'}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                          allowParticipantDownload ? 'translate-x-8' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* SECTION 1: LINK GAMBAR / UPLOAD DESAIN SENDIRI (BLANKO CUSTOM) */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-slate-900 border border-amber-400/30 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center font-black shrink-0">
                          🎨
                        </div>
                        <div>
                          <h5 className="text-sm font-black uppercase tracking-wider text-white">
                            Blanko Sertifikat Custom (Link Gambar / Upload)
                          </h5>
                          <p className="text-xs text-slate-400">
                            Cukup tempel link gambar (Google Drive / URL gambar langsung .jpg/.png) tanpa perlu upload file, atau unggah langsung dari perangkat.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isUploadingBg}
                        onClick={() => fileBgInputRef.current?.click()}
                        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-white/15 disabled:opacity-60 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-xs shrink-0 self-start sm:self-auto"
                      >
                        {isUploadingBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-amber-400" />}
                        <span>{isUploadingBg ? 'Mengunggah...' : 'Atau Unggah File'}</span>
                      </button>
                      <input 
                        ref={fileBgInputRef}
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={handleBgFileUpload}
                      />
                    </div>

                    {/* Link Gambar Input (Utama - Tanpa Harus Upload) */}
                    <div className="space-y-2 p-4 rounded-xl bg-slate-950/70 border border-amber-400/20">
                      <label className="text-[11px] font-black uppercase tracking-wider text-amber-300 block">
                        Tempel Link Gambar Blanko (Google Drive / URL Langsung .JPG / .PNG):
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input 
                          type="text"
                          value={customBgUrl}
                          onChange={e => {
                            const val = e.target.value;
                            setCustomBgUrl(val);
                            if (val.trim()) {
                              setTemplateStyle('CUSTOM_BACKGROUND');
                              setUseCustomBgOnly(true);
                              setPrintTextOnlyMode(false);
                            }
                          }}
                          placeholder="https://drive.google.com/file/d/... atau https://.../blanko.jpg"
                          className="flex-1 bg-slate-900 border border-white/15 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-400"
                        />
                        {customBgUrl.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setTemplateStyle('CUSTOM_BACKGROUND');
                              setUseCustomBgOnly(true);
                              setPrintTextOnlyMode(false);
                              if (onSaveSettings) {
                                saveCertificateConfig({
                                  templateStyle: 'CUSTOM_BACKGROUND',
                                  useCustomBackgroundOnly: true,
                                  printTextOnlyMode: false
                                });
                              }
                              setActiveTab('PREVIEW');
                            }}
                            className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shrink-0 flex items-center justify-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{onSaveSettings ? 'Simpan & Lihat Pratinjau' : 'Lihat Pratinjau'}</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-relaxed">
                        💡 Jika memakai <strong>Google Drive</strong>: Klik kanan file gambar → <em>Bagikan (Share)</em> → ubah akses menjadi <strong>"Siapa saja yang memiliki link"</strong>, lalu salin link-nya ke kotak di atas.
                      </p>
                    </div>

                    {/* Custom Background Options */}
                    {customBgUrl.trim() && (
                      <div className="p-3 bg-slate-950/80 rounded-xl border border-white/10 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <img 
                              key={`thumb-${getCustomBgSrc(customBgUrl)}-${bgRetryStage}`}
                              src={getCustomBgSrc(customBgUrl) || ''} 
                              alt="Background Preview" 
                              className="w-20 h-14 object-cover rounded-lg border border-white/20 bg-slate-900 shrink-0"
                              referrerPolicy="no-referrer"
                              onError={() => handleCustomBgError(bgRetryStage)}
                              onLoad={() => {
                                setBgLoadError(false);
                                setBgLoaded(true);
                              }}
                            />
                            <div>
                              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                                <span>Desain Blanko Aktif</span>
                                {bgLoaded && !bgLoadError && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-black uppercase">
                                    Siap Tampil
                                  </span>
                                )}
                              </p>
                              <label className="flex items-center gap-2 mt-1 cursor-pointer">
                                <input 
                                  type="checkbox"
                                  checked={useCustomBgOnly}
                                  onChange={e => setUseCustomBgOnly(e.target.checked)}
                                  className="w-3.5 h-3.5 rounded text-amber-400"
                                />
                                <span className="text-[10px] text-slate-300">
                                  Sembunyikan bingkai bawaan (Tampilkan murni background custom)
                                </span>
                              </label>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomBgUrl('');
                              setUseCustomBgOnly(false);
                              setBgLoadError(false);
                              setBgLoaded(false);
                              setTemplateStyle('ROYAL_GOLD');
                              if (onSaveSettingsRef.current) {
                                saveCertificateConfig(
                                  {
                                    customBackgroundUrl: '',
                                    useCustomBackgroundOnly: false,
                                    templateStyle: 'ROYAL_GOLD'
                                  },
                                  { silent: true }
                                );
                              }
                            }}
                            className="text-xs font-bold text-red-400 hover:text-red-300 px-2.5 py-1 rounded-lg hover:bg-red-400/10 transition-colors shrink-0"
                          >
                            Hapus Desain
                          </button>
                        </div>
                        {bgLoadError && (
                          <div className="flex items-center gap-2 text-[10px] text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-lg px-3 py-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Gambar blanko gagal dimuat dari link ini. Pastikan link berakhiran gambar (<code>.jpg</code>/<code>.png</code>) atau jika dari Google Drive, pastikan izin berbagi sudah diset ke <strong>"Siapa saja yang memiliki link"</strong> (bukan link folder).
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Print Text Only Mode (For Physical Pre-printed Certificates) */}
                    <div className="p-3 bg-slate-950/50 rounded-xl border border-white/5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-white">Mode Cetak Teks Saja (Text-Only)</p>
                        <p className="text-[10px] text-slate-400">
                          Aktifkan jika Anda mencetak ke kertas fisik piagam berdesain/hologram yang sudah dicetak dari percetakan.
                        </p>
                      </div>
                      <input 
                        type="checkbox"
                        checked={printTextOnlyMode}
                        onChange={e => setPrintTextOnlyMode(e.target.checked)}
                        className="w-4 h-4 rounded text-amber-400 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* SECTION 2: PILIHAN TEMPLATE BAWAAN */}
                  <div className="space-y-3">
                    <h5 className="text-sm font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <span>Atau Pilih Template Desain Resmi Arcus</span>
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { id: 'ROYAL_GOLD', name: 'Royal Gold Classic', desc: 'Resmi & Mewah bernuansa Emas' },
                        { id: 'MODERN_SPORT', name: 'Modern Athletic', desc: 'Sporty & Kontemporer' },
                        { id: 'TRADITIONAL_HERITAGE', name: 'Traditional Heritage', desc: 'Klasik Jemparingan / Perkamen' },
                        { id: 'MINIMAL_CLEAN', name: 'Minimalist Clean', desc: 'Sederhana & Elegan' }
                      ].map(tmpl => (
                        <button
                          key={tmpl.id}
                          type="button"
                          onClick={() => {
                            setTemplateStyle(tmpl.id as CertificateTemplateStyle);
                            setUseCustomBgOnly(false);
                          }}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            templateStyle === tmpl.id && !useCustomBgOnly
                              ? 'bg-amber-400/20 border-amber-400 text-white shadow-sm'
                              : 'bg-slate-900 border-white/10 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">{tmpl.name}</p>
                          <p className="text-[9px] text-slate-400 mt-1">{tmpl.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* SECTION 3: KUSTOMISASI JARAK, FONT & PENOMORAN MANUAL */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-white/10 space-y-6">
                    <h5 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-amber-400" />
                      <span>Penyesuaian Jarak, Font &amp; Penomoran Manual</span>
                    </h5>

                    {/* 1. JARAK VERTIKAL ANTAR BAGIAN (HEADER - NAMA - TANDA TANGAN) */}
                    <div className="space-y-3 p-4 rounded-xl bg-slate-950/70 border border-amber-400/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>📐 Kerapatan Vertikal (Jarak Judul &amp; Tanda Tangan ke Teks Tengah):</span>
                        </span>
                        <span className="text-xs font-mono font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-md border border-amber-400/30">
                          {sectionSpacing === 'SPREAD' ? 'Menyebar ke Tepi' : `${sectionGap} px (${sectionSpacing === 'COMPACT' ? 'Sangat Dekat' : 'Seimbang'})`}
                        </span>
                      </div>

                      {/* 3 Presets for Closeness */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSectionSpacing('COMPACT');
                            setSectionGap(10);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            sectionSpacing === 'COMPACT'
                              ? 'bg-amber-400/20 border-amber-400 text-white shadow-xs'
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">Sangat Dekat &amp; Padat</p>
                          <p className="text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                            Jarak pendek 10px. Judul, Nama, dan Tanda Tangan saling berdekatan di tengah kertas (Rekomendasi).
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSectionSpacing('BALANCED');
                            setSectionGap(22);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            sectionSpacing === 'BALANCED'
                              ? 'bg-amber-400/20 border-amber-400 text-white shadow-xs'
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">Proporsional Seimbang</p>
                          <p className="text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                            Jarak sedang 22px. Tata letak elegan dengan ruang napas teratur.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSectionSpacing('SPREAD')}
                          className={`p-2.5 rounded-xl border text-left transition-all ${
                            sectionSpacing === 'SPREAD'
                              ? 'bg-amber-400/20 border-amber-400 text-white shadow-xs'
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">Menyebar ke Tepi</p>
                          <p className="text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                            Judul di tepi paling atas, Tanda Tangan di tepi paling bawah kertas.
                          </p>
                        </button>
                      </div>

                      {/* Fine-Tuning Slider for Section Gap */}
                      {sectionSpacing !== 'SPREAD' && (
                        <div className="pt-2 border-t border-white/5 space-y-1.5">
                          <div className="flex justify-between text-[11px] font-bold text-slate-300">
                            <span>Atur Jarak Pendek / Panjang secara Presisi:</span>
                            <span className="font-mono text-amber-400 font-bold">{sectionGap} px</span>
                          </div>
                          <input 
                            type="range"
                            min="4"
                            max="48"
                            value={sectionGap}
                            onChange={e => setSectionGap(parseInt(e.target.value))}
                            className="w-full accent-amber-400"
                          />
                          <p className="text-[9px] text-slate-400">
                            Semakin kecil angkanya, tulisan judul atas dan tanda tangan bawah semakin menempel dekat ke nama peserta di tengah.
                          </p>
                        </div>
                      )}

                      {/* Center Page Vertical Offset */}
                      <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex justify-between text-[11px] font-bold text-slate-300">
                            <span>Geser Seluruh Blok Tengah (Center Page Offset):</span>
                            <span className="font-mono text-amber-400">{centerOffsetY} px</span>
                          </div>
                          <input 
                            type="range"
                            min="-40"
                            max="40"
                            value={centerOffsetY}
                            onChange={e => setCenterOffsetY(parseInt(e.target.value))}
                            className="w-full accent-amber-400 mt-1"
                          />
                        </div>
                        {centerOffsetY !== 0 && (
                          <button
                            type="button"
                            onClick={() => setCenterOffsetY(0)}
                            className="text-[10px] text-amber-400 hover:underline font-bold shrink-0 self-end mb-1"
                          >
                            Reset Tengah
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 2. PILIHAN JENIS FONT (FONT FAMILY) */}
                    <div className="space-y-2 p-4 rounded-xl bg-slate-950/60 border border-white/5">
                      <span className="text-xs font-bold text-white block">
                        🔤 Pilihan Jenis Huruf (Font Family) Sertifikat:
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {[
                          { id: 'PLAYFAIR', name: 'Playfair Display', label: 'Serif Mewah', fontCss: "'Playfair Display', serif" },
                          { id: 'CINZEL', name: 'Cinzel', label: 'Royal Formal', fontCss: "'Cinzel', serif" },
                          { id: 'GARAMOND', name: 'Garamond', label: 'Klasik Piagam', fontCss: "'Cormorant Garamond', serif" },
                          { id: 'OSWALD', name: 'Oswald', label: 'Modern Sport', fontCss: "'Oswald', sans-serif" },
                          { id: 'MONTSERRAT', name: 'Montserrat', label: 'Clean Elegan', fontCss: "'Montserrat', sans-serif" }
                        ].map(f => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFontFamily(f.id as any)}
                            className={`p-2.5 rounded-xl border text-center transition-all ${
                              fontFamily === f.id
                                ? 'bg-amber-400/20 border-amber-400 text-white shadow-xs'
                                : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                            }`}
                          >
                            <p 
                              className="text-xs font-black truncate"
                              style={{ fontFamily: f.fontCss }}
                            >
                              {f.name}
                            </p>
                            <p className="text-[8.5px] text-slate-400 mt-0.5">{f.label}</p>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 3. PILIHAN UKURAN FONT & WARNA */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {/* Title Font Size */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-xs font-bold text-slate-300 block">
                          Ukuran Judul (SERTIFIKAT):
                        </span>
                        <div className="flex gap-1.5">
                          {(['sm', 'md', 'lg', 'xl'] as const).map(size => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => setTitleFontSize(size)}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                                titleFontSize === size 
                                  ? 'bg-amber-400 text-slate-950 shadow-xs' 
                                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                              }`}
                            >
                              {size}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Name Font Size */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-xs font-bold text-slate-300 block">
                          Ukuran Nama Atlet:
                        </span>
                        <div className="flex gap-1.5">
                          {(['sm', 'md', 'lg', 'xl'] as const).map(size => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => setNameFontSize(size)}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                                nameFontSize === size 
                                  ? 'bg-amber-400 text-slate-950 shadow-xs' 
                                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                              }`}
                            >
                              {size}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Name Text Color */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-xs font-bold text-slate-300 block">
                          Warna Huruf Nama:
                        </span>
                        <div className="flex items-center gap-2">
                          <input 
                            type="color"
                            value={primaryTextColor}
                            onChange={e => setPrimaryTextColor(e.target.value)}
                            className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                          />
                          <input 
                            type="text"
                            value={primaryTextColor}
                            onChange={e => setPrimaryTextColor(e.target.value)}
                            className="flex-1 bg-slate-950 border border-white/10 rounded-lg px-2 py-1 text-xs font-mono text-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3B. PENGATURAN UKURAN LOGO, BARCODE & FONT DESKRIPSI */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {/* Logo Size */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-300">
                            Ukuran Logo (Atas):
                          </span>
                          <span className="text-[10px] text-amber-400 font-mono font-bold">1 Baris Tengah</span>
                        </div>
                        <div className="flex gap-1.5">
                          {[
                            { id: 'md', label: 'Sedang' },
                            { id: 'lg', label: 'Besar' },
                            { id: 'xl', label: 'Ekstra' },
                            { id: '2xl', label: 'Jumbo' }
                          ].map(s => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setLogoSize(s.id as any)}
                              className={`flex-1 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                logoSize === s.id 
                                  ? 'bg-amber-400 text-slate-950 shadow-xs' 
                                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                        <p className="text-[8.5px] text-slate-400">
                          Logo diposisikan di baris paling atas dan berada di tengah-tengah.
                        </p>
                      </div>

                      {/* Barcode / QR Code Size */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-300">
                            Ukuran Barcode / QR:
                          </span>
                          <span className="text-[10px] text-amber-400 font-mono font-bold">{qrCodeSize === 'lg' ? 'Besar (84px)' : qrCodeSize === 'xl' ? 'Jumbo (104px)' : 'Sedang (68px)'}</span>
                        </div>
                        <div className="flex gap-1.5">
                          {[
                            { id: 'md', label: 'Sedang' },
                            { id: 'lg', label: 'Besar' },
                            { id: 'xl', label: 'Ekstra' }
                          ].map(s => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setQrCodeSize(s.id as any)}
                              className={`flex-1 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                qrCodeSize === s.id 
                                  ? 'bg-amber-400 text-slate-950 shadow-xs' 
                                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                        <p className="text-[8.5px] text-slate-400">
                          Barcode verifikasi di sudut kiri bawah diperbesar agar mudah dipindai.
                        </p>
                      </div>

                      {/* Description & Narrative Font Size */}
                      <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-300">
                            Font Deskripsi &amp; Narasi:
                          </span>
                          <span className="text-[10px] text-amber-400 font-mono font-bold">{bodyFontSize.toUpperCase()}</span>
                        </div>
                        <div className="flex gap-1.5">
                          {(['sm', 'md', 'lg', 'xl'] as const).map(size => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => setBodyFontSize(size)}
                              className={`flex-1 py-1.5 rounded-lg text-[11px] font-black uppercase transition-all ${
                                bodyFontSize === size 
                                  ? 'bg-amber-400 text-slate-950 shadow-xs' 
                                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                              }`}
                            >
                              {size}
                            </button>
                          ))}
                        </div>
                        <p className="text-[8.5px] text-slate-400">
                          Memperbesar teks kalimat keterangan kejuaraan agar terbaca jelas.
                        </p>
                      </div>
                    </div>

                    {/* 3C. TOGGLE VISIBILITAS ELEMEN SERTIFIKAT */}
                    <div className="p-3.5 rounded-xl bg-slate-950/50 border border-white/5">
                      <span className="text-xs font-bold text-white block mb-2">
                        👁️ Tampilkan / Sembunyikan Logo &amp; Elemen:
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showTournamentLogo}
                            onChange={e => setShowTournamentLogo(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Logo Turnamen (Atas)</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showClubLogo}
                            onChange={e => setShowClubLogo(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Logo Klub (Atas)</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showSecondaryLogo}
                            onChange={e => setShowSecondaryLogo(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Logo Organisasi / Perpani</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showMedalBadge}
                            onChange={e => setShowMedalBadge(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Badge Medali Juara</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showQrVerification}
                            onChange={e => setShowQrVerification(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Barcode QR Verifikasi</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                          <input 
                            type="checkbox"
                            checked={showDateLocation}
                            onChange={e => setShowDateLocation(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-amber-400"
                          />
                          <span>Kota &amp; Tanggal Acara</span>
                        </label>
                      </div>
                    </div>

                    {/* 4. PENOMORAN SERTIFIKAT MANUAL OLEH PENYELENGGARA */}
                    <div className="p-4 rounded-xl bg-slate-950/70 border border-blue-400/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>🔢 Format &amp; Penomoran Manual oleh Penyelenggara:</span>
                        </span>
                        {Object.keys(manualCertNumbers).length > 0 && (
                          <span className="text-[10px] text-blue-300 bg-blue-950/80 px-2 py-0.5 rounded-md border border-blue-500/30 font-mono">
                            {Object.keys(manualCertNumbers).length} nomor manual terpasang
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-slate-400 leading-tight">
                        Penyelenggara bebas menentukan format penomoran sendiri. Masukkan template format di bawah (gunakan <code className="text-amber-300 font-mono">{'{NUMBER}'}</code> untuk urutan nomor 001, 002, dst). Anda juga bisa langsung mengedit nomor perorangan di atas tampilan preview.
                      </p>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={manualCertNumberFormat}
                          onChange={e => setManualCertNumberFormat(e.target.value)}
                          placeholder="Contoh: NOMOR: {NUMBER}/PAN-KEBUMEN/2026"
                          className="flex-1 bg-slate-900 border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-400"
                        />
                        <button
                          type="button"
                          onClick={handleApplyManualNumberFormat}
                          className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0"
                        >
                          Terapkan ke Semua Peserta
                        </button>
                        {Object.keys(manualCertNumbers).length > 0 && (
                          <button
                            type="button"
                            onClick={handleResetCertNumbers}
                            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all shrink-0"
                          >
                            Reset Nomor
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 5. Pengaturan Tulisan Predikat Peserta */}
                    <div className="p-4 rounded-xl bg-slate-950/60 border border-emerald-400/20 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>🏷️ Format Tulisan Predikat Peserta:</span>
                        </span>
                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-md border border-emerald-500/30">
                          {participantPredicateStyle === 'PESERTA_ONLY' ? 'Hanya "Peserta"' : 'Dengan Peringkat'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setParticipantPredicateStyle('PESERTA_ONLY');
                            setParticipantCustomLabel('Peserta');
                          }}
                          className={`p-2.5 rounded-lg border text-left transition-all ${
                            participantPredicateStyle === 'PESERTA_ONLY'
                              ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-xs'
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">Hanya "Peserta" (Rekomendasi)</p>
                          <p className="text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                            Menampilkan tulisan "Peserta" saja secara bersih tanpa tambahan kata "Resmi" atau peringkat.
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setParticipantPredicateStyle('WITH_RANK')}
                          className={`p-2.5 rounded-lg border text-left transition-all ${
                            participantPredicateStyle === 'WITH_RANK'
                              ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-xs'
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-xs font-black uppercase text-white">Sertakan Peringkat</p>
                          <p className="text-[8.5px] text-slate-400 mt-0.5 leading-tight">
                            Menampilkan peringkat kualifikasi (contoh: "Peserta (Peringkat ke-5)").
                          </p>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[10px] font-bold text-slate-400 shrink-0">Label Kata Peserta:</span>
                        <input
                          type="text"
                          value={participantCustomLabel}
                          onChange={e => setParticipantCustomLabel(e.target.value)}
                          placeholder="Peserta"
                          className="flex-1 bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white font-bold"
                        />
                      </div>
                    </div>

                    {/* Judul & Subtitle */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                      <div className="space-y-1">
                        <span className="text-[10px] font-black uppercase text-slate-400">Judul Utama Sertifikat:</span>
                        <input 
                          type="text"
                          value={certTitle}
                          onChange={e => setCertTitle(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-black uppercase text-slate-400">Teks Pengantar:</span>
                        <input 
                          type="text"
                          value={certSubtitle}
                          onChange={e => setCertSubtitle(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    {/* Template Narasi */}
                    <div className="space-y-1 pt-2">
                      <span className="text-[10px] font-black uppercase text-slate-400">
                        Template Narasi Kalimat Sertifikat:
                      </span>
                      <textarea
                        rows={2}
                        value={bodyTemplate}
                        onChange={e => setBodyTemplate(e.target.value)}
                        className="w-full bg-slate-950 border border-white/10 rounded-xl p-3 text-xs text-white resize-none"
                      />
                      <p className="text-[9px] text-slate-400 font-mono">
                        Variabel otomatis: {'{PREDICATE}'}, {'{CATEGORY}'}, {'{TOURNAMENT_NAME}'}, {'{DATE}'}, {'{LOCATION}'}
                      </p>
                    </div>
                  </div>

                  {/* SECTION 4: TANDA TANGAN & STEMPEL RESMI */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-white/10 space-y-4">
                    <div className="flex items-center justify-between">
                      <h5 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <span>Penandatangan &amp; Stempel Resmi Panitia</span>
                      </h5>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileStampInputRef.current?.click()}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all"
                        >
                          <Upload className="w-3 h-3 text-emerald-400" />
                          <span>Unggah Stempel</span>
                        </button>
                        <input 
                          ref={fileStampInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleStampUpload}
                        />
                      </div>
                    </div>

                    {customStampUrl && (
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-white/10 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <img 
                            src={resolveGoogleDriveUrl(customStampUrl)} 
                            alt="Stempel" 
                            className="w-8 h-8 object-contain"
                            referrerPolicy="no-referrer"
                          />
                          <span className="text-xs text-slate-300 font-bold">Stempel Resmi Terpasang</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomStampUrl('');
                            if (onSaveSettingsRef.current) {
                              saveCertificateConfig({ customStampUrl: '' }, { silent: true });
                            }
                          }}
                          className="text-[10px] text-red-400 font-bold hover:underline"
                        >
                          Hapus Stempel
                        </button>
                      </div>
                    )}

                    {/* 2 Signatories inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {signatories.map((sig, idx) => (
                        <div key={sig.id || idx} className="p-4 bg-slate-950 rounded-xl border border-white/10 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black uppercase text-amber-400 font-mono">
                              Penandatangan #{idx + 1}
                            </span>
                            <label className={`cursor-pointer text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1.5 ${
                              uploadingSigIndex === idx
                                ? 'bg-amber-500/20 border-amber-400/40 text-amber-200 pointer-events-none'
                                : 'bg-amber-500/10 border-amber-400/30 text-amber-300 hover:bg-amber-500/20'
                            }`}>
                              {uploadingSigIndex === idx ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Mengunggah...</span>
                                </>
                              ) : (
                                <>
                                  <Upload className="w-3 h-3" />
                                  <span>{sig.signatureUrl ? 'Ganti TTD' : 'Upload TTD'}</span>
                                </>
                              )}
                              <input 
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={uploadingSigIndex !== null}
                                onChange={e => handleSignatureUpload(idx, e)}
                              />
                            </label>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[9px] font-bold text-slate-400 uppercase">Jabatan / Role:</span>
                            <input 
                              type="text"
                              value={sig.role}
                              onChange={e => {
                                const val = e.target.value;
                                setSignatories(prev => prev.map((item, i) => (i === idx ? { ...item, role: val } : item)));
                              }}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                              placeholder="e.g. Ketua Panitia Pelaksana"
                            />
                          </div>

                          <div className="space-y-1">
                            <span className="text-[9px] font-bold text-slate-400 uppercase">Nama Lengkap &amp; Gelar:</span>
                            <input 
                              type="text"
                              value={sig.name}
                              onChange={e => {
                                const val = e.target.value;
                                setSignatories(prev => prev.map((item, i) => (i === idx ? { ...item, name: val } : item)));
                              }}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
                              placeholder="e.g. Ir. Fulan, S.T."
                            />
                          </div>

                          {sig.signatureUrl && (
                            <div className="space-y-2 pt-1">
                              <div className="bg-white rounded-lg p-2 h-14 flex items-center justify-center border border-white/20 overflow-hidden">
                                <img
                                  src={resolveGoogleDriveUrl(sig.signatureUrl)}
                                  alt={`Preview TTD ${sig.name}`}
                                  className="max-h-11 max-w-full object-contain"
                                  referrerPolicy="no-referrer"
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-emerald-400">
                                <span>
                                  ✓ TTD Terpasang {sig.signatureUrl.startsWith('http') ? '(Cloud Storage)' : '(Tersimpan)'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextSignatories = signatories.map((item, i) =>
                                      i === idx ? { ...item, signatureUrl: '' } : item
                                    );
                                    setSignatories(nextSignatories);
                                    if (onSaveSettingsRef.current) {
                                      saveCertificateConfig({ signatories: nextSignatories }, { silent: true });
                                    }
                                  }}
                                  className="text-red-400 hover:underline font-bold"
                                >
                                  Hapus
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Save Settings Action */}
                  <div className="pt-2 pb-6">
                    <button
                      type="button"
                      onClick={handleSaveCertificateConfig}
                      className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-widest rounded-xl transition-all shadow-lg active:scale-98 flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      <span>Simpan &amp; Terapkan Konfigurasi E-Sertifikat</span>
                    </button>
                  </div>

                </div>
              )}

            </div>
          </div>

        </div>
      </div>

      {/* 2. PURE PRINT PORTAL (Only rendered for browser window.print()) */}
      {typeof document !== 'undefined' && createPortal(
        <div className="certificate-print-portal">
          {printScope === 'SINGLE' && currentRecipient ? (
            renderCertificateSheet(currentRecipient, true)
          ) : (
            recipients.map(recipient => renderCertificateSheet(recipient, false))
          )}
        </div>,
        document.body
      )}
    </>
  );
}
