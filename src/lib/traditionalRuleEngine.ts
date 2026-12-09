import {
  CategoryConfig,
  CategoryType,
  HbaFramework,
  HbaGaitType,
  HbaLocalClass,
  HbaRuleEngineConfig,
  HbaTrackType,
  JemparingRuleConfig,
  TargetType,
  TraditionalDivision,
  TraditionalTournamentConfig
} from '../types';

export const TRADITIONAL_DIVISION_META: Record<
  TraditionalDivision,
  {
    label: string;
    shortLabel: string;
    authorityLabel: string;
    description: string;
  }
> = {
  GROUND: {
    label: 'Ground Archery (On-Foot)',
    shortLabel: 'Ground / On-Foot',
    authorityLabel: 'Standar Tradisional',
    description:
      'Panahan tradisional berjalan kaki sesuai standar nasional (U9 s/d Dewasa, Mega Mendung, 6-Ring, Puta). Semua parameter tetap fleksibel & dapat diedit.'
  },
  HBA: {
    label: 'HBA (Horseback Archery)',
    shortLabel: 'HBA / Berkuda',
    authorityLabel: 'IHAA + Standar Nasional HBA',
    description:
      'Panahan berkuda dengan rule-engine modular untuk gaya Panca Abilasa, Super Semar, Tabla, Qabaq, serta standar IHAA (Tower, Raid, Korean, Hungarian, Polish).'
  },
  JEMPARING: {
    label: 'Jemparing (Jemparingan)',
    shortLabel: 'Jemparing',
    authorityLabel: 'Standar Jemparingan',
    description:
      'Panahan gaya Mataram posisi duduk bersila/bersimpuh memakai sasaran Bandul (Molo 3, Awak 1, & hitung Sandang).'
  }
};

export const HBA_FRAMEWORK_LABELS: Record<HbaFramework, string> = {
  IHAA: 'IHAA Standard (International Horseback Archery Alliance)',
  PO_PORDASI: 'Standar Nasional HBA (Panca Abilasa · Super Semar · Tabla · Qabaq)',
  HYBRID: 'Hybrid Modular (Standar Nasional HBA + IHAA)'
};

export const HBA_TRACK_LABELS: Record<HbaTrackType, string> = {
  PANCA_ABILASA: 'Panca Abilasa Style (90m · 5 Sasaran T1–T5 · Maks 5 Panah)',
  SUPER_SEMAR: 'Super Semar Style (Tower Track 90m/60m · Panah Tak Terbatas)',
  TABLA: 'Tabla Track (4 Sasaran · 10m/45m/55m/90m · Tinggi 150cm)',
  KABAK: 'Qabaq / Kabak Track (100m · 3 Sasaran Tiang: Labu 15m, Pinang 50m, Labu 85m)',
  RAID_233: 'IHAA Raid 233 (Double + Angled Triple + Serial Triple · 99m)',
  TOWER_90: 'IHAA Tower 90 (Front / Side / Back Shot · 90m)',
  KOREAN_SERIAL: 'IHAA Korean Track (Single / Double / Serial · 90m)',
  HUNGARIAN: 'IHAA Hungarian Track (90m Multi-Arrow Continuous)',
  POLISH: 'IHAA Polish Hunt Track (Variasi Jarak & Sudut)',
  PORDASI_CIRCLE: 'Sirkuit Lokal / Nasional HBA',
  CUSTOM: 'Lintasan Kustom Organizer'
};

export const HBA_LOCAL_CLASS_LABELS: Record<HbaLocalClass, string> = {
  PEMULA_LOKAL: 'Kelas Pemula / Lokal (Walk / Trot / Canter Terkendali)',
  JUNIOR: 'Kelas Junior (U15 / U18)',
  PUTRI: 'Kelas Putri (Women Division)',
  AMATIR: 'Kelas Amatir (Standar Nasional Amateur)',
  PRO_UMUM: 'Kelas Profesional / Umum Open (Full Gallop)',
  NONE: 'Tanpa Klasifikasi Lokal (Murni IHAA)'
};

export const HBA_GAIT_LABELS: Record<HbaGaitType, string> = {
  WALK_OR_TROT_PEMULA: 'Walk / Trot (Pemula Lokal)',
  TROT_OR_CANTER: 'Trot / Canter Terkendali',
  CANTER: 'Canter (Lari Sedang Terkendali)',
  GALLOP: 'Gallop (Lari Kencang / Wajib)',
  FREE: 'Bebas (Sesuai Kemampuan Kuda)'
};

export const JEMPARING_POSTURE_LABELS: Record<'BERSILA_PUTRA' | 'BERSILA_BERSIMPUH_PUTRI' | 'BEBAS', string> = {
  BERSILA_PUTRA: 'Duduk Bersila (Putra)',
  BERSILA_BERSIMPUH_PUTRI: 'Duduk Bersila / Bersimpuh (Putri)',
  BEBAS: 'Duduk Fleksibel / Bebas'
};

export function getDefaultTraditionalTournamentConfig(): TraditionalTournamentConfig {
  return {
    divisions: ['GROUND'],
    defaultAuthority: 'FESPATI',
    hbaDefaultFramework: 'HYBRID',
    hbaDefaultLocalClass: 'AMATIR',
    includeGroundCategories: true,
    includeHbaCategories: false,
    includeJemparingCategories: false
  };
}

export function isHbaTargetType(targetType?: TargetType): boolean {
  return (
    targetType === TargetType.HBA_TARGET ||
    targetType === TargetType.HBA_ABILASA_7_5M ||
    targetType === TargetType.HBA_ABILASA_10M ||
    targetType === TargetType.HBA_SUPER_SEMAR
  );
}

export function getHbaTargetPointValues(
  targetType?: TargetType,
  hbaConfig?: Partial<HbaRuleEngineConfig> | null
): number[] {
  if (hbaConfig?.targetPointValues && hbaConfig.targetPointValues.length > 0) {
    return [...hbaConfig.targetPointValues].sort((a, b) => b - a);
  }
  if (targetType === TargetType.HBA_ABILASA_10M) return [7, 5, 3, 1];
  if (targetType === TargetType.HBA_ABILASA_7_5M || targetType === TargetType.HBA_SUPER_SEMAR) {
    return [5, 4, 3, 1];
  }
  return [5, 4, 3, 2, 1];
}

export function getDefaultHbaRuleConfig(
  trackType: HbaTrackType = 'PANCA_ABILASA',
  localClass: HbaLocalClass = 'AMATIR',
  framework: HbaFramework = 'HYBRID'
): HbaRuleEngineConfig {
  const isPemula = localClass === 'PEMULA_LOKAL';
  const isJunior = localClass === 'JUNIOR';
  const isPro = localClass === 'PRO_UMUM';

  if (trackType === 'PANCA_ABILASA') {
    return {
      framework,
      trackType: 'PANCA_ABILASA',
      localClass,
      gaitRequirement: isPemula ? 'TROT_OR_CANTER' : 'CANTER',
      trackLengthMeters: 90,
      parTimeSec: 17,
      maxTimeSec: 25,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 0,
      overtimePenaltyPerSec: 2,
      requireHitForTimeBonus: false,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 1],
      multiHitBonusPts: 0,
      multiHitMinHits: 5,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false,
      notes:
        'Lintasan 90m · Maks 5 panah · 5 Sasaran: T1 Belakang Bawah 0,5m (Abilasa40), T2 Depan 40m/7m, T3 Samping 45m, T4 Belakang 50m/7m, T5 Depan Kanan 3m sebelum finis (Abilasa80).'
    };
  }

  if (trackType === 'SUPER_SEMAR') {
    return {
      framework,
      trackType: 'SUPER_SEMAR',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: 90,
      parTimeSec: 16,
      maxTimeSec: 24,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 1],
      multiHitBonusPts: 0,
      multiHitMinHits: 3,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: true,
      allowNegativeScore: false,
      notes:
        'Tower Track 90m/60m · Variasi Double Shot (depan 40m & belakang 50m), Angled Triple Shot, & Triple Shot · Target 80x80cm (8m) / Bundar 80cm (7m), tinggi pusat 90cm (±10cm) · Anak panah tidak dibatasi selama di lintasan.'
    };
  }

  if (trackType === 'TABLA') {
    return {
      framework,
      trackType: 'TABLA',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: 90,
      parTimeSec: 16,
      maxTimeSec: 24,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 1],
      multiHitBonusPts: 0,
      multiHitMinHits: 4,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false,
      notes:
        '4 Sasaran: T1 (10m) & T4 (90m) berjarak 10m dari tepi lintasan; T2 (45m) & T3 (55m) berjarak 3m dari tepi lintasan · Tinggi pusat target 150cm (±5cm).'
    };
  }

  if (trackType === 'TOWER_90') {
    return {
      framework,
      trackType: 'TOWER_90',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: isPemula ? 70 : 90,
      parTimeSec: isPemula ? 20 : isJunior ? 17 : 15,
      maxTimeSec: isPemula ? 28 : 22,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: isPemula ? 0.5 : 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 2, 1],
      multiHitBonusPts: 3,
      multiHitMinHits: 3,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false
    };
  }

  if (trackType === 'KOREAN_SERIAL') {
    return {
      framework,
      trackType: 'KOREAN_SERIAL',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: 90,
      parTimeSec: isPemula ? 18 : 14,
      maxTimeSec: isPemula ? 26 : 20,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 2, 1],
      multiHitBonusPts: isPro ? 3 : 2,
      multiHitMinHits: 2,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false
    };
  }

  if (trackType === 'HUNGARIAN') {
    return {
      framework,
      trackType: 'HUNGARIAN',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: 90,
      parTimeSec: isPemula ? 22 : 16,
      maxTimeSec: isPemula ? 30 : 22,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [4, 3, 2],
      multiHitBonusPts: 0,
      multiHitMinHits: 2,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: true,
      allowNegativeScore: false
    };
  }

  if (trackType === 'POLISH') {
    return {
      framework,
      trackType: 'POLISH',
      localClass,
      gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
      trackLengthMeters: 150,
      parTimeSec: isPemula ? 28 : 22,
      maxTimeSec: isPemula ? 38 : 30,
      zeroOnOverMaxTime: false,
      timeBonusPerSec: 0.5,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 2, 1],
      multiHitBonusPts: 0,
      multiHitMinHits: 2,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false
    };
  }

  if (trackType === 'KABAK') {
    return {
      framework,
      trackType: 'KABAK',
      localClass,
      gaitRequirement: isPemula ? 'TROT_OR_CANTER' : 'CANTER',
      trackLengthMeters: 100,
      parTimeSec: isPemula ? 20 : 16,
      maxTimeSec: 26,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 3, 1],
      multiHitBonusPts: 0,
      multiHitMinHits: 2,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false,
      notes:
        'Lintasan 100m · 3 Sasaran Vertikal/Tiang: Labu Pertama (15m), Pinang (50m), dan Labu Kedua (85m).'
    };
  }

  if (trackType === 'PORDASI_CIRCLE') {
    return {
      framework: 'PO_PORDASI',
      trackType: 'PORDASI_CIRCLE',
      localClass,
      gaitRequirement: isPemula ? 'WALK_OR_TROT_PEMULA' : isJunior ? 'CANTER' : 'GALLOP',
      trackLengthMeters: isPemula ? 60 : 90,
      parTimeSec: isPemula ? 20 : isJunior ? 17 : 14,
      maxTimeSec: isPemula ? 28 : 22,
      zeroOnOverMaxTime: true,
      timeBonusPerSec: 1,
      overtimePenaltyPerSec: 1,
      requireHitForTimeBonus: true,
      minHitsForTimeBonus: 1,
      scaleTimeBonusByHitRatio: false,
      targetPointValues: [5, 4, 3, 2, 1],
      multiHitBonusPts: 2,
      multiHitMinHits: 2,
      gaitFaultPenaltyPts: 5,
      unlimitedArrows: false,
      allowNegativeScore: false
    };
  }

  // Default: RAID_233 (IHAA Standard + Standar Nasional HBA)
  return {
    framework,
    trackType: trackType === 'CUSTOM' ? 'CUSTOM' : 'RAID_233',
    localClass,
    gaitRequirement: isPemula ? 'CANTER' : 'GALLOP',
    trackLengthMeters: isPemula ? 70 : 99,
    parTimeSec: isPemula ? 20 : isJunior ? 17 : 14,
    maxTimeSec: isPemula ? 28 : 22,
    zeroOnOverMaxTime: true,
    timeBonusPerSec: 1,
    overtimePenaltyPerSec: 1,
    requireHitForTimeBonus: true,
    minHitsForTimeBonus: 1,
    scaleTimeBonusByHitRatio: false,
    targetPointValues: [5, 4, 3, 2, 1],
    multiHitBonusPts: 2,
    multiHitMinHits: 2,
    gaitFaultPenaltyPts: 5,
    unlimitedArrows: false,
    allowNegativeScore: false
  };
}

export function getDefaultJemparingRuleConfig(
  gender: 'PUTRA' | 'PUTRI' | 'BEBAS' | 'BERSILA_PUTRA' | 'BERSILA_BERSIMPUH_PUTRI' = 'PUTRA'
): JemparingRuleConfig {
  const posture: JemparingRuleConfig['posture'] =
    gender === 'PUTRI' || gender === 'BERSILA_BERSIMPUH_PUTRI'
      ? 'BERSILA_BERSIMPUH_PUTRI'
      : gender === 'PUTRA' || gender === 'BERSILA_PUTRA'
        ? 'BERSILA_PUTRA'
        : 'BEBAS';
  return {
    posture,
    moloPoints: 3,
    awakPoints: 1,
    minSandangHits: 2,
    sandangBonusPts: 0
  };
}

export interface HbaEvaluationResult {
  targetPoints: number;
  hitCount: number;
  arrowsShot: number;
  timeBonus: number;
  overtimePenalty: number;
  multiHitBonus: number;
  gaitPenalty: number;
  netTotal: number;
  isOverMaxTime: boolean;
  isBonusUnlocked: boolean;
  summaryText: string;
}

const roundScore2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Pure Modular HBA Rule-Engine Evaluator (IHAA Foundation + PO 13 PP PORDASI).
 * Evaluates a single run's target hits, run time, bonus gating, overtime penalty, and gait faults.
 */
export function evaluateHbaRunScore(
  arrows: (number | 'X' | 'M' | string | -1)[],
  runTimeSec: number | undefined | null,
  ruleConfig?: HbaRuleEngineConfig | null,
  options?: { gaitFaultCount?: number; applyMultiHitBonus?: boolean }
): HbaEvaluationResult {
  const cfg = ruleConfig || getDefaultHbaRuleConfig();
  const validArrows = (arrows || []).filter(v => v !== -1 && v !== '' && v !== undefined && v !== null);
  const maxPoint = cfg.targetPointValues?.length ? Math.max(...cfg.targetPointValues) : 5;

  let targetPoints = 0;
  let hitCount = 0;

  validArrows.forEach(val => {
    if (val === 'M' || val === 'm' || val === 0 || val === '0') return;
    if (val === 'X' || val === 'x') {
      targetPoints += maxPoint;
      hitCount += 1;
      return;
    }
    const numeric = Number(val);
    if (!isNaN(numeric) && numeric > 0) {
      targetPoints += numeric;
      hitCount += 1;
    }
  });

  const gaitFaultCount = Math.max(0, Number(options?.gaitFaultCount) || 0);
  const gaitPenalty = roundScore2(gaitFaultCount * (Number(cfg.gaitFaultPenaltyPts) || 0));

  const parsedTime = typeof runTimeSec === 'number' && !isNaN(runTimeSec) && runTimeSec > 0 ? runTimeSec : 0;
  const maxTime = Number(cfg.maxTimeSec) || 0;
  const parTime = Math.max(0.1, Number(cfg.parTimeSec) || 14);
  const isOverMaxTime = parsedTime > 0 && maxTime > 0 && parsedTime > maxTime;

  if (isOverMaxTime && cfg.zeroOnOverMaxTime) {
    return {
      targetPoints,
      hitCount,
      arrowsShot: validArrows.length,
      timeBonus: 0,
      overtimePenalty: 0,
      multiHitBonus: 0,
      gaitPenalty,
      netTotal: 0,
      isOverMaxTime: true,
      isBonusUnlocked: false,
      summaryText: `Over Max Time (${parsedTime.toFixed(1)}s > ${maxTime}s) -> Skor Run 0`
    };
  }

  const minHitsRequired = Math.max(1, Number(cfg.minHitsForTimeBonus) || 1);
  const isBonusUnlocked = !cfg.requireHitForTimeBonus || hitCount >= minHitsRequired;

  let timeBonus = 0;
  let overtimePenalty = 0;

  if (parsedTime > 0) {
    const diff = parTime - parsedTime;
    if (diff > 0) {
      if (isBonusUnlocked) {
        const baseBonus = diff * (Number(cfg.timeBonusPerSec) || 0);
        const ratio = cfg.scaleTimeBonusByHitRatio && validArrows.length > 0 ? hitCount / validArrows.length : 1;
        timeBonus = roundScore2(baseBonus * ratio);
      }
    } else if (diff < 0) {
      overtimePenalty = roundScore2(Math.abs(diff) * (Number(cfg.overtimePenaltyPerSec) || 0));
    }
  }

  const minMultiHits = Math.max(2, Number(cfg.multiHitMinHits) || 2);
  const multiHitEligible = options?.applyMultiHitBonus !== false && hitCount >= minMultiHits && (Number(cfg.multiHitBonusPts) || 0) > 0;
  const multiHitBonus = multiHitEligible ? roundScore2(Number(cfg.multiHitBonusPts) || 0) : 0;

  const rawTotal = targetPoints + timeBonus + multiHitBonus - overtimePenalty - gaitPenalty;
  const netTotal = cfg.allowNegativeScore ? roundScore2(rawTotal) : Math.max(0, roundScore2(rawTotal));

  const parts = [`Target ${targetPoints} pts (${hitCount} hit)`];
  if (parsedTime > 0) parts.push(`${parsedTime.toFixed(1)}s`);
  if (timeBonus > 0) parts.push(`+Time ${timeBonus}`);
  if (multiHitBonus > 0) parts.push(`+Sweep ${multiHitBonus}`);
  if (overtimePenalty > 0) parts.push(`-Over ${overtimePenalty}`);
  if (gaitPenalty > 0) parts.push(`-Gait ${gaitPenalty}`);

  return {
    targetPoints: roundScore2(targetPoints),
    hitCount,
    arrowsShot: validArrows.length,
    timeBonus,
    overtimePenalty,
    multiHitBonus,
    gaitPenalty,
    netTotal,
    isOverMaxTime,
    isBonusUnlocked,
    summaryText: parts.join(' • ')
  };
}

export interface JemparingEndEvaluation {
  moloCount: number;
  awakCount: number;
  sandangCount: number;
  sandangBonus: number;
  total: number;
}

export function evaluateJemparingEnd(
  arrows: (number | 'X' | 'M' | string | -1)[],
  cfg?: JemparingRuleConfig | null
): JemparingEndEvaluation {
  const moloPts = Number(cfg?.moloPoints) || 3;
  const awakPts = Number(cfg?.awakPoints) || 1;
  const minSandang = Math.max(2, Number(cfg?.minSandangHits) || 2);
  const sandangBonusPts = Number(cfg?.sandangBonusPts) || 0;

  let moloCount = 0;
  let awakCount = 0;

  (arrows || []).forEach(v => {
    if (v === -1 || v === 'M' || v === 'm' || v === 0 || v === '0') return;
    const num = v === 'X' ? moloPts : Number(v);
    if (isNaN(num) || num <= 0) return;
    if (num >= moloPts) {
      moloCount += 1;
    } else if (num >= awakPts) {
      awakCount += 1;
    }
  });

  const totalHits = moloCount + awakCount;
  const hasSandang = totalHits >= minSandang;
  const sandangCount = hasSandang ? 1 : 0;
  const sandangBonus = hasSandang ? sandangBonusPts : 0;
  const total = moloCount * moloPts + awakCount * awakPts + sandangBonus;

  return { moloCount, awakCount, sandangCount, sandangBonus, total };
}

/**
 * Generates editable FESPATI Ground Archery standard categories (U9 s/d Dewasa).
 * All generated categories have isModernLocked = false so organizers can edit freely.
 */
export function generateFespatiGroundCategoryConfigs(
  existingConfigs?: Partial<Record<string, CategoryConfig>>
): Record<string, CategoryConfig> {
  const presets: Array<{
    key: CategoryType;
    customName: string;
    distance: string;
    arrows: number;
    ends: number;
    targetType: TargetType;
    high1: string;
    high2: string;
  }> = [
    {
      key: CategoryType.U9_PUTRA,
      customName: 'U9 Putra (Ground)',
      distance: '10m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_5_RING,
      high1: '5',
      high2: '4'
    },
    {
      key: CategoryType.U9_PUTRI,
      customName: 'U9 Putri (Ground)',
      distance: '10m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_5_RING,
      high1: '5',
      high2: '4'
    },
    {
      key: CategoryType.U12_PUTRA,
      customName: 'U12 Putra (Ground)',
      distance: '15m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.TRADITIONAL_6_RING,
      high1: '6',
      high2: '5'
    },
    {
      key: CategoryType.U12_PUTRI,
      customName: 'U12 Putri (Ground)',
      distance: '15m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.TRADITIONAL_6_RING,
      high1: '6',
      high2: '5'
    },
    {
      key: CategoryType.U15_PUTRA,
      customName: 'U15 Putra (Ground)',
      distance: '20m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.TRADITIONAL_6_RING,
      high1: '6',
      high2: '5'
    },
    {
      key: CategoryType.U15_PUTRI,
      customName: 'U15 Putri (Ground)',
      distance: '20m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.TRADITIONAL_6_RING,
      high1: '6',
      high2: '5'
    },
    {
      key: CategoryType.U18_PUTRA,
      customName: 'U18 Putra (Ground)',
      distance: '30m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_MEGA_MENDUNG,
      high1: '10',
      high2: '9'
    },
    {
      key: CategoryType.U18_PUTRI,
      customName: 'U18 Putri (Ground)',
      distance: '30m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_MEGA_MENDUNG,
      high1: '10',
      high2: '9'
    },
    {
      key: CategoryType.ADULT_PUTRA,
      customName: 'Umum / Dewasa Putra (Ground)',
      distance: '40m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_MEGA_MENDUNG,
      high1: '10',
      high2: '9'
    },
    {
      key: CategoryType.ADULT_PUTRI,
      customName: 'Umum / Dewasa Putri (Ground)',
      distance: '30m',
      arrows: 6,
      ends: 6,
      targetType: TargetType.FACE_MEGA_MENDUNG,
      high1: '10',
      high2: '9'
    }
  ];

  const out: Record<string, CategoryConfig> = {};
  presets.forEach(p => {
    const prev = existingConfigs?.[p.key];
    const cleanPrevName = prev?.customName ? prev.customName.replace(/^FESPATI\s+/i, '') : '';
    out[p.key] = {
      registrationFee: prev?.registrationFee ?? 0,
      quota: prev?.quota,
      customName: cleanPrevName || p.customName,
      distance: prev?.distance || p.distance,
      arrows: prev?.arrows || p.arrows,
      ends: prev?.ends || p.ends,
      targetType: prev?.targetType || p.targetType,
      highestScore1: prev?.highestScore1 || p.high1,
      highestScore2: prev?.highestScore2 || p.high2,
      archeryMode: 'TRADITIONAL',
      isModernLocked: false,
      traditionalDivision: 'GROUND',
      ruleAuthority: 'Standar Tradisional',
      tournamentFlowMode: prev?.tournamentFlowMode || 'RANKING_POINTS_STAGE',
      h2hStartSize: prev?.h2hStartSize ?? 16,
      eliminationStages: prev?.eliminationStages ?? [],
      eliminationEnds: prev?.eliminationEnds ?? 2,
      eliminationArrows: prev?.eliminationArrows ?? 6,
      tieBreakMethod: prev?.tieBreakMethod || 'SHOOT_OFF',
      shootOffArrows: prev?.shootOffArrows || 1,
      scoringSystem: prev?.scoringSystem || 'SET_SYSTEM',
      matchEnds: prev?.matchEnds || 5,
      semifinalEnds: prev?.semifinalEnds || prev?.matchEnds || 5,
      finalEnds: prev?.finalEnds || prev?.matchEnds || 5,
      matchArrowsPerEnd: prev?.matchArrowsPerEnd || 3
    };
  });
  return out;
}

/**
 * Generates editable HBA (Horseback Archery) standard categories combining National HBA Styles & IHAA.
 */
export function generateHbaPresetCategoryConfigs(
  framework: HbaFramework = 'HYBRID',
  existingConfigs?: Partial<Record<string, CategoryConfig>>
): Record<string, CategoryConfig> {
  const presets: Array<{
    key: string;
    customName: string;
    trackType: HbaTrackType;
    localClass: HbaLocalClass;
    targetType: TargetType;
    pointValues?: number[];
    high1: string;
    high2: string;
    arrows: number;
    ends: number;
  }> = [
    {
      key: 'TR_HBA_PANCA_ABILASA_7_5M',
      customName: 'HBA Panca Abilasa 7.5m (Target 5-4-3-1)',
      trackType: 'PANCA_ABILASA',
      localClass: 'AMATIR',
      targetType: TargetType.HBA_ABILASA_7_5M,
      pointValues: [5, 4, 3, 1],
      high1: '5',
      high2: '4',
      arrows: 5,
      ends: 3
    },
    {
      key: 'TR_HBA_PANCA_ABILASA_10M',
      customName: 'HBA Panca Abilasa 10m (Target 7-5-3-1)',
      trackType: 'PANCA_ABILASA',
      localClass: 'PRO_UMUM',
      targetType: TargetType.HBA_ABILASA_10M,
      pointValues: [7, 5, 3, 1],
      high1: '7',
      high2: '5',
      arrows: 5,
      ends: 3
    },
    {
      key: 'TR_HBA_SUPER_SEMAR',
      customName: 'HBA Super Semar (Tower Track · Panah Bebas)',
      trackType: 'SUPER_SEMAR',
      localClass: 'PRO_UMUM',
      targetType: TargetType.HBA_SUPER_SEMAR,
      pointValues: [5, 4, 3, 1],
      high1: '5',
      high2: '4',
      arrows: 6,
      ends: 3
    },
    {
      key: 'TR_HBA_TABLA',
      customName: 'HBA Tabla (4 Sasaran · 10m/45m/55m/90m)',
      trackType: 'TABLA',
      localClass: 'AMATIR',
      targetType: TargetType.HBA_TARGET,
      pointValues: [5, 4, 3, 1],
      high1: '5',
      high2: '4',
      arrows: 4,
      ends: 3
    },
    {
      key: 'TR_HBA_QABAQ',
      customName: 'HBA Qabaq / Kabak (100m · Labu & Pinang)',
      trackType: 'KABAK',
      localClass: 'PRO_UMUM',
      targetType: TargetType.HBA_TARGET,
      pointValues: [5, 3, 1],
      high1: '5',
      high2: '3',
      arrows: 3,
      ends: 3
    },
    {
      key: 'TR_HBA_PEMULA_LOKAL',
      customName: 'HBA Pemula / Lokal (Sirkuit Nasional)',
      trackType: 'PORDASI_CIRCLE',
      localClass: 'PEMULA_LOKAL',
      targetType: TargetType.HBA_TARGET,
      high1: '5',
      high2: '4',
      arrows: 3,
      ends: 3
    },
    {
      key: 'TR_HBA_JUNIOR',
      customName: 'HBA Junior U18 (Tower Track)',
      trackType: 'TOWER_90',
      localClass: 'JUNIOR',
      targetType: TargetType.HBA_TARGET,
      high1: '5',
      high2: '4',
      arrows: 3,
      ends: 3
    },
    {
      key: 'TR_HBA_PUTRI',
      customName: 'HBA Putri (Women Track)',
      trackType: 'RAID_233',
      localClass: 'PUTRI',
      targetType: TargetType.HBA_TARGET,
      high1: '5',
      high2: '4',
      arrows: 3,
      ends: 3
    },
    {
      key: 'TR_HBA_KOREAN_SERIAL',
      customName: 'HBA Open — Korean Track (IHAA)',
      trackType: 'KOREAN_SERIAL',
      localClass: 'PRO_UMUM',
      targetType: TargetType.HBA_TARGET,
      high1: '5',
      high2: '4',
      arrows: 3,
      ends: 3
    }
  ];

  const out: Record<string, CategoryConfig> = {};
  presets.forEach(p => {
    const prev = existingConfigs?.[p.key];
    const defaultHba = getDefaultHbaRuleConfig(p.trackType, p.localClass, framework);
    if (p.pointValues) {
      defaultHba.targetPointValues = p.pointValues;
    }
    const trackLen = prev?.hbaConfig?.trackLengthMeters || defaultHba.trackLengthMeters || 90;
    const prevCleanName = prev?.customName
      ? prev.customName.replace(/\s*\([^)]*PORDASI[^)]*\)/gi, '').replace(/\bPORDASI\b/gi, 'Standar Nasional').trim()
      : '';
    out[p.key] = {
      registrationFee: prev?.registrationFee ?? 0,
      quota: prev?.quota,
      customName: prevCleanName || p.customName,
      distance: prev?.distance || `${trackLen}m Track`,
      arrows: prev?.arrows || p.arrows,
      ends: prev?.ends || p.ends,
      targetType: prev?.targetType || p.targetType,
      highestScore1: prev?.highestScore1 || p.high1,
      highestScore2: prev?.highestScore2 || p.high2,
      archeryMode: 'TRADITIONAL',
      isModernLocked: false,
      isCustom: false,
      traditionalDivision: 'HBA',
      ruleAuthority: framework === 'IHAA' ? 'IHAA' : framework === 'PO_PORDASI' ? 'Standar Nasional HBA' : 'Standar Nasional HBA + IHAA',
      hbaConfig: prev?.hbaConfig || defaultHba,
      tournamentFlowMode: 'RANKING_POINTS_STAGE',
      h2hStartSize: prev?.h2hStartSize ?? 0,
      eliminationStages: prev?.eliminationStages ?? [],
      tieBreakMethod: prev?.tieBreakMethod || 'SHOOT_OFF',
      shootOffArrows: prev?.shootOffArrows || 1,
      scoringSystem: 'TOTAL_SCORE',
      matchEnds: prev?.matchEnds || 3,
      semifinalEnds: prev?.semifinalEnds || prev?.matchEnds || 3,
      finalEnds: prev?.finalEnds || prev?.matchEnds || 3,
      matchArrowsPerEnd: prev?.matchArrowsPerEnd || p.arrows
    };
  });
  return out;
}

/**
 * Generates editable FESPATI Jemparing (Jemparingan Bandul) standard categories.
 */
export function generateFespatiJemparingCategoryConfigs(
  existingConfigs?: Partial<Record<string, CategoryConfig>>
): Record<string, CategoryConfig> {
  const presets: Array<{
    key: string;
    customName: string;
    distance: string;
    arrows: number;
    ends: number;
    gender: 'PUTRA' | 'PUTRI' | 'BEBAS';
  }> = [
    {
      key: 'TR_JMP_U12',
      customName: 'Jemparing U12 / Anak',
      distance: '10m',
      arrows: 4,
      ends: 10,
      gender: 'BEBAS'
    },
    {
      key: 'TR_JMP_U15_PUTRA',
      customName: 'Jemparing U15 Pelajar Putra',
      distance: '15m',
      arrows: 4,
      ends: 15,
      gender: 'PUTRA'
    },
    {
      key: 'TR_JMP_U15_PUTRI',
      customName: 'Jemparing U15 Pelajar Putri',
      distance: '15m',
      arrows: 4,
      ends: 15,
      gender: 'PUTRI'
    },
    {
      key: 'TR_JMP_DEWASA_PUTRA',
      customName: 'Jemparing Dewasa Putra',
      distance: '30m',
      arrows: 4,
      ends: 15,
      gender: 'PUTRA'
    },
    {
      key: 'TR_JMP_DEWASA_PUTRI',
      customName: 'Jemparing Dewasa Putri',
      distance: '25m',
      arrows: 4,
      ends: 15,
      gender: 'PUTRI'
    }
  ];

  const out: Record<string, CategoryConfig> = {};
  presets.forEach(p => {
    const prev = existingConfigs?.[p.key];
    const cleanPrevName = prev?.customName ? prev.customName.replace(/\bFESPATI\s+/gi, '') : '';
    out[p.key] = {
      registrationFee: prev?.registrationFee ?? 0,
      quota: prev?.quota,
      customName: cleanPrevName || p.customName,
      distance: prev?.distance || p.distance,
      arrows: prev?.arrows || p.arrows,
      ends: prev?.ends || p.ends,
      targetType: prev?.targetType || TargetType.BANDUL_JEMPARING,
      highestScore1: prev?.highestScore1 || 'Molo',
      highestScore2: prev?.highestScore2 || 'Awak',
      archeryMode: 'TRADITIONAL',
      isModernLocked: false,
      isCustom: false,
      traditionalDivision: 'JEMPARING',
      ruleAuthority: 'Standar Jemparingan',
      jemparingConfig: prev?.jemparingConfig || getDefaultJemparingRuleConfig(p.gender),
      tournamentFlowMode: prev?.tournamentFlowMode || 'RANKING_POINTS_STAGE',
      h2hStartSize: prev?.h2hStartSize ?? 0,
      eliminationStages: prev?.eliminationStages ?? [],
      tieBreakMethod: prev?.tieBreakMethod || 'SHOOT_OFF',
      shootOffArrows: prev?.shootOffArrows || 1,
      scoringSystem: 'TOTAL_SCORE',
      matchEnds: prev?.matchEnds || 5,
      semifinalEnds: prev?.semifinalEnds || prev?.matchEnds || 5,
      finalEnds: prev?.finalEnds || prev?.matchEnds || 5,
      matchArrowsPerEnd: prev?.matchArrowsPerEnd || 4
    };
  });
  return out;
}

export function generateTraditionalCategoryConfigs(
  conf: TraditionalTournamentConfig,
  existingConfigs?: Partial<Record<string, CategoryConfig>>
): Record<string, CategoryConfig> {
  const divs = conf.divisions?.length ? conf.divisions : ['GROUND'];
  const result: Record<string, CategoryConfig> = {};

  if (divs.includes('GROUND')) {
    Object.assign(result, generateFespatiGroundCategoryConfigs(existingConfigs));
  }
  if (divs.includes('HBA')) {
    Object.assign(
      result,
      generateHbaPresetCategoryConfigs(conf.hbaDefaultFramework || 'HYBRID', existingConfigs)
    );
  }
  if (divs.includes('JEMPARING')) {
    Object.assign(result, generateFespatiJemparingCategoryConfigs(existingConfigs));
  }

  return result;
}

export function inferTraditionalDivision(
  catKey: string,
  config?: Partial<CategoryConfig> | null
): TraditionalDivision {
  if (config?.traditionalDivision) return config.traditionalDivision;
  if (config?.targetType === TargetType.BANDUL_JEMPARING || config?.jemparingConfig || catKey.startsWith('TR_JMP_')) {
    return 'JEMPARING';
  }
  if (isHbaTargetType(config?.targetType) || config?.hbaConfig || catKey.startsWith('TR_HBA_')) {
    return 'HBA';
  }
  return 'GROUND';
}
