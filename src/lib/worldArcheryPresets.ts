import {
  CategoryConfig,
  ModernAgeClass,
  ModernDivision,
  ModernMatchFormat,
  ModernTeamSource,
  ModernTournamentConfig,
  TargetType
} from '../types';

export const MODERN_DIVISION_LABELS: Record<ModernDivision, string> = {
  RECURVE: 'Recurve',
  COMPOUND: 'Compound',
  BAREBOW: 'Barebow',
  NASIONAL: 'Nasional (Standard Bow)'
};

export const MODERN_AGE_LABELS: Record<ModernAgeClass, string> = {
  UMUM: 'Umum / Senior',
  U18: 'U-18',
  U15: 'U-15',
  U12: 'U-12',
  U10: 'U-10'
};

export const MODERN_FORMAT_LABELS: Record<ModernMatchFormat, string> = {
  INDIVIDUAL_PUTRA: 'Putra',
  INDIVIDUAL_PUTRI: 'Putri',
  TEAM_PUTRA: 'Beregu Putra',
  TEAM_PUTRI: 'Beregu Putri',
  MIXED_TEAM: 'Beregu Campuran (Mixed Team)'
};

export const MODERN_TEAM_SOURCE_LABELS: Record<ModernTeamSource, string> = {
  REGISTERED_TEAM: 'Pendaftaran Khusus Beregu',
  AUTO_CLUB: 'Otomatis dari Kualifikasi Klub',
  AUTO_REGION: 'Otomatis dari Kualifikasi Daerah'
};

export function getDefaultWADistance(
  division: ModernDivision,
  ageClass: ModernAgeClass,
  isIndoor: boolean = false
): string {
  if (isIndoor) {
    return ageClass === 'U12' || ageClass === 'U10' || (ageClass as string) === 'U9' ? '12m' : '18m';
  }
  switch (division) {
    case 'RECURVE':
      if (ageClass === 'UMUM') return '70m';
      if (ageClass === 'U18') return '60m';
      if (ageClass === 'U15') return '40m';
      if (ageClass === 'U12') return '30m';
      return '15m';
    case 'COMPOUND':
      if (ageClass === 'UMUM' || ageClass === 'U18') return '50m';
      if (ageClass === 'U15') return '30m';
      if (ageClass === 'U12') return '20m';
      return '15m';
    case 'BAREBOW':
      if (ageClass === 'UMUM') return '50m';
      if (ageClass === 'U18') return '40m';
      if (ageClass === 'U15') return '30m';
      if (ageClass === 'U12') return '20m';
      return '15m';
    case 'NASIONAL':
    default:
      if (ageClass === 'UMUM' || ageClass === 'U18') return '40m';
      if (ageClass === 'U15') return '30m';
      if (ageClass === 'U12') return '20m';
      return '15m';
  }
}

export function getModernWATargetType(
  division: ModernDivision,
  ageClass: ModernAgeClass,
  isIndoor: boolean = false
): TargetType {
  if (isIndoor) {
    return TargetType.FACE_40;
  }
  switch (division) {
    case 'COMPOUND':
      return TargetType.FACE_80;
    case 'RECURVE':
      return ageClass === 'U15' || ageClass === 'U12' || ageClass === 'U10' || (ageClass as string) === 'U9'
        ? TargetType.FACE_80
        : TargetType.FACE_122;
    case 'BAREBOW':
      return ageClass === 'U12' || ageClass === 'U10' || (ageClass as string) === 'U9'
        ? TargetType.FACE_80
        : TargetType.FACE_122;
    case 'NASIONAL':
    default:
      return ageClass === 'UMUM' || ageClass === 'U18'
        ? TargetType.FACE_80
        : TargetType.FACE_80;
  }
}

export function buildModernWACategoryKey(
  division: ModernDivision,
  ageClass: ModernAgeClass,
  matchFormat: ModernMatchFormat
): string {
  return `WA_${division}_${ageClass}_${matchFormat}`;
}

export function getModernWACategoryDisplayName(
  division: ModernDivision,
  ageClass: ModernAgeClass,
  matchFormat: ModernMatchFormat
): string {
  const divLabel = MODERN_DIVISION_LABELS[division] || division;
  const ageLabel = MODERN_AGE_LABELS[ageClass] || ageClass;
  const fmtLabel = MODERN_FORMAT_LABELS[matchFormat] || matchFormat;
  return `${divLabel} ${ageLabel} - ${fmtLabel}`;
}

export function getTeamMatchFormat(
  catKey: string,
  config?: Partial<CategoryConfig> | null
): 'TEAM_PUTRA' | 'TEAM_PUTRI' | 'MIXED_TEAM' | null {
  const fmt = config?.waMatchFormat;
  if (fmt === 'TEAM_PUTRA' || fmt === 'TEAM_PUTRI' || fmt === 'MIXED_TEAM') {
    return fmt;
  }
  const upper = String(catKey || '').toUpperCase();
  if (upper.endsWith('_TEAM_PUTRA')) return 'TEAM_PUTRA';
  if (upper.endsWith('_TEAM_PUTRI')) return 'TEAM_PUTRI';
  if (upper.endsWith('_MIXED_TEAM')) return 'MIXED_TEAM';
  return null;
}

export function isTeamCategory(
  catKey: string,
  config?: Partial<CategoryConfig> | null
): boolean {
  return getTeamMatchFormat(catKey, config) !== null;
}

export function isModernWACategory(
  catKey: string,
  config?: Partial<CategoryConfig> | null,
  eventArcheryType?: string
): boolean {
  if (config?.archeryMode === 'MODERN_WA' || config?.isModernLocked) return true;
  if (String(catKey || '').startsWith('WA_')) return true;
  if (eventArcheryType === 'MODERN_WA' && !config?.isCustom && config?.archeryMode !== 'TRADITIONAL') {
    return true;
  }
  return false;
}

export function getRequiredTeamRoster(format: 'TEAM_PUTRA' | 'TEAM_PUTRI' | 'MIXED_TEAM'): {
  count: number;
  label: string;
  slots: { label: string; gender: 'PUTRA' | 'PUTRI' }[];
} {
  if (format === 'MIXED_TEAM') {
    return {
      count: 2,
      label: '2 Pemanah (1 Putra + 1 Putri)',
      slots: [
        { label: 'Pemanah Putra', gender: 'PUTRA' },
        { label: 'Pemanah Putri', gender: 'PUTRI' }
      ]
    };
  }
  if (format === 'TEAM_PUTRA') {
    return {
      count: 3,
      label: '3 Pemanah Putra',
      slots: [
        { label: 'Anggota 1 (Putra)', gender: 'PUTRA' },
        { label: 'Anggota 2 (Putra)', gender: 'PUTRA' },
        { label: 'Anggota 3 (Putra)', gender: 'PUTRA' }
      ]
    };
  }
  return {
    count: 3,
    label: '3 Pemanah Putri',
    slots: [
      { label: 'Anggota 1 (Putri)', gender: 'PUTRI' },
      { label: 'Anggota 2 (Putri)', gender: 'PUTRI' },
      { label: 'Anggota 3 (Putri)', gender: 'PUTRI' }
    ]
  };
}

export function getSetSystemTargetPoints(
  catKey: string,
  config?: Partial<CategoryConfig> | null
): number {
  return isTeamCategory(catKey, config) ? 5 : 6;
}

export function createModernWACategoryConfig(params: {
  division: ModernDivision;
  ageClass: ModernAgeClass;
  matchFormat: ModernMatchFormat;
  teamSource?: ModernTeamSource;
  isIndoor?: boolean;
  customDistance?: string;
  existing?: Partial<CategoryConfig>;
}): CategoryConfig {
  const {
    division,
    ageClass,
    matchFormat,
    teamSource = 'REGISTERED_TEAM',
    isIndoor = false,
    customDistance,
    existing
  } = params;

  const isTeam = matchFormat === 'TEAM_PUTRA' || matchFormat === 'TEAM_PUTRI' || matchFormat === 'MIXED_TEAM';
  const isMixed = matchFormat === 'MIXED_TEAM';
  const isCompound = division === 'COMPOUND';
  const waDefaultDistance = getDefaultWADistance(division, ageClass, isIndoor);
  const existingWasDefault = !existing?.distance || existing.distance === existing.waDefaultDistance;
  const resolvedDistance =
    (customDistance && customDistance.trim()) ||
    (!existingWasDefault && existing?.distance && existing.distance.trim()) ||
    waDefaultDistance;

  // World Archery standard qualification: 12 ends x 6 arrows (72 arrows outdoor), or 10 ends x 3 arrows indoor
  const qualArrows = isIndoor ? 3 : 6;
  const qualEnds = isIndoor ? 10 : 12;

  // H2H Match rules per World Archery:
  // - Individual Set System (Recurve/Barebow/Nasional): max 5 ends x 3 arrows, target 6 pts, 1-arrow shoot-off
  // - Individual Compound: 5 ends x 3 arrows cumulative (max 150), 1-arrow shoot-off
  // - Team (3 archers): 4 ends x 6 arrows (max 5 pts set system or 240 compound), 3-arrow shoot-off
  // - Mixed Team (2 archers): 4 ends x 4 arrows (max 5 pts set system or 160 compound), 2-arrow shoot-off
  const matchEnds = isTeam ? 4 : 5;
  const matchArrowsPerEnd = isMixed ? 4 : isTeam ? 6 : 3;
  const shootOffArrows = isMixed ? 2 : isTeam ? 3 : 1;

  return {
    registrationFee: existing?.registrationFee ?? (isTeam ? 300000 : 150000),
    quota: existing?.quota,
    customName: getModernWACategoryDisplayName(division, ageClass, matchFormat),
    isCustom: false,
    archeryMode: 'MODERN_WA',
    isModernLocked: true,
    waDivision: division,
    waAgeClass: ageClass,
    waMatchFormat: matchFormat,
    waTeamSource: isTeam ? (existing?.waTeamSource || teamSource) : undefined,
    waDefaultDistance,
    distance: resolvedDistance,
    arrows: qualArrows,
    ends: qualEnds,
    targetType: getModernWATargetType(division, ageClass, isIndoor),
    highestScore1: '10+X',
    highestScore2: 'X',
    tournamentFlowMode: 'RANKING_POINTS_STAGE',
    h2hStartSize: existing?.h2hStartSize ?? (isTeam ? 8 : 16),
    eliminationStages: [],
    eliminationEnds: 0,
    eliminationArrows: 0,
    tieBreakMethod: 'SHOOT_OFF',
    shootOffArrows,
    scoringSystem: isCompound ? 'TOTAL_SCORE' : 'SET_SYSTEM',
    matchEnds,
    semifinalEnds: matchEnds,
    finalEnds: matchEnds,
    matchArrowsPerEnd
  };
}

export function generateModernCategoryConfigs(
  modernConfig: ModernTournamentConfig,
  existingConfigs: Partial<Record<string, CategoryConfig>> = {}
): Partial<Record<string, CategoryConfig>> {
  const divisions: ModernDivision[] =
    modernConfig.divisions && modernConfig.divisions.length > 0
      ? modernConfig.divisions
      : ['RECURVE'];
  const rawAges: ModernAgeClass[] =
    modernConfig.ageClasses && modernConfig.ageClasses.length > 0
      ? modernConfig.ageClasses.map(a => ((a as string) === 'U9' ? 'U10' : a))
      : ['UMUM'];
  const ageClasses: ModernAgeClass[] = Array.from(new Set(rawAges));

  const formats: ModernMatchFormat[] = [];
  if (modernConfig.includeIndividual !== false) {
    formats.push('INDIVIDUAL_PUTRA', 'INDIVIDUAL_PUTRI');
  }
  if (modernConfig.includeTeamPutraPutri) {
    formats.push('TEAM_PUTRA', 'TEAM_PUTRI');
  }
  if (modernConfig.includeMixedTeam) {
    formats.push('MIXED_TEAM');
  }
  if (formats.length === 0) {
    formats.push('INDIVIDUAL_PUTRA', 'INDIVIDUAL_PUTRI');
  }

  const nextConfigs: Partial<Record<string, CategoryConfig>> = {};

  // Pertahankan kategori non-WA jika ada (mis. Official atau custom)
  Object.entries(existingConfigs || {}).forEach(([k, v]) => {
    if (v && !String(k).startsWith('WA_') && !v.isModernLocked) {
      nextConfigs[k] = v;
    }
  });

  divisions.forEach(division => {
    ageClasses.forEach(ageClass => {
      formats.forEach(matchFormat => {
        const key = buildModernWACategoryKey(division, ageClass, matchFormat);
        nextConfigs[key] = createModernWACategoryConfig({
          division,
          ageClass,
          matchFormat,
          teamSource: modernConfig.teamSource || 'REGISTERED_TEAM',
          isIndoor: Boolean(modernConfig.isIndoor),
          customDistance: modernConfig.customDistanceOverride,
          existing: existingConfigs?.[key]
        });
      });
    });
  });

  return nextConfigs;
}

export function getDefaultModernTournamentConfig(): ModernTournamentConfig {
  return {
    divisions: ['RECURVE', 'COMPOUND', 'BAREBOW', 'NASIONAL'],
    ageClasses: ['UMUM'],
    includeIndividual: true,
    includeTeamPutraPutri: true,
    includeMixedTeam: true,
    teamSource: 'REGISTERED_TEAM',
    isIndoor: false,
    customDistanceOverride: ''
  };
}
