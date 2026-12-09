import { TournamentSettings, TargetType, GlobalSettings } from './types';
import { AppLanguage, getActiveLanguage } from './lib/i18n';

export const STORAGE_KEY = 'arcus_digital_archery_v1';
export const APP_VERSION = '1.2.0';

export const DEFAULT_SETTINGS: TournamentSettings = {
  tournamentName: '',
  organizerId: '',
  archersPerTarget: 4,
  totalTargets: 20,
  totalArrows: 36,
  arrowsPerEnd: 6,
  totalEnds: 6,
  isPractice: false,
  isFreeEvent: false,
  requireKta: false,
  paymentMethods: [],
  categoryConfigs: {}
};

export const TARGET_LABELS: Record<TargetType, string> = {
  [TargetType.FACE_122]: 'Face 122cm',
  [TargetType.FACE_80]: 'Face 80cm',
  [TargetType.FACE_60]: 'Face 60cm',
  [TargetType.FACE_40]: 'Face 40cm',
  [TargetType.FACE_3X20]: 'Face 3x20cm (Vertical)',
  [TargetType.FACE_5_RING]: 'Face 5-Ring (Nilai 1-5, U9/U12)',
  [TargetType.FACE_MEGA_MENDUNG]: 'Face Mega Mendung (Nilai 1-10)',
  [TargetType.STANDARD]: 'Standard Target',
  [TargetType.PUTA]: 'Puta (Turkey)',
  [TargetType.TRADITIONAL_6_RING]: 'Traditional 6-Ring (1-6)',
  [TargetType.TRADITIONAL_PUTA]: 'Ring Puta Tradisional (1-2)',
  [TargetType.BANDUL_JEMPARING]: 'Bandul Jemparing (Molo 3, Awak 1)',
  [TargetType.HBA_TARGET]: 'Target HBA Standar (5-4-3-2-1)',
  [TargetType.HBA_ABILASA_7_5M]: 'Target HBA Panca Abilasa 7.5m (5-4-3-1)',
  [TargetType.HBA_ABILASA_10M]: 'Target HBA Panca Abilasa 10m (7-5-3-1)',
  [TargetType.HBA_SUPER_SEMAR]: 'Target HBA Super Semar 3-Panel (5-4-3-1 / 3-1)'
};

export const CATEGORY_LABELS: Record<string, string> = {
  'U9_PUTRA': 'U9 Putra',
  'U9_PUTRI': 'U9 Putri',
  'U12_PUTRA': 'U12 Putra',
  'U12_PUTRI': 'U12 Putri',
  'U15_PUTRA': 'U15 Putra',
  'U15_PUTRI': 'U15 Putri',
  'U18_PUTRA': 'U18 Putra',
  'U18_PUTRI': 'U18 Putri',
  'ADULT_PUTRA': 'Dewasa Putra',
  'ADULT_PUTRI': 'Dewasa Putri',
  'OFFICIAL': 'Official (Manager/Pelatih)'
};

export interface SortableCategoryMeta {
  customName?: string;
  waDivision?: string;
  waAgeClass?: string;
  waMatchFormat?: string;
  traditionalDivision?: 'GROUND' | 'HBA' | 'JEMPARING';
}

const WA_DIVISION_SORT_ORDER: Record<string, number> = {
  RECURVE: 1,
  COMPOUND: 2,
  BAREBOW: 3,
  NASIONAL: 4,
  STANDARD: 4
};

const WA_FORMAT_SORT_ORDER: Record<string, number> = {
  INDIVIDUAL_PUTRA: 1,
  INDIVIDUAL_PUTRI: 2,
  TEAM_PUTRA: 3,
  TEAM_PUTRI: 4,
  MIXED_TEAM: 5
};

function getCategorySortTuple(
  cat: string,
  categoryConfigs?: Record<string, SortableCategoryMeta | undefined> | null
): [number, number, number, number, string] {
  if (cat === 'OFFICIAL') {
    return [999, 999, 999, 999, cat];
  }

  const cfg = categoryConfigs?.[cat];
  const displayLabel = cfg?.customName || CATEGORY_LABELS[cat] || cat;

  // Modern World Archery categories: group by division, then age ascending (U9/U10 -> U12 -> U15 -> U18 -> UMUM), then format
  if (cat.startsWith('WA_') || cfg?.waDivision) {
    const parts = cat.split('_');
    const rawDivision = (cfg?.waDivision || (parts[0] === 'WA' ? parts[1] : '') || '').toUpperCase();
    const rawAge = (cfg?.waAgeClass || (parts[0] === 'WA' ? parts[2] : '') || '').toUpperCase();
    const rawFormat = (cfg?.waMatchFormat || (parts[0] === 'WA' ? parts.slice(3).join('_') : '') || '').toUpperCase();

    const divRank = WA_DIVISION_SORT_ORDER[rawDivision] ?? 9;
    let ageRank = 35;
    const waAgeMatch = rawAge.match(/^U(\d{1,2})$/);
    if (waAgeMatch) {
      ageRank = parseInt(waAgeMatch[1], 10);
    } else if (rawAge === 'UMUM' || rawAge === 'ADULT' || rawAge === 'SENIOR') {
      ageRank = 30;
    } else if (rawAge === 'MASTER' || rawAge === 'VETERAN') {
      ageRank = 45;
    }
    const fmtRank = WA_FORMAT_SORT_ORDER[rawFormat] ?? 9;

    return [1, divRank, ageRank, fmtRank, displayLabel];
  }

  // Traditional & custom categories: sort youngest to oldest (U9 -> U12 -> U15 -> U18 -> Dewasa)
  let ageRank = 60;
  if (cat.startsWith('U9_')) ageRank = 9;
  else if (cat.startsWith('U12_')) ageRank = 12;
  else if (cat.startsWith('U15_')) ageRank = 15;
  else if (cat.startsWith('U18_')) ageRank = 18;
  else if (cat.startsWith('ADULT_')) ageRank = 30;
  else {
    const searchUpper = `${displayLabel} ${cat}`.toUpperCase();
    const uMatch = searchUpper.match(/\b(?:U|UNDER)[-\s]?(\d{1,2})\b/);
    if (uMatch) {
      ageRank = parseInt(uMatch[1], 10);
    } else if (/\b(TK|PAUD|BALITA)\b/.test(searchUpper)) {
      ageRank = 6;
    } else if (/\bSD\b|\bSEKOLAH DASAR\b/.test(searchUpper)) {
      ageRank = /1[-\s]*3|KELAS\s*[123]/.test(searchUpper) ? 8 : /4[-\s]*6|KELAS\s*[456]/.test(searchUpper) ? 11 : 10;
    } else if (/\b(SMP|MTS|PEMULA)\b/.test(searchUpper)) {
      ageRank = 14;
    } else if (/\b(SMA|SMK|MA|REMAJA|JUNIOR)\b/.test(searchUpper)) {
      ageRank = 17;
    } else if (/\b(DEWASA|ADULT|UMUM|SENIOR|OPEN)\b/.test(searchUpper)) {
      ageRank = 30;
    } else if (/\b(MASTER|VETERAN|LANSIA)\b/.test(searchUpper)) {
      ageRank = 45;
    }
  }

  const genderSearch = `${displayLabel} ${cat}`.toUpperCase();
  let genderRank = 3;
  if (/_PUTRA\b|\b(PUTRA|PA|PRIA|MEN)\b/.test(genderSearch)) genderRank = 0;
  else if (/_PUTRI\b|\b(PUTRI|PI|WANITA|WOMEN)\b/.test(genderSearch)) genderRank = 1;
  else if (/\b(CAMPURAN|MIXED|MIX)\b/.test(genderSearch)) genderRank = 2;

  const tradDivOrder =
    cfg?.traditionalDivision === 'HBA' || cat.startsWith('TR_HBA_')
      ? 2
      : cfg?.traditionalDivision === 'JEMPARING' || cat.startsWith('TR_JMP_')
        ? 3
        : 0;

  return [tradDivOrder, ageRank, genderRank, 0, displayLabel];
}

/**
 * Sorts category keys consistently by age (youngest to oldest: U9 -> U12 -> U15 -> U18 -> Dewasa),
 * with Putra before Putri, Official last, and Modern WA grouped cleanly by division and age ascending.
 */
export function sortCategoriesByAge<T extends string>(
  categories: readonly T[],
  categoryConfigs?: Record<string, SortableCategoryMeta | undefined> | null
): T[] {
  return [...categories].sort((a, b) => {
    const ta = getCategorySortTuple(a, categoryConfigs);
    const tb = getCategorySortTuple(b, categoryConfigs);
    for (let i = 0; i < 4; i++) {
      if (ta[i] !== tb[i]) return (ta[i] as number) - (tb[i] as number);
    }
    return ta[4].localeCompare(tb[4], 'id');
  });
}

const CATEGORY_LABELS_BY_LANG: Partial<Record<AppLanguage, Record<string, string>>> = {
  en: {
    U9_PUTRA: 'U9 Men',
    U9_PUTRI: 'U9 Women',
    U12_PUTRA: 'U12 Men',
    U12_PUTRI: 'U12 Women',
    U15_PUTRA: 'U15 Men',
    U15_PUTRI: 'U15 Women',
    U18_PUTRA: 'U18 Men',
    U18_PUTRI: 'U18 Women',
    ADULT_PUTRA: 'Adult Men',
    ADULT_PUTRI: 'Adult Women',
    OFFICIAL: 'Official (Manager/Coach)'
  },
  ms: {
    U9_PUTRA: 'U9 Lelaki',
    U9_PUTRI: 'U9 Wanita',
    U12_PUTRA: 'U12 Lelaki',
    U12_PUTRI: 'U12 Wanita',
    U15_PUTRA: 'U15 Lelaki',
    U15_PUTRI: 'U15 Wanita',
    U18_PUTRA: 'U18 Lelaki',
    U18_PUTRI: 'U18 Wanita',
    ADULT_PUTRA: 'Dewasa Lelaki',
    ADULT_PUTRI: 'Dewasa Wanita',
    OFFICIAL: 'Pegawai (Pengurus/Jurulatih)'
  }
};

/**
 * Returns formatted category display name, prioritizing custom category name if set
 */
export function getCategoryDisplayName(
  cat?: string,
  categoryConfigs?: Record<string, { customName?: string }> | null,
  lang?: AppLanguage
): string {
  if (!cat) return '';
  const activeLang = lang || getActiveLanguage();
  const rawCustom = categoryConfigs?.[cat]?.customName;
  const custom = rawCustom
    ? rawCustom
        .replace(/\bFESPATI\s+/gi, '')
        .replace(/\s+\bFESPATI\b/gi, '')
        .replace(/\bFESPATI\b/gi, '')
        .trim()
    : undefined;
  if (custom) {
    if (activeLang === 'en') {
      return custom
        .replace(/\bBeregu Campuran\b/gi, 'Mixed Team')
        .replace(/\bTeam Putra\b/gi, 'Men Team')
        .replace(/\bTeam Putri\b/gi, 'Women Team')
        .replace(/\bPutra\b/gi, 'Men')
        .replace(/\bPutri\b/gi, 'Women')
        .replace(/\bUmum\b/gi, 'Open')
        .replace(/\bDewasa\b/gi, 'Adult');
    }
    if (activeLang === 'ms') {
      return custom
        .replace(/\bBeregu Campuran\b/gi, 'Berpasukan Campuran')
        .replace(/\bTeam Putra\b/gi, 'Pasukan Lelaki')
        .replace(/\bTeam Putri\b/gi, 'Pasukan Wanita')
        .replace(/\bPutra\b/gi, 'Lelaki')
        .replace(/\bPutri\b/gi, 'Wanita');
    }
    return custom;
  }
  return CATEGORY_LABELS_BY_LANG[activeLang]?.[cat] || CATEGORY_LABELS[cat] || cat;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  feeAdult: 0, 
  feeKids: 0, 
  maintenanceMode: false,
  contactSupport: '087834193339', 
  bankProvider: '',
  bankAccountNumber: '', 
  bankAccountName: '',
  dataRetentionDays: 90, 
  practiceRetentionDays: 7,
  paymentGatewayEnabled: false,
  paymentGatewayProvider: 'NONE',
  paymentGatewayServerKey: '',
  paymentGatewayClientKey: '',
  paymentGatewayIsProduction: false,
  platformFeePercentage: 0,
  superAdminEmail: 'poedji.sugianto@gmail.com',
  notifyOnTournamentCreated: true,
  promoCodes: [
    {
      id: 'promo-default-internal',
      code: 'INTERNAL2024',
      discountType: 'FREE_EVENT',
      description: 'Kode promo bawaan event internal (Bebas Biaya Platform)',
      isActive: true,
      usedCount: 0,
      createdAt: 1704067200000
    }
  ]
};
