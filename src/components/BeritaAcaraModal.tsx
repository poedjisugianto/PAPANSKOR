import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  FileSpreadsheet,
  Copy,
  Check,
  X,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  UserCheck,
  FileText,
  SlidersHorizontal
} from 'lucide-react';
import {
  ArcheryEvent,
  Archer,
  CategoryConfig,
  CategoryType,
  Match,
  ScoreEntry,
  TargetType
} from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { findCategoryConfig } from '../lib/firestoreUtils';
import {
  buildAutoTeamsFromQualification,
  buildRankedArchersForSession,
  getStageLabel,
  resolveCategoryPodiumAndFinalStandings
} from '../lib/bracketSeeding';
import { isTeamCategory } from '../lib/worldArcheryPresets';
import { exportMultiSheetExcel } from '../lib/excelHelper';
import { resolveGoogleDriveUrl } from '../lib/photoService';
import { toast } from 'sonner';

interface Props {
  isOpen?: boolean;
  onClose: () => void;
  event: ArcheryEvent;
}

interface OfficialRow {
  id: string;
  name: string;
  origin: string;
  role: string;
}

interface FopEvalRow {
  id: string;
  aspect: string;
  finding: string;
  status: string;
}

interface BeritaAcaraFormDraft {
  docNumber: string;
  officialDateText: string;
  shortEventDate: string;
  cityDateSign: string;
  inorgaSubtitle: string;
  parentOrg: string;
  chairmanName: string;
  tdName: string;
  dosName: string;
  chiefJudgeName: string;
  officialsList: OfficialRow[];
  siteVisitNote: string;
  drmNote: string;
  equipmentNote: string;
  fopEvaluations: FopEvalRow[];
  protestNotes: string;
  safetyNotes: string;
  conclusionText: string;
  recommendationsText: string;
  ccListText: string;
  baOpeningPhrase: string;
}

type ContingentMode = 'REGION' | 'CLUB';
type MedalScopeMode = 'OFFICIAL_ONLY' | 'SPLIT_QUAL_ELIM';
type EditorTab = 'IDENTITY' | 'OFFICIALS' | 'EVALUATION' | 'SECTIONS';

const normalizeContingent = (raw?: string): { key: string; display: string; isUnspecified: boolean } => {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'individu / bebas') {
    return {
      key: '__UNSPECIFIED__',
      display: 'Belum Tercantum',
      isUnspecified: true
    };
  }
  return {
    key: cleaned.toLowerCase(),
    display: cleaned.toUpperCase(),
    isUnspecified: false
  };
};

const getShortCategoryCode = (label: string): string => {
  const clean = label.replace(/\s+/g, ' ').trim();
  if (clean.length <= 14) return clean;
  return clean
    .replace(/Pelajar\s+/gi, '')
    .replace(/Putra/gi, 'Pa')
    .replace(/Putri/gi, 'Pi')
    .replace(/Dewasa/gi, 'Dws')
    .replace(/Tradisional/gi, 'Trad')
    .replace(/Barebow/gi, 'BB')
    .replace(/Recurve/gi, 'Rec')
    .replace(/Compound/gi, 'Cmp')
    .replace(/Nasional/gi, 'Nas')
    .replace(/Horseback/gi, 'HBA')
    .replace(/Jemparingan/gi, 'Jmp')
    .trim();
};

export default function BeritaAcaraModal({ isOpen = true, onClose, event }: Props) {
  if (isOpen === false) return null;

  const eventId = event.id || 'default';
  const draftStorageKey = `berita_acara_v2_draft_${eventId}`;
  const tournamentName = event.settings?.tournamentName || 'TURNAMEN PANAHAN RESMI';
  const eventCode = tournamentName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 6).toUpperCase() || 'ARCUS';
  const currentYear = new Date().getFullYear();
  const locationStr = event.settings?.location || 'Indonesia';
  const guessedCity = useMemo(() => {
    const parts = locationStr.split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length >= 2) return parts[parts.length - 1];
    return locationStr || 'Tempat';
  }, [locationStr]);

  const {
    defaultDateFormatted,
    defaultShortDate,
    defaultSignDate
  } = useMemo(() => {
    let d = new Date();
    if (event.settings?.eventDate) {
      const parsed = new Date(event.settings.eventDate);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
    return {
      defaultDateFormatted: d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }),
      defaultShortDate: d.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short'
      }),
      defaultSignDate: d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })
    };
  }, [event.settings?.eventDate]);

  const defaultTdFromCert =
    event.settings?.certificateConfig?.signatories?.find(s => {
      const r = (s.role || '').toLowerCase();
      return r.includes('technical') || /\btd\b/.test(r);
    })?.name || '';

  const defaultDosFromCert =
    event.settings?.certificateConfig?.signatories?.find(s => {
      const r = (s.role || '').toLowerCase();
      return r.includes('shooting') || r.includes('director') || /\bdos\b/.test(r);
    })?.name || '';

  const defaultCjFromCert =
    event.settings?.certificateConfig?.signatories?.find(s => {
      const r = (s.role || '').toLowerCase();
      return r.includes('wasit') || r.includes('judge') || /\bcj\b/.test(r);
    })?.name || '';

  const defaultOcFromCert =
    event.settings?.certificateConfig?.signatories?.find(s => {
      const r = (s.role || '').toLowerCase();
      return (r.includes('ketua') || r.includes('panitia') || r.includes('pelaksana') || r.includes('chairman')) && !r.includes('wasit');
    })?.name || '';

  // Merge active archers + registrations cleanly
  const { validArchers, officialsCount, uniqueClubs, uniqueRegions, checkedInCount } = useMemo(() => {
    const fromArchers = (event.archers || []).filter(a => {
      const status = (a.status || 'PENDING').toUpperCase();
      return !['REJECTED', 'CANCELLED'].includes(status) && a.category !== CategoryType.OFFICIAL;
    });

    const fromRegs = (event.registrations || [])
      .filter((r: any) => {
        const status = (r.status || 'PENDING').toUpperCase();
        return !['REJECTED', 'CANCELLED'].includes(status) && r.regType !== 'OFFICIAL' && r.category !== CategoryType.OFFICIAL;
      })
      .map((r: any) => ({
        ...r,
        category: r.category as CategoryType,
        targetNo: r.targetNo || 0,
        wave: r.wave || 1
      }));

    const mergedMap = new Map<string, Archer>();
    fromRegs.forEach((r: any) => mergedMap.set(r.id, r));
    fromArchers.forEach(a => {
      const prev = mergedMap.get(a.id);
      mergedMap.set(a.id, {
        ...(prev || {}),
        ...a,
        region: a.region && a.region.trim() ? a.region : prev?.region
      });
    });

    const list = Array.from(mergedMap.values());
    const clubs = new Set(
      list
        .map(a => (a.club || '').trim().toUpperCase())
        .filter(c => c && c !== '-' && c !== 'INDIVIDU / BEBAS')
    );
    const regions = new Set(
      list
        .map(a => (a.region || '').trim().toUpperCase())
        .filter(r => r && r !== '-')
    );
    const checkedIn = list.filter(a => Boolean(a.checkedIn)).length;
    const officials = (event.officials || []).filter(
      o => !['REJECTED', 'CANCELLED'].includes((o.status || 'PENDING').toUpperCase())
    ).length;

    return {
      validArchers: list,
      officialsCount: officials,
      uniqueClubs: clubs.size,
      uniqueRegions: regions.size,
      checkedInCount: checkedIn
    };
  }, [event.archers, event.registrations, event.officials]);

  const categoryKeys = useMemo(() => {
    const configured = event.settings?.categoryConfigs
      ? Object.keys(event.settings.categoryConfigs).filter(c => c !== CategoryType.OFFICIAL)
      : [];
    const fromArchers = Array.from(
      new Set(validArchers.map(a => String(a.category)).filter(c => c && c !== CategoryType.OFFICIAL))
    );
    return sortCategoriesByAge(Array.from(new Set([...configured, ...fromArchers])), event.settings?.categoryConfigs);
  }, [event.settings?.categoryConfigs, validArchers]);

  const archeryTypeLabel =
    event.settings?.archeryType === 'MODERN_WA'
      ? 'Panahan Modern (Standar World Archery)'
      : 'Panahan Tradisional';

  const buildDefaultFop = (): FopEvalRow[] => [
    {
      id: 'fop-1',
      aspect: 'Tata Letak & Jarak Target',
      finding: `Pengaturan lintasan tembak dan pembagian sesi untuk ${categoryKeys.length} nomor perlombaan berjalan sesuai standar teknis.`,
      status: 'Memenuhi Syarat'
    },
    {
      id: 'fop-2',
      aspect: 'Bantalan & Target Face',
      finding: 'Bantalan dalam kondisi layak pakai dan dilakukan penggantian target face secara berkala memasuki babak eliminasi.',
      status: 'Baik'
    },
    {
      id: 'fop-3',
      aspect: 'Zona Keamanan (Safety Zone)',
      finding: 'Area belakang bantalan (overshoot area) steril dengan barikade pembatas yang jelas serta diawasi oleh petugas keamanan.',
      status: 'Aman & Terkendali'
    },
    {
      id: 'fop-4',
      aspect: 'Sistem Skoring & IT',
      finding: 'Operasional sistem skoring digital ARCUS berjalan lancar dan real-time untuk publikasi daftar peserta, kualifikasi, dan eliminasi.',
      status: 'Sangat Baik'
    },
    {
      id: 'fop-5',
      aspect: 'Fasilitas Pendukung',
      finding: 'Tenda kontingen, tenda perangkat pertandingan, pengeras suara DoS, serta tim medis siaga penuh selama perlombaan berlangsung.',
      status: 'Memadai'
    }
  ];

  const buildInitialOfficials = (td: string, dos: string, cj: string): OfficialRow[] => {
    const rows: OfficialRow[] = [];
    if (td) rows.push({ id: 'off-td', name: td, origin: '-', role: 'Technical Delegate' });
    if (dos) rows.push({ id: 'off-dos', name: dos, origin: '-', role: 'Director of Shooting (DoS)' });
    if (cj) rows.push({ id: 'off-cj', name: cj, origin: '-', role: 'Chief Of Judge' });
    const scorers = Array.isArray(event.scorerAccess) ? event.scorerAccess : [];
    scorers.forEach((sc: any, idx: number) => {
      if (sc?.name) {
        rows.push({
          id: `off-sc-${idx}`,
          name: sc.name,
          origin: 'Panitia / IT',
          role: 'Data Entri / Scorer (ARCUS)'
        });
      }
    });
    if (rows.length === 0) {
      rows.push(
        { id: 'off-1', name: '-', origin: '-', role: 'Technical Delegate' },
        { id: 'off-2', name: '-', origin: '-', role: 'Director of Shooting' },
        { id: 'off-3', name: '-', origin: '-', role: 'Chief Of Judge' }
      );
    }
    return rows;
  };

  const buildDefaultDraft = (): BeritaAcaraFormDraft => ({
    docNumber: `BA/${eventCode}/${currentYear}/001`,
    officialDateText: defaultDateFormatted,
    shortEventDate: defaultShortDate,
    cityDateSign: `${guessedCity}, ${defaultSignDate}`,
    inorgaSubtitle: '',
    parentOrg: '',
    chairmanName: defaultOcFromCert,
    tdName: defaultTdFromCert,
    dosName: defaultDosFromCert,
    chiefJudgeName: defaultCjFromCert,
    officialsList: buildInitialOfficials(defaultTdFromCert, defaultDosFromCert, defaultCjFromCert),
    siteVisitNote: `Dilaksanakan sebelum hari pertandingan untuk memastikan kesiapan Field of Play (FoP) di ${locationStr}, meliputi pengukuran jarak tembak seluruh kategori perlombaan, arah hadap target, serta batas aman penonton.`,
    drmNote: `Verifikasi keabsahan ${validArchers.length} peserta dari ${uniqueRegions || uniqueClubs} kontingen telah diselaraskan melalui sistem registrasi resmi. Seluruh aturan perlombaan mengacu pada regulasi teknis dan Technical Handbook yang berlaku.`,
    equipmentNote: 'Dilakukan sebelum sesi kualifikasi dimulai. Seluruh busur dan anak panah peserta diperiksa kelayakannya oleh tim wasit di bawah koordinasi Chief of Judge.',
    fopEvaluations: buildDefaultFop(),
    protestNotes: 'Nihil. Seluruh jalannya pertandingan dari babak kualifikasi hingga final berlangsung kondusif dan seluruh keputusan wasit di lapangan dapat diterima dengan baik oleh seluruh kontingen peserta.',
    safetyNotes: 'Tidak terjadi insiden kecelakaan panahan selama kegiatan berlangsung. Pelayanan medis siaga penuh di lokasi pertandingan.',
    conclusionText: `Penyelenggaraan ${tournamentName} (${archeryTypeLabel}) di ${locationStr} berjalan sukses, tertib, aman, dan memenuhi standar teknis perlombaan yang ditetapkan.`,
    recommendationsText: [
      'Mempertahankan penggunaan sistem skoring digital ARCUS secara real-time untuk menjaga transparansi dan akurasi hasil pertandingan.',
      'Menambah kapasitas tenda atlet dan ofisial sesuai peningkatan jumlah peserta di masa mendatang.',
      'Mengoptimalkan sistem tata suara (sound system) di sepanjang garis tembak agar aba-aba Director of Shooting (DoS) terdengar jelas di seluruh lintasan.'
    ].join('\n'),
    ccListText: [
      'Panitia Pelaksana Kejuaraan',
      'Pimpinan Induk Organisasi / Pengurus Terkait',
      'Arsip'
    ].join('\n'),
    baOpeningPhrase: 'Dengan memanjatkan puji syukur ke hadirat Tuhan Yang Maha Esa,'
  });

  const [formDraft, setFormDraft] = useState<BeritaAcaraFormDraft>(() => {
    const defaults = buildDefaultDraft();
    let v1Saved: any = null;
    try {
      const rawV1 = localStorage.getItem(`berita_acara_draft_${eventId}`);
      if (rawV1) v1Saved = JSON.parse(rawV1);
    } catch {}

    try {
      const saved = localStorage.getItem(draftStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const list: OfficialRow[] = Array.isArray(parsed.officialsList) && parsed.officialsList.length > 0
          ? parsed.officialsList
          : defaults.officialsList;

        const findInList = (matcher: (role: string) => boolean) =>
          list.find(o => o.name && o.name.trim() !== '-' && matcher((o.role || '').toLowerCase()))?.name?.trim() || '';

        return {
          ...defaults,
          ...parsed,
          chairmanName: (parsed.chairmanName || '').trim() || v1Saved?.chairmanName || defaultOcFromCert || findInList(r => (r.includes('ketua') || r.includes('panitia') || r.includes('pelaksana')) && !r.includes('wasit')),
          tdName: (parsed.tdName || '').trim() || v1Saved?.tdName || defaultTdFromCert || findInList(r => r.includes('technical') || /\btd\b/.test(r)),
          dosName: (parsed.dosName || '').trim() || defaultDosFromCert || findInList(r => r.includes('shooting') || r.includes('director') || /\bdos\b/.test(r)),
          chiefJudgeName: (parsed.chiefJudgeName || '').trim() || v1Saved?.chiefJudgeName || defaultCjFromCert || findInList(r => r.includes('wasit') || r.includes('judge') || /\bcj\b/.test(r)),
          officialsList: list,
          fopEvaluations: Array.isArray(parsed.fopEvaluations) && parsed.fopEvaluations.length > 0
            ? parsed.fopEvaluations
            : defaults.fopEvaluations
        };
      }
    } catch {}
    if (v1Saved) {
      return {
        ...defaults,
        docNumber: v1Saved.docNumber || defaults.docNumber,
        officialDateText: v1Saved.officialDateText || defaults.officialDateText,
        chairmanName: v1Saved.chairmanName || defaults.chairmanName,
        tdName: v1Saved.tdName || defaults.tdName,
        chiefJudgeName: v1Saved.chiefJudgeName || defaults.chiefJudgeName
      };
    }
    return defaults;
  });

  useEffect(() => {
    try {
      localStorage.setItem(draftStorageKey, JSON.stringify(formDraft));
    } catch {}
  }, [draftStorageKey, formDraft]);

  // View & Attachment Controls
  const [isEditorOpen, setIsEditorOpen] = useState(true);
  const [activeEditorTab, setActiveEditorTab] = useState<EditorTab>('IDENTITY');
  const [contingentMode, setContingentMode] = useState<ContingentMode>(uniqueRegions > 0 ? 'REGION' : 'CLUB');
  const [medalScopeMode, setMedalScopeMode] = useState<MedalScopeMode>('OFFICIAL_ONLY');
  const [includeTdReport, setIncludeTdReport] = useState(true);
  const [includeFormalBaSheet, setIncludeFormalBaSheet] = useState(true);
  const [includeStatsMatrix, setIncludeStatsMatrix] = useState(true);
  const [includeMedalStanding, setIncludeMedalStanding] = useState(true);
  const [includeMedallistsAppendix, setIncludeMedallistsAppendix] = useState(true);
  const [includeAuditAndShootOff, setIncludeAuditAndShootOff] = useState(false);
  const [includeAllScores, setIncludeAllScores] = useState(false);
  const [hasCopiedWa, setHasCopiedWa] = useState(false);

  // Print lifecycle
  useEffect(() => {
    const handleBeforePrint = () => {
      document.body.classList.add('printing-active');
    };
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-active');
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-active');
    };
  }, []);

  // Per-category complete resolution
  const categoryReports = useMemo(() => {
    const scoresList = (event.scores || []) as ScoreEntry[];
    const matchesMap = (event.matches || {}) as Record<string, Match[]>;

    return categoryKeys.map(cat => {
      const catConfig = findCategoryConfig(cat, event.settings?.categoryConfigs);
      const catLabel = getCategoryDisplayName(cat, event.settings?.categoryConfigs) || CATEGORY_LABELS[cat] || cat;
      const catArchers = validArchers.filter(a => String(a.category) === cat);
      const catMatches = matchesMap[cat] || [];
      const isTeam = isTeamCategory(cat, catConfig);

      const isAutoTeam =
        catArchers.length === 0 &&
        isTeam &&
        (catConfig?.waTeamSource === 'AUTO_CLUB' || catConfig?.waTeamSource === 'AUTO_REGION');

      const autoTeams = isAutoTeam
        ? buildAutoTeamsFromQualification(cat, catConfig, validArchers, scoresList)
        : undefined;

      const effectiveArchers = isAutoTeam ? (autoTeams || []) : catArchers;
      const qualRanked = isAutoTeam
        ? (autoTeams || [])
        : buildRankedArchersForSession(catArchers, scoresList, catConfig, 'QUAL');

      const podium = resolveCategoryPodiumAndFinalStandings(
        effectiveArchers,
        scoresList,
        catMatches,
        catConfig,
        autoTeams
      );

      const pickWinner = (id?: string) => {
        if (!id) return null;
        const found =
          podium.finalStandings.find(a => a.id === id) ||
          qualRanked.find(a => a.id === id) ||
          effectiveArchers.find(a => a.id === id);
        if (!found) return null;
        return {
          ...found,
          finalScore: podium.scoreByArcherId[found.id] ?? (found as any).total ?? 0
        };
      };

      const juara1 = pickWinner(podium.goldId);
      const juara2 = pickWinner(podium.silverId);
      const juara3 = pickWinner(podium.bronzeId);
      const juara4 = pickWinner(podium.fourthId);

      const qual1 = qualRanked[0] && (qualRanked[0].total || 0) > 0
        ? { ...qualRanked[0], finalScore: qualRanked[0].total || 0 }
        : null;
      const qual2 = qualRanked[1] && (qualRanked[1].total || 0) > 0
        ? { ...qualRanked[1], finalScore: qualRanked[1].total || 0 }
        : null;
      const qual3 = qualRanked[2] && (qualRanked[2].total || 0) > 0
        ? { ...qualRanked[2], finalScore: qualRanked[2].total || 0 }
        : null;

      const elimStages = (catConfig?.eliminationStages || [])
        .map(s => parseInt(String(s), 10))
        .filter(s => !isNaN(s) && s > 0)
        .sort((a, b) => b - a);
      const h2hStart = Number(catConfig?.h2hStartSize || 0);
      const hasElimOrH2H = h2hStart > 0 || elimStages.length > 0;

      let systemDesc = 'Kualifikasi Saja';
      if (h2hStart > 0) {
        systemDesc = elimStages.length > 0
          ? `Kualifikasi -> ${elimStages.map(s => getStageLabel(`ELIM_${s}`).shortLabel).join(' -> ')} -> Aduan ${h2hStart} Besar`
          : `Kualifikasi -> Aduan ${h2hStart} Besar`;
      } else if (elimStages.length > 0) {
        systemDesc = `Kualifikasi -> Perangkingan (${elimStages.map(s => getStageLabel(`ELIM_${s}`).shortLabel).join(' -> ')})`;
      }

      return {
        key: cat,
        label: catLabel,
        shortLabel: getShortCategoryCode(catLabel),
        catConfig,
        isTeam,
        distance: catConfig?.distance || '-',
        targetType: catConfig?.targetType || TargetType.STANDARD,
        ends: Number(catConfig?.ends || 6),
        arrows: Number(catConfig?.arrows || 6),
        systemDesc,
        hasElimOrH2H,
        registeredCount: catArchers.length,
        checkedInCount: catArchers.filter(a => Boolean(a.checkedIn)).length,
        isAutoTeam,
        autoTeamCount: autoTeams?.length || 0,
        podium,
        juara1,
        juara2,
        juara3,
        juara4,
        qual1,
        qual2,
        qual3,
        qualRanked
      };
    });
  }, [categoryKeys, validArchers, event.scores, event.matches, event.settings?.categoryConfigs]);

  // Unified Medallist Events (Section 5, Medal Standing, Appendix Medallists)
  interface MedallistRowItem {
    medal: 'Gold' | 'Silver' | 'Bronze';
    rank: 1 | 2 | 3;
    athleteName: string;
    club: string;
    region: string;
    contingentDisplay: string;
    score: number;
  }

  interface MedallistEventBlock {
    eventNo: number;
    categoryKey: string;
    eventName: string;
    dateText: string;
    isTeam: boolean;
    phaseType: 'FINAL' | 'QUAL';
    sourceLabel: string;
    rows: MedallistRowItem[];
  }

  const medallistEvents = useMemo(() => {
    const blocks: MedallistEventBlock[] = [];

    const toItem = (
      medal: 'Gold' | 'Silver' | 'Bronze',
      rank: 1 | 2 | 3,
      w: { name: string; club?: string; region?: string; finalScore?: number } | null
    ): MedallistRowItem | null => {
      if (!w) return null;
      const rawCont = contingentMode === 'REGION' ? w.region : w.club;
      const norm = normalizeContingent(rawCont);
      return {
        medal,
        rank,
        athleteName: w.name,
        club: (w.club || '').trim() || '-',
        region: (w.region || '').trim() || '-',
        contingentDisplay: norm.isUnspecified ? ((w.club || w.region || '-').trim() || '-') : norm.display,
        score: w.finalScore ?? 0
      };
    };

    if (medalScopeMode === 'SPLIT_QUAL_ELIM') {
      // Elimination / Final events first, then Qualification events (matches PDF ordering!)
      categoryReports.forEach(cat => {
        if (!cat.hasElimOrH2H) return;
        const rows = [
          toItem('Gold', 1, cat.juara1),
          toItem('Silver', 2, cat.juara2),
          toItem('Bronze', 3, cat.juara3)
        ].filter(Boolean) as MedallistRowItem[];
        if (rows.length === 0) return;
        blocks.push({
          eventNo: blocks.length + 1,
          categoryKey: cat.key,
          eventName: `Eliminasi ${cat.label}`,
          dateText: formDraft.shortEventDate,
          isTeam: cat.isTeam,
          phaseType: 'FINAL',
          sourceLabel: cat.podium.stageLabel,
          rows
        });
      });

      categoryReports.forEach(cat => {
        const rows = [
          toItem('Gold', 1, cat.qual1),
          toItem('Silver', 2, cat.qual2),
          toItem('Bronze', 3, cat.qual3)
        ].filter(Boolean) as MedallistRowItem[];
        if (rows.length === 0) return;
        blocks.push({
          eventNo: blocks.length + 1,
          categoryKey: cat.key,
          eventName: cat.hasElimOrH2H ? `Kualifikasi ${cat.label}` : cat.label,
          dateText: formDraft.shortEventDate,
          isTeam: cat.isTeam,
          phaseType: 'QUAL',
          sourceLabel: 'Babak Kualifikasi',
          rows
        });
      });
    } else {
      categoryReports.forEach(cat => {
        const rows = [
          toItem('Gold', 1, cat.juara1),
          toItem('Silver', 2, cat.juara2),
          toItem('Bronze', 3, cat.juara3)
        ].filter(Boolean) as MedallistRowItem[];
        if (rows.length === 0) return;
        blocks.push({
          eventNo: blocks.length + 1,
          categoryKey: cat.key,
          eventName: cat.label,
          dateText: formDraft.shortEventDate,
          isTeam: cat.isTeam,
          phaseType: 'FINAL',
          sourceLabel: cat.podium.stageLabel,
          rows
        });
      });
    }

    return blocks;
  }, [categoryReports, medalScopeMode, contingentMode, formDraft.shortEventDate]);

  // Medal Standing (Individual | Team | Total) matching Page 7 of PDF
  interface SplitMedalStandingRow {
    key: string;
    name: string;
    isUnspecified: boolean;
    rank: number;
    indGold: number;
    indSilver: number;
    indBronze: number;
    teamGold: number;
    teamSilver: number;
    teamBronze: number;
    totGold: number;
    totSilver: number;
    totBronze: number;
    grandTotal: number;
    details: string[];
  }

  const splitMedalStandings = useMemo(() => {
    const map = new Map<string, SplitMedalStandingRow>();

    medallistEvents.forEach(block => {
      block.rows.forEach(row => {
        const rawVal = contingentMode === 'REGION' ? row.region : row.club;
        const norm = normalizeContingent(rawVal);
        let entry = map.get(norm.key);
        if (!entry) {
          entry = {
            key: norm.key,
            name: norm.display,
            isUnspecified: norm.isUnspecified,
            rank: 0,
            indGold: 0,
            indSilver: 0,
            indBronze: 0,
            teamGold: 0,
            teamSilver: 0,
            teamBronze: 0,
            totGold: 0,
            totSilver: 0,
            totBronze: 0,
            grandTotal: 0,
            details: []
          };
          map.set(norm.key, entry);
        }

        if (block.isTeam) {
          if (row.medal === 'Gold') entry.teamGold += 1;
          else if (row.medal === 'Silver') entry.teamSilver += 1;
          else entry.teamBronze += 1;
        } else {
          if (row.medal === 'Gold') entry.indGold += 1;
          else if (row.medal === 'Silver') entry.indSilver += 1;
          else entry.indBronze += 1;
        }

        if (row.medal === 'Gold') entry.totGold += 1;
        else if (row.medal === 'Silver') entry.totSilver += 1;
        else entry.totBronze += 1;

        entry.grandTotal += 1;
        entry.details.push(`[${row.medal}] ${row.athleteName} (${block.eventName})`);
      });
    });

    const sorted = Array.from(map.values()).sort((a, b) => {
      if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
      if (b.totGold !== a.totGold) return b.totGold - a.totGold;
      if (b.totSilver !== a.totSilver) return b.totSilver - a.totSilver;
      if (b.totBronze !== a.totBronze) return b.totBronze - a.totBronze;
      if (b.grandTotal !== a.grandTotal) return b.grandTotal - a.grandTotal;
      return a.name.localeCompare(b.name, 'id');
    });

    let currentRank = 0;
    let lastSig = '';
    sorted.forEach((item, idx) => {
      const sig = `${item.totGold}-${item.totSilver}-${item.totBronze}`;
      if (idx === 0 || sig !== lastSig) {
        currentRank = idx + 1;
        lastSig = sig;
      }
      item.rank = currentRank;
    });

    return sorted;
  }, [medallistEvents, contingentMode]);

  // Statistics Matrix (Contingent x Category Cross-Tab) matching Page 6 of PDF
  const statisticsMatrix = useMemo(() => {
    const activeCatCols = categoryReports.filter(c => !c.isAutoTeam && c.registeredCount > 0);
    const cols = activeCatCols.length > 0 ? activeCatCols : categoryReports.filter(c => !c.isAutoTeam);

    const rowMap = new Map<string, {
      key: string;
      name: string;
      isUnspecified: boolean;
      counts: Record<string, number>;
      total: number;
    }>();

    validArchers.forEach(a => {
      const rawVal = contingentMode === 'REGION' ? a.region : a.club;
      const norm = normalizeContingent(rawVal);
      let row = rowMap.get(norm.key);
      if (!row) {
        row = {
          key: norm.key,
          name: norm.display,
          isUnspecified: norm.isUnspecified,
          counts: {},
          total: 0
        };
        rowMap.set(norm.key, row);
      }
      const catKey = String(a.category);
      row.counts[catKey] = (row.counts[catKey] || 0) + 1;
      row.total += 1;
    });

    const rows = Array.from(rowMap.values()).sort((a, b) => {
      if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
      return a.name.localeCompare(b.name, 'id');
    });

    const colTotals: Record<string, number> = {};
    cols.forEach(c => {
      colTotals[c.key] = rows.reduce((acc, r) => acc + (r.counts[c.key] || 0), 0);
    });

    return {
      cols,
      rows,
      colTotals,
      grandTotal: validArchers.length
    };
  }, [validArchers, categoryReports, contingentMode]);

  // Shoot-off records & Score Logs
  const shootOffMatches = useMemo(() => {
    const matchesMap = (event.matches || {}) as Record<string, Match[]>;
    const archerMap = new Map(validArchers.map(a => [a.id, a]));
    const rows: {
      categoryLabel: string;
      roundLabel: string;
      matchNo: number;
      archerAName: string;
      archerBName: string;
      scoreA: number;
      scoreB: number;
      shootOffText: string;
      winnerName: string;
      reason: string;
    }[] = [];

    categoryKeys.forEach(cat => {
      const catLabel = getCategoryDisplayName(cat, event.settings?.categoryConfigs) || CATEGORY_LABELS[cat] || cat;
      const catMatches = matchesMap[cat] || [];
      catMatches.forEach(m => {
        if (!m.isShootOff && m.shootOffA === undefined && m.shootOffB === undefined && !m.tieBreakWinnerReason) return;
        const aA = m.archerAId ? archerMap.get(m.archerAId) : undefined;
        const aB = m.archerBId ? archerMap.get(m.archerBId) : undefined;
        const win = m.winnerId ? archerMap.get(m.winnerId) : undefined;
        const roundNum = parseInt(m.round, 10);
        const roundLabel =
          roundNum === 1 ? 'Perebutan Juara 3' :
          roundNum === 2 ? 'Final' :
          roundNum === 4 ? 'Semifinal' :
          `${m.round} Besar`;
        rows.push({
          categoryLabel: catLabel,
          roundLabel,
          matchNo: m.matchNo || 1,
          archerAName: aA?.name || m.archerAId || 'TBA',
          archerBName: aB?.name || m.archerBId || 'BYE',
          scoreA: m.scoreA || 0,
          scoreB: m.scoreB || 0,
          shootOffText:
            m.shootOffA !== undefined || m.shootOffB !== undefined
              ? `${m.shootOffA ?? '-'} vs ${m.shootOffB ?? '-'}`
              : '-',
          winnerName: win?.name || '-',
          reason: m.tieBreakWinnerReason || 'Shoot-Off'
        });
      });
    });

    return rows;
  }, [event.matches, validArchers, categoryKeys, event.settings?.categoryConfigs]);

  const sortedScoreLogs = useMemo(() => {
    const archerMap = new Map(validArchers.map(a => [a.id, a]));
    return [...(event.scoreLogs || [])]
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .map(log => {
        const archer = archerMap.get(log.archerId);
        return {
          ...log,
          archerName: archer?.name || log.archerId,
          categoryLabel: archer
            ? (getCategoryDisplayName(archer.category, event.settings?.categoryConfigs) || String(archer.category))
            : '-'
        };
      });
  }, [event.scoreLogs, validArchers, event.settings?.categoryConfigs]);

  const recommendationLines = useMemo(
    () => formDraft.recommendationsText.split('\n').map(l => l.trim()).filter(Boolean),
    [formDraft.recommendationsText]
  );

  const ccLines = useMemo(
    () => formDraft.ccListText.split('\n').map(l => l.trim()).filter(Boolean),
    [formDraft.ccListText]
  );

  const activeContingentCount = contingentMode === 'REGION'
    ? (uniqueRegions || statisticsMatrix.rows.length)
    : (uniqueClubs || statisticsMatrix.rows.length);

  const handleLoadScorersToOfficials = () => {
    const next = [...formDraft.officialsList];
    const existingNames = new Set(next.map(r => r.name.trim().toLowerCase()));
    const candidates: OfficialRow[] = [];

    if (formDraft.tdName.trim() && !existingNames.has(formDraft.tdName.trim().toLowerCase())) {
      candidates.push({ id: `off-${Date.now()}-td`, name: formDraft.tdName.trim(), origin: '-', role: 'Technical Delegate' });
    }
    if (formDraft.dosName.trim() && !existingNames.has(formDraft.dosName.trim().toLowerCase())) {
      candidates.push({ id: `off-${Date.now()}-dos`, name: formDraft.dosName.trim(), origin: '-', role: 'Director of Shooting' });
    }
    if (formDraft.chiefJudgeName.trim() && !existingNames.has(formDraft.chiefJudgeName.trim().toLowerCase())) {
      candidates.push({ id: `off-${Date.now()}-cj`, name: formDraft.chiefJudgeName.trim(), origin: '-', role: 'Chief Of Judge' });
    }

    const scorers = Array.isArray(event.scorerAccess) ? event.scorerAccess : [];
    scorers.forEach((sc: any, idx: number) => {
      if (sc?.name && !existingNames.has(String(sc.name).trim().toLowerCase())) {
        candidates.push({
          id: `off-${Date.now()}-sc-${idx}`,
          name: String(sc.name).trim(),
          origin: 'Tim IT / Scorer',
          role: 'Data Entri (ARCUS)'
        });
      }
    });

    if (candidates.length === 0) {
      toast.info('Semua pejabat utama & operator scorer sudah ada di daftar.');
      return;
    }

    setFormDraft(prev => ({
      ...prev,
      officialsList: [...prev.officialsList.filter(r => r.name !== '-'), ...candidates]
    }));
    toast.success(`${candidates.length} perangkat pertandingan ditambahkan ke tabel.`);
  };

  const handlePrint = () => {
    document.body.classList.add('printing-active');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleDownloadExcel = () => {
    try {
      const safeName = `Berita_Acara_${tournamentName.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}`;
      const exportTime = new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      const sheet1Rows: (string | number)[][] = [
        ['Nomor Berita Acara', formDraft.docNumber],
        ['Nama Kegiatan', tournamentName],
        ['Organisasi / Inorga', formDraft.inorgaSubtitle || '-'],
        ['Induk Organisasi / Penyelenggara', formDraft.parentOrg || '-'],
        ['Jenis Perlombaan', archeryTypeLabel],
        ['Tanggal Pelaksanaan', formDraft.officialDateText],
        ['Waktu Pelaksanaan', event.settings?.executionTime || '-'],
        ['Lokasi / Venue', locationStr],
        ['Sistem Skoring Resmi', `ARCUS Archery Scoring System (Kode: ${eventCode} / ID: ${eventId.slice(0, 8).toUpperCase()})`],
        ['Technical Delegate (TD)', formDraft.tdName || '-'],
        ['Director of Shooting (DoS)', formDraft.dosName || '-'],
        ['Ketua Wasit (Chief of Judge)', formDraft.chiefJudgeName || '-'],
        ['Ketua Panitia Pelaksana', formDraft.chairmanName || '-'],
        ['Jumlah Peserta & Nomor', `${validArchers.length} Atlet (${checkedInCount} Check-In) dari ${activeContingentCount} Kontingen (${categoryReports.length} Kategori)`],
        ['Catatan Protes & Banding', formDraft.protestNotes || '-'],
        ['Catatan Keselamatan & Medis', formDraft.safetyNotes || '-'],
        ['Kesimpulan', formDraft.conclusionText || '-'],
        ['Rekomendasi', recommendationLines.join(' | ') || '-'],
        ['Waktu Unduh Dokumen', `${exportTime} WIB`]
      ];

      const sheet2Rows: (string | number)[][] = [
        ...formDraft.officialsList.map((o, idx) => [
          'PERANGKAT PERTANDINGAN',
          idx + 1,
          o.name || '-',
          o.origin || '-',
          o.role || '-'
        ]),
        ...formDraft.fopEvaluations.map((f, idx) => [
          'EVALUASI FOP',
          idx + 1,
          f.aspect,
          f.finding,
          f.status
        ])
      ];

      const sheet3Rows: (string | number)[][] = [];
      medallistEvents.forEach(block => {
        block.rows.forEach(r => {
          sheet3Rows.push([
            block.eventNo,
            block.eventName,
            block.dateText,
            r.medal,
            r.athleteName,
            r.contingentDisplay,
            r.score,
            block.sourceLabel
          ]);
        });
      });

      const sheet4Rows = splitMedalStandings.map(s => [
        s.isUnspecified ? '?' : s.rank,
        s.name,
        s.indGold,
        s.indSilver,
        s.indBronze,
        s.teamGold,
        s.teamSilver,
        s.teamBronze,
        s.totGold,
        s.totSilver,
        s.totBronze,
        s.grandTotal,
        s.details.join(' | ')
      ]);

      const matrixHeaders = [
        contingentMode === 'REGION' ? 'Kontingen / Daerah' : 'Klub / Instansi',
        ...statisticsMatrix.cols.map(c => c.shortLabel),
        'Total'
      ];
      const sheet5Rows: (string | number)[][] = [
        ...statisticsMatrix.rows.map(r => [
          r.name,
          ...statisticsMatrix.cols.map(c => r.counts[c.key] || 0),
          r.total
        ]),
        [
          `Total (${statisticsMatrix.rows.length} Kontingen)`,
          ...statisticsMatrix.cols.map(c => statisticsMatrix.colTotals[c.key] || 0),
          statisticsMatrix.grandTotal
        ]
      ];

      const sheet6Rows: (string | number)[][] = [];
      categoryReports.forEach(c => {
        c.qualRanked.forEach((a, idx) => {
          sheet6Rows.push([
            c.label,
            idx + 1,
            `${a.targetNo || '-'}${a.position || ''}`,
            a.name,
            a.club || '-',
            a.region || '-',
            a.checkedIn ? 'Hadir' : 'Belum Check-In',
            a.total,
            a.sixes,
            a.fives
          ]);
        });
      });

      const sheet7Rows: (string | number)[][] = [
        ...shootOffMatches.map(m => [
          'SHOOT-OFF / ADUAN',
          m.categoryLabel,
          `${m.roundLabel} (Match #${m.matchNo})`,
          `${m.archerAName} (${m.scoreA}) vs ${m.archerBName} (${m.scoreB})`,
          `SO: ${m.shootOffText}`,
          m.winnerName,
          m.reason
        ]),
        ...sortedScoreLogs.map(l => [
          'KOREKSI SKOR AUDIT',
          l.categoryLabel,
          `Sesi ${l.sessionId || 'QUAL'} • Rambahan #${Number(l.endIndex ?? 0) + 1}`,
          l.archerName,
          `${l.oldTotal ?? 0} -> ${l.newTotal ?? 0}`,
          l.operatorName || l.adminId || 'Operator',
          l.reason || '-'
        ])
      ];

      exportMultiSheetExcel({
        fileName: safeName,
        sheets: [
          {
            sheetName: '1. Laporan TD & BA',
            title: `LAPORAN AKHIR TECHNICAL DELEGATE & BERITA ACARA - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Nomor Dokumen:', value: formDraft.docNumber }],
            headers: ['Bagian / Informasi Umum', 'Keterangan Resmi'],
            rows: sheet1Rows,
            colWidths: [34, 72]
          },
          {
            sheetName: '2. Perangkat & FOP',
            title: `SUSUNAN PERANGKAT PERTANDINGAN & EVALUASI FOP - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Nomor Dokumen:', value: formDraft.docNumber }],
            headers: ['Bagian', 'No', 'Nama / Aspek Teknis', 'Asal / Temuan Lapangan', 'Jabatan / Status'],
            rows: sheet2Rows
          },
          {
            sheetName: '3. Rekap Juara Medallists',
            title: `REKAPITULASI DAFTAR JUARA & MEDALLISTS - ${tournamentName.toUpperCase()}`,
            metadata: [
              { label: 'Mode Medali:', value: medalScopeMode === 'SPLIT_QUAL_ELIM' ? 'Kualifikasi & Eliminasi Terpisah' : 'Juara Resmi Kategori' },
              { label: 'Tanggal:', value: formDraft.officialDateText }
            ],
            headers: ['No', 'Nomor Lomba (Event Name)', 'Tanggal', 'Medali', 'Atlet / Tim', 'Kontingen / Klub', 'Skor', 'Sumber Penentuan'],
            rows: sheet3Rows
          },
          {
            sheetName: '4. Klasemen Medali',
            title: `MEDAL STANDING (${contingentMode === 'REGION' ? 'DAERAH' : 'KLUB'}) - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Nomor Dokumen:', value: formDraft.docNumber }],
            headers: ['Rank', 'Kontingen', 'Ind Gold', 'Ind Silver', 'Ind Bronze', 'Team Gold', 'Team Silver', 'Team Bronze', 'Total Gold', 'Total Silver', 'Total Bronze', 'Total Medali', 'Rincian'],
            rows: sheet4Rows
          },
          {
            sheetName: '5. Matriks Statistik',
            title: `STATISTIK PESERTA PER KONTINGEN × KATEGORI - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Basis Kontingen:', value: contingentMode === 'REGION' ? 'Daerah' : 'Klub' }],
            headers: matrixHeaders,
            rows: sheet5Rows
          },
          {
            sheetName: '6. Rekap Skor Lengkap',
            title: `LAMPIRAN SKOR KUALIFIKASI SELURUH PESERTA - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Nomor Dokumen:', value: formDraft.docNumber }],
            headers: ['Kategori', 'Rank', 'Bantalan', 'Nama Atlet', 'Klub', 'Daerah', 'Kehadiran', 'Total Skor', 'High 1', 'High 2'],
            rows: sheet6Rows
          },
          {
            sheetName: '7. ShootOff & Audit Log',
            title: `CATATAN SHOOT-OFF & RIWAYAT KOREKSI SKOR - ${tournamentName.toUpperCase()}`,
            metadata: [{ label: 'Nomor Dokumen:', value: formDraft.docNumber }],
            headers: ['Jenis Catatan', 'Kategori', 'Babak / Sesi', 'Subjek / Match', 'Detail Skor', 'Pemenang / Operator', 'Keterangan / Alasan'],
            rows: sheet7Rows.length > 0 ? sheet7Rows : [['NIHIL', '-', '-', 'Tidak ada shoot-off maupun koreksi skor tercatat', '-', '-', '-']]
          }
        ]
      });

      toast.success('Laporan Lengkap & Berita Acara (.xlsx Multi-Sheet) berhasil diunduh!');
    } catch (err: any) {
      toast.error('Gagal mengunduh Berita Acara Excel: ' + (err?.message || 'Error'));
    }
  };

  const handleCopyWa = () => {
    let text = `📜 *BERITA ACARA & LAPORAN HASIL PERLOMBAAN*\n`;
    text += `No: *${formDraft.docNumber}*\n`;
    text += `🏆 *${tournamentName.toUpperCase()}*\n`;
    if (formDraft.inorgaSubtitle.trim()) text += `🏛️ ${formDraft.inorgaSubtitle.trim()}\n`;
    text += `📅 ${formDraft.officialDateText}\n`;
    text += `📍 ${locationStr}\n`;
    text += `👥 Peserta: *${validArchers.length} Atlet* (Check-In: ${checkedInCount}) | *${activeContingentCount} Kontingen*\n`;
    text += `------------------------------------\n\n`;

    text += `🥇 *REKAPITULASI PERAIH MEDALI:*\n`;
    medallistEvents.forEach(block => {
      text += `\n📂 *${block.eventName}*\n`;
      block.rows.forEach(r => {
        const icon = r.medal === 'Gold' ? '🥇' : r.medal === 'Silver' ? '🥈' : '🥉';
        text += `  ${icon} ${r.athleteName} (${r.contingentDisplay})\n`;
      });
    });

    if (splitMedalStandings.length > 0) {
      text += `\n🏅 *TOP 5 KLASEMEN MEDALI (${contingentMode === 'REGION' ? 'DAERAH' : 'KLUB'}):*\n`;
      splitMedalStandings.filter(s => !s.isUnspecified).slice(0, 5).forEach(s => {
        text += `${s.rank}. *${s.name}* — 🥇${s.totGold} 🥈${s.totSilver} 🥉${s.totBronze} (Total: ${s.grandTotal})\n`;
      });
    }

    text += `\n_Disahkan oleh Ketua Pelaksana (${formDraft.chairmanName || '...'}), Chief Judge (${formDraft.chiefJudgeName || '...'}), & Technical Delegate (${formDraft.tdName || '...'})._`;

    navigator.clipboard.writeText(text);
    setHasCopiedWa(true);
    toast.success('Ringkasan Berita Acara disalin ke clipboard!');
    setTimeout(() => setHasCopiedWa(false), 3000);
  };

  // Running Appendix Header (matches Pages 6-9 of uploaded PDF)
  const renderAppendixHeader = (subtitleRight?: string) => (
    <div className="flex items-center justify-between gap-4 pb-3 mb-3 border-b border-slate-300">
      <div className="flex items-center gap-3 min-w-0">
        {event.settings?.logoUrl ? (
          <img
            src={resolveGoogleDriveUrl(event.settings.logoUrl)}
            alt="Logo Event"
            className="h-12 max-w-[72px] object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
        ) : null}
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold uppercase text-slate-950 tracking-tight leading-tight">
            {tournamentName}
          </h2>
          <p className="text-[11px] font-medium text-slate-800 leading-snug">
            {formDraft.inorgaSubtitle.trim() ? `${formDraft.inorgaSubtitle.trim()} ` : ''}({eventCode})
          </p>
          <p className="text-[10.5px] text-slate-700 leading-snug">
            {guessedCity}, {formDraft.officialDateText}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {subtitleRight ? (
          <span className="text-[9px] font-bold uppercase text-slate-500 hidden sm:inline">{subtitleRight}</span>
        ) : null}
        {(event.settings?.secondaryLogoUrl || event.settings?.clubLogoUrl) ? (
          <img
            src={resolveGoogleDriveUrl(event.settings.secondaryLogoUrl || event.settings.clubLogoUrl || '')}
            alt="Logo Organisasi"
            className="h-12 max-w-[72px] object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
        ) : null}
      </div>
    </div>
  );

  const renderPrintableDocument = () => {
    const medalTotals = splitMedalStandings.reduce(
      (acc, r) => ({
        indG: acc.indG + r.indGold,
        indS: acc.indS + r.indSilver,
        indB: acc.indB + r.indBronze,
        teamG: acc.teamG + r.teamGold,
        teamS: acc.teamS + r.teamSilver,
        teamB: acc.teamB + r.teamBronze,
        totG: acc.totG + r.totGold,
        totS: acc.totS + r.totSilver,
        totB: acc.totB + r.totBronze
      }),
      { indG: 0, indS: 0, indB: 0, teamG: 0, teamS: 0, teamB: 0, totG: 0, totS: 0, totB: 0 }
    );

    const medalBgClass = (medal: 'Gold' | 'Silver' | 'Bronze') => {
      if (medal === 'Gold') return 'bg-[#fef3c7] text-slate-950 font-bold';
      if (medal === 'Silver') return 'bg-[#e2e8f0] text-slate-950 font-bold';
      return 'bg-[#ffedd5] text-slate-950 font-bold';
    };

    const printTimestamp = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return (
      <div
        id="printable-report-sheet"
        className="w-full bg-white text-slate-900 font-sans text-[11px] leading-relaxed"
        style={{ colorScheme: 'light' }}
      >
        {/* =================================================================== */}
        {/* BAGIAN A: LAPORAN AKHIR TECHNICAL DELEGATE (TD) (HALAMAN 1–4)       */}
        {/* =================================================================== */}
        {includeTdReport && (
          <div className="p-5 sm:p-10 md:p-12 print:px-[14mm] print:py-[12mm] space-y-5">
            {/* Centered Header */}
            <div className="text-center space-y-1 pb-2">
              <h1 className="text-base sm:text-lg font-bold uppercase tracking-wide text-slate-950 font-sans">
                LAPORAN AKHIR TECHNICAL DELEGATE (TD)
              </h1>
              <p className="text-xs sm:text-sm font-bold uppercase text-slate-900">
                {tournamentName}
              </p>
              {formDraft.inorgaSubtitle.trim() ? (
                <p className="text-[11px] font-bold uppercase text-slate-700">
                  {formDraft.inorgaSubtitle.trim()}
                </p>
              ) : null}
              <p className="text-[10px] font-semibold text-slate-500">
                Nomor Dokumen: {formDraft.docNumber}
              </p>
            </div>

            {/* 1. INFORMASI UMUM KEJUARAAN */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                1. INFORMASI UMUM KEJUARAAN
              </h2>
              <table className="borderless-table w-full text-[11px]">
                <tbody>
                  {[
                    ['Nama Kegiatan', tournamentName + (formDraft.inorgaSubtitle.trim() ? ` — ${formDraft.inorgaSubtitle.trim()}` : '')],
                    ['Induk Organisasi', formDraft.parentOrg.trim() || '-'],
                    ['Tanggal Pelaksanaan', `${formDraft.officialDateText}${event.settings?.executionTime ? ` (${event.settings.executionTime})` : ''}`],
                    ['Lokasi / Venue', locationStr],
                    ['Sistem Skoring Resmi', `ARCUS Archery Scoring System (Kode Turnamen: ${eventCode} / ID: ${eventId.slice(0, 8).toUpperCase()})`],
                    ['Ketua Panitia Pelaksana', formDraft.chairmanName.trim() || '-'],
                    ['Technical Delegate', formDraft.tdName.trim() || '-'],
                    ['Director of Shooting (DoS)', formDraft.dosName.trim() || '-'],
                    ['Ketua Wasit (Chief of Judge)', formDraft.chiefJudgeName.trim() || '-'],
                    ['Jumlah Peserta & Nomor', `${validArchers.length} Peserta (${checkedInCount} Hadir Check-In) dari ${activeContingentCount} ${contingentMode === 'REGION' ? 'Daerah / Kontingen' : 'Klub / Instansi'} (${categoryReports.length} Nomor Perlombaan)`]
                  ].map(([label, val]) => (
                    <tr key={label} className="align-top">
                      <td className="py-[3px] pr-2 font-bold text-slate-900 w-[160px] sm:w-[205px]">{label}</td>
                      <td className="py-[3px] px-1.5 font-bold text-slate-900 w-4 text-center">:</td>
                      <td className="py-[3px] pl-1 text-slate-800">{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* 2. SUSUNAN PERANGKAT PERTANDINGAN */}
            <section className="space-y-2.5 pt-1">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                2. SUSUNAN PERANGKAT PERTANDINGAN (WASIT &amp; OFISIAL TEKNIS)
              </h2>
              <div className="w-full overflow-x-auto print:overflow-visible">
              <table className="w-full text-[10.5px] border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-[#1e3a5f] text-white text-left">
                    <th className="py-1.5 px-2.5 w-10 text-center font-bold border border-slate-400">No</th>
                    <th className="py-1.5 px-3 font-bold border border-slate-400">Nama Lengkap</th>
                    <th className="py-1.5 px-3 font-bold border border-slate-400">Asal Kontingen / Daerah</th>
                    <th className="py-1.5 px-3 font-bold border border-slate-400">Posisi / Jabatan</th>
                  </tr>
                </thead>
                <tbody>
                  {formDraft.officialsList.map((row, idx) => (
                    <tr key={row.id} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                      <td className="py-1.5 px-2.5 text-center border border-slate-300">{idx + 1}</td>
                      <td className="py-1.5 px-3 font-medium text-slate-900 border border-slate-300">{row.name || '-'}</td>
                      <td className="py-1.5 px-3 text-slate-800 border border-slate-300">{row.origin || '-'}</td>
                      <td className="py-1.5 px-3 text-slate-800 border border-slate-300">{row.role || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>

            {/* 3. RINGKASAN KUNJUNGAN & PERSIAPAN */}
            <section className="space-y-2 pt-1 break-inside-avoid">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                3. RINGKASAN KUNJUNGAN &amp; PERSIAPAN (INSPECTION)
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[10.5px] text-slate-800 text-justify">
                <li>
                  <strong className="text-slate-950">Inspeksi Lapangan (Site Visit):</strong> {formDraft.siteVisitNote}
                </li>
                <li>
                  <strong className="text-slate-950">Delegation Registration Meeting (DRM) &amp; Technical Meeting (TM):</strong> {formDraft.drmNote}
                </li>
                <li>
                  <strong className="text-slate-950">Pemeriksaan Peralatan (Equipment Inspection):</strong> {formDraft.equipmentNote}
                </li>
              </ul>
            </section>

            {/* 4. EVALUASI TEKNIS LAPANGAN & PERALATAN (FIELD OF PLAY) */}
            <section className="space-y-2.5 pt-1 break-inside-avoid">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                4. EVALUASI TEKNIS LAPANGAN &amp; PERALATAN (FIELD OF PLAY)
              </h2>
              <div className="w-full overflow-x-auto print:overflow-visible">
              <table className="w-full text-[10.5px] border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-[#1e3a5f] text-white text-left">
                    <th className="py-1.5 px-3 w-[175px] font-bold border border-slate-400">Aspek Teknis</th>
                    <th className="py-1.5 px-3 font-bold border border-slate-400">Kondisi &amp; Temuan di Lapangan</th>
                    <th className="py-1.5 px-3 w-[135px] text-center font-bold border border-slate-400">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {formDraft.fopEvaluations.map((f, idx) => (
                    <tr key={f.id} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                      <td className="py-1.5 px-3 font-bold text-slate-900 border border-slate-300 align-middle">{f.aspect}</td>
                      <td className="py-1.5 px-3 text-slate-800 border border-slate-300">{f.finding}</td>
                      <td className="py-1.5 px-3 text-center font-medium text-slate-900 border border-slate-300 align-middle">{f.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>

            {/* 5. REKAPITULASI DAFTAR JUARA */}
            <section className="space-y-2.5 pt-1">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                5. REKAPITULASI DAFTAR JUARA (BERDASARKAN HASIL RESMI ARCUS)
              </h2>
              <p className="text-[10.5px] text-slate-800 text-justify">
                Berdasarkan hasil resmi sistem skoring ARCUS (Kode Turnamen: {eventCode}) pada {formDraft.officialDateText} di {guessedCity},
                berikut adalah daftar peraih medali Emas (Gold), Perak (Silver), dan Perunggu (Bronze) dari {medallistEvents.length} nomor/sesi
                perlombaan{medalScopeMode === 'SPLIT_QUAL_ELIM' ? ' (Babak Eliminasi dan Babak Kualifikasi)' : ''}:
              </p>

              <div className="w-full overflow-x-auto print:overflow-visible">
              <table className="w-full text-[10px] border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-[#1e3a5f] text-white text-left">
                    <th className="py-1.5 px-2 w-8 text-center font-bold border border-slate-400">No</th>
                    <th className="py-1.5 px-2.5 font-bold border border-slate-400">Event Name</th>
                    <th className="py-1.5 px-2 w-20 text-center font-bold border border-slate-400">Date</th>
                    <th className="py-1.5 px-2 w-16 text-center font-bold border border-slate-400">Medal</th>
                    <th className="py-1.5 px-2.5 font-bold border border-slate-400">Athlete</th>
                    <th className="py-1.5 px-2.5 font-bold border border-slate-400">
                      {contingentMode === 'REGION' ? 'Country / Kontingen' : 'Klub / Kontingen'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {medallistEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-500 italic border border-slate-300">
                        Belum ada data pemenang yang masuk pada kategori perlombaan.
                      </td>
                    </tr>
                  ) : medallistEvents.map((block, bIdx) => (
                    <React.Fragment key={`${block.categoryKey}-${block.phaseType}-${bIdx}`}>
                      {block.rows.map((r, rIdx) => (
                        <tr key={`${block.eventNo}-${r.medal}`} className={bIdx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                          {rIdx === 0 && (
                            <>
                              <td
                                rowSpan={block.rows.length}
                                className="py-1.5 px-2 text-center font-bold text-slate-900 border border-slate-300 align-middle"
                              >
                                {block.eventNo}
                              </td>
                              <td
                                rowSpan={block.rows.length}
                                className="py-1.5 px-2.5 font-bold text-slate-950 border border-slate-300 align-middle"
                              >
                                {block.eventName}
                              </td>
                              <td
                                rowSpan={block.rows.length}
                                className="py-1.5 px-2 text-center text-slate-800 border border-slate-300 align-middle whitespace-nowrap"
                              >
                                {block.dateText}
                              </td>
                            </>
                          )}
                          <td className={`py-1 px-2 text-center border border-slate-300 ${medalBgClass(r.medal)}`}>
                            {r.medal}
                          </td>
                          <td className="py-1 px-2.5 font-bold uppercase text-slate-950 border border-slate-300">
                            {r.athleteName}
                          </td>
                          <td className="py-1 px-2.5 text-slate-800 border border-slate-300">
                            {r.contingentDisplay}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
              </div>
            </section>

            {/* 6. CATATAN KEJADIAN KHUSUS & PROTES */}
            <section className="space-y-2 pt-1 break-inside-avoid">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                6. CATATAN KEJADIAN KHUSUS &amp; PROTES
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[10.5px] text-slate-800 text-justify">
                <li>
                  <strong className="text-slate-950">Protes Teknis &amp; Banding:</strong> {formDraft.protestNotes}
                </li>
                <li>
                  <strong className="text-slate-950">Keselamatan &amp; Medis:</strong> {formDraft.safetyNotes}
                </li>
                {shootOffMatches.length > 0 && (
                  <li>
                    <strong className="text-slate-950">Penentuan Seri / Shoot-Off:</strong> Tercatat {shootOffMatches.length} pertandingan penentuan seri resmi (Shoot-Off/Tie-Break) yang diselesaikan oleh wasit sesuai regulasi teknis.
                  </li>
                )}
              </ul>
            </section>

            {/* 7. KESIMPULAN & REKOMENDASI */}
            <section className="space-y-2.5 pt-1 break-inside-avoid">
              <h2 className="text-xs font-bold uppercase text-[#1e3a5f] border-b-[1.5px] border-[#1e3a5f] pb-1 font-sans">
                7. KESIMPULAN &amp; REKOMENDASI
              </h2>
              <p className="text-[10.5px] text-slate-800 text-justify">
                <strong className="text-slate-950">Kesimpulan:</strong> {formDraft.conclusionText}
              </p>
              {recommendationLines.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10.5px] font-bold text-slate-950">Rekomendasi untuk Penyelenggaraan Berikutnya:</p>
                  <ol className="list-decimal pl-5 space-y-1 text-[10.5px] text-slate-800 text-justify">
                    {recommendationLines.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Blok Tanda Tangan TD & Chief Judge & Ketua Pelaksana */}
              <div className="pt-6 space-y-6">
                <table className="borderless-table w-full text-[10.5px] text-center">
                  <tbody>
                    <tr>
                      <td className="w-1/3 align-top px-2">
                        <p>Mengetahui,</p>
                        <p className="italic">Chief of Judge</p>
                        <div className="h-14" />
                        <p className="font-bold text-slate-950">
                          {formDraft.chiefJudgeName.trim() || '( ............................ )'}
                        </p>
                      </td>
                      <td className="w-1/3 align-top px-2">
                        <p>&nbsp;</p>
                        <p className="italic">Ketua Pelaksana</p>
                        <div className="h-14" />
                        <p className="font-bold text-slate-950">
                          {formDraft.chairmanName.trim() || '( ............................ )'}
                        </p>
                      </td>
                      <td className="w-1/3 align-top px-2">
                        <p>{formDraft.cityDateSign}</p>
                        <p className="italic">Technical Delegate</p>
                        <div className="h-14" />
                        <p className="font-bold text-slate-950">
                          {formDraft.tdName.trim() || '( ............................ )'}
                        </p>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {ccLines.length > 0 && (
                  <div className="pt-2 text-[10px] text-slate-800">
                    <p className="font-bold text-slate-950">Tembusan:</p>
                    <ol className="list-decimal pl-4 mt-0.5 space-y-0.5">
                      {ccLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* =================================================================== */}
        {/* BAGIAN B: HALAMAN BERITA ACARA RESMI (HALAMAN 5)                    */}
        {/* =================================================================== */}
        {includeFormalBaSheet && (
          <div className={`p-10 sm:p-16 print:px-[18mm] print:py-[18mm] border-t border-slate-200 print:border-t-0 ${includeTdReport ? 'page-break-before' : ''}`}>
            <div className="text-center space-y-1.5 mb-10">
              <h2 className="text-lg font-bold uppercase tracking-wide text-slate-950 font-sans">
                BERITA ACARA
              </h2>
              <p className="text-sm font-semibold text-slate-900">
                {tournamentName}
              </p>
              {formDraft.inorgaSubtitle.trim() ? (
                <p className="text-xs font-medium text-slate-700">{formDraft.inorgaSubtitle.trim()}</p>
              ) : null}
              <p className="text-[10.5px] text-slate-600">Nomor: {formDraft.docNumber}</p>
            </div>

            <div className="space-y-4 text-[11.5px] leading-relaxed text-slate-900 max-w-2xl mx-auto">
              {formDraft.baOpeningPhrase.trim() ? (
                <p>{formDraft.baOpeningPhrase.trim()}</p>
              ) : null}

              <p className="text-justify indent-8">
                Telah dilaksanakan kejuaraan <strong>{tournamentName}</strong> pada hari{' '}
                <strong>{formDraft.officialDateText}</strong> bertempat di <strong>{locationStr}</strong>, dengan{' '}
                <strong>{categoryReports.length} kategori perlombaan</strong> ({medallistEvents.length} nomor perolehan medali)
                yang diikuti oleh <strong>{validArchers.length} peserta</strong> dari{' '}
                <strong>{activeContingentCount} {contingentMode === 'REGION' ? 'Daerah / Kontingen' : 'Klub / Instansi'}</strong>.
              </p>

              <p className="text-justify indent-8">
                Adapun hasil perolehan pemenang dalam kejuaraan <strong>{tournamentName}</strong> terlampir di dalam
                dokumen berita acara ini dan disahkan berdasarkan pencatatan resmi sistem skoring ARCUS.
              </p>

              <p className="text-justify indent-8">
                Demikian berita acara ini dibuat dengan sebenar-benarnya sebagai ketetapan resmi hasil pertandingan
                yang tidak dapat diganggu gugat.
              </p>

              <div className="pt-8 text-center">
                <p className="font-medium text-slate-900">{formDraft.cityDateSign}</p>
              </div>

              <div className="pt-4">
                <table className="borderless-table w-full text-[11px] text-center">
                  <tbody>
                    <tr>
                      <td className="w-1/3 align-top px-2">
                        <p className="font-medium">Ketua Pelaksana</p>
                        <p className="text-[10px] text-slate-700 uppercase">{tournamentName}</p>
                        <div className="h-16" />
                        <p className="font-bold text-slate-950">
                          {formDraft.chairmanName.trim() || '( ............................ )'}
                        </p>
                      </td>
                      <td className="w-1/3 align-top px-2">
                        <p className="font-medium">Ketua Wasit (Chief Judge)</p>
                        <p className="text-[10px] text-slate-700 uppercase">{tournamentName}</p>
                        <div className="h-16" />
                        <p className="font-bold text-slate-950">
                          {formDraft.chiefJudgeName.trim() || '( ............................ )'}
                        </p>
                      </td>
                      <td className="w-1/3 align-top px-2">
                        <p className="font-medium">Technical Delegate</p>
                        <p className="text-[10px] text-slate-700 uppercase">{tournamentName}</p>
                        <div className="h-16" />
                        <p className="font-bold text-slate-950">
                          {formDraft.tdName.trim() || '( ............................ )'}
                        </p>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* BAGIAN C: MATRIKS STATISTIK PESERTA (KONTINGEN × KATEGORI) (HAL. 6) */}
        {/* =================================================================== */}
        {includeStatsMatrix && (
          <div className="p-6 sm:p-10 print:px-[12mm] print:py-[12mm] border-t border-slate-200 print:border-t-0 page-break-before">
            {renderAppendixHeader()}

            <div className="w-full overflow-x-auto print:overflow-visible">
            <table className="w-full text-[9.5px] border-collapse border border-slate-400">
              <thead>
                <tr>
                  <th
                    colSpan={statisticsMatrix.cols.length + 2}
                    className="py-1.5 px-2 bg-[#e2e8f0] text-slate-950 font-bold text-center text-[11px] border border-slate-400"
                  >
                    Statistics ({contingentMode === 'REGION' ? 'Kontingen / Daerah' : 'Club / Instansi'})
                  </th>
                </tr>
                <tr className="bg-[#f1f5f9] text-slate-900">
                  <th className="py-1 px-2 text-left font-bold border border-slate-400 min-w-[150px]">
                    {contingentMode === 'REGION' ? 'Kontingen / Daerah' : 'Klub / Instansi'}
                  </th>
                  {statisticsMatrix.cols.map(col => (
                    <th
                      key={col.key}
                      className="py-1 px-1 text-center font-bold border border-slate-400"
                      title={col.label}
                    >
                      {col.shortLabel}
                    </th>
                  ))}
                  <th className="py-1 px-2 text-center font-bold border border-slate-400 w-12">Tot.</th>
                </tr>
              </thead>
              <tbody>
                {statisticsMatrix.rows.length === 0 ? (
                  <tr>
                    <td colSpan={statisticsMatrix.cols.length + 2} className="py-4 text-center text-slate-500 italic border border-slate-300">
                      Belum ada data peserta terdaftar.
                    </td>
                  </tr>
                ) : statisticsMatrix.rows.map((r, idx) => (
                  <tr key={r.key} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                    <td className="py-1 px-2 font-medium text-slate-900 border border-slate-300">{r.name}</td>
                    {statisticsMatrix.cols.map(c => (
                      <td key={c.key} className="py-1 px-1 text-center text-slate-800 border border-slate-300">
                        {r.counts[c.key] ? r.counts[c.key] : ''}
                      </td>
                    ))}
                    <td className="py-1 px-2 text-center font-bold text-slate-950 border border-slate-300">
                      {r.total}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#f1f5f9] font-bold text-slate-950">
                  <td className="py-1.5 px-2 border border-slate-400">Total: {statisticsMatrix.rows.length}</td>
                  {statisticsMatrix.cols.map(c => (
                    <td key={c.key} className="py-1.5 px-1 text-center border border-slate-400">
                      {statisticsMatrix.colTotals[c.key] || 0}
                    </td>
                  ))}
                  <td className="py-1.5 px-2 text-center border border-slate-400">{statisticsMatrix.grandTotal}</td>
                </tr>
              </tfoot>
            </table>
            </div>

            <div className="flex items-center justify-between text-[8.5px] text-slate-500 mt-3 pt-1">
              <span>ARCUS Archery Scoring System</span>
              <span>Statistik Peserta Kontingen • {printTimestamp}</span>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* BAGIAN D: MEDAL STANDING (INDIVIDUAL | TEAM | TOTAL) (HALAMAN 7)    */}
        {/* =================================================================== */}
        {includeMedalStanding && (
          <div className="p-6 sm:p-10 print:px-[12mm] print:py-[12mm] border-t border-slate-200 print:border-t-0 page-break-before">
            {renderAppendixHeader()}

            <div className="w-full overflow-x-auto print:overflow-visible">
            <table className="w-full text-[10px] border-collapse border border-slate-400">
              <thead>
                <tr>
                  <th
                    colSpan={11}
                    className="py-1.5 px-2 bg-[#e2e8f0] text-slate-950 font-bold text-center text-[11px] border border-slate-400"
                  >
                    Medal Standing ({contingentMode === 'REGION' ? 'Daerah / Kontingen' : 'Klub / Instansi'})
                  </th>
                </tr>
                <tr className="bg-[#f1f5f9] text-slate-900">
                  <th rowSpan={2} className="py-1 px-2 text-center font-bold border border-slate-400 w-10">Rank</th>
                  <th rowSpan={2} className="py-1 px-2.5 text-left font-bold border border-slate-400">
                    {contingentMode === 'REGION' ? 'Country / Kontingen' : 'Klub / Kontingen'}
                  </th>
                  <th colSpan={3} className="py-1 px-1 text-center font-bold border border-slate-400">Individual</th>
                  <th colSpan={3} className="py-1 px-1 text-center font-bold border border-slate-400">Team</th>
                  <th colSpan={3} className="py-1 px-1 text-center font-bold border border-slate-400">Total</th>
                </tr>
                <tr className="bg-[#f8fafc] text-slate-900 text-[9.5px]">
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Gold</th>
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Silver</th>
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Bronze</th>
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Gold</th>
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Silver</th>
                  <th className="py-1 px-1.5 text-center font-semibold border border-slate-400 w-12">Bronze</th>
                  <th className="py-1 px-1.5 text-center font-bold border border-slate-400 w-12">Gold</th>
                  <th className="py-1 px-1.5 text-center font-bold border border-slate-400 w-12">Silver</th>
                  <th className="py-1 px-1.5 text-center font-bold border border-slate-400 w-12">Bronze</th>
                </tr>
              </thead>
              <tbody>
                {splitMedalStandings.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-4 text-center text-slate-500 italic border border-slate-300">
                      Belum ada perolehan medali tercatat.
                    </td>
                  </tr>
                ) : splitMedalStandings.map((row, idx) => (
                  <tr key={row.key} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                    <td className="py-1.5 px-2 text-center font-bold border border-slate-300">
                      {row.isUnspecified ? '?' : row.rank}
                    </td>
                    <td className="py-1.5 px-2.5 font-medium text-slate-950 border border-slate-300">{row.name}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.indGold}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.indSilver}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.indBronze}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.teamGold}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.teamSilver}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-300">{row.teamBronze}</td>
                    <td className="py-1.5 px-1.5 text-center font-bold border border-slate-300">{row.totGold}</td>
                    <td className="py-1.5 px-1.5 text-center font-bold border border-slate-300">{row.totSilver}</td>
                    <td className="py-1.5 px-1.5 text-center font-bold border border-slate-300">{row.totBronze}</td>
                  </tr>
                ))}
              </tbody>
              {splitMedalStandings.length > 0 && (
                <tfoot>
                  <tr className="bg-[#f1f5f9] font-bold text-slate-950">
                    <td colSpan={2} className="py-1.5 px-2.5 border border-slate-400">
                      Total ({splitMedalStandings.length} Kontingen)
                    </td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.indG}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.indS}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.indB}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.teamG}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.teamS}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.teamB}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.totG}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.totS}</td>
                    <td className="py-1.5 px-1.5 text-center border border-slate-400">{medalTotals.totB}</td>
                  </tr>
                </tfoot>
              )}
            </table>
            </div>

            <div className="flex items-center justify-between text-[8.5px] text-slate-500 mt-3 pt-1">
              <span>ARCUS Archery Scoring System</span>
              <span>Medal Standing • {printTimestamp}</span>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* BAGIAN E: LAMPIRAN MEDALLISTS RINGKAS (HALAMAN 8–9)                 */}
        {/* =================================================================== */}
        {includeMedallistsAppendix && (
          <div className="p-6 sm:p-10 print:px-[12mm] print:py-[12mm] border-t border-slate-200 print:border-t-0 page-break-before">
            {renderAppendixHeader()}

            <div className="w-full overflow-x-auto print:overflow-visible">
            <table className="w-full text-[10px] border-collapse border border-slate-400">
              <thead>
                <tr>
                  <th
                    colSpan={5}
                    className="py-1.5 px-2 bg-[#e2e8f0] text-slate-950 font-bold text-center text-[11px] border border-slate-400"
                  >
                    Medallists
                  </th>
                </tr>
                <tr className="bg-[#f1f5f9] text-slate-900 text-left">
                  <th className="py-1 px-2.5 font-bold border border-slate-400">Event Name</th>
                  <th className="py-1 px-2 w-20 text-center font-bold border border-slate-400">Date</th>
                  <th className="py-1 px-2 w-16 font-bold border border-slate-400">Medal</th>
                  <th className="py-1 px-2.5 font-bold border border-slate-400">Athlete</th>
                  <th className="py-1 px-2.5 font-bold border border-slate-400">
                    {contingentMode === 'REGION' ? 'Country' : 'Club'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {medallistEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500 italic border border-slate-300">
                      Belum ada peraih medali tercatat.
                    </td>
                  </tr>
                ) : medallistEvents.map((block, bIdx) => (
                  <React.Fragment key={`app-${block.categoryKey}-${block.phaseType}-${bIdx}`}>
                    {block.rows.map((r, rIdx) => (
                      <tr key={`app-${block.eventNo}-${r.medal}`} className={bIdx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                        {rIdx === 0 && (
                          <>
                            <td rowSpan={block.rows.length} className="py-1.5 px-2.5 font-medium text-slate-950 border border-slate-300 align-middle">
                              {block.eventName}
                            </td>
                            <td rowSpan={block.rows.length} className="py-1.5 px-2 text-center text-slate-800 border border-slate-300 align-middle whitespace-nowrap">
                              {block.dateText}
                            </td>
                          </>
                        )}
                        <td className="py-1 px-2 font-medium text-slate-900 border border-slate-300">{r.medal}</td>
                        <td className="py-1 px-2.5 font-semibold uppercase text-slate-950 border border-slate-300">{r.athleteName}</td>
                        <td className="py-1 px-2.5 text-slate-800 border border-slate-300">{r.contingentDisplay}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            </div>

            <div className="flex items-center justify-between text-[8.5px] text-slate-500 mt-3 pt-1">
              <span>ARCUS Archery Scoring System</span>
              <span>Medallists • {printTimestamp}</span>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* BAGIAN F (OPSIONAL): AUDIT LOG, SHOOT-OFF & SKOR LENGKAP            */}
        {/* =================================================================== */}
        {includeAuditAndShootOff && (shootOffMatches.length > 0 || sortedScoreLogs.length > 0) && (
          <div className="p-8 sm:p-10 print:px-[12mm] print:py-[12mm] border-t border-slate-200 print:border-t-0 page-break-before space-y-5">
            {renderAppendixHeader('LAMPIRAN AUDIT & SHOOT-OFF')}

            {shootOffMatches.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-[#1e3a5f] border-b border-[#1e3a5f] pb-1 font-sans">
                  Daftar Pertandingan Shoot-Off &amp; Tie-Break ({shootOffMatches.length})
                </h3>
                <table className="w-full text-[9.5px] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white text-left">
                      <th className="py-1 px-2 border border-slate-400">Kategori</th>
                      <th className="py-1 px-2 border border-slate-400">Babak</th>
                      <th className="py-1 px-2 border border-slate-400">Pertandingan</th>
                      <th className="py-1 px-2 border border-slate-400">Shoot-Off</th>
                      <th className="py-1 px-2 border border-slate-400">Pemenang &amp; Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shootOffMatches.map((m, idx) => (
                      <tr key={idx} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                        <td className="py-1 px-2 font-bold border border-slate-300">{m.categoryLabel}</td>
                        <td className="py-1 px-2 border border-slate-300">{m.roundLabel} #{m.matchNo}</td>
                        <td className="py-1 px-2 border border-slate-300">{m.archerAName} ({m.scoreA}) vs {m.archerBName} ({m.scoreB})</td>
                        <td className="py-1 px-2 font-bold border border-slate-300">{m.shootOffText}</td>
                        <td className="py-1 px-2 font-bold border border-slate-300">{m.winnerName} ({m.reason})</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {sortedScoreLogs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-[#1e3a5f] border-b border-[#1e3a5f] pb-1 font-sans">
                  Riwayat Koreksi Skor Resmi Operator ({sortedScoreLogs.length} Catatan)
                </h3>
                <table className="w-full text-[9.5px] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white text-left">
                      <th className="py-1 px-2 border border-slate-400">Atlet &amp; Kategori</th>
                      <th className="py-1 px-2 border border-slate-400">Sesi / Rambahan</th>
                      <th className="py-1 px-2 text-center border border-slate-400">Perubahan</th>
                      <th className="py-1 px-2 border border-slate-400">Petugas</th>
                      <th className="py-1 px-2 border border-slate-400">Alasan Resmi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedScoreLogs.slice(0, 40).map((log, idx) => (
                      <tr key={log.id || idx} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                        <td className="py-1 px-2 font-bold border border-slate-300">{log.archerName} ({log.categoryLabel})</td>
                        <td className="py-1 px-2 border border-slate-300">{log.sessionId || 'QUAL'} • R{(log.endIndex ?? 0) + 1}</td>
                        <td className="py-1 px-2 text-center font-bold border border-slate-300">{log.oldTotal ?? 0} → {log.newTotal ?? 0}</td>
                        <td className="py-1 px-2 border border-slate-300">{log.operatorName || log.adminId || 'Operator'}</td>
                        <td className="py-1 px-2 border border-slate-300">{log.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {includeAllScores && (
          <div className="p-8 sm:p-10 print:px-[12mm] print:py-[12mm] border-t border-slate-200 print:border-t-0 page-break-before space-y-4">
            {renderAppendixHeader('LAMPIRAN SKOR KUALIFIKASI')}
            {categoryReports.map(cat => (
              <div key={cat.key} className="space-y-1 break-inside-avoid">
                <p className="text-[10px] font-bold uppercase text-slate-900 bg-[#e2e8f0] px-2.5 py-1 border border-slate-400">
                  {cat.label} ({cat.distance}) — {cat.qualRanked.length} Peserta
                </p>
                <table className="w-full text-left text-[9.5px] border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white">
                      <th className="py-1 px-2 w-10 text-center border border-slate-400">Rank</th>
                      <th className="py-1 px-2 w-14 text-center border border-slate-400">Bantalan</th>
                      <th className="py-1 px-2 border border-slate-400">Nama Atlet</th>
                      <th className="py-1 px-2 border border-slate-400">Klub / Daerah</th>
                      <th className="py-1 px-2 w-16 text-right border border-slate-400">Total Skor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cat.qualRanked.map((a, idx) => (
                      <tr key={a.id} className={idx % 2 === 1 ? 'bg-[#f8fafc]' : 'bg-white'}>
                        <td className="py-1 px-2 text-center font-bold border border-slate-300">{idx + 1}</td>
                        <td className="py-1 px-2 text-center border border-slate-300">{a.targetNo || '-'}{a.position || ''}</td>
                        <td className="py-1 px-2 font-bold uppercase border border-slate-300">{a.name}</td>
                        <td className="py-1 px-2 border border-slate-300">{a.club || '-'}{a.region ? ` • ${a.region}` : ''}</td>
                        <td className="py-1 px-2 text-right font-bold border border-slate-300">{a.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-[310] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-1.5 sm:p-4 md:p-6 print:hidden">
        <div className="w-full max-w-6xl h-[96dvh] sm:h-full sm:max-h-[95vh] bg-slate-100 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden">
          {/* Compact Fixed Top Action Bar (only title + action buttons so mobile can scroll freely below) */}
          <div className="shrink-0 bg-white border-b border-slate-200 px-3 py-2.5 sm:px-5 sm:py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#1e3a5f] text-white flex items-center justify-center shadow-md shrink-0">
                  <ClipboardCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-xl font-black font-oswald uppercase italic tracking-tight text-slate-900 leading-tight truncate">
                    Berita Acara &amp; Laporan Akhir Resmi
                  </h2>
                  <p className="text-[9px] sm:text-[10px] font-bold text-slate-600 uppercase tracking-wider truncate">
                    Laporan TD, Berita Acara, Matriks &amp; Klasemen Medali
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 rounded-xl border border-slate-200 transition-all shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setIsEditorOpen(!isEditorOpen)}
                className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 border border-slate-300 transition-all"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEditorOpen ? 'Tutup Editor' : 'Edit Data'}</span>
                {isEditorOpen ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
              </button>
              <button
                type="button"
                onClick={handleCopyWa}
                className="px-2.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                {hasCopiedWa ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-indigo-300 shrink-0" />}
                <span className="truncate">{hasCopiedWa ? 'Tersalin!' : 'Salin Teks WA'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Excel (7 Sheet)</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-2.5 py-2 bg-[#1e3a5f] hover:bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95"
              >
                <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Cetak / PDF</span>
              </button>
            </div>
          </div>

          {/* Single Unified Scroll Area (Editor + Paper Preview scroll together smoothly on mobile & desktop) */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-5 md:p-7 space-y-4 sm:space-y-6">
            {/* Collapsible Tabbed Editor Card */}
            {isEditorOpen && (
              <div className="w-full max-w-4xl mx-auto bg-white rounded-2xl shadow-md border border-slate-300 p-3.5 sm:p-5 space-y-3.5">
                {/* Editor Tab Selector */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'IDENTITY' as EditorTab, label: '1. Identitas & Pejabat', icon: FileText },
                    { id: 'OFFICIALS' as EditorTab, label: `2. Perangkat (${formDraft.officialsList.length})`, icon: UserCheck },
                    { id: 'EVALUATION' as EditorTab, label: '3. Inspeksi, FOP & Kesimpulan', icon: ClipboardCheck },
                    { id: 'SECTIONS' as EditorTab, label: '4. Opsi Lampiran & Kontingen', icon: SlidersHorizontal }
                  ].map(tab => {
                    const Icon = tab.icon;
                    const active = activeEditorTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveEditorTab(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 border transition-all ${
                          active
                            ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab 1: Identitas & Pejabat */}
                {activeEditorTab === 'IDENTITY' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Nomor Dokumen</span>
                      <input
                        type="text"
                        value={formDraft.docNumber}
                        onChange={e => setFormDraft(prev => ({ ...prev, docNumber: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Organisasi / Inorga (Sub-Judul)</span>
                      <input
                        type="text"
                        placeholder="Opsional (mis. Cabang / Inorga)"
                        value={formDraft.inorgaSubtitle}
                        onChange={e => setFormDraft(prev => ({ ...prev, inorgaSubtitle: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Induk Organisasi / Penyelenggara</span>
                      <input
                        type="text"
                        placeholder="Contoh: Komite Olahraga / Pengprov"
                        value={formDraft.parentOrg}
                        onChange={e => setFormDraft(prev => ({ ...prev, parentOrg: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Tanggal Pelaksanaan Lengkap</span>
                      <input
                        type="text"
                        value={formDraft.officialDateText}
                        onChange={e => setFormDraft(prev => ({ ...prev, officialDateText: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Technical Delegate (TD)</span>
                      <input
                        type="text"
                        placeholder="Nama TD (+ Pengcab/Asal)"
                        value={formDraft.tdName}
                        onChange={e => setFormDraft(prev => ({ ...prev, tdName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Director of Shooting (DoS)</span>
                      <input
                        type="text"
                        placeholder="Nama DoS (+ Pengcab/Asal)"
                        value={formDraft.dosName}
                        onChange={e => setFormDraft(prev => ({ ...prev, dosName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Ketua Wasit (Chief of Judge)</span>
                      <input
                        type="text"
                        placeholder="Nama Chief Judge"
                        value={formDraft.chiefJudgeName}
                        onChange={e => setFormDraft(prev => ({ ...prev, chiefJudgeName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Ketua Pelaksana</span>
                      <input
                        type="text"
                        placeholder="Nama Ketua Panitia"
                        value={formDraft.chairmanName}
                        onChange={e => setFormDraft(prev => ({ ...prev, chairmanName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Kota &amp; Tanggal Tanda Tangan</span>
                      <input
                        type="text"
                        value={formDraft.cityDateSign}
                        onChange={e => setFormDraft(prev => ({ ...prev, cityDateSign: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Tanggal Singkat Tabel Juara</span>
                      <input
                        type="text"
                        placeholder="cth: Sun 6 Dec"
                        value={formDraft.shortEventDate}
                        onChange={e => setFormDraft(prev => ({ ...prev, shortEventDate: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">Kalimat Pembuka Lembar Berita Acara</span>
                      <input
                        type="text"
                        value={formDraft.baOpeningPhrase}
                        onChange={e => setFormDraft(prev => ({ ...prev, baOpeningPhrase: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium text-slate-900 outline-none focus:border-[#1e3a5f]"
                      />
                    </label>
                  </div>
                )}

                {/* Tab 2: Susunan Perangkat Pertandingan */}
                {activeEditorTab === 'OFFICIALS' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-bold text-slate-600">
                        Isi susunan Wasit, Technical Delegate, DoS, Line Judge &amp; Data Entri untuk tabel Bagian 2 Laporan TD.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleLoadScorersToOfficials}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[10px] font-black uppercase border border-slate-300 flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Muat Pejabat &amp; Scorer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFormDraft(prev => ({
                              ...prev,
                              officialsList: [
                                ...prev.officialsList,
                                { id: `off-${Date.now()}`, name: '', origin: '', role: 'Line Judge' }
                              ]
                            }))
                          }
                          className="px-2.5 py-1 bg-[#1e3a5f] hover:bg-slate-900 text-white rounded-lg text-[10px] font-black uppercase flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Perangkat</span>
                        </button>
                      </div>
                    </div>

                    <div className="sm:max-h-60 sm:overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50">
                      {formDraft.officialsList.map((row, idx) => (
                        <div key={row.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 sm:p-2 items-center">
                          <div className="flex items-center justify-between sm:contents">
                            <span className="sm:col-span-1 text-center text-[10px] font-black text-slate-500">#{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setFormDraft(prev => ({
                                  ...prev,
                                  officialsList: prev.officialsList.filter(r => r.id !== row.id)
                                }))
                              }
                              className="sm:hidden text-slate-400 hover:text-red-600 p-1"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Nama Lengkap"
                            value={row.name}
                            onChange={e =>
                              setFormDraft(prev => ({
                                ...prev,
                                officialsList: prev.officialsList.map(r => r.id === row.id ? { ...r, name: e.target.value } : r)
                              }))
                            }
                            className="sm:col-span-4 px-2 py-1.5 sm:py-1 bg-white border border-slate-300 rounded text-xs font-medium"
                          />
                          <input
                            type="text"
                            placeholder="Asal Kontingen / Pengcab"
                            value={row.origin}
                            onChange={e =>
                              setFormDraft(prev => ({
                                ...prev,
                                officialsList: prev.officialsList.map(r => r.id === row.id ? { ...r, origin: e.target.value } : r)
                              }))
                            }
                            className="sm:col-span-3 px-2 py-1.5 sm:py-1 bg-white border border-slate-300 rounded text-xs font-medium"
                          />
                          <input
                            type="text"
                            placeholder="Posisi / Jabatan"
                            value={row.role}
                            onChange={e =>
                              setFormDraft(prev => ({
                                ...prev,
                                officialsList: prev.officialsList.map(r => r.id === row.id ? { ...r, role: e.target.value } : r)
                              }))
                            }
                            className="sm:col-span-3 px-2 py-1.5 sm:py-1 bg-white border border-slate-300 rounded text-xs font-medium"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFormDraft(prev => ({
                                ...prev,
                                officialsList: prev.officialsList.filter(r => r.id !== row.id)
                              }))
                            }
                            className="hidden sm:flex sm:col-span-1 justify-center text-slate-400 hover:text-red-600"
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 3: Inspeksi, Evaluasi FOP & Kesimpulan */}
                {activeEditorTab === 'EVALUATION' && (
                  <div className="sm:max-h-64 sm:overflow-y-auto sm:pr-1 space-y-3">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">3a. Inspeksi Lapangan (Site Visit)</span>
                        <textarea
                          rows={2}
                          value={formDraft.siteVisitNote}
                          onChange={e => setFormDraft(prev => ({ ...prev, siteVisitNote: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">3b. DRM &amp; Technical Meeting</span>
                        <textarea
                          rows={2}
                          value={formDraft.drmNote}
                          onChange={e => setFormDraft(prev => ({ ...prev, drmNote: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">3c. Pemeriksaan Peralatan</span>
                        <textarea
                          rows={2}
                          value={formDraft.equipmentNote}
                          onChange={e => setFormDraft(prev => ({ ...prev, equipmentNote: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase text-slate-600">4. Tabel Evaluasi Teknis Field of Play (FoP)</span>
                        <button
                          type="button"
                          onClick={() => setFormDraft(prev => ({ ...prev, fopEvaluations: buildDefaultFop() }))}
                          className="text-[9px] font-black uppercase text-[#1e3a5f] hover:underline"
                        >
                          Reset Default FoP
                        </button>
                      </div>
                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50">
                        {formDraft.fopEvaluations.map(f => (
                          <div key={f.id} className="grid grid-cols-12 gap-2 p-1.5 items-center">
                            <input
                              type="text"
                              value={f.aspect}
                              onChange={e =>
                                setFormDraft(prev => ({
                                  ...prev,
                                  fopEvaluations: prev.fopEvaluations.map(r => r.id === f.id ? { ...r, aspect: e.target.value } : r)
                                }))
                              }
                              className="col-span-3 px-2 py-1 bg-white border border-slate-300 rounded text-[11px] font-bold"
                            />
                            <input
                              type="text"
                              value={f.finding}
                              onChange={e =>
                                setFormDraft(prev => ({
                                  ...prev,
                                  fopEvaluations: prev.fopEvaluations.map(r => r.id === f.id ? { ...r, finding: e.target.value } : r)
                                }))
                              }
                              className="col-span-7 px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                            />
                            <input
                              type="text"
                              value={f.status}
                              onChange={e =>
                                setFormDraft(prev => ({
                                  ...prev,
                                  fopEvaluations: prev.fopEvaluations.map(r => r.id === f.id ? { ...r, status: e.target.value } : r)
                                }))
                              }
                              className="col-span-2 px-2 py-1 bg-white border border-slate-300 rounded text-[11px] font-semibold text-center"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">6a. Catatan Protes Teknis &amp; Banding</span>
                        <textarea
                          rows={2}
                          value={formDraft.protestNotes}
                          onChange={e => setFormDraft(prev => ({ ...prev, protestNotes: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">6b. Catatan Keselamatan &amp; Medis</span>
                        <textarea
                          rows={2}
                          value={formDraft.safetyNotes}
                          onChange={e => setFormDraft(prev => ({ ...prev, safetyNotes: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">7a. Kesimpulan TD</span>
                        <textarea
                          rows={2}
                          value={formDraft.conclusionText}
                          onChange={e => setFormDraft(prev => ({ ...prev, conclusionText: e.target.value }))}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                        />
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="block">
                          <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">7b. Rekomendasi (1 baris = 1 poin)</span>
                          <textarea
                            rows={2}
                            value={formDraft.recommendationsText}
                            onChange={e => setFormDraft(prev => ({ ...prev, recommendationsText: e.target.value }))}
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[9px] font-black uppercase text-slate-600 block mb-0.5">7c. Tembusan (1 baris = 1 poin)</span>
                          <textarea
                            rows={2}
                            value={formDraft.ccListText}
                            onChange={e => setFormDraft(prev => ({ ...prev, ccListText: e.target.value }))}
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] resize-none"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab 4: Opsi Lampiran & Pengelompokan Kontingen */}
                {activeEditorTab === 'SECTIONS' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-slate-600 block">Basis Kontingen Statistik &amp; Medali:</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setContingentMode('REGION')}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${
                              contingentMode === 'REGION' ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            Daerah / Kab-Kota ({uniqueRegions})
                          </button>
                          <button
                            type="button"
                            onClick={() => setContingentMode('CLUB')}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${
                              contingentMode === 'CLUB' ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            Klub / Instansi ({uniqueClubs})
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[9px] font-black uppercase text-slate-600 block">Format Penghitungan Juara &amp; Medali:</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setMedalScopeMode('OFFICIAL_ONLY')}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${
                              medalScopeMode === 'OFFICIAL_ONLY' ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            1 Set Juara Akhir per Kategori
                          </button>
                          <button
                            type="button"
                            onClick={() => setMedalScopeMode('SPLIT_QUAL_ELIM')}
                            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border ${
                              medalScopeMode === 'SPLIT_QUAL_ELIM' ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-slate-700 border-slate-300'
                            }`}
                          >
                            Pisahkan Juara Kualifikasi &amp; Eliminasi
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[9px] font-black uppercase text-slate-600 block">
                        Bagian Dokumen yang Ditampilkan &amp; Dicetak (PDF):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: 'Laporan Akhir TD (Bagian 1–7)', val: includeTdReport, set: setIncludeTdReport },
                          { label: 'Lembar Berita Acara Resmi', val: includeFormalBaSheet, set: setIncludeFormalBaSheet },
                          { label: 'Matriks Statistik Kontingen × Kategori', val: includeStatsMatrix, set: setIncludeStatsMatrix },
                          { label: 'Medal Standing (Individual/Team/Total)', val: includeMedalStanding, set: setIncludeMedalStanding },
                          { label: 'Lampiran Medallists Ringkas', val: includeMedallistsAppendix, set: setIncludeMedallistsAppendix },
                          { label: 'Lampiran Shoot-Off & Audit Skor', val: includeAuditAndShootOff, set: setIncludeAuditAndShootOff },
                          { label: 'Lampiran Skor Lengkap Semua Atlet', val: includeAllScores, set: setIncludeAllScores }
                        ].map(item => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => item.set(!item.val)}
                            className={`px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase border transition-all flex items-center gap-1 ${
                              item.val
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {item.val ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : null}
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-500">
                    Perubahan tersimpan otomatis. Scroll ke bawah untuk melihat pratinjau dokumen.
                  </span>
                  <button
                    type="button"
                    onClick={() => document.getElementById('ba-paper-preview')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#1e3a5f] rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0"
                  >
                    Lihat Pratinjau ↓
                  </button>
                </div>
              </div>
            )}

            {/* Paper Preview */}
            <div id="ba-paper-preview" className="w-full max-w-4xl mx-auto bg-white rounded-2xl shadow-xl border border-slate-300 overflow-hidden">
              {renderPrintableDocument()}
            </div>
          </div>
        </div>
      </div>

      {/* Print Portal */}
      {typeof document !== 'undefined' && createPortal(
        <div className="print-area-portal">
          {renderPrintableDocument()}
        </div>,
        document.body
      )}
    </>
  );
}
