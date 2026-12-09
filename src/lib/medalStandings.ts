import { ArcheryEvent, Archer, CategoryType, Match } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { findCategoryConfig } from './firestoreUtils';
import {
  buildAutoTeamsFromQualification,
  resolveCategoryPodiumAndFinalStandings
} from './bracketSeeding';

export type MedalGroupingMode = 'REGION' | 'CLUB';
export type MedalType = 'GOLD' | 'SILVER' | 'BRONZE';

export interface MedalWinnerDetail {
  category: string;
  categoryLabel: string;
  medal: MedalType;
  medalLabel: 'Emas' | 'Perak' | 'Perunggu';
  rank: 1 | 2 | 3;
  archerId: string;
  archerName: string;
  club: string;
  region: string;
  score: number;
  source: 'Babak Aduan' | 'Eliminasi Perangkingan' | 'Kualifikasi';
}

export interface ContingentMedalStanding {
  key: string;
  name: string;
  isUnspecified: boolean;
  rank: number;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  medals: MedalWinnerDetail[];
}

export interface MedalStandingsSummary {
  standings: ContingentMedalStanding[];
  allMedals: MedalWinnerDetail[];
  totalGold: number;
  totalSilver: number;
  totalBronze: number;
  totalMedals: number;
  categoryCountWithMedals: number;
  availableCategories: { key: string; label: string }[];
  missingGroupValueCount: number;
}

const normalizeContingentName = (raw?: string): { key: string; display: string; isUnspecified: boolean } => {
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

export function computeMedalStandings(
  event: ArcheryEvent,
  mode: MedalGroupingMode = 'REGION',
  categoryFilter: string = 'ALL'
): MedalStandingsSummary {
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
      region: (a.region && a.region.trim()) ? a.region : prev?.region
    });
  });

  const activeArchers = Array.from(mergedMap.values());
  const scoresList = event.scores || [];
  const matchesMap = (event.matches || {}) as Record<string, Match[]>;

  const configuredCats = event.settings?.categoryConfigs
    ? Object.keys(event.settings.categoryConfigs).filter(c => c !== CategoryType.OFFICIAL)
    : [];
  const archerCats = Array.from(
    new Set(activeArchers.map(a => String(a.category)).filter(c => c && c !== CategoryType.OFFICIAL))
  );
  const categoryKeys = sortCategoriesByAge(
    Array.from(new Set([...configuredCats, ...archerCats])),
    event.settings?.categoryConfigs
  );

  const availableCategories = categoryKeys.map(cat => ({
    key: cat,
    label: getCategoryDisplayName(cat, event.settings?.categoryConfigs) || CATEGORY_LABELS[cat] || cat
  }));

  const targetCategoryKeys = categoryFilter === 'ALL'
    ? categoryKeys
    : categoryKeys.filter(c => c === categoryFilter);

  const allMedals: MedalWinnerDetail[] = [];
  const categoriesWithMedals = new Set<string>();

  targetCategoryKeys.forEach(cat => {
    const catConfig = findCategoryConfig(cat, event.settings?.categoryConfigs);
    const catLabel = getCategoryDisplayName(cat, event.settings?.categoryConfigs) || CATEGORY_LABELS[cat] || cat;
    const catArchers = activeArchers.filter(a => String(a.category) === cat);

    const isAutoTeam =
      catArchers.length === 0 &&
      (catConfig?.waTeamSource === 'AUTO_CLUB' || catConfig?.waTeamSource === 'AUTO_REGION');

    const autoTeams = isAutoTeam
      ? buildAutoTeamsFromQualification(cat, catConfig, activeArchers, scoresList)
      : undefined;

    const catMatches = matchesMap[cat] || [];
    const podium = resolveCategoryPodiumAndFinalStandings(
      isAutoTeam ? (autoTeams || []) : catArchers,
      scoresList,
      catMatches,
      catConfig,
      autoTeams
    );

    const podiumDefs: { rank: 1 | 2 | 3; medal: MedalType; medalLabel: 'Emas' | 'Perak' | 'Perunggu'; id?: string }[] = [
      { rank: 1, medal: 'GOLD', medalLabel: 'Emas', id: podium.goldId },
      { rank: 2, medal: 'SILVER', medalLabel: 'Perak', id: podium.silverId },
      { rank: 3, medal: 'BRONZE', medalLabel: 'Perunggu', id: podium.bronzeId }
    ];

    podiumDefs.forEach(p => {
      if (!p.id) return;
      const found = podium.finalStandings.find(a => a.id === p.id) || catArchers.find(a => a.id === p.id);
      if (!found) return;

      categoriesWithMedals.add(cat);
      allMedals.push({
        category: cat,
        categoryLabel: catLabel,
        medal: p.medal,
        medalLabel: p.medalLabel,
        rank: p.rank,
        archerId: found.id,
        archerName: found.name,
        club: (found.club || '').trim() || '-',
        region: (found.region || '').trim() || '-',
        score: podium.scoreByArcherId[found.id] ?? (found as any).total ?? 0,
        source: podium.source
      });
    });
  });

  const groupMap = new Map<string, ContingentMedalStanding>();
  let missingGroupValueCount = 0;

  allMedals.forEach(item => {
    const rawGroupVal = mode === 'REGION' ? item.region : item.club;
    const norm = normalizeContingentName(rawGroupVal);
    if (norm.isUnspecified) missingGroupValueCount += 1;

    let entry = groupMap.get(norm.key);
    if (!entry) {
      entry = {
        key: norm.key,
        name: norm.display,
        isUnspecified: norm.isUnspecified,
        rank: 0,
        gold: 0,
        silver: 0,
        bronze: 0,
        total: 0,
        medals: []
      };
      groupMap.set(norm.key, entry);
    }

    if (item.medal === 'GOLD') entry.gold += 1;
    else if (item.medal === 'SILVER') entry.silver += 1;
    else if (item.medal === 'BRONZE') entry.bronze += 1;

    entry.total += 1;
    entry.medals.push(item);
  });

  const medalOrder: Record<MedalType, number> = { GOLD: 1, SILVER: 2, BRONZE: 3 };

  const sortedStandings = Array.from(groupMap.values())
    .map(entry => ({
      ...entry,
      medals: [...entry.medals].sort((a, b) => {
        if (medalOrder[a.medal] !== medalOrder[b.medal]) {
          return medalOrder[a.medal] - medalOrder[b.medal];
        }
        return a.categoryLabel.localeCompare(b.categoryLabel, 'id');
      })
    }))
    .sort((a, b) => {
      if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
      if (b.gold !== a.gold) return b.gold - a.gold;
      if (b.silver !== a.silver) return b.silver - a.silver;
      if (b.bronze !== a.bronze) return b.bronze - a.bronze;
      if (b.total !== a.total) return b.total - a.total;
      return a.name.localeCompare(b.name, 'id');
    });

  // Assign Olympic-style rank (shared rank when Gold, Silver, Bronze counts match)
  let currentRank = 0;
  let lastKey = '';
  sortedStandings.forEach((item, index) => {
    const sig = `${item.gold}-${item.silver}-${item.bronze}`;
    if (index === 0 || sig !== lastKey) {
      currentRank = index + 1;
      lastKey = sig;
    }
    item.rank = currentRank;
  });

  const totalGold = allMedals.filter(m => m.medal === 'GOLD').length;
  const totalSilver = allMedals.filter(m => m.medal === 'SILVER').length;
  const totalBronze = allMedals.filter(m => m.medal === 'BRONZE').length;

  return {
    standings: sortedStandings,
    allMedals,
    totalGold,
    totalSilver,
    totalBronze,
    totalMedals: allMedals.length,
    categoryCountWithMedals: categoriesWithMedals.size,
    availableCategories,
    missingGroupValueCount
  };
}
