import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, Target, CheckCircle2, ChevronRight, ChevronLeft, 
  Save, User, Zap, Hash, Trophy, Keyboard, Search, X, Trash2,
  ScanLine, Lock, ShieldCheck, ChevronsLeft, ChevronsRight,
  Info, RotateCcw, Check, Sparkles, Monitor, Maximize2, Minimize2,
  Sliders, SlidersHorizontal, Swords, Plus, Eye
} from 'lucide-react';
import { ArcheryEvent, ScoreEntry, Archer, CategoryType, TargetType, ScoreLog, ScorerAccess, CategoryConfig } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { findCategoryConfig } from '../lib/firestoreUtils';
import {
  computeArrowHighCounts,
  getCategoryArrowsPerEnd,
  getCategoryScoringStages,
  getEndsForMatchRound,
  getNormalizedScoreSession,
  getStageParticipantsAndCompletion
} from '../lib/bracketSeeding';
import {
  evaluateHbaRunScore,
  evaluateJemparingEnd,
  getHbaTargetPointValues,
  isHbaTargetType
} from '../lib/traditionalRuleEngine';
import TargetFaceSvg from './TargetFaceSvg';
import { sortArrowsDescending } from '../lib/scoreSorting';
import QRScanner from './QRScanner';

interface Props {
  event: ArcheryEvent;
  currentScorer?: ScorerAccess | null;
  onSaveScore: (score: ScoreEntry | ScoreEntry[], log?: ScoreLog | ScoreLog[]) => void;
  onBack: () => void;
  onOpenElimination?: (category: string) => void;
}

export type ArrowVal = number | 'X' | 'M' | -1;

interface ArcherScoreState {
  arrows: ArrowVal[];
  total: number;
  count6: number;
  count5: number;
  isManualTotal?: boolean;
  runTimeSec?: number;
  gaitFaultCount?: number;
}

export function getScoreTimestamp(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val.seconds !== undefined) {
    return val.seconds * 1000 + (val.nanoseconds ? val.nanoseconds / 1e6 : 0);
  }
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return isNaN(t) ? 0 : t;
  }
  return 0;
}

/**
 * Styling helper strictly adhering to saved Face Target colors:
 * - World Archery 10-Ring: Gold (X, 10, 9), Red (8, 7), Blue (6, 5), Black (4, 3), White (2, 1), Green (M)
 * - Puta / Traditional Puta: Maroon (2 - Hit), Yellow/Gold (1 - Poin), Dark (M - Miss)
 * - Traditional 6-Ring: Gold (6, 5, 4), Red (3), White (2), Blue (1), Dark (M)
 * - Face 5-Ring (U9/U12): Gold (5), Red (4), Blue (3), Black (2), White (1), Green (M)
 */
export function getArrowTargetStyle(val: number | 'X' | 'M' | string | -1, targetType?: TargetType) {
  if (val === -1 || val === '' || val === undefined) {
    return {
      bg: 'bg-white',
      text: 'text-slate-300',
      border: 'border-slate-200 border-dashed',
      label: '-'
    };
  }

  // 0. BANDUL JEMPARING & HBA TARGET
  if (targetType === TargetType.BANDUL_JEMPARING) {
    const num = Number(val);
    if (val === 'X' || num >= 3) {
      return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-800', label: String(val === 'X' ? 3 : val) };
    }
    if (num >= 1) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-400', label: String(val) };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  if (targetType === TargetType.HBA_ABILASA_10M) {
    const num = Number(val);
    if (val === 'X' || num === 7) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-900', label: String(val) };
    }
    if (num === 5) {
      return { bg: 'bg-sky-400', text: 'text-slate-950', border: 'border-sky-600', label: '5' };
    }
    if (num === 3) {
      return { bg: 'bg-[#17427A]', text: 'text-white', border: 'border-slate-950', label: '3' };
    }
    if (num === 1) {
      return { bg: 'bg-slate-50', text: 'text-slate-900', border: 'border-slate-400', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  if (targetType === TargetType.HBA_ABILASA_7_5M || targetType === TargetType.HBA_SUPER_SEMAR) {
    const num = Number(val);
    if (val === 'X' || num === 5) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-900', label: String(val) };
    }
    if (num === 4) {
      return { bg: 'bg-sky-400', text: 'text-slate-950', border: 'border-sky-600', label: '4' };
    }
    if (num === 3) {
      return { bg: 'bg-[#17427A]', text: 'text-white', border: 'border-slate-950', label: '3' };
    }
    if (num === 1) {
      return { bg: 'bg-slate-50', text: 'text-slate-900', border: 'border-slate-400', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  if (isHbaTargetType(targetType)) {
    const num = Number(val);
    if (val === 'X' || num >= 7) {
      return { bg: 'bg-amber-400', text: 'text-slate-950', border: 'border-amber-600', label: String(val) };
    }
    if (num === 5) {
      return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-600', label: '5' };
    }
    if (num === 4) {
      return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700', label: '4' };
    }
    if (num === 3) {
      return { bg: 'bg-blue-600', text: 'text-white', border: 'border-blue-700', label: '3' };
    }
    if (num === 2) {
      return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: '2' };
    }
    if (num === 1) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-300', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 1A. RING PUTA TRADISIONAL (Pusat 2 Putih-Emas, Luar 1 Maroon)
  if (targetType === TargetType.TRADITIONAL_PUTA) {
    if (val === 2 || val === '2') {
      return { bg: 'bg-white', text: 'text-[#6d222d]', border: 'border-amber-400', label: '2' };
    }
    if (val === 1 || val === '1') {
      return { bg: 'bg-[#6d222d]', text: 'text-white', border: 'border-[#4a151c]', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 1B. PUTA OTTOMAN / TURKEY (Rosette Pusat 2, Perisai Kulit 1)
  if (targetType === TargetType.PUTA) {
    if (val === 2 || val === '2') {
      return { bg: 'bg-amber-100', text: 'text-slate-950', border: 'border-slate-800', label: '2' };
    }
    if (val === 1 || val === '1') {
      return { bg: 'bg-amber-700', text: 'text-white', border: 'border-amber-900', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 2. TRADITIONAL 6-RING (6-4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)
  if (targetType === TargetType.TRADITIONAL_6_RING) {
    const num = Number(val);
    if (num === 6 || num === 5 || num === 4) {
      return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-600', label: String(num) };
    }
    if (num === 3) {
      return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700', label: '3' };
    }
    if (num === 2) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-300', label: '2' };
    }
    if (num === 1) {
      return { bg: 'bg-sky-400', text: 'text-slate-950', border: 'border-sky-600', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 3. FACE 5-RING TRADISIONAL (5-4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)
  if (targetType === TargetType.FACE_5_RING) {
    const num = Number(val);
    if (num === 5 || num === 4) {
      return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-600', label: String(num) };
    }
    if (num === 3) {
      return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700', label: '3' };
    }
    if (num === 2) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-300', label: '2' };
    }
    if (num === 1) {
      return { bg: 'bg-sky-400', text: 'text-slate-950', border: 'border-sky-600', label: '1' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 4. FACE MEGA MENDUNG (100x100cm)
  // Spot Atas: 10 (Kuning), 9 (Merah), 8 (Putih), 7 (Biru Muda)
  // Spot Bawah: 6 (Kuning), 5 (Merah), 4 (Putih), 3 (Biru Muda)
  // Kontur Luar: 2 (Biru Tua/Navy)
  // Lingkaran Luar 100cm: 1 (Putih)
  // Luar Target: M (Hitam)
  if (targetType === TargetType.FACE_MEGA_MENDUNG) {
    if (val === 'X') {
      return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-500', label: 'X' };
    }
    const num = Number(val);
    if (num === 10 || num === 6) {
      return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-500', label: String(num) };
    }
    if (num === 9 || num === 5) {
      return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700', label: String(num) };
    }
    if (num === 8 || num === 4 || num === 1) {
      return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-400', label: String(num) };
    }
    if (num === 7 || num === 3) {
      return { bg: 'bg-sky-400', text: 'text-slate-950', border: 'border-sky-600', label: String(num) };
    }
    if (num === 2) {
      return { bg: 'bg-blue-900', text: 'text-white', border: 'border-blue-950', label: '2' };
    }
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: 'M' };
  }

  // 5. STANDARD 10-RING FACE (FACE_122, FACE_80, FACE_60, FACE_40, FACE_3X20, STANDARD)
  if (val === 'X' || val === 10 || val === '10' || val === 9 || val === '9') {
    return { bg: 'bg-yellow-400', text: 'text-slate-900', border: 'border-yellow-500', label: String(val) };
  }
  if (val === 8 || val === '8' || val === 7 || val === '7') {
    return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700', label: String(val) };
  }
  if (val === 6 || val === '6' || val === 5 || val === '5') {
    return { bg: 'bg-blue-600', text: 'text-white', border: 'border-blue-700', label: String(val) };
  }
  if (val === 4 || val === '4' || val === 3 || val === '3') {
    return { bg: 'bg-slate-900', text: 'text-white', border: 'border-slate-700', label: String(val) };
  }
  if (val === 2 || val === '2' || val === 1 || val === '1') {
    return { bg: 'bg-white', text: 'text-slate-900', border: 'border-slate-300', label: String(val) };
  }
  return { bg: 'bg-emerald-800', text: 'text-white', border: 'border-emerald-950', label: 'M' };
}

/**
 * Helper to calculate total, 10s/6s, and 9s/5s based on target type
 */
function calculateEndSummary(
  arrows: ArrowVal[],
  targetType?: TargetType,
  catConfig?: CategoryConfig | null,
  runTimeSec?: number,
  gaitFaultCount?: number
) {
  const validArrows = arrows.filter(v => v !== -1);
  const { arrowSixes: count6, arrowFives: count5 } = computeArrowHighCounts(validArrows, catConfig);

  if (isHbaTargetType(targetType) || catConfig?.traditionalDivision === 'HBA') {
    const hba = evaluateHbaRunScore(arrows, runTimeSec, catConfig?.hbaConfig, { gaitFaultCount });
    return { total: hba.netTotal, count6, count5 };
  }

  if (targetType === TargetType.BANDUL_JEMPARING || catConfig?.traditionalDivision === 'JEMPARING') {
    const jemp = evaluateJemparingEnd(arrows, catConfig?.jemparingConfig);
    return { total: jemp.total, count6, count5 };
  }

  let maxVal = 10;
  if (targetType === TargetType.PUTA || targetType === TargetType.TRADITIONAL_PUTA) {
    maxVal = 2;
  } else if (targetType === TargetType.TRADITIONAL_6_RING) {
    maxVal = 6;
  } else if (targetType === TargetType.FACE_5_RING) {
    maxVal = 5;
  }

  let total = 0;
  arrows.forEach(v => {
    if (v === -1 || v === 'M' || v === 0) return;
    const num = v === 'X' ? maxVal : Number(v);
    total += isNaN(num) ? 0 : num;
  });

  return { total, count6, count5 };
}

/**
 * Keypad options per target type
 */
function getKeypadOptions(targetType?: TargetType, catConfig?: CategoryConfig | null): (number | 'X' | 'M')[] {
  if (targetType === TargetType.BANDUL_JEMPARING) {
    const moloPts = Number(catConfig?.jemparingConfig?.moloPoints) || 3;
    const awakPts = Number(catConfig?.jemparingConfig?.awakPoints) || 1;
    return [moloPts, awakPts, 'M'];
  }
  if (isHbaTargetType(targetType) || catConfig?.traditionalDivision === 'HBA') {
    const pts = getHbaTargetPointValues(targetType, catConfig?.hbaConfig);
    return [...pts, 'M'];
  }
  if (targetType === TargetType.PUTA || targetType === TargetType.TRADITIONAL_PUTA) {
    return [2, 1, 'M'];
  }
  if (targetType === TargetType.TRADITIONAL_6_RING) {
    return [6, 5, 4, 3, 2, 1, 'M'];
  }
  if (targetType === TargetType.FACE_5_RING) {
    return [5, 4, 3, 2, 1, 'M'];
  }
  if (targetType === TargetType.FACE_3X20) {
    return ['X', 10, 9, 8, 7, 6, 'M'];
  }
  return ['X', 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 'M'];
}

function isUnlimitedHbaCategory(cfg?: Partial<CategoryConfig> | null): boolean {
  return Boolean(
    cfg?.hbaConfig?.unlimitedArrows ||
    cfg?.hbaConfig?.trackType === 'SUPER_SEMAR' ||
    cfg?.targetType === TargetType.HBA_SUPER_SEMAR
  );
}

const QuickScoringPanel: React.FC<Props> = ({ event, currentScorer, onSaveScore, onBack, onOpenElimination }) => {
  const [mode, setMode] = useState<'TARGET' | 'CATEGORY'>('TARGET');
  
  const allowedTargets = useMemo(() => {
    const total = event.settings?.totalTargets || 1;
    const allTargets = Array.from({ length: total }, (_, i) => i + 1);
    if (!currentScorer || !currentScorer.assignedTargets || currentScorer.assignedTargets.length === 0) {
      return allTargets;
    }
    const filtered = currentScorer.assignedTargets.filter(t => t >= 1 && t <= total);
    return filtered.length > 0 ? filtered : allTargets;
  }, [event.settings?.totalTargets, currentScorer]);

  const [selectedTarget, setSelectedTarget] = useState<number>(() => allowedTargets[0] || 1);
  const [selectedCategory, setSelectedCategory] = useState<CategoryType | 'ALL'>('ALL');
  const [activeSessionByCategory, setActiveSessionByCategory] = useState<Record<string, string>>({});
  const manualSessionCategoriesRef = useRef<Set<string>>(new Set());
  const [currentEnd, setCurrentEnd] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [showToast, setShowToast] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [showKeypad, setShowKeypad] = useState(true);
  const [showTargetPreview, setShowTargetPreview] = useState(false);

  // Density & PC Screen Viewport settings (default 'compact' for optimal PC display)
  const [density, setDensityState] = useState<'compact' | 'normal'>(() => {
    try {
      return (localStorage.getItem('quick_scoring_density') as 'compact' | 'normal') || 'compact';
    } catch {
      return 'compact';
    }
  });

  const setDensity = (val: 'compact' | 'normal') => {
    setDensityState(val);
    try {
      localStorage.setItem('quick_scoring_density', val);
    } catch {}
  };

  const [zoomScale, setZoomScaleState] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('quick_scoring_zoom'));
      return saved >= 75 && saved <= 125 ? saved : 100;
    } catch {
      return 100;
    }
  });

  const setZoomScale = (val: number) => {
    setZoomScaleState(val);
    try {
      localStorage.setItem('quick_scoring_zoom', val.toString());
    } catch {}
  };

  const [autoAdvanceTarget, setAutoAdvanceTargetState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('quick_scoring_auto_advance');
      return saved !== null ? saved === 'true' : false; // Default false: stay on current target so user sees confirmation
    } catch {
      return false;
    }
  });

  const setAutoAdvanceTarget = (val: boolean) => {
    setAutoAdvanceTargetState(val);
    try {
      localStorage.setItem('quick_scoring_auto_advance', String(val));
    } catch {}
  };

  // Active focus: [archerId, arrowIndex]
  const [activeCell, setActiveCell] = useState<{ archerId: string; arrowIdx: number } | null>(null);
  
  // Local state for arrows and scores per archer
  const [localArcherScores, setLocalArcherScores] = useState<Record<string, ArcherScoreState>>({});
  const [dirtyArchers, setDirtyArchers] = useState<Record<string, boolean>>({});
  const dirtyArchersRef = useRef<Record<string, boolean>>({});
  const prevScopeKeyRef = useRef<string>('');
  useEffect(() => {
    dirtyArchersRef.current = dirtyArchers;
  }, [dirtyArchers]);

  // Refs for direct input elements
  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Ensure selected target is valid
  useEffect(() => {
    if (!allowedTargets.includes(selectedTarget)) {
      setSelectedTarget(allowedTargets[0] || 1);
    }
  }, [allowedTargets, selectedTarget]);

  const availableCategories = useMemo(() => {
    return sortCategoriesByAge(
      Array.from(
        new Set(
          (event.archers || [])
            .filter(a => a && a.category && a.category !== CategoryType.OFFICIAL)
            .map(a => a.category)
        )
      ),
      event.settings?.categoryConfigs
    );
  }, [event.archers, event.settings?.categoryConfigs]);

  // Base archers in active scope before stage qualifier filtering
  const baseArchersInScope = useMemo(() => {
    const archers = (event.archers || []).filter(a => a && a.category !== CategoryType.OFFICIAL);
    if (mode === 'TARGET') {
      return archers.filter(a => a.targetNo === selectedTarget && allowedTargets.includes(a.targetNo));
    } else {
      return archers.filter(a =>
        (selectedCategory === 'ALL' || a.category === selectedCategory) &&
        allowedTargets.includes(a.targetNo)
      );
    }
  }, [event.archers, selectedTarget, selectedCategory, mode, allowedTargets]);

  const activeCategoryForStages = useMemo(() => {
    if (selectedCategory !== 'ALL') return selectedCategory;
    if (activeCell?.archerId) {
      const focused = (event.archers || []).find(a => a.id === activeCell.archerId);
      if (focused?.category && focused.category !== CategoryType.OFFICIAL) {
        return focused.category;
      }
    }
    const firstInScope = baseArchersInScope[0];
    if (firstInScope?.category) return firstInScope.category;
    return availableCategories[0] || '';
  }, [selectedCategory, activeCell?.archerId, event.archers, baseArchersInScope, availableCategories]);

  const activeCategoryConfig = useMemo(() => {
    if (!activeCategoryForStages) return null;
    return findCategoryConfig(activeCategoryForStages, event.settings?.categoryConfigs) || null;
  }, [activeCategoryForStages, event.settings?.categoryConfigs]);

  const categoryStages = useMemo(() => {
    return getCategoryScoringStages(activeCategoryConfig);
  }, [activeCategoryConfig]);

  const categoryStageStatusMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof getStageParticipantsAndCompletion>> = {};
    if (!activeCategoryForStages) return map;
    const catArchers = (event.archers || []).filter(
      a => a && a.category !== CategoryType.OFFICIAL && a.category === activeCategoryForStages
    );
    categoryStages.forEach(st => {
      map[st.sessionId] = getStageParticipantsAndCompletion(
        catArchers,
        event.scores || [],
        activeCategoryConfig,
        st.sessionId
      );
    });
    return map;
  }, [activeCategoryForStages, event.archers, event.scores, activeCategoryConfig, categoryStages]);

  const activeSession = useMemo(() => {
    if (!activeCategoryForStages || categoryStages.length === 0) return 'QUAL';
    const chosen = activeSessionByCategory[activeCategoryForStages];
    if (chosen && categoryStages.some(s => s.sessionId === chosen)) {
      return chosen;
    }
    const firstIncomplete = categoryStages.find(st => !categoryStageStatusMap[st.sessionId]?.isComplete);
    return (firstIncomplete || categoryStages[categoryStages.length - 1]).sessionId;
  }, [activeCategoryForStages, activeSessionByCategory, categoryStages, categoryStageStatusMap]);

  // Auto-open the next incomplete elimination stage when opening a category whose qualification is already complete
  useEffect(() => {
    if (!activeCategoryForStages || categoryStages.length <= 1) return;
    if (manualSessionCategoriesRef.current.has(activeCategoryForStages)) return;
    const firstIncomplete = categoryStages.find(st => !categoryStageStatusMap[st.sessionId]?.isComplete);
    const targetSession = (firstIncomplete || categoryStages[categoryStages.length - 1]).sessionId;
    if (activeSessionByCategory[activeCategoryForStages] !== targetSession) {
      setActiveSessionByCategory(prev => ({ ...prev, [activeCategoryForStages]: targetSession }));
      setCurrentEnd(0);
    }
  }, [activeCategoryForStages, categoryStages, categoryStageStatusMap]);

  const activeStageInfo = categoryStageStatusMap[activeSession];
  const currentStageIndex = categoryStages.findIndex(s => s.sessionId === activeSession);
  const currentStageMeta = categoryStages[currentStageIndex] || categoryStages[0];
  const nextStageMeta = currentStageIndex >= 0 && currentStageIndex < categoryStages.length - 1
    ? categoryStages[currentStageIndex + 1]
    : null;
  const isElimSession = activeSession.startsWith('ELIM_');
  const elimStageSize = isElimSession ? parseInt(activeSession.replace('ELIM_', ''), 10) : null;

  const getStageArrowsCount = useCallback((cfg?: Partial<CategoryConfig> | null) => {
    return isElimSession
      ? getCategoryArrowsPerEnd(cfg, Math.max(1, Number(cfg?.eliminationArrows) || 6))
      : getCategoryArrowsPerEnd(cfg, 6);
  }, [isElimSession]);

  const getStageEndsCount = useCallback((cfg?: Partial<CategoryConfig> | null) => {
    return isElimSession
      ? getEndsForMatchRound(elimStageSize ?? undefined, cfg, Math.max(1, Number(cfg?.eliminationEnds) || 5))
      : Math.max(1, Number(cfg?.ends) || 6);
  }, [isElimSession, elimStageSize]);

  const handleSelectSession = (sessionId: string) => {
    if (!activeCategoryForStages) return;
    manualSessionCategoriesRef.current.add(activeCategoryForStages);
    setActiveSessionByCategory(prev => ({ ...prev, [activeCategoryForStages]: sessionId }));
    setCurrentEnd(0);
    dirtyArchersRef.current = {};
    setDirtyArchers({});
    setActiveCell(null);
  };

  // Archers in active scope (filtered to qualifiers in ELIM_* stages when previous stage scores exist)
  const archersInScope = useMemo(() => {
    if (isElimSession && activeStageInfo?.hasPreviousStageScores) {
      return baseArchersInScope.filter(
        a => a.category !== activeCategoryForStages || activeStageInfo.qualifiedIds.has(a.id)
      );
    }
    return baseArchersInScope;
  }, [baseArchersInScope, isElimSession, activeStageInfo, activeCategoryForStages]);

  // If in an ELIM_N stage and current target has no qualified archers, auto-jump to a target that has qualifiers
  useEffect(() => {
    if (mode !== 'TARGET' || !isElimSession || !activeStageInfo?.hasPreviousStageScores) return;
    if (Object.values(dirtyArchersRef.current).some(Boolean)) return;
    if (archersInScope.length > 0) return;

    const targetWithQualifiers = allowedTargets.find(t =>
      (event.archers || []).some(
        a =>
          a &&
          a.category !== CategoryType.OFFICIAL &&
          Number(a.targetNo) === t &&
          (a.category !== activeCategoryForStages || activeStageInfo.qualifiedIds.has(a.id))
      )
    );
    if (targetWithQualifiers !== undefined && targetWithQualifiers !== selectedTarget) {
      setSelectedTarget(targetWithQualifiers);
    }
  }, [mode, isElimSession, activeStageInfo, archersInScope.length, allowedTargets, event.archers, activeCategoryForStages, selectedTarget]);

  // Sorted by position A, B, C, D
  const archersToDisplay = useMemo(() => {
    let filtered = [...archersInScope];

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(a => 
        (a.name || '').toLowerCase().includes(term) || 
        (a.club || '').toLowerCase().includes(term) ||
        `${a.targetNo || ''}${a.position || ''}`.toLowerCase().includes(term)
      );
    }

    return filtered.sort((a, b) => {
      const wA = a.wave || 1;
      const wB = b.wave || 1;
      if (wA !== wB) return wA - wB;

      const tA = (a.targetNo === 0 || a.targetNo === undefined) ? 9999 : a.targetNo;
      const tB = (b.targetNo === 0 || b.targetNo === undefined) ? 9999 : b.targetNo;
      if (tA !== tB) return tA - tB;

      return (a.position || "").localeCompare(b.position || "");
    });
  }, [archersInScope, searchTerm]);

  // Determine max arrows per end among archers in scope (usually 6 or 3, or dynamic for unlimited HBA)
  const maxArrowsInScope = useMemo(() => {
    if (archersToDisplay.length === 0) return getStageArrowsCount(activeCategoryConfig);
    let max = getStageArrowsCount(activeCategoryConfig);
    archersToDisplay.forEach(a => {
      const config = findCategoryConfig(a.category, event.settings?.categoryConfigs);
      const arrowCount = getStageArrowsCount(config);
      const localCount = localArcherScores[a.id]?.arrows?.length || 0;
      const effectiveCount = Math.max(arrowCount, localCount);
      if (effectiveCount > max) max = effectiveCount;
    });
    return max;
  }, [archersToDisplay, event.settings?.categoryConfigs, activeCategoryConfig, getStageArrowsCount, localArcherScores]);

  // Determine total ends from category config or default
  const totalEnds = useMemo(() => {
    if (archersToDisplay.length === 0) {
      return getStageEndsCount(activeCategoryConfig);
    }
    const firstArcher = archersToDisplay[0];
    const config = findCategoryConfig(firstArcher.category, event.settings?.categoryConfigs);
    return getStageEndsCount(config);
  }, [archersToDisplay, event.settings?.categoryConfigs, activeCategoryConfig, getStageEndsCount]);

  useEffect(() => {
    if (currentEnd >= totalEnds) {
      setCurrentEnd(0);
    }
  }, [totalEnds, currentEnd]);

  // Load existing scores into local state when switching Target, End, or Stage (preserving unsaved edits on background snapshots)
  useEffect(() => {
    const scopeKey = `${selectedTarget}_${currentEnd}_${mode}_${selectedCategory}_${activeSession}`;
    const scopeChanged = prevScopeKeyRef.current !== scopeKey;
    prevScopeKeyRef.current = scopeKey;

    if (scopeChanged) {
      dirtyArchersRef.current = {};
      setDirtyArchers({});
    }

    const activeDirty = scopeChanged ? {} : dirtyArchersRef.current;
    const scoresList = event.scores || [];

    setLocalArcherScores(prev => {
      const nextScores: Record<string, ArcherScoreState> = {};

      archersToDisplay.forEach(a => {
        if (!scopeChanged && activeDirty[a.id] && prev[a.id]) {
          nextScores[a.id] = prev[a.id];
          return;
        }

        const config = findCategoryConfig(a.category, event.settings?.categoryConfigs);
        const numArrows = getStageArrowsCount(config);

        const existing = scoresList
          .filter(s => {
            if (!s || s.isDeleted) return false;
            const norm = getNormalizedScoreSession(s.sessionId);
            const isSameArcher = String(s.archerId) === String(a.id);
            const isSameEnd = Number(s.endIndex) === Number(currentEnd);
            return isSameArcher && isSameEnd && norm === activeSession;
          })
          .sort((scoreA, scoreB) => getScoreTimestamp(scoreB.lastUpdated) - getScoreTimestamp(scoreA.lastUpdated))[0];

        if (existing) {
          const unlimited = isUnlimitedHbaCategory(config);
          let loadedArrows: ArrowVal[] = new Array(numArrows).fill(-1);
          if (Array.isArray(existing.arrows) && existing.arrows.length > 0) {
            const mapped = existing.arrows.map((v: any): ArrowVal => {
              if (v === -1 || v === null || v === undefined) return -1;
              if (v === 'X' || v === 'x') return 'X';
              if (v === 'M' || v === 'm') return 'M';
              const num = Number(v);
              return isNaN(num) ? -1 : num;
            });
            loadedArrows = unlimited ? mapped : mapped.slice(0, numArrows);
            while (loadedArrows.length < numArrows) {
              loadedArrows.push(-1);
            }
          }

          const summary = calculateEndSummary(
            loadedArrows,
            config?.targetType,
            config,
            existing.runTimeSec,
            existing.gaitFaultCount
          );
          nextScores[a.id] = {
            arrows: loadedArrows,
            total: existing.total !== undefined ? existing.total : summary.total,
            count6: existing.count6 !== undefined ? existing.count6 : summary.count6,
            count5: existing.count5 !== undefined ? existing.count5 : summary.count5,
            isManualTotal: false,
            ...(existing.runTimeSec !== undefined ? { runTimeSec: existing.runTimeSec } : {}),
            ...(existing.gaitFaultCount !== undefined ? { gaitFaultCount: existing.gaitFaultCount } : {})
          };
        } else {
          nextScores[a.id] = {
            arrows: new Array(numArrows).fill(-1),
            total: 0,
            count6: 0,
            count5: 0,
            isManualTotal: false
          };
        }
      });

      return nextScores;
    });
  }, [selectedTarget, currentEnd, mode, selectedCategory, activeSession, archersToDisplay, event.scores, event.settings?.categoryConfigs, getStageArrowsCount]);

  const tableArcherConfig = useMemo(() => {
    const focusedArcher = archersToDisplay.find(a => a.id === activeCell?.archerId) || archersToDisplay[0];
    if (!focusedArcher) return null;
    return findCategoryConfig(focusedArcher.category, event.settings?.categoryConfigs);
  }, [archersToDisplay, activeCell, event.settings?.categoryConfigs]);

  const hasHbaInScope = useMemo(() => {
    return archersToDisplay.some(a => {
      const cfg = findCategoryConfig(a.category, event.settings?.categoryConfigs);
      return isHbaTargetType(cfg?.targetType) || cfg?.traditionalDivision === 'HBA';
    });
  }, [archersToDisplay, event.settings?.categoryConfigs]);

  const scoringColumnLabels = useMemo(() => {
    if (tableArcherConfig?.highestScore1 || tableArcherConfig?.highestScore2) {
      return {
        col1: tableArcherConfig.highestScore1 || '10+X',
        col2: tableArcherConfig.highestScore2 || 'X'
      };
    }
    const t = tableArcherConfig?.targetType;
    if (t === TargetType.BANDUL_JEMPARING || tableArcherConfig?.traditionalDivision === 'JEMPARING') {
      return { col1: 'Molo', col2: 'Awak' };
    }
    if (isHbaTargetType(t) || tableArcherConfig?.traditionalDivision === 'HBA') {
      const pts = getHbaTargetPointValues(t, tableArcherConfig?.hbaConfig);
      return { col1: `${pts[0] ?? 5}s`, col2: `${pts[1] ?? 4}s` };
    }
    if (t === TargetType.PUTA || t === TargetType.TRADITIONAL_PUTA) {
      return { col1: '2s', col2: '1s' };
    }
    if (t === TargetType.TRADITIONAL_6_RING) {
      return { col1: '6s', col2: '5s' };
    }
    if (t === TargetType.FACE_5_RING) {
      return { col1: '5s', col2: '4s' };
    }
    if (t === TargetType.FACE_MEGA_MENDUNG) {
      return { col1: '10s', col2: '9s' };
    }
    return { col1: '10+X / 6s', col2: 'X / 5s' };
  }, [tableArcherConfig]);

  // Calculate cumulative scores (Total score before this end)
  const cumulativeScores = useMemo(() => {
    const scoresList = event.scores || [];
    const map: Record<string, number> = {};

    archersToDisplay.forEach(a => {
      let pastTotal = 0;
      scoresList.forEach(s => {
        if (!s || s.isDeleted) return;
        const norm = getNormalizedScoreSession(s.sessionId);
        const isSameArcher = String(s.archerId) === String(a.id);
        const endNum = Number(s.endIndex ?? 0);
        if (isSameArcher && norm === activeSession && !isNaN(endNum) && endNum < currentEnd) {
          pastTotal += (s.total || 0);
        }
      });
      map[a.id] = pastTotal;
    });

    return map;
  }, [archersToDisplay, event.scores, currentEnd, activeSession]);

  // Target completion overview for rapid visual status
  const targetCompletionMap = useMemo(() => {
    const scoresList = event.scores || [];
    const res: Record<number, 'FULL' | 'PARTIAL' | 'EMPTY'> = {};

    allowedTargets.forEach(tNum => {
      const baseOnTarget = (event.archers || []).filter(
        a => a && a.category !== CategoryType.OFFICIAL && a.targetNo === tNum
      );
      const archersOnTarget =
        isElimSession && activeStageInfo?.hasPreviousStageScores
          ? baseOnTarget.filter(
              a => a.category !== activeCategoryForStages || activeStageInfo.qualifiedIds.has(a.id)
            )
          : baseOnTarget;
      if (archersOnTarget.length === 0) {
        res[tNum] = 'EMPTY';
        return;
      }

      let scoredCount = 0;
      archersOnTarget.forEach(a => {
        const hasScore = scoresList.some(s => 
          !s.isDeleted && 
          s.archerId === a.id && 
          Number(s.endIndex) === Number(currentEnd) && 
          getNormalizedScoreSession(s.sessionId) === activeSession
        );
        if (hasScore) scoredCount++;
      });

      if (scoredCount === archersOnTarget.length) {
        res[tNum] = 'FULL';
      } else if (scoredCount > 0) {
        res[tNum] = 'PARTIAL';
      } else {
        res[tNum] = 'EMPTY';
      }
    });

    return res;
  }, [event.archers, event.scores, allowedTargets, currentEnd, activeSession, isElimSession, activeStageInfo, activeCategoryForStages]);

  // Move focus to next arrow cell, or next archer's first cell
  const advanceToNextCell = useCallback((archerId: string, arrowIdx: number) => {
    const archerIdx = archersToDisplay.findIndex(a => a.id === archerId);
    if (archerIdx === -1) return;

    const a = archersToDisplay[archerIdx];
    const config = findCategoryConfig(a.category, event.settings?.categoryConfigs);
    const maxArrows = Math.max(
      getStageArrowsCount(config),
      localArcherScores[archerId]?.arrows?.length || 0
    );

    if (arrowIdx < maxArrows - 1) {
      // Next arrow of same archer
      const nextIdx = arrowIdx + 1;
      setActiveCell({ archerId, arrowIdx: nextIdx });
      cellRefs.current[`${archerId}-${nextIdx}`]?.focus();
    } else {
      // Last arrow of this archer -> jump to first arrow of NEXT archer
      if (archerIdx < archersToDisplay.length - 1) {
        const nextArcher = archersToDisplay[archerIdx + 1];
        setActiveCell({ archerId: nextArcher.id, arrowIdx: 0 });
        cellRefs.current[`${nextArcher.id}-0`]?.focus();
      } else {
        // All archers on target filled! Keep active or focus save
        setActiveCell(null);
      }
    }
  }, [archersToDisplay, event.settings?.categoryConfigs, getStageArrowsCount, localArcherScores]);

  // Move focus to previous arrow cell
  const retreatToPreviousCell = useCallback((archerId: string, arrowIdx: number) => {
    const archerIdx = archersToDisplay.findIndex(a => a.id === archerId);
    if (archerIdx === -1) return;

    if (arrowIdx > 0) {
      const prevIdx = arrowIdx - 1;
      setActiveCell({ archerId, arrowIdx: prevIdx });
      cellRefs.current[`${archerId}-${prevIdx}`]?.focus();
    } else if (archerIdx > 0) {
      const prevArcher = archersToDisplay[archerIdx - 1];
      const prevConfig = findCategoryConfig(prevArcher.category, event.settings?.categoryConfigs);
      const prevMax = Math.max(
        getStageArrowsCount(prevConfig),
        localArcherScores[prevArcher.id]?.arrows?.length || 0
      ) - 1;
      setActiveCell({ archerId: prevArcher.id, arrowIdx: prevMax });
      cellRefs.current[`${prevArcher.id}-${prevMax}`]?.focus();
    }
  }, [archersToDisplay, event.settings?.categoryConfigs, getStageArrowsCount, localArcherScores]);

  // Add an extra arrow slot for unlimited HBA runs (e.g. Super Semar)
  const handleAddUnlimitedArrow = useCallback((archerId: string) => {
    const archer = archersToDisplay.find(a => a.id === archerId);
    const config = findCategoryConfig(archer?.category, event.settings?.categoryConfigs);
    const numArrows = getStageArrowsCount(config);
    let nextIdx = numArrows;

    setLocalArcherScores(prev => {
      const current: ArcherScoreState = prev[archerId] || {
        arrows: new Array(numArrows).fill(-1),
        total: 0,
        count6: 0,
        count5: 0
      };
      nextIdx = current.arrows.length;
      return {
        ...prev,
        [archerId]: {
          ...current,
          arrows: [...current.arrows, -1]
        }
      };
    });

    setDirtyArchers(prev => ({ ...prev, [archerId]: true }));
    setTimeout(() => {
      setActiveCell({ archerId, arrowIdx: nextIdx });
      cellRefs.current[`${archerId}-${nextIdx}`]?.focus();
    }, 0);
  }, [archersToDisplay, event.settings?.categoryConfigs, getStageArrowsCount]);

  // Set an arrow's value and auto calculate
  const handleSetArrowValue = useCallback((archerId: string, arrowIdx: number, val: number | 'X' | 'M' | -1) => {
    const archer = archersToDisplay.find(a => a.id === archerId);
    const config = findCategoryConfig(archer?.category, event.settings?.categoryConfigs);
    const numArrows = getStageArrowsCount(config);

    setLocalArcherScores(prev => {
      const current: ArcherScoreState = prev[archerId] || {
        arrows: new Array(numArrows).fill(-1),
        total: 0,
        count6: 0,
        count5: 0
      };

      const updatedArrows = [...current.arrows];
      while (updatedArrows.length <= arrowIdx) {
        updatedArrows.push(-1);
      }
      updatedArrows[arrowIdx] = val;
      const newArrows = sortArrowsDescending(updatedArrows);

      const summary = calculateEndSummary(
        newArrows,
        config?.targetType,
        config,
        current.runTimeSec,
        current.gaitFaultCount
      );

      return {
        ...prev,
        [archerId]: {
          ...current,
          arrows: newArrows,
          total: summary.total,
          count6: summary.count6,
          count5: summary.count5,
          isManualTotal: false
        }
      };
    });

    setDirtyArchers(prev => ({ ...prev, [archerId]: true }));

    // If a valid value was placed (not clearing to -1), auto advance!
    if (val !== -1) {
      advanceToNextCell(archerId, arrowIdx);
    }
  }, [archersToDisplay, event.settings?.categoryConfigs, advanceToNextCell, getStageArrowsCount]);

  // Update HBA run time or gait fault directly from matrix row
  const handleUpdateHbaMetrics = useCallback((archerId: string, patch: { runTimeSec?: number; gaitFaultCount?: number }) => {
    const archer = archersToDisplay.find(a => a.id === archerId);
    const config = findCategoryConfig(archer?.category, event.settings?.categoryConfigs);
    const numArrows = getStageArrowsCount(config);

    setLocalArcherScores(prev => {
      const current: ArcherScoreState = prev[archerId] || {
        arrows: new Array(numArrows).fill(-1),
        total: 0,
        count6: 0,
        count5: 0
      };
      const nextTime = patch.runTimeSec !== undefined ? patch.runTimeSec : current.runTimeSec;
      const nextFaults = patch.gaitFaultCount !== undefined ? patch.gaitFaultCount : current.gaitFaultCount;
      const summary = calculateEndSummary(current.arrows, config?.targetType, config, nextTime, nextFaults);

      return {
        ...prev,
        [archerId]: {
          ...current,
          runTimeSec: nextTime,
          gaitFaultCount: nextFaults,
          total: summary.total,
          count6: summary.count6,
          count5: summary.count5,
          isManualTotal: false
        }
      };
    });

    setDirtyArchers(prev => ({ ...prev, [archerId]: true }));
  }, [archersToDisplay, event.settings?.categoryConfigs, getStageArrowsCount]);

  // Handle keystrokes on cell
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    archerId: string,
    arrowIdx: number,
    targetType?: TargetType,
    catConfig?: CategoryConfig | null
  ) => {
    const key = e.key || '';

    // Ctrl + S / Cmd + S: Save target scores directly from any cell
    if ((e.ctrlKey || e.metaKey) && (key.toLowerCase() === 's' || e.code === 'KeyS')) {
      e.preventDefault();
      e.stopPropagation();
      handleSaveTargetRef.current();
      return;
    }

    // Do not intercept other browser/OS shortcut combinations
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    // Navigation Keys
    if (key === 'ArrowRight') {
      e.preventDefault();
      advanceToNextCell(archerId, arrowIdx);
      return;
    }
    if (key === 'ArrowLeft') {
      e.preventDefault();
      retreatToPreviousCell(archerId, arrowIdx);
      return;
    }
    if (key === 'ArrowDown') {
      e.preventDefault();
      const currentArcherIdx = archersToDisplay.findIndex(a => a.id === archerId);
      if (currentArcherIdx < archersToDisplay.length - 1) {
        const nextA = archersToDisplay[currentArcherIdx + 1];
        cellRefs.current[`${nextA.id}-${arrowIdx}`]?.focus();
      }
      return;
    }
    if (key === 'ArrowUp') {
      e.preventDefault();
      const currentArcherIdx = archersToDisplay.findIndex(a => a.id === archerId);
      if (currentArcherIdx > 0) {
        const prevA = archersToDisplay[currentArcherIdx - 1];
        cellRefs.current[`${prevA.id}-${arrowIdx}`]?.focus();
      }
      return;
    }
    if (key === 'Tab' || key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        retreatToPreviousCell(archerId, arrowIdx);
      } else {
        advanceToNextCell(archerId, arrowIdx);
      }
      return;
    }
    if (key === 'Backspace' || key === 'Delete') {
      e.preventDefault();
      const currentVal = localArcherScores[archerId]?.arrows[arrowIdx];
      if (currentVal !== -1) {
        handleSetArrowValue(archerId, arrowIdx, -1);
      } else {
        retreatToPreviousCell(archerId, arrowIdx);
      }
      return;
    }

    // BANDUL JEMPARING Keypad Rules (Molo 3, Awak 1, Miss)
    if (targetType === TargetType.BANDUL_JEMPARING) {
      if (key === '3') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 3);
        return;
      }
      if (key === '1') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 1);
        return;
      }
      if (key.toLowerCase() === 'm' || key === '0' || key === '-' || key === '/') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 'M');
        return;
      }
      return;
    }

    // HBA TARGET Keypad Rules (dynamic based on HBA point values + Miss)
    if (isHbaTargetType(targetType) || catConfig?.traditionalDivision === 'HBA') {
      const allowedPts = getHbaTargetPointValues(targetType, catConfig?.hbaConfig);
      if (/^[1-9]$/.test(key) && allowedPts.includes(Number(key))) {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, Number(key));
        return;
      }
      if (key.toLowerCase() === 'm' || key === '0' || key === '-' || key === '/') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 'M');
        return;
      }
      return;
    }

    // PUTA / TRADITIONAL PUTA Keypad Rules
    if (targetType === TargetType.PUTA || targetType === TargetType.TRADITIONAL_PUTA) {
      if (key === '2') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 2);
        return;
      }
      if (key === '1') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 1);
        return;
      }
      if (key.toLowerCase() === 'm' || key === '0' || key === '-' || key === '/') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 'M');
        return;
      }
      return;
    }

    // TRADITIONAL 6-RING Keypad Rules
    if (targetType === TargetType.TRADITIONAL_6_RING) {
      if (['6', '5', '4', '3', '2', '1'].includes(key)) {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, Number(key));
        return;
      }
      if (key.toLowerCase() === 'm' || key === '0' || key === '-' || key === '/') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 'M');
        return;
      }
      return;
    }

    // FACE 5-RING Keypad Rules
    if (targetType === TargetType.FACE_5_RING) {
      if (['5', '4', '3', '2', '1'].includes(key)) {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, Number(key));
        return;
      }
      if (key.toLowerCase() === 'm' || key === '0' || key === '-' || key === '/') {
        e.preventDefault();
        handleSetArrowValue(archerId, arrowIdx, 'M');
        return;
      }
      return;
    }

    // STANDARD 10-RING Keypad Rules (WA)
    // X, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, M
    if (key.toLowerCase() === 'x' || key === '+' || key === '*') {
      e.preventDefault();
      handleSetArrowValue(archerId, arrowIdx, 'X');
      return;
    }

    // Numpad 0 or letter M -> M (Miss)
    if (key.toLowerCase() === 'm' || key === '-' || key === '/') {
      e.preventDefault();
      handleSetArrowValue(archerId, arrowIdx, 'M');
      return;
    }

    // Check for 10 or 0
    if (key === '0') {
      // In many archery software (IANSEO), 0 directly inputs 10, or 10 is typed
      e.preventDefault();
      handleSetArrowValue(archerId, arrowIdx, 10);
      return;
    }

    if (['9', '8', '7', '6', '5', '4', '3', '2', '1'].includes(key)) {
      e.preventDefault();
      handleSetArrowValue(archerId, arrowIdx, Number(key));
      return;
    }
  };

  const handleSaveTargetRef = useRef<(shouldAdvance?: boolean) => void>(() => {});

  // Global Page Navigation Shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (showScanner) return;
      
      // Ctrl + S / Cmd + S: Save All (case-insensitive & layout-safe via KeyS)
      if ((e.ctrlKey || e.metaKey) && ((e.key || '').toLowerCase() === 's' || e.code === 'KeyS')) {
        e.preventDefault();
        e.stopPropagation();
        handleSaveTargetRef.current();
        return;
      }

      // PageUp / PageDown for Target Switch
      if (e.key === 'PageDown') {
        e.preventDefault();
        const curIdx = allowedTargets.indexOf(selectedTarget);
        if (curIdx < allowedTargets.length - 1) {
          setSelectedTarget(allowedTargets[curIdx + 1]);
        }
        return;
      }

      if (e.key === 'PageUp') {
        e.preventDefault();
        const curIdx = allowedTargets.indexOf(selectedTarget);
        if (curIdx > 0) {
          setSelectedTarget(allowedTargets[curIdx - 1]);
        }
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
  }, [selectedTarget, allowedTargets, showScanner]);

  // Reset an archer's end
  const handleResetArcherEnd = (archerId: string) => {
    const archer = archersToDisplay.find(a => a.id === archerId);
    if (!confirm(`Reset nilai Rambahan ${currentEnd + 1} (${currentStageMeta?.shortLabel || 'Kualifikasi'}) untuk ${archer?.name || 'pemanah ini'}?`)) return;

    const config = archer ? findCategoryConfig(archer.category, event.settings?.categoryConfigs) : null;
    const numArrows = getStageArrowsCount(config);
    const dummyArrows: (number | 'X')[] = new Array(numArrows).fill(-1);

    onSaveScore({
      archerId,
      sessionId: activeSession,
      endIndex: currentEnd,
      arrows: dummyArrows,
      total: 0,
      count6: 0,
      count5: 0,
      lastUpdated: Date.now(),
      isDeleted: true
    });

    setLocalArcherScores(prev => ({
      ...prev,
      [archerId]: {
        arrows: new Array(numArrows).fill(-1),
        total: 0,
        count6: 0,
        count5: 0,
        isManualTotal: false
      }
    }));

    setShowToast(`Skor ${archer?.name || ''} direset.`);
    setTimeout(() => setShowToast(null), 1500);
  };

  // Save Target Scores
  const handleSaveTarget = (shouldAdvance?: boolean) => {
    const advance = shouldAdvance !== undefined ? shouldAdvance : autoAdvanceTarget;
    const scoresToSave: ScoreEntry[] = [];
    const now = Date.now();
    const updatedLocalScores: Record<string, ArcherScoreState> = { ...localArcherScores };

    archersToDisplay.forEach(a => {
      const state = localArcherScores[a.id];
      if (!state) return;

      const config = findCategoryConfig(a.category, event.settings?.categoryConfigs);
      const numArrows = getStageArrowsCount(config);
      const unlimited = isUnlimitedHbaCategory(config);

      // Filter, sanitize, pad, and sort arrows descending ('X' > 10 > 9 > ... > 0)
      const sanitizedArrows: (number | 'X')[] = unlimited
        ? state.arrows
            .filter((v: ArrowVal) => v !== -1)
            .map((v: ArrowVal): (number | 'X') => (v === 'M' ? 0 : v))
        : state.arrows.map((v: ArrowVal): (number | 'X') => {
            if (v === -1 || v === 'M') return 0;
            return v;
          });

      if (!unlimited) {
        while (sanitizedArrows.length < numArrows) {
          sanitizedArrows.push(0);
        }
      }

      const finalArrows = sortArrowsDescending(sanitizedArrows);
      const isHba = isHbaTargetType(config?.targetType) || config?.traditionalDivision === 'HBA';
      const isJemparing = config?.targetType === TargetType.BANDUL_JEMPARING || config?.traditionalDivision === 'JEMPARING';
      const hbaSavedEval = isHba
        ? evaluateHbaRunScore(finalArrows, state.runTimeSec, config?.hbaConfig, { gaitFaultCount: state.gaitFaultCount })
        : null;
      const jemparingSavedEval = isJemparing
        ? evaluateJemparingEnd(finalArrows, config?.jemparingConfig)
        : null;

      scoresToSave.push({
        archerId: a.id,
        sessionId: activeSession,
        endIndex: currentEnd,
        arrows: finalArrows,
        total: state.total,
        count6: state.count6,
        count5: state.count5,
        lastUpdated: now,
        ...(isHba && hbaSavedEval
          ? {
              ...(state.runTimeSec !== undefined && state.runTimeSec > 0 ? { runTimeSec: state.runTimeSec } : {}),
              targetPoints: hbaSavedEval.targetPoints,
              timeBonus: hbaSavedEval.timeBonus,
              overtimePenalty: hbaSavedEval.overtimePenalty,
              multiHitBonus: hbaSavedEval.multiHitBonus,
              gaitPenalty: hbaSavedEval.gaitPenalty,
              ...(state.gaitFaultCount !== undefined ? { gaitFaultCount: state.gaitFaultCount } : {})
            }
          : {}),
        ...(isJemparing && jemparingSavedEval
          ? {
              sandangCount: jemparingSavedEval.sandangCount,
              ...(config?.jemparingConfig?.posture ? { jemparingPosture: config.jemparingConfig.posture } : {})
            }
          : {})
      });

      // Retain in local state immediately so no visual loss or race condition occurs
      updatedLocalScores[a.id] = {
        ...state,
        arrows: [...state.arrows],
        total: state.total,
        count6: state.count6,
        count5: state.count5,
        isManualTotal: false
      };
    });

    if (scoresToSave.length > 0) {
      setLocalArcherScores(updatedLocalScores);
      onSaveScore(scoresToSave);
      setDirtyArchers({});
    }

    // Check if saving this target completes any affected category's current stage
    const savedCats = Array.from(new Set(archersToDisplay.map(a => a.category).filter(Boolean)));
    for (const savedCat of savedCats) {
      const savedCatConfig = findCategoryConfig(savedCat, event.settings?.categoryConfigs) || null;
      const stagesForCat = getCategoryScoringStages(savedCatConfig);
      const stageIdx = stagesForCat.findIndex(st => st.sessionId === activeSession);
      const catArchers = (event.archers || []).filter(
        a => a && a.category !== CategoryType.OFFICIAL && a.category === savedCat
      );
      const completionAfterSave = getStageParticipantsAndCompletion(
        catArchers,
        event.scores || [],
        savedCatConfig,
        activeSession,
        scoresToSave
      );

      if (completionAfterSave.isComplete) {
        if (stageIdx >= 0 && stageIdx < stagesForCat.length - 1) {
          const nextStage = stagesForCat[stageIdx + 1];
          manualSessionCategoriesRef.current.delete(savedCat);
          setActiveSessionByCategory(prev => ({ ...prev, [savedCat]: nextStage.sessionId }));
          setCurrentEnd(0);
          setShowToast(`Babak ${stagesForCat[stageIdx].label} Selesai! Membuka Input Skor ${nextStage.label}...`);
          setTimeout(() => setShowToast(null), 2800);
          return;
        } else if ((savedCatConfig?.h2hStartSize || 0) > 0) {
          setShowToast(`Babak ${stagesForCat[stageIdx]?.label || 'Kualifikasi'} Selesai! Siap Lanjut ke Bagan Aduan (${savedCatConfig?.h2hStartSize} Besar).`);
          setTimeout(() => setShowToast(null), 3000);
          return;
        }
      }
    }

    setShowToast(`Bantalan ${selectedTarget} (${currentStageMeta?.shortLabel || 'Kualifikasi'} • R${currentEnd + 1}) Tersimpan!`);

    if (advance) {
      setTimeout(() => {
        setShowToast(null);
        const curIdx = allowedTargets.indexOf(selectedTarget);
        if (curIdx < allowedTargets.length - 1) {
          setSelectedTarget(allowedTargets[curIdx + 1]);
        } else if (currentEnd < totalEnds - 1) {
          setSelectedTarget(allowedTargets[0]);
          setCurrentEnd(prev => prev + 1);
        }
      }, 750);
    } else {
      setTimeout(() => setShowToast(null), 1800);
    }
  };
  handleSaveTargetRef.current = handleSaveTarget;

  // QR & Barcode Scanner Handler
  const handleScan = (data: string) => {
    try {
      let archerId = '';
      let targetNo: number | undefined = undefined;
      let position = '';

      try {
        const parsed = JSON.parse(data);
        if (parsed.type === 'SCORING_SHEET' || parsed.archerId) {
          archerId = parsed.archerId || parsed.id;
          targetNo = parsed.targetNo ? Number(parsed.targetNo) : undefined;
          position = parsed.position || '';
        }
      } catch {
        const trimmed = data.trim();
        const archers = event.archers || [];
        const found = archers.find(a => a.id === trimmed) ||
                      archers.find(a => `${a.targetNo}${a.position}`.toUpperCase() === trimmed.toUpperCase()) ||
                      archers.find(a => trimmed.toUpperCase().includes(`${a.targetNo}${a.position}`.toUpperCase()));
        if (found) {
          archerId = found.id;
          targetNo = found.targetNo;
          position = found.position || '';
        }
      }

      if (archerId) {
        const archer = (event.archers || []).find(a => a.id === archerId);
        const actualTarget = targetNo || archer?.targetNo;

        if (allowedTargets.length > 0 && actualTarget && !allowedTargets.includes(actualTarget)) {
          alert(`Akses Ditolak: Anda hanya memiliki hak akses untuk Bantalan ${allowedTargets.join(', ')}.`);
          return;
        }

        if (actualTarget) {
          setMode('TARGET');
          setSelectedTarget(actualTarget);
        }
        setSearchTerm('');
        setShowScanner(false);
        const nameDisplay = archer ? ` (${archer.name})` : '';
        setShowToast(`Bantalan ${actualTarget || ''}${position || archer?.position || ''}${nameDisplay} Terpilih!`);
        setTimeout(() => {
          setShowToast(null);
          cellRefs.current[`${archerId}-0`]?.focus();
        }, 800);
        return;
      }

      alert("QR Code / Barcode tidak cocok dengan data atlet event ini.");
    } catch {
      alert("Gagal membaca kode peserta.");
    }
  };

  // Active archer for on-screen keypad
  const activeArcher = useMemo(() => {
    if (!activeCell) return archersToDisplay[0] || null;
    return archersToDisplay.find(a => a.id === activeCell.archerId) || archersToDisplay[0] || null;
  }, [activeCell, archersToDisplay]);

  const activeConfig = useMemo(() => {
    if (!activeArcher) return null;
    return findCategoryConfig(activeArcher.category, event.settings?.categoryConfigs) || null;
  }, [activeArcher, event.settings?.categoryConfigs]);

  const keypadOptions = useMemo(() => {
    return getKeypadOptions(activeConfig?.targetType, activeConfig);
  }, [activeConfig]);

  const isCompact = density === 'compact';

  return (
    <div className={`space-y-4 pb-24 md:pb-16 animate-in fade-in duration-300 ${isCompact ? 'max-w-[100vw]' : ''}`}>
      {showScanner && <QRScanner onScan={handleScan} onClose={() => setShowScanner(false)} />}

      {/* Top Header & Ianseo Navigation */}
      <div className={`bg-white rounded-2xl border border-slate-200 shadow-xs ${isCompact ? 'p-3 md:p-4' : 'p-5 md:p-7'}`}>
        <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 ${isCompact ? 'pb-3' : 'pb-5'}`}>
          <div className="flex items-center gap-3">
            <button 
              onClick={onBack}
              className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl transition-all active:scale-95 border border-slate-200"
              title="Kembali ke Panel Event"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 bg-purple-100 text-purple-800 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1 border border-purple-200">
                  <Target className="w-3 h-3 text-purple-600" />
                  Score Entry (IanSeo Matrix)
                </span>
                {currentScorer?.assignedTargets && currentScorer.assignedTargets.length > 0 && (
                  <span className="px-2 py-0.5 bg-amber-50 text-amber-800 rounded-full text-[10px] font-bold border border-amber-200 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-amber-600" /> Bantalan: {allowedTargets.join(', ')}
                  </span>
                )}
                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-full text-[10px] font-bold border border-slate-200 flex items-center gap-1">
                  <Monitor className="w-3 h-3 text-slate-500" /> {isCompact ? 'Mode Ringkas PC' : 'Mode Normal'}
                </span>
              </div>
              <h2 className={`${isCompact ? 'text-xl md:text-2xl' : 'text-2xl md:text-3xl'} font-black font-oswald uppercase italic text-slate-900 tracking-tight mt-0.5`}>
                Rekap Skor Meja Utama
              </h2>
            </div>
          </div>

          {/* Controls & Quick Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Viewport Density Toggle for PC */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setDensity('compact')}
                className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                  isCompact ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Tampilan ringkas disesuaikan layar PC agar semua kolom terlihat tanpa geser"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ringkas PC</span>
              </button>
              <button
                type="button"
                onClick={() => setDensity('normal')}
                className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                  !isCompact ? 'bg-white text-purple-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Tampilan standar / sentuh"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Normal</span>
              </button>
            </div>

            {/* Zoom Scale Selector */}
            <div className="flex items-center bg-slate-100 px-2 py-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
              <span className="text-[10px] text-slate-400 mr-1.5">Zoom:</span>
              <select
                value={zoomScale}
                onChange={(e) => setZoomScale(Number(e.target.value))}
                className="bg-transparent font-bold text-slate-800 outline-none cursor-pointer text-xs"
              >
                <option value={80}>80% (Kecil)</option>
                <option value={90}>90% (Sedang)</option>
                <option value={100}>100% (Normal)</option>
                <option value={110}>110% (Besar)</option>
              </select>
            </div>

            <button 
              onClick={() => setShowScanner(true)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 border border-slate-200"
              title="Scan QR Code Atlet"
            >
              <ScanLine className="w-3.5 h-3.5 text-purple-600" />
              <span className="hidden md:inline">Scan QR</span>
            </button>

            <button 
              onClick={() => setShowKeypad(prev => !prev)}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 border ${
                showKeypad 
                  ? 'bg-purple-50 text-purple-700 border-purple-200' 
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{showKeypad ? 'Tutup Keypad' : 'Keypad'}</span>
            </button>

            {/* Save Buttons: Save Current & Save and Advance */}
            <button 
              onClick={() => handleSaveTarget(false)}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs md:text-sm flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
              title="Simpan skor tanpa berpindah bantalan (Ctrl + S)"
            >
              <Save className="w-3.5 h-3.5" /> Simpan (Ctrl+S)
            </button>

            <button 
              onClick={() => handleSaveTarget(true)}
              className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs md:text-sm flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
              title="Simpan dan langsung lanjut ke bantalan berikutnya"
            >
              Simpan &amp; Lanjut ➜
            </button>
          </div>
        </div>

        {/* Target & End Navigation Controls */}
        <div className={`grid grid-cols-1 md:grid-cols-12 gap-3 items-center ${isCompact ? 'pt-3' : 'pt-5'}`}>
          {/* Target Stepper */}
          <div className="md:col-span-4 flex items-center gap-2">
            <button 
              onClick={() => {
                const curIdx = allowedTargets.indexOf(selectedTarget);
                if (curIdx > 0) setSelectedTarget(allowedTargets[curIdx - 1]);
              }}
              disabled={allowedTargets.indexOf(selectedTarget) <= 0}
              className={`bg-slate-100 hover:bg-slate-200 disabled:opacity-30 disabled:pointer-events-none rounded-xl text-slate-800 transition-all active:scale-95 ${isCompact ? 'p-2' : 'p-3'}`}
              title="Bantalan Sebelumnya (PageUp)"
            >
              <ChevronLeft className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
            </button>

            <div className={`flex-1 bg-slate-900 text-white rounded-xl flex items-center justify-between shadow-xs ${isCompact ? 'px-3 py-1.5' : 'px-5 py-3'}`}>
              <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">BANTALAN</span>
              <div className="flex items-center gap-2">
                <select 
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(Number(e.target.value))}
                  className={`bg-transparent font-black font-oswald italic tracking-tight text-white outline-none cursor-pointer text-center ${isCompact ? 'text-xl' : 'text-2xl md:text-3xl'}`}
                >
                  {allowedTargets.map(t => (
                    <option key={t} value={t} className="bg-slate-900 text-white text-base font-bold">
                      Bantalan {t}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-[9px] font-bold text-slate-400">
                dari {allowedTargets.length}
              </span>
            </div>

            <button 
              onClick={() => {
                const curIdx = allowedTargets.indexOf(selectedTarget);
                if (curIdx < allowedTargets.length - 1) setSelectedTarget(allowedTargets[curIdx + 1]);
              }}
              disabled={allowedTargets.indexOf(selectedTarget) >= allowedTargets.length - 1}
              className={`bg-slate-100 hover:bg-slate-200 disabled:opacity-30 disabled:pointer-events-none rounded-xl text-slate-800 transition-all active:scale-95 ${isCompact ? 'p-2' : 'p-3'}`}
              title="Bantalan Berikutnya (PageDown)"
            >
              <ChevronRight className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
            </button>
          </div>

          {/* End / Rambahan Tabs */}
          <div className="md:col-span-8 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {Array.from({ length: totalEnds }).map((_, idx) => {
              const isActive = currentEnd === idx;
              return (
                <button
                  key={idx}
                  onClick={() => setCurrentEnd(idx)}
                  className={`flex-1 min-w-[54px] rounded-xl font-black font-oswald uppercase italic tracking-wider transition-all border ${
                    isCompact ? 'py-1 px-1 text-xs' : 'py-3 px-2 text-xs'
                  } ${
                    isActive 
                      ? 'bg-purple-600 text-white border-purple-700 shadow-xs scale-102 z-10' 
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <div className="text-[8px] opacity-75 font-sans font-bold">END</div>
                  <div className={isCompact ? 'text-sm font-black' : 'text-base font-black'}>{idx + 1}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stage Switcher & Next Round Banner */}
        {(categoryStages.length > 1 || (activeStageInfo?.isComplete && (activeCategoryConfig?.h2hStartSize || 0) > 0)) && (
          <div className={`border-t border-slate-100 flex flex-col gap-2 ${isCompact ? 'mt-2.5 pt-2.5' : 'mt-4 pt-4'}`}>
            {categoryStages.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 mr-1">
                  Babak ({getCategoryDisplayName(activeCategoryForStages, event.settings?.categoryConfigs)}):
                </span>
                {categoryStages.map(st => {
                  const stInfo = categoryStageStatusMap[st.sessionId];
                  const isSel = activeSession === st.sessionId;
                  const isDone = Boolean(stInfo?.isComplete);
                  return (
                    <button
                      key={st.sessionId}
                      type="button"
                      onClick={() => handleSelectSession(st.sessionId)}
                      className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1.5 ${
                        isSel
                          ? st.sessionId === 'QUAL'
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-purple-700 text-white border-purple-700 shadow-xs'
                          : isDone
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{st.label}</span>
                      {isDone && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {activeStageInfo?.isComplete && (nextStageMeta || (activeCategoryConfig?.h2hStartSize || 0) > 0) && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-bold">
                    {nextStageMeta
                      ? `Babak ${currentStageMeta?.label} (${getCategoryDisplayName(activeCategoryForStages, event.settings?.categoryConfigs)}) selesai! Lanjut input skor ${nextStageMeta.label}.`
                      : `Babak ${currentStageMeta?.label} (${getCategoryDisplayName(activeCategoryForStages, event.settings?.categoryConfigs)}) selesai! Siap masuk Bagan Aduan (${activeCategoryConfig?.h2hStartSize} Besar).`}
                  </span>
                </div>
                {nextStageMeta ? (
                  <button
                    type="button"
                    onClick={() => handleSelectSession(nextStageMeta.sessionId)}
                    className="shrink-0 px-3.5 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-xs active:scale-95"
                  >
                    <span>Buka {nextStageMeta.label}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                ) : onOpenElimination ? (
                  <button
                    type="button"
                    onClick={() => onOpenElimination(activeCategoryForStages)}
                    className="shrink-0 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-xs active:scale-95"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>Buka Bagan Aduan ({activeCategoryConfig?.h2hStartSize} Besar)</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Ianseo Target Quick Strip */}
        <div className={`border-t border-slate-100 flex items-center justify-between gap-2 overflow-x-auto ${isCompact ? 'mt-2.5 pt-2.5' : 'mt-4 pt-4'}`}>
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 shrink-0 mr-1">
              Bantalan:
            </span>
            {allowedTargets.map(t => {
              const status = targetCompletionMap[t];
              const isSelected = selectedTarget === t;

              let colorBadge = 'bg-slate-100 text-slate-700 border-slate-200';
              if (status === 'FULL') {
                colorBadge = 'bg-emerald-500 text-white border-emerald-600 shadow-xs';
              } else if (status === 'PARTIAL') {
                colorBadge = 'bg-amber-400 text-slate-900 border-amber-500 shadow-xs';
              }

              return (
                <button
                  key={t}
                  onClick={() => setSelectedTarget(t)}
                  className={`rounded-lg font-black font-oswald italic transition-all shrink-0 border flex items-center justify-center relative ${
                    isCompact ? 'w-7 h-7 text-[11px]' : 'w-9 h-9 text-xs'
                  } ${
                    isSelected 
                      ? 'ring-2 ring-purple-600 ring-offset-1 scale-105 font-extrabold z-10' 
                      : 'hover:opacity-80'
                  } ${colorBadge}`}
                  title={`Bantalan ${t} - ${status === 'FULL' ? 'Semua Terisi' : status === 'PARTIAL' ? 'Sebagian Terisi' : 'Belum Ada Skor'}`}
                >
                  {t}
                </button>
              );
            })}
          </div>

          {/* Auto advance toggle checkbox */}
          <label className="flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-bold text-slate-600 shrink-0 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={autoAdvanceTarget}
              onChange={(e) => setAutoAdvanceTarget(e.target.checked)}
              className="w-3.5 h-3.5 text-purple-600 rounded border-slate-300 focus:ring-purple-500"
            />
            <span>Auto-loncat bantalan setelah simpan</span>
          </label>
        </div>
      </div>

      {/* Main Ianseo Score Matrix Table */}
      <div 
        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden transition-all"
        style={{ zoom: `${zoomScale}%` }}
      >
        {/* Table Subheader with Info */}
        <div className={`${isCompact ? 'p-3 px-4' : 'p-5'} bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5">
            <span className={`${isCompact ? 'w-8 h-8 text-base' : 'w-10 h-10 text-xl'} rounded-xl bg-slate-900 text-white font-black font-oswald italic flex items-center justify-center shadow-xs`}>
              {selectedTarget}
            </span>
            <div>
              <h3 className={`${isCompact ? 'text-base' : 'text-lg'} font-black font-oswald uppercase italic text-slate-900 leading-none`}>
                Bantalan {selectedTarget} &bull; {currentStageMeta?.label || 'Kualifikasi'} &bull; Rambahan {currentEnd + 1}
              </h3>
              <p className="text-[10px] md:text-[11px] font-semibold text-slate-600 mt-0.5">
                Ketik nilai di Numpad &bull; Panah otomatis lompat ke atlet berikutnya setelah terisi penuh &bull; Tekan Tab atau Panah
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold text-slate-700">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Lengkap
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span> Sebagian
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-200 border border-slate-300"></span> Kosong
            </span>
          </div>
        </div>

        {/* The Matrix Table */}
        <div className="overflow-x-auto">
          <table className={`w-full text-left border-collapse ${isCompact ? 'min-w-[700px]' : 'min-w-[900px]'}`}>
            <thead>
              <tr className="bg-slate-900 text-white text-[9px] md:text-[10px] font-black uppercase tracking-wider">
                <th className={`${isCompact ? 'py-2 px-2 w-12' : 'py-3 px-4 w-16'} text-center border-r border-slate-800`}>Target</th>
                <th className={`${isCompact ? 'py-2 px-3 min-w-[150px]' : 'py-3 px-4 min-w-[220px]'} border-r border-slate-800`}>Pemanah &amp; Klub</th>
                <th className={`${isCompact ? 'py-2 px-2 min-w-[110px]' : 'py-3 px-4 min-w-[140px]'} border-r border-slate-800`}>Kategori &amp; Face</th>
                <th className={`${isCompact ? 'py-2 px-2' : 'py-3 px-4'} text-center border-r border-slate-800`} colSpan={maxArrowsInScope}>
                  Anak Panah (Nilai Sesuai Face Target)
                </th>
                {hasHbaInScope && (
                  <th className={`${isCompact ? 'py-2 px-2 w-20' : 'py-3 px-3 w-24'} text-center border-r border-slate-800 bg-slate-800`}>
                    Run (s)
                  </th>
                )}
                <th className={`${isCompact ? 'py-2 px-2 w-16' : 'py-3 px-3 w-20'} text-center border-r border-slate-800 bg-slate-800`}>End Tot</th>
                <th className={`${isCompact ? 'py-2 px-2 w-20' : 'py-3 px-3 w-24'} text-center border-r border-slate-800 bg-slate-850`}>Kumulatif</th>
                <th className={`${isCompact ? 'py-2 px-2 w-12' : 'py-3 px-3 w-16'} text-center border-r border-slate-800`}>{scoringColumnLabels.col1}</th>
                <th className={`${isCompact ? 'py-2 px-2 w-12' : 'py-3 px-3 w-14'} text-center border-r border-slate-800`}>{scoringColumnLabels.col2}</th>
                <th className={`${isCompact ? 'py-2 px-2 w-12' : 'py-3 px-3 w-16'} text-center`}>Reset</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm font-bold">
              {archersToDisplay.map((archer, archerIdx) => {
                const config = findCategoryConfig(archer.category, event.settings?.categoryConfigs);
                const targetType = config?.targetType;
                const isArcherHba = isHbaTargetType(targetType) || config?.traditionalDivision === 'HBA';
                const isArcherUnlimited = isUnlimitedHbaCategory(config);
                const numArrows = getStageArrowsCount(config);
                const elimRank = isElimSession ? activeStageInfo?.rankMap?.[archer.id] : undefined;
                const archerScore: ArcherScoreState = localArcherScores[archer.id] || {
                  arrows: new Array(numArrows).fill(-1),
                  total: 0,
                  count6: 0,
                  count5: 0
                };
                const rowArrowsCount = isArcherUnlimited
                  ? Math.max(numArrows, archerScore.arrows.length)
                  : numArrows;

                const prevTotal = cumulativeScores[archer.id] || 0;
                const grandTotal = Math.round((prevTotal + (archerScore.total || 0) + Number.EPSILON) * 100) / 100;

                const filledCount = archerScore.arrows.filter(v => v !== -1).length;
                const isTargetFilled = isArcherUnlimited
                  ? filledCount > 0
                  : archerScore.arrows.slice(0, numArrows).every(v => v !== -1);
                const hasAnyScore = filledCount > 0;

                return (
                  <tr 
                    key={archer.id}
                    className={`hover:bg-slate-50/90 transition-colors ${
                      activeCell?.archerId === archer.id ? 'bg-purple-50/40' : ''
                    }`}
                  >
                    {/* Position Badge: 1A, 1B, etc */}
                    <td className={`${isCompact ? 'py-2 px-2' : 'py-4 px-4'} text-center border-r border-slate-100`}>
                      <div className={`${isCompact ? 'w-8 h-8 text-sm rounded-lg' : 'w-12 h-12 text-xl rounded-2xl'} mx-auto bg-slate-900 text-white font-black font-oswald italic flex items-center justify-center shadow-xs`}>
                        {archer.targetNo || selectedTarget}{archer.position || String.fromCharCode(65 + archerIdx)}
                      </div>
                      {elimRank && (
                        <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-purple-700 text-white text-[9px] font-black">
                          #{elimRank}
                        </span>
                      )}
                    </td>

                    {/* Archer Name & Club */}
                    <td className={`${isCompact ? 'py-2 px-2' : 'py-4 px-4'} border-r border-slate-100`}>
                      <div className={`font-black font-oswald uppercase italic text-slate-900 leading-tight truncate ${isCompact ? 'text-sm max-w-[170px]' : 'text-base max-w-[220px]'}`}>
                        {archer.name}
                      </div>
                      <div className={`font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate ${isCompact ? 'text-[10px] max-w-[150px]' : 'text-[11px] max-w-[200px]'}`}>
                        {archer.club || 'Independen'}
                      </div>
                    </td>

                    {/* Category & Face Info */}
                    <td className={`${isCompact ? 'py-2 px-2' : 'py-4 px-4'} border-r border-slate-100`}>
                      <div className={`inline-block bg-slate-100 text-slate-800 rounded-md font-black uppercase tracking-wider border border-slate-200 truncate ${
                        isCompact ? 'px-1.5 py-0.5 text-[9px] max-w-[120px]' : 'px-2.5 py-1 text-[10px] max-w-[160px]'
                      }`}>
                        {CATEGORY_LABELS[archer.category] || archer.category}
                      </div>
                      <div className="text-[9px] font-bold text-slate-600 mt-1 flex items-center gap-1.5">
                        <TargetFaceSvg
                          targetType={targetType || TargetType.STANDARD}
                          hbaConfig={config?.hbaConfig}
                          jemparingConfig={config?.jemparingConfig}
                          compact
                          className={`${targetType === TargetType.HBA_SUPER_SEMAR ? 'w-10 h-4' : 'w-5 h-5'} shrink-0`}
                        />
                        <span className="truncate">
                          {targetType === TargetType.BANDUL_JEMPARING ? 'Bandul Jemparing' :
                           targetType === TargetType.HBA_ABILASA_7_5M ? 'Abilasa 7.5m' :
                           targetType === TargetType.HBA_ABILASA_10M ? 'Abilasa 10m' :
                           targetType === TargetType.HBA_SUPER_SEMAR ? 'Super Semar' :
                           targetType === TargetType.HBA_TARGET ? 'Target HBA' :
                           targetType === TargetType.PUTA ? 'Puta (2-1)' : 
                           targetType === TargetType.TRADITIONAL_PUTA ? 'Trad Puta' :
                           targetType === TargetType.TRADITIONAL_6_RING ? '6-Ring' :
                           targetType === TargetType.FACE_5_RING ? '5-Ring' :
                           targetType === TargetType.FACE_MEGA_MENDUNG ? 'Mega Mendung' :
                           'WA Standard'}
                        </span>
                      </div>
                    </td>

                    {/* Arrow Inputs with Exact Face Target Colors */}
                    <td className={`${isCompact ? 'py-1.5 px-2' : 'py-3 px-3'} border-r border-slate-100`} colSpan={maxArrowsInScope}>
                      <div className={`flex items-center flex-wrap ${isCompact ? 'gap-1' : 'gap-2'} justify-center`}>
                        {Array.from({ length: rowArrowsCount }).map((_, arrowIdx) => {
                          const val = archerScore.arrows[arrowIdx] ?? -1;
                          const style = getArrowTargetStyle(val, targetType);
                          const isActive = activeCell?.archerId === archer.id && activeCell?.arrowIdx === arrowIdx;

                          return (
                            <div key={arrowIdx} className="relative flex flex-col items-center">
                              <span className={`font-black text-slate-700 uppercase ${isCompact ? 'text-[7px] mb-0.5' : 'text-[8px] mb-1'}`}>
                                P{arrowIdx + 1}
                              </span>
                              <input
                                ref={el => {
                                  cellRefs.current[`${archer.id}-${arrowIdx}`] = el;
                                }}
                                type="text"
                                readOnly
                                value={val === -1 ? '' : (val === 0 ? 'M' : val)}
                                onFocus={() => setActiveCell({ archerId: archer.id, arrowIdx })}
                                onClick={() => setActiveCell({ archerId: archer.id, arrowIdx })}
                                onKeyDown={(e) => handleCellKeyDown(e, archer.id, arrowIdx, targetType, config)}
                                placeholder="-"
                                className={`text-center font-black font-oswald rounded-xl border transition-all cursor-pointer select-none outline-none ${
                                  isCompact 
                                    ? 'w-8 h-9 sm:w-9 sm:h-10 md:w-9 md:h-11 text-lg md:text-xl' 
                                    : 'w-12 h-14 md:w-14 md:h-16 text-2xl md:text-3xl border-2'
                                } ${
                                  isActive
                                    ? 'ring-3 ring-purple-500/40 border-purple-600 scale-105 z-10 shadow-md'
                                    : `${style.border} ${val !== -1 ? 'shadow-2xs' : 'hover:border-slate-400'}`
                                } ${style.bg} ${style.text}`}
                              />
                            </div>
                          );
                        })}

                        {isArcherUnlimited && (
                          <div className="flex flex-col items-center">
                            <span className={`font-black text-transparent uppercase select-none ${isCompact ? 'text-[7px] mb-0.5' : 'text-[8px] mb-1'}`}>+</span>
                            <button
                              type="button"
                              onClick={() => handleAddUnlimitedArrow(archer.id)}
                              title="Tambah slot anak panah (Track tak terbatas)"
                              className={`rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-dashed border-slate-400 flex items-center justify-center transition-all active:scale-95 ${
                                isCompact ? 'w-8 h-9 sm:w-9 sm:h-10 md:w-9 md:h-11' : 'w-12 h-14 md:w-14 md:h-16'
                              }`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {/* If this category has fewer arrows than maxArrowsInScope, show padded blanks */}
                        {!isArcherUnlimited && rowArrowsCount < maxArrowsInScope && Array.from({ length: maxArrowsInScope - rowArrowsCount }).map((_, i) => (
                          <div 
                            key={i} 
                            className={`rounded-xl bg-slate-50 border border-dashed border-slate-200 opacity-20 flex items-center justify-center text-slate-300 font-black text-xs ${
                              isCompact ? 'w-8 h-9 sm:w-9 sm:h-10' : 'w-12 h-14 md:w-14 md:h-16'
                            }`}
                          >
                            -
                          </div>
                        ))}
                      </div>
                    </td>

                    {/* Optional HBA Run Timing Cell */}
                    {hasHbaInScope && (
                      <td className={`${isCompact ? 'py-1.5 px-1.5' : 'py-3 px-2'} text-center border-r border-slate-100 bg-slate-50/40`}>
                        {isArcherHba ? (
                          <div className="flex flex-col items-center gap-1">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              placeholder={`${config?.hbaConfig?.parTimeSec ?? 14}s`}
                              value={archerScore.runTimeSec !== undefined && archerScore.runTimeSec > 0 ? archerScore.runTimeSec : ''}
                              onChange={e => {
                                const parsed = parseFloat(e.target.value);
                                handleUpdateHbaMetrics(archer.id, {
                                  runTimeSec: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
                                });
                              }}
                              className="w-14 px-1.5 py-1 text-center font-mono font-black text-xs bg-white border border-slate-300 rounded-lg text-slate-900 tabular-nums outline-none focus:border-slate-900"
                              title={`Par: ${config?.hbaConfig?.parTimeSec ?? 14}s • Max: ${config?.hbaConfig?.maxTimeSec ?? 22}s`}
                            />
                            <div className="flex items-center gap-1 text-[9px] font-mono tabular-nums text-slate-600">
                              <span>GF:</span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateHbaMetrics(archer.id, {
                                    gaitFaultCount: Math.max(0, (archerScore.gaitFaultCount || 0) - 1)
                                  })
                                }
                                className="px-1 bg-slate-200 hover:bg-slate-300 rounded font-black"
                              >
                                -
                              </button>
                              <span className="font-black text-slate-900">{archerScore.gaitFaultCount || 0}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateHbaMetrics(archer.id, {
                                    gaitFaultCount: (archerScore.gaitFaultCount || 0) + 1
                                  })
                                }
                                className="px-1 bg-slate-200 hover:bg-slate-300 rounded font-black"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">-</span>
                        )}
                      </td>
                    )}

                    {/* End Total */}
                    <td className={`${isCompact ? 'py-2 px-2' : 'py-4 px-3'} text-center border-r border-slate-100 bg-slate-50/50`}>
                      <div className={`font-black font-oswald italic text-slate-900 ${isCompact ? 'text-xl' : 'text-3xl'}`}>
                        {archerScore.total || 0}
                      </div>
                      <span className="text-[8px] md:text-[9px] font-bold text-slate-600 uppercase">
                        {isTargetFilled ? '✓ Lengkap' : hasAnyScore ? 'Proses' : '-'}
                      </span>
                    </td>

                    {/* Cumulative Total (Previous ends + this end) */}
                    <td className={`${isCompact ? 'py-2 px-2' : 'py-4 px-3'} text-center border-r border-slate-100 bg-purple-50/30`}>
                      <div className={`font-black font-oswald italic text-purple-900 ${isCompact ? 'text-lg' : 'text-2xl'}`}>
                        {grandTotal}
                      </div>
                      <span className="text-[8px] md:text-[9px] font-bold text-purple-600 uppercase tracking-tighter">
                        +{archerScore.total || 0}
                      </span>
                    </td>

                    {/* 10+X or 6s count */}
                    <td className={`${isCompact ? 'py-2 px-2 text-base' : 'py-4 px-3 text-xl'} text-center border-r border-slate-100 font-black font-oswald text-amber-800`}>
                      {archerScore.count6 || 0}
                    </td>

                    {/* X or 5s count */}
                    <td className={`${isCompact ? 'py-2 px-2 text-base' : 'py-4 px-3 text-xl'} text-center border-r border-slate-100 font-black font-oswald text-amber-700`}>
                      {archerScore.count5 || 0}
                    </td>

                    {/* Reset Button */}
                    <td className={`${isCompact ? 'py-2 px-1' : 'py-4 px-3'} text-center`}>
                      <button
                        onClick={() => handleResetArcherEnd(archer.id)}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all active:scale-90"
                        title="Reset skor pemanah ini pada rambahan aktif"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {archersToDisplay.length === 0 && (
                <tr>
                  <td colSpan={10 + maxArrowsInScope} className="py-12 text-center text-slate-400">
                    <User className="w-10 h-10 mx-auto mb-2 text-slate-200" />
                    <p className="font-bold text-sm">Tidak ada pemanah pada Bantalan {selectedTarget}</p>
                    <p className="text-xs mt-1">Pastikan atlet sudah dialokasikan bantalan melalui Admin Panel.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer with Dual Save Buttons */}
        {archersToDisplay.length > 0 && (
          <div className={`${isCompact ? 'p-3' : 'p-5'} bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3`}>
            <div className="text-xs font-semibold text-slate-600">
              💡 <b>Navigasi Cepat PC:</b> Tekan <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-[10px]">Ctrl + S</kbd> untuk simpan, <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-[10px]">PageUp</kbd> / <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-[10px]">PageDown</kbd> ganti bantalan.
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSaveTarget(false)}
                className="flex-1 sm:flex-none px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs md:text-sm flex items-center justify-center gap-2 transition-all shadow-xs active:scale-95"
                title="Simpan skor tanpa loncat bantalan"
              >
                <Save className="w-4 h-4" /> SIMPAN SKOR (Ctrl+S)
              </button>

              <button
                type="button"
                onClick={() => handleSaveTarget(true)}
                className="flex-1 sm:flex-none px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs md:text-sm flex items-center justify-center gap-2 transition-all shadow-xs active:scale-95"
                title="Simpan skor dan langsung pindah ke bantalan berikutnya"
              >
                SIMPAN &amp; LANJUT ➜
              </button>
            </div>
          </div>
        )}
      </div>

      {/* On-Screen Ianseo Quick Keypad (Optional reference & touch/mouse click) */}
      {showKeypad && activeArcher && (
        <div className={`bg-white rounded-2xl border border-slate-200 shadow-xs animate-in slide-in-from-bottom-3 ${isCompact ? 'p-3' : 'p-5'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5 mb-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-black text-xs font-oswald italic">
                {activeArcher.targetNo}{activeArcher.position}
              </span>
              <div>
                <span className="text-xs font-black font-oswald uppercase italic text-slate-900">
                  Keypad: {activeArcher.name}
                </span>
                <span className="text-[10px] text-slate-500 font-semibold block">
                  Klik tombol untuk mengisi panah aktif (P{(activeCell?.arrowIdx ?? 0) + 1})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              <button
                type="button"
                onClick={() => setShowTargetPreview(p => !p)}
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all active:scale-95 ${
                  showTargetPreview
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>{showTargetPreview ? 'Tutup Target' : 'Visual Target'}</span>
              </button>
              <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                Target: {activeConfig?.targetType || 'Standard'}
              </span>
            </div>
          </div>

          {showTargetPreview && (
            <div className="mb-3 p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center gap-1.5">
              <TargetFaceSvg
                targetType={activeConfig?.targetType || TargetType.STANDARD}
                hbaConfig={activeConfig?.hbaConfig}
                jemparingConfig={activeConfig?.jemparingConfig}
                onSelectScore={(val) => {
                  if (!activeCell) {
                    handleSetArrowValue(activeArcher.id, 0, val);
                  } else {
                    handleSetArrowValue(activeCell.archerId, activeCell.arrowIdx, val);
                  }
                }}
                className={activeConfig?.targetType === TargetType.HBA_SUPER_SEMAR ? 'w-full max-w-[360px] h-auto' : 'w-44 h-44'}
              />
              <span className="text-[9px] font-bold text-slate-600">
                Ketuk zona target untuk mengisi panah aktif (P{(activeCell?.arrowIdx ?? 0) + 1})
              </span>
            </div>
          )}

          {/* Target Face Colored Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center sm:justify-start">
            {keypadOptions.map((opt, i) => {
              const style = getArrowTargetStyle(opt, activeConfig?.targetType);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    if (!activeCell) {
                      handleSetArrowValue(activeArcher.id, 0, opt);
                    } else {
                      handleSetArrowValue(activeCell.archerId, activeCell.arrowIdx, opt);
                    }
                  }}
                  className={`${isCompact ? 'w-10 h-10 sm:w-11 sm:h-11 text-xl' : 'w-14 h-14 sm:w-16 sm:h-16 text-2xl md:text-3xl'} rounded-xl font-black font-oswald border transition-all shadow-2xs active:scale-95 flex items-center justify-center ${style.bg} ${style.text} ${style.border} hover:brightness-105`}
                >
                  {opt}
                </button>
              );
            })}

            {/* Backspace Button */}
            <button
              type="button"
              onClick={() => {
                if (!activeCell) return;
                handleSetArrowValue(activeCell.archerId, activeCell.arrowIdx, -1);
              }}
              className={`${isCompact ? 'px-3 h-10 sm:h-11 text-[11px]' : 'px-5 h-14 sm:h-16 text-xs'} rounded-xl font-black uppercase bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-all active:scale-95 flex items-center gap-1.5`}
              title="Hapus panah aktif (Backspace)"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Hapus
            </button>
          </div>
        </div>
      )}

      {/* Mobile Pinned Bottom Save Bar */}
      {archersToDisplay.length > 0 && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-[90] bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] flex items-center gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => handleSaveTarget(false)}
            className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
          >
            <Save className="w-4 h-4 shrink-0" /> Simpan
          </button>
          <button
            type="button"
            onClick={() => handleSaveTarget(true)}
            className="flex-1 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-black font-oswald uppercase italic tracking-wider text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
          >
            Simpan &amp; Lanjut ➜
          </button>
        </div>
      )}

      {/* Floating Save Toast */}
      {showToast && (
        <div className="fixed bottom-20 md:bottom-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-7 py-3.5 rounded-2xl font-black font-oswald uppercase italic tracking-wider text-sm shadow-2xl animate-in slide-in-from-bottom-10 flex items-center gap-3 z-[300] border border-slate-700">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" /> {showToast}
        </div>
      )}
    </div>
  );
};

export default QuickScoringPanel;
