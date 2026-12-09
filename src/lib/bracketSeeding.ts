import { Archer, BracketPairingSystem, CategoryConfig, Match, RegistrationStatus, ScoreEntry, TargetType } from '../types';
import { buildModernWACategoryKey, getTeamMatchFormat } from './worldArcheryPresets';
import { getHbaTargetPointValues, isHbaTargetType } from './traditionalRuleEngine';

export interface RankedArcher extends Archer {
  total: number;
  sixes: number;
  fives: number;
}

export function computeArrowHighCounts(
  allArrows: (number | 'X' | 'M' | string)[],
  config?: Partial<CategoryConfig> | null
): { arrowSixes: number; arrowFives: number } {
  const isSmallTarget =
    config?.targetType === TargetType.PUTA || config?.targetType === TargetType.TRADITIONAL_PUTA;
  const isSixRing = config?.targetType === TargetType.TRADITIONAL_6_RING;
  const isFiveRing = config?.targetType === TargetType.FACE_5_RING;
  const isBandul =
    config?.targetType === TargetType.BANDUL_JEMPARING || config?.traditionalDivision === 'JEMPARING';
  const isHbaTarget =
    isHbaTargetType(config?.targetType) || config?.traditionalDivision === 'HBA';

  const moloPts = Number(config?.jemparingConfig?.moloPoints) || 3;
  const awakPts = Number(config?.jemparingConfig?.awakPoints) || 1;

  const h1 = config?.highestScore1;
  const h2 = config?.highestScore2;

  if (h1 || h2) {
    const matchMetric = (v: number | 'X' | 'M' | string, label?: string): boolean => {
      if (!label) return false;
      const normalized = label.trim().toLowerCase();
      if (normalized === '10+x') return v === 10 || v === 'X' || v === '10';
      if (normalized === 'x') return v === 'X';
      if (normalized.startsWith('molo')) return v === 'X' || Number(v) >= moloPts;
      if (normalized.startsWith('awak')) {
        const num = Number(v);
        return !isNaN(num) && num >= awakPts && num < moloPts;
      }
      const num = parseInt(label, 10);
      return !isNaN(num) ? Number(v) === num : false;
    };

    const arrowSixes = allArrows.filter(v => matchMetric(v, h1)).length;
    const arrowFives = allArrows.filter(v => matchMetric(v, h2)).length;
    return { arrowSixes, arrowFives };
  }

  if (isBandul) {
    return {
      arrowSixes: allArrows.filter(v => v === 'X' || Number(v) >= moloPts).length,
      arrowFives: allArrows.filter(v => {
        const num = Number(v);
        return !isNaN(num) && num >= awakPts && num < moloPts;
      }).length
    };
  }
  if (isHbaTarget) {
    const pts = getHbaTargetPointValues(config?.targetType, config?.hbaConfig);
    const top1 = pts[0] ?? 5;
    const top2 = pts[1] ?? Math.max(1, top1 - 1);
    return {
      arrowSixes: allArrows.filter(v => v === 'X' || Number(v) === top1).length,
      arrowFives: allArrows.filter(v => Number(v) === top2).length
    };
  }
  if (isSmallTarget) {
    return {
      arrowSixes: allArrows.filter(v => Number(v) === 2).length,
      arrowFives: allArrows.filter(v => Number(v) === 1).length
    };
  }
  if (isSixRing) {
    return {
      arrowSixes: allArrows.filter(v => Number(v) === 6).length,
      arrowFives: allArrows.filter(v => Number(v) === 5).length
    };
  }
  if (isFiveRing) {
    return {
      arrowSixes: allArrows.filter(v => Number(v) === 5).length,
      arrowFives: allArrows.filter(v => Number(v) === 4).length
    };
  }
  if (config?.targetType === TargetType.FACE_MEGA_MENDUNG) {
    return {
      arrowSixes: allArrows.filter(v => Number(v) === 10).length,
      arrowFives: allArrows.filter(v => Number(v) === 9).length
    };
  }
  return {
    arrowSixes: allArrows.filter(v => v === 'X' || Number(v) === 10 || Number(v) === 6).length,
    arrowFives: allArrows.filter(v => Number(v) === 9 || Number(v) === 5).length
  };
}

/**
 * Menghasilkan urutan nomor seed standar World Archery untuk ukuran bagan 2, 4, 8, 16, 32, 64.
 * Contoh:
 * - 4 besar -> [1, 4, 3, 2] => Match 1 (1 vs 4), Match 2 (3 vs 2)
 * - 8 besar -> [1, 8, 5, 4, 3, 6, 7, 2] => 1 & 2 berada di sisi berlawanan (bertemu di Final)
 */
export function getWorldArcherySeedOrder(size: number): number[] {
  let seeds = [1, 2];
  let currentSize = 2;
  while (currentSize < size) {
    currentSize *= 2;
    const next: number[] = [];
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const opp = currentSize + 1 - s;
      if (i % 2 === 0) {
        next.push(s, opp);
      } else {
        next.push(opp, s);
      }
    }
    seeds = next;
  }
  return seeds;
}

/**
 * Mengembalikan pasangan peringkat [seedA, seedB] untuk babak pertama ukuran bagan tertentu.
 * - Jika ukuran === 4 dan sistem = 'TOP4_1V2_3V4' => [[1, 2], [3, 4]] (Semifinal lalu Final)
 * - Untuk 8 Besar ke atas atau sistem 'WORLD_ARCHERY' => mengikuti aturan World Archery
 */
export function getSeedPairsForSize(
  size: number,
  pairingSystem: BracketPairingSystem = 'WORLD_ARCHERY'
): Array<[number, number]> {
  if (size === 4 && pairingSystem === 'TOP4_1V2_3V4') {
    return [
      [1, 2],
      [3, 4]
    ];
  }

  const order = getWorldArcherySeedOrder(size);
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < order.length; i += 2) {
    pairs.push([order[i], order[i + 1]]);
  }
  return pairs;
}

/**
 * Menghitung daftar peringkat atlet untuk penentuan posisi bagan eliminasi.
 * Jika ada babak penyaringan (ELIM_*) yang sudah memiliki skor > 0, gunakan sesi penyaringan terkecil tersebut;
 * jika belum ada, gunakan sesi kualifikasi (QUAL).
 */
export function buildRankedArchersForElimination(
  archersInCategory: Archer[],
  scoresList: ScoreEntry[] = [],
  config?: Partial<CategoryConfig> | null
): RankedArcher[] {
  let baseSession = 'QUAL';
  if (config?.eliminationStages && config.eliminationStages.length > 0) {
    const elimSizesAsc = Array.from(
      new Set(
        config.eliminationStages
          .map((s: any) => parseInt(String(s), 10))
          .filter((s: number) => !isNaN(s) && s > 0)
      )
    ).sort((a, b) => a - b);

    for (const stageSize of elimSizesAsc) {
      const stageSession = `ELIM_${stageSize}`;
      const hasStageScores = archersInCategory.some(archer =>
        scoresList.some(
          s =>
            String(s.archerId) === String(archer.id) &&
            getNormalizedScoreSession(s.sessionId) === stageSession &&
            !s.isDeleted &&
            (s.total || 0) > 0
        )
      );
      if (hasStageScores) {
        baseSession = stageSession;
        break;
      }
    }
  }

  return archersInCategory
    .map(archer => {
      const latestByEnd = new Map<number, ScoreEntry>();
      scoresList.forEach(s => {
        if (!s || s.isDeleted) return;
        if (String(s.archerId) !== String(archer.id)) return;
        if (getNormalizedScoreSession(s.sessionId) !== baseSession) return;
        const endIdx = Number(s.endIndex ?? 0);
        const prev = latestByEnd.get(endIdx);
        if (!prev || (s.lastUpdated || 0) >= (prev.lastUpdated || 0)) {
          latestByEnd.set(endIdx, s);
        }
      });

      const archerScores = Array.from(latestByEnd.values());
      const rawTotal = archerScores.reduce((acc, curr) => acc + (curr.total || 0), 0);
      const total = Math.round((rawTotal + Number.EPSILON) * 100) / 100;

      const manualSixes = archerScores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
      const manualFives = archerScores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

      const allArrows = archerScores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
      const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, config);

      const hasManualOnly = allArrows.length === 0 && archerScores.some(s => s.count6 !== undefined);
      const sixes = hasManualOnly ? manualSixes : (allArrows.length > 0 ? arrowSixes : manualSixes);
      const fives = hasManualOnly ? manualFives : (allArrows.length > 0 ? arrowFives : manualFives);

      return { ...archer, total, sixes, fives };
    })
    .filter(a => baseSession === 'QUAL' || a.total > 0)
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.sixes !== a.sixes) return b.sixes - a.sixes;
      return b.fives - a.fives;
    });
}

/**
 * Membangun daftar tim otomatis dari hasil kualifikasi individu (per Klub atau per Daerah)
 * jika kategori beregu dikonfigurasi sebagai AUTO_CLUB atau AUTO_REGION.
 */
export function buildAutoTeamsFromQualification(
  teamCategoryKey: string,
  teamConfig: Partial<CategoryConfig> | null | undefined,
  allArchers: Archer[],
  scoresList: ScoreEntry[] = []
): RankedArcher[] {
  const format = getTeamMatchFormat(teamCategoryKey, teamConfig);
  if (!format || !teamConfig?.waDivision || !teamConfig?.waAgeClass) return [];

  const sourceMode = teamConfig.waTeamSource;
  if (sourceMode !== 'AUTO_CLUB' && sourceMode !== 'AUTO_REGION') return [];

  const groupField = sourceMode === 'AUTO_REGION' ? 'region' : 'club';
  const division = teamConfig.waDivision;
  const ageClass = teamConfig.waAgeClass;

  const putraCatKey = buildModernWACategoryKey(division, ageClass, 'INDIVIDUAL_PUTRA');
  const putriCatKey = buildModernWACategoryKey(division, ageClass, 'INDIVIDUAL_PUTRI');

  const validArchers = (allArchers || []).filter(
    a => a && a.status !== RegistrationStatus.REJECTED
  );

  const scoreByArcherId = new Map<string, { total: number; sixes: number; fives: number }>();
  const rankPool = (list: Archer[]) => {
    const ranked = buildRankedArchersForElimination(list, scoresList, {
      ...teamConfig,
      eliminationStages: [],
      highestScore1: '10+X',
      highestScore2: 'X'
    });
    ranked.forEach(r => scoreByArcherId.set(r.id, { total: r.total, sixes: r.sixes, fives: r.fives }));
  };

  rankPool(validArchers.filter(a => String(a.category) === putraCatKey));
  rankPool(validArchers.filter(a => String(a.category) === putriCatKey));

  const normalizeGroup = (val?: string) => {
    const cleaned = (val || '').trim().replace(/\s+/g, ' ');
    if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'individu / bebas') return null;
    return { key: cleaned.toLowerCase(), label: cleaned.toUpperCase() };
  };

  const groups = new Map<string, { label: string; putra: RankedArcher[]; putri: RankedArcher[] }>();
  validArchers.forEach(a => {
    const cat = String(a.category);
    if (cat !== putraCatKey && cat !== putriCatKey) return;
    const grp = normalizeGroup(a[groupField]);
    if (!grp) return;

    if (!groups.has(grp.key)) {
      groups.set(grp.key, { label: grp.label, putra: [], putri: [] });
    }
    const stat = scoreByArcherId.get(a.id) || { total: 0, sixes: 0, fives: 0 };
    const rankedItem: RankedArcher = { ...a, ...stat };
    const entry = groups.get(grp.key)!;
    if (cat === putraCatKey) entry.putra.push(rankedItem);
    else entry.putri.push(rankedItem);
  });

  const teams: RankedArcher[] = [];
  const sortDesc = (a: RankedArcher, b: RankedArcher) => {
    if (b.total !== a.total) return b.total - a.total;
    if (b.sixes !== a.sixes) return b.sixes - a.sixes;
    return b.fives - a.fives;
  };

  groups.forEach((grp, grpKey) => {
    grp.putra.sort(sortDesc);
    grp.putri.sort(sortDesc);

    let selectedMembers: RankedArcher[] = [];
    if (format === 'TEAM_PUTRA') {
      if (grp.putra.length < 3) return;
      selectedMembers = grp.putra.slice(0, 3);
    } else if (format === 'TEAM_PUTRI') {
      if (grp.putri.length < 3) return;
      selectedMembers = grp.putri.slice(0, 3);
    } else if (format === 'MIXED_TEAM') {
      if (grp.putra.length < 1 || grp.putri.length < 1) return;
      selectedMembers = [grp.putra[0], grp.putri[0]];
    }

    if (selectedMembers.length === 0) return;

    const total = selectedMembers.reduce((s, m) => s + (m.total || 0), 0);
    const sixes = selectedMembers.reduce((s, m) => s + (m.sixes || 0), 0);
    const fives = selectedMembers.reduce((s, m) => s + (m.fives || 0), 0);

    teams.push({
      id: `autoteam_${teamCategoryKey}_${grpKey.replace(/[^a-z0-9]/g, '_')}`,
      name: `TIM ${grp.label}`,
      teamName: `TIM ${grp.label}`,
      isTeamEntry: true,
      teamMembers: selectedMembers.map(m => ({
        name: m.name,
        ktaNumber: m.ktaNumber,
        gender: String(m.category) === putriCatKey ? 'PUTRI' : 'PUTRA'
      })),
      email: '',
      club: sourceMode === 'AUTO_CLUB' ? grp.label : (selectedMembers[0]?.club || grp.label),
      region: sourceMode === 'AUTO_REGION' ? grp.label : (selectedMembers[0]?.region || grp.label),
      category: teamCategoryKey,
      status: RegistrationStatus.CONFIRMED,
      targetNo: 0,
      position: '',
      wave: 1,
      pin: '',
      total,
      sixes,
      fives
    });
  });

  return teams.sort(sortDesc);
}

/**
 * Resolves automatic BYEs in the opening round of a bracket when fewer archers exist than bracket slots.
 */
export function resolveBracketAutoByes(matches: Match[], activeCategory: string): Match[] {
  if (!matches || matches.length === 0) return matches;
  const maxRound = Math.max(...matches.map(m => parseInt(m.round, 10) || 0));
  if (maxRound < 4) return matches;

  let updated = [...matches];
  const openingMatches = updated.filter(m => parseInt(m.round, 10) === maxRound);

  openingMatches.forEach(m => {
    const hasA = Boolean(m.archerAId);
    const hasB = Boolean(m.archerBId);
    if (hasA !== hasB && !m.winnerId && m.scoreA === 0 && m.scoreB === 0) {
      const winnerId = hasA ? m.archerAId : m.archerBId;
      if (!winnerId) return;
      updated = updated.map(item =>
        item.id === m.id
          ? {
              ...item,
              winnerId,
              status: 'COMPLETED',
              tieBreakWinnerReason: 'BYE (Lolos Otomatis Standar World Archery)'
            }
          : item
      );
      const nextRound = maxRound / 2;
      if (nextRound >= 2) {
        const nextMatchNo = Math.ceil((m.matchNo || 1) / 2);
        const nextMatchId = `m-${activeCategory}-${nextRound}-${nextMatchNo}`;
        const isA = (m.matchNo || 1) % 2 !== 0;
        updated = updated.map(item =>
          item.id === nextMatchId
            ? isA
              ? { ...item, archerAId: winnerId }
              : { ...item, archerBId: winnerId }
            : item
        );
      }
    }
  });

  return updated;
}

/**
 * Mengisi otomatis archerAId & archerBId pada match yang masih menyimpan seedRankA/seedRankB
 * dan belum dimulai (skor 0-0 & belum ada pemenang).
 */
export function syncMatchesWithRankedArchers(
  matches: Match[],
  rankedArchers: RankedArcher[]
): { updatedMatches: Match[]; changed: boolean } {
  if (!matches || matches.length === 0) {
    return { updatedMatches: matches, changed: false };
  }

  const scoredArchers = rankedArchers.filter(a => (a.total || 0) > 0);
  if (scoredArchers.length === 0) {
    return { updatedMatches: matches, changed: false };
  }

  let changed = false;
  const updatedMatches = matches.map(m => {
    const isLocked = Boolean(m.winnerId) || m.scoreA > 0 || m.scoreB > 0 || Boolean(m.isShootOff);
    if (isLocked || (!m.seedRankA && !m.seedRankB)) {
      return m;
    }

    const resolvedA = m.seedRankA ? scoredArchers[m.seedRankA - 1]?.id : m.archerAId;
    const resolvedB = m.seedRankB ? scoredArchers[m.seedRankB - 1]?.id : m.archerBId;

    const nextA = m.seedRankA ? resolvedA : m.archerAId;
    const nextB = m.seedRankB ? resolvedB : m.archerBId;

    if (nextA !== m.archerAId || nextB !== m.archerBId) {
      changed = true;
      return {
        ...m,
        archerAId: nextA,
        archerBId: nextB
      };
    }
    return m;
  });

  return { updatedMatches, changed };
}

/**
 * Mengembalikan jumlah rambahan (ends) berdasarkan babak bagan:
 * - Semifinal (round === 4) -> semifinalEnds (fallback ke matchEnds / fallbackEnds)
 * - Final & Perebutan Juara 3 (round === 2 atau 1) -> finalEnds (fallback ke matchEnds / fallbackEnds)
 * - Babak Eliminasi awal (round >= 8) -> matchEnds (fallback ke fallbackEnds)
 */
export function getEndsForMatchRound(
  round: string | number | undefined,
  config?: Partial<CategoryConfig> | null,
  fallbackEnds = 5
): number {
  const elimEnds = Number(config?.matchEnds) > 0 ? Number(config!.matchEnds) : fallbackEnds;
  const r = parseInt(String(round ?? ''), 10);
  if (r === 4) {
    return Number(config?.semifinalEnds) > 0 ? Number(config!.semifinalEnds) : elimEnds;
  }
  if (r === 2 || r === 1) {
    return Number(config?.finalEnds) > 0 ? Number(config!.finalEnds) : elimEnds;
  }
  return elimEnds;
}

export interface CategoryScoringStage {
  sessionId: string;
  label: string;
  shortLabel: string;
  stageSize: number | null;
  ends: number;
  arrows: number;
}

export function getNormalizedScoreSession(sessionId?: string | number | null): string {
  if (!sessionId || sessionId === '1' || sessionId === '2' || sessionId === 1 || sessionId === 2) {
    return 'QUAL';
  }
  return String(sessionId);
}

export function getCategoryArrowsPerEnd(
  config?: Partial<CategoryConfig> | null,
  fallbackArrows = 6
): number {
  const rawArrows = Number(config?.arrows || 0);
  const rawEnds = Number(config?.ends || 0);
  if (rawArrows > 12 && rawEnds > 0) {
    return Math.max(1, Math.round(rawArrows / rawEnds));
  }
  if (rawArrows > 0) return rawArrows;
  if (Number(config?.eliminationArrows) > 0) return Number(config!.eliminationArrows);
  return Math.max(1, fallbackArrows);
}

export function getStageLabel(sessionId: string): { label: string; shortLabel: string; stageSize: number | null } {
  const norm = getNormalizedScoreSession(sessionId);
  if (norm === 'QUAL') {
    return { label: 'Kualifikasi', shortLabel: 'Kualifikasi', stageSize: null };
  }
  if (norm.startsWith('ELIM_')) {
    const size = parseInt(norm.replace('ELIM_', ''), 10);
    if (size === 2) {
      return { label: 'Final (Top 2)', shortLabel: 'Final', stageSize: 2 };
    }
    if (size === 4) {
      return { label: 'Semifinal (Top 4)', shortLabel: 'Semifinal', stageSize: 4 };
    }
    if (!isNaN(size) && size > 0) {
      return { label: `Eliminasi Top ${size}`, shortLabel: `Top ${size}`, stageSize: size };
    }
  }
  return { label: norm, shortLabel: norm, stageSize: null };
}

export function getCategoryScoringStages(
  config?: Partial<CategoryConfig> | null
): CategoryScoringStage[] {
  const qualEnds = Math.max(1, Number(config?.ends) || 6);
  const qualArrows = getCategoryArrowsPerEnd(config, 6);
  const stages: CategoryScoringStage[] = [
    {
      sessionId: 'QUAL',
      label: 'Kualifikasi',
      shortLabel: 'Kualifikasi',
      stageSize: null,
      ends: qualEnds,
      arrows: qualArrows
    }
  ];

  const elimSizes = Array.from(
    new Set(
      (config?.eliminationStages || [])
        .map((s: any) => parseInt(String(s), 10))
        .filter((s: number) => !isNaN(s) && s > 0)
    )
  ).sort((a, b) => b - a);

  const legacyFallbackEnds = Math.max(1, Number(config?.eliminationEnds) || 5);
  const stageArrows = getCategoryArrowsPerEnd(config, Math.max(1, Number(config?.eliminationArrows) || 6));

  elimSizes.forEach(size => {
    const sessionId = `ELIM_${size}`;
    const meta = getStageLabel(sessionId);
    stages.push({
      sessionId,
      label: meta.label,
      shortLabel: meta.shortLabel,
      stageSize: size,
      ends: getEndsForMatchRound(size, config, legacyFallbackEnds),
      arrows: stageArrows
    });
  });

  return stages;
}

export function buildRankedArchersForSession(
  archersInCategory: Archer[],
  scoresList: ScoreEntry[] = [],
  config?: Partial<CategoryConfig> | null,
  sessionId: string = 'QUAL'
): RankedArcher[] {
  const normTargetSession = getNormalizedScoreSession(sessionId);

  return archersInCategory
    .map(archer => {
      const latestByEnd = new Map<number, ScoreEntry>();
      scoresList.forEach(s => {
        if (!s || s.isDeleted) return;
        if (String(s.archerId) !== String(archer.id)) return;
        if (getNormalizedScoreSession(s.sessionId) !== normTargetSession) return;
        const endIdx = Number(s.endIndex ?? 0);
        const existing = latestByEnd.get(endIdx);
        if (!existing || (s.lastUpdated || 0) >= (existing.lastUpdated || 0)) {
          latestByEnd.set(endIdx, s);
        }
      });

      const archerScores = Array.from(latestByEnd.values());
      const total = archerScores.reduce((acc, curr) => acc + (curr.total || 0), 0);

      const manualSixes = archerScores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
      const manualFives = archerScores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

      const allArrows = archerScores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
      const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, config);

      const hasManualOnly = allArrows.length === 0 && archerScores.some(s => s.count6 !== undefined);
      const sixes = hasManualOnly ? manualSixes : (allArrows.length > 0 ? arrowSixes : manualSixes);
      const fives = hasManualOnly ? manualFives : (allArrows.length > 0 ? arrowFives : manualFives);

      return { ...archer, total, sixes, fives };
    })
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.sixes !== a.sixes) return b.sixes - a.sixes;
      return b.fives - a.fives;
    });
}

export function getStageParticipantsAndCompletion(
  archersInCategory: Archer[],
  scoresList: ScoreEntry[] = [],
  config?: Partial<CategoryConfig> | null,
  sessionId: string = 'QUAL',
  extraSavedScores: ScoreEntry[] = []
): {
  isComplete: boolean;
  completedArchersCount: number;
  totalArchersCount: number;
  stageArchers: Archer[];
  qualifiedIds: Set<string>;
  rankMap: Record<string, number>;
  hasPreviousStageScores: boolean;
} {
  const mergedMap = new Map<string, ScoreEntry>();
  [...scoresList, ...extraSavedScores].forEach(s => {
    if (!s || !s.archerId) return;
    const sess = getNormalizedScoreSession(s.sessionId);
    const key = `${s.archerId}_${sess}_${Number(s.endIndex ?? 0)}`;
    const prev = mergedMap.get(key);
    if (!prev || (s.lastUpdated || 0) >= (prev.lastUpdated || 0)) {
      mergedMap.set(key, s);
    }
  });
  const effectiveScores = Array.from(mergedMap.values());

  const stages = getCategoryScoringStages(config);
  const currentStageIdx = stages.findIndex(st => st.sessionId === sessionId);
  const currentStage = stages[currentStageIdx] || stages[0];
  const withTargets = archersInCategory.filter(a => Number(a.targetNo) > 0);
  const baseArchers = withTargets.length > 0 ? withTargets : archersInCategory;

  let stageArchers: Archer[] = baseArchers;
  const rankMap: Record<string, number> = {};
  let hasPreviousStageScores = false;

  if (currentStageIdx > 0 && currentStage.stageSize) {
    const prevStage = stages[currentStageIdx - 1];
    const rankedPrev = buildRankedArchersForSession(
      baseArchers,
      effectiveScores,
      config,
      prevStage.sessionId
    );
    const scoredPrev = rankedPrev.filter(a => (a.total || 0) > 0);
    hasPreviousStageScores = scoredPrev.length > 0;

    if (hasPreviousStageScores) {
      const qualifiers = scoredPrev.slice(0, currentStage.stageSize);
      qualifiers.forEach((a, idx) => {
        rankMap[a.id] = idx + 1;
      });
      stageArchers = qualifiers;
    }
  }

  const qualifiedIds = new Set(stageArchers.map(a => a.id));
  const requiredEnds = currentStage.ends;

  let completedArchersCount = 0;
  stageArchers.forEach(archer => {
    const completedEnds = new Set<number>();
    effectiveScores.forEach(s => {
      if (s.isDeleted) return;
      if (String(s.archerId) !== String(archer.id)) return;
      if (getNormalizedScoreSession(s.sessionId) !== currentStage.sessionId) return;
      const endIdx = Number(s.endIndex);
      if (!isNaN(endIdx) && endIdx >= 0 && endIdx < requiredEnds) {
        completedEnds.add(endIdx);
      }
    });
    if (completedEnds.size >= requiredEnds) {
      completedArchersCount += 1;
    }
  });

  const totalArchersCount = stageArchers.length;
  const isComplete = totalArchersCount > 0 && completedArchersCount >= totalArchersCount;

  return {
    isComplete,
    completedArchersCount,
    totalArchersCount,
    stageArchers,
    qualifiedIds,
    rankMap,
    hasPreviousStageScores
  };
}

export interface CategoryPodiumResolution {
  source: 'Babak Aduan' | 'Eliminasi Perangkingan' | 'Kualifikasi';
  stageSessionId: string;
  stageLabel: string;
  finalStandings: RankedArcher[];
  scoreByArcherId: Record<string, number>;
  goldId?: string;
  silverId?: string;
  bronzeId?: string;
  fourthId?: string;
}

/**
 * Menentukan Juara 1-4 dan klasemen akhir untuk kategori:
 * 1) Jika terdapat match Babak Aduan (Final / Bronze) yang selesai -> gunakan hasil Aduan (H2H).
 * 2) Jika tidak ada match Aduan selesai -> gunakan tahap eliminasi perangkingan terakhir (ELIM_*)
 *    yang sudah memiliki skor > 0 (mengisi peringkat 3/4 dari tahap sebelumnya bila finalis < 4).
 * 3) Jika belum ada skor ELIM_* -> gunakan peringkat Kualifikasi (QUAL).
 */
export function resolveCategoryPodiumAndFinalStandings(
  archersInCategory: Archer[],
  scoresList: ScoreEntry[] = [],
  matchesInCategory: Match[] = [],
  config?: Partial<CategoryConfig> | null,
  precomputedQualRanked?: RankedArcher[]
): CategoryPodiumResolution {
  const qualRanked =
    precomputedQualRanked && precomputedQualRanked.length > 0
      ? precomputedQualRanked
      : buildRankedArchersForSession(archersInCategory, scoresList, config, 'QUAL');

  const qualScoreMap: Record<string, number> = {};
  qualRanked.forEach(a => {
    qualScoreMap[a.id] = a.total || 0;
  });

  const finalMatch = matchesInCategory.find(
    m => m.round === '2' && (m.status === 'COMPLETED' || Boolean(m.winnerId))
  );
  const bronzeMatch = matchesInCategory.find(
    m => m.round === '1' && (m.status === 'COMPLETED' || Boolean(m.winnerId))
  );

  if (finalMatch?.winnerId || bronzeMatch?.winnerId) {
    const goldId = finalMatch?.winnerId;
    const silverId = finalMatch?.winnerId
      ? (finalMatch.winnerId === finalMatch.archerAId ? finalMatch.archerBId : finalMatch.archerAId)
      : undefined;
    const bronzeId = bronzeMatch?.winnerId;
    const fourthId = bronzeMatch?.winnerId
      ? (bronzeMatch.winnerId === bronzeMatch.archerAId ? bronzeMatch.archerBId : bronzeMatch.archerAId)
      : undefined;

    return {
      source: 'Babak Aduan',
      stageSessionId: 'BRACKET',
      stageLabel: 'Babak Aduan (H2H)',
      finalStandings: qualRanked,
      scoreByArcherId: qualScoreMap,
      goldId,
      silverId,
      bronzeId,
      fourthId
    };
  }

  const stages = getCategoryScoringStages(config);
  const stageRankings = stages.map((st, idx) => {
    const ranked =
      idx === 0 && precomputedQualRanked && precomputedQualRanked.length > 0
        ? precomputedQualRanked
        : buildRankedArchersForSession(archersInCategory, scoresList, config, st.sessionId);
    const scored = ranked.filter(a => (a.total || 0) > 0);
    return { stage: st, ranked, scored };
  });

  // Pilih tahap terakhir (paling kecil / paling akhir) yang sudah memiliki skor > 0
  let latestIdx = 0;
  for (let i = stageRankings.length - 1; i >= 1; i--) {
    if (stageRankings[i].scored.length > 0) {
      latestIdx = i;
      break;
    }
  }

  const latest = stageRankings[latestIdx];
  const primaryScored = latest.scored;

  // Bangun klasemen akhir berjenjang: utamakan atlet dari tahap paling akhir yang ia capai,
  // lalu isi sisa peringkat (misal Juara 3 & 4 ketika tahap akhir adalah Top 2) dari tahap sebelumnya.
  const combinedStandings: RankedArcher[] = [];
  const seenIds = new Set<string>();
  const scoreByArcherId: Record<string, number> = {};

  for (let i = latestIdx; i >= 0; i--) {
    const pool = i === 0 ? stageRankings[0].ranked : stageRankings[i].scored;
    pool.forEach(item => {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        combinedStandings.push(item);
        scoreByArcherId[item.id] = item.total || 0;
      }
    });
  }

  const goldId = primaryScored[0]?.id;
  const silverId = primaryScored[1]?.id;

  // Untuk Juara 3 & 4, ambil dari tahap terbaru jika ada >= 3/4 peserta, atau fallback ke combinedStandings (dari tahap sebelumnya)
  const podiumPool = combinedStandings.filter(a => (a.total || 0) > 0);
  const bronzeId = podiumPool[2]?.id;
  const fourthId = podiumPool[3]?.id;

  const isElimRanking = latestIdx > 0 && latest.stage.sessionId.startsWith('ELIM_');

  return {
    source: isElimRanking ? 'Eliminasi Perangkingan' : 'Kualifikasi',
    stageSessionId: latest.stage.sessionId,
    stageLabel: latest.stage.label,
    finalStandings: combinedStandings,
    scoreByArcherId,
    goldId,
    silverId,
    bronzeId,
    fourthId
  };
}


