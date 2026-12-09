import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Trophy, Clock, X, Swords, Medal, LayoutList, Target, ChevronRight, ChevronDown, ListFilter, Info, Activity, Monitor, Search, Check, Maximize2, Pause, Play, ChevronLeft, Youtube, Heart, AlertTriangle, Award, Sparkles, ArrowUp } from 'lucide-react';
import { ArcheryEvent, CategoryType, Match, TargetType, Sponsorship } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import ArcusLogo from './ArcusLogo';
import { motion, AnimatePresence } from 'motion/react';
import { resolveGoogleDriveUrl } from '../lib/photoService';
import {
  buildAutoTeamsFromQualification,
  buildRankedArchersForElimination,
  computeArrowHighCounts,
  getCategoryScoringStages,
  getEndsForMatchRound,
  getNormalizedScoreSession,
  getSeedPairsForSize,
  getStageLabel
} from '../lib/bracketSeeding';
import {
  getSetSystemTargetPoints,
  isModernWACategory,
  isTeamCategory
} from '../lib/worldArcheryPresets';
import { findCategoryConfig } from '../lib/firestoreUtils';
import { getHbaTargetPointValues, isHbaTargetType } from '../lib/traditionalRuleEngine';
import { useTranslation } from '../lib/i18n';

const getElimRoundMeta = (roundNum: number) => {
  if (roundNum === 1) return { short: 'JUARA 3', full: 'PEREBUTAN JUARA 3', pill: 'Juara 3' };
  if (roundNum === 2) return { short: 'FINAL', full: 'FINAL (JUARA 1 & 2)', pill: 'Final' };
  if (roundNum === 4) return { short: '4 BESAR', full: '4 BESAR (SEMIFINAL)', pill: '4 Besar' };
  if (roundNum === 8) return { short: '8 BESAR', full: '8 BESAR (PEREMPAT FINAL)', pill: '8 Besar' };
  if (roundNum === 16) return { short: '16 BESAR', full: '16 BESAR (1/8 FINAL)', pill: '16 Besar' };
  if (roundNum === 32) return { short: '32 BESAR', full: '32 BESAR (1/16 FINAL)', pill: '32 Besar' };
  if (roundNum === 64) return { short: '64 BESAR', full: '64 BESAR (1/32 FINAL)', pill: '64 Besar' };
  return { short: `${roundNum} BESAR`, full: `${roundNum} BESAR (1/${roundNum / 2} FINAL)`, pill: `${roundNum} Besar` };
};

interface Props {
  state: ArcheryEvent;
  onBack: () => void;
  onViewMedalStandings?: () => void;
  startInTVMode?: boolean;
}

const SponsorMatras = () => {
  const [index, setIndex] = useState(0);
  const sponsors = [
    { title: "HIT THE TARGET", desc: "ARCUS DIGITAL - SMART ARCHERY SYSTEM", color: "bg-arcus-red" },
    { title: "POWERED BY", desc: "TRADITIONAL ARCHERY INDONESIA", color: "bg-slate-900" },
    { title: "OFFICIAL PARTNER", desc: "LOCAL CLUB ARCHERY INDONESIA", color: "bg-blue-900" }
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setIndex(prev => (prev + 1) % sponsors.length);
    }, 180000); // 3 Menit (180 detik)
    return () => clearInterval(timer);
  }, []);

  const current = sponsors[index];

  return (
    <div className={`hidden xl:flex items-center gap-4 ${current.color} rounded-lg px-6 py-2 border border-white/10 shadow-lg animate-in fade-in duration-1000 overflow-hidden relative group shrink-0`}>
       <div className="absolute inset-0 bg-white/5 skew-x-12 -translate-x-full group-hover:translate-x-full transition-transform duration-[2000ms]" />
       <div className="relative z-10 flex flex-col">
          <p className="text-[8px] font-black text-white/90 uppercase italic tracking-[0.2em]">{current.title}</p>
          <p className="text-white text-xs font-black uppercase italic tracking-tighter">{current.desc}</p>
       </div>
    </div>
  );
};

const FooterSponsorshipSlider = ({ tournamentName, sponsorships, isTVMode }: { tournamentName: string, sponsorships?: Sponsorship[], isTVMode: boolean }) => {
  const [index, setIndex] = useState(0);
  const sponsors = useMemo(() => {
    if (sponsorships && sponsorships.length > 0) {
      return sponsorships.map(s => ({
        title: s.title || "OFFICIAL PARTNER",
        name: s.name || "PARTNER RESMI",
        logoUrl: s.logoUrl || '',
        icon: s.logoUrl ? null : <Award className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
      }));
    }
    return [
      { title: "HOSTED BY", name: tournamentName, logoUrl: '', icon: <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" /> },
      { title: "OFFICIAL PARTNER", name: "ARCUS DIGITAL ARCHERY", logoUrl: '', icon: <Activity className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" /> },
      { title: "SUPPORTED BY", name: "TRADITIONAL ARCHERY ID", logoUrl: '', icon: <Medal className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" /> },
      { title: "EQUIPMENT BY", name: "ARCUS PRO SHOP", logoUrl: '', icon: <Target className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" /> }
    ];
  }, [tournamentName, sponsorships]);

  useEffect(() => {
    if (sponsors.length <= 1) return;
    const timer = setInterval(() => {
      setIndex(prev => (prev + 1) % sponsors.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [sponsors.length]);

  const current = sponsors[index] || sponsors[0];

  return (
    <div className={`border flex items-center min-w-0 transition-all duration-700 ${
      isTVMode 
        ? 'rounded-2xl px-4 sm:px-5 py-2.5 sm:py-3 gap-3 sm:gap-4 bg-slate-900/90 border-white/20 text-white shadow-2xl backdrop-blur-md' 
        : 'rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2 sm:py-2.5 gap-3 sm:gap-3.5 bg-white border-slate-200/90 text-slate-900 shadow-sm ring-1 ring-slate-100'
    }`}>
      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.35 }}
          className={`flex items-center min-w-0 flex-1 ${isTVMode ? 'gap-3 sm:gap-4' : 'gap-3 sm:gap-3.5'}`}
        >
          {/* Balanced Logo Showcase Box */}
          <div className={`bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center shrink-0 overflow-hidden ${
            isTVMode
              ? 'h-12 sm:h-15 min-w-[3.25rem] sm:min-w-[4.25rem] px-2.5 py-1 rounded-xl'
              : 'h-10 sm:h-12 min-w-[2.75rem] sm:min-w-[3.5rem] px-2 sm:px-2.5 py-1 rounded-xl'
          }`}>
            {current.logoUrl ? (
              <img 
                src={resolveGoogleDriveUrl(current.logoUrl)} 
                alt={current.name} 
                className={`w-auto object-contain drop-shadow-2xs ${
                  isTVMode
                    ? 'max-h-10 sm:max-h-12 max-w-[120px] sm:max-w-[160px]'
                    : 'max-h-8 sm:max-h-10 max-w-[96px] sm:max-w-[140px]'
                }`}
                referrerPolicy="no-referrer" 
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                  const fallback = e.currentTarget.parentElement?.querySelector('.logo-fallback');
                  if (fallback) (fallback as HTMLElement).style.display = 'flex';
                }}
              />
            ) : null}
            <div 
              className={`logo-fallback ${current.logoUrl ? 'hidden' : 'flex'} items-center justify-center w-full h-full bg-slate-900 text-amber-400 font-black font-oswald rounded-lg uppercase tracking-wider px-2 ${
                isTVMode ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
              }`}
            >
              {current.icon || (current.name ? current.name.substring(0, 2) : <Award className="w-4 h-4 text-amber-400" />)}
            </div>
          </div>

          {/* Sponsor Title & Name */}
          <div className="min-w-0 overflow-hidden">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className={`font-black uppercase tracking-[0.2em] rounded-full font-mono shadow-2xs ${
                isTVMode 
                  ? 'text-[8px] sm:text-[9.5px] px-2.5 py-0.5 bg-amber-400/20 text-amber-300 border border-amber-400/30' 
                  : 'text-[7.5px] sm:text-[9px] px-2.5 py-0.5 bg-slate-900 text-amber-300'
              }`}>
                {current.title}
              </span>
              {sponsors.length > 1 && (
                <span className={`text-[8px] sm:text-[9px] font-bold ${isTVMode ? 'text-white/60' : 'text-slate-500'}`}>
                  • {index + 1}/{sponsors.length}
                </span>
              )}
            </div>
            <p className={`font-black font-oswald uppercase italic tracking-wider truncate leading-tight ${
              isTVMode ? 'text-sm sm:text-xl text-white' : 'text-xs sm:text-base text-slate-950'
            }`}>
              {current.name}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

const TVVideoSponsor = ({ sponsorships }: { sponsorships?: Sponsorship[] }) => {
  const [index, setIndex] = useState(0);
  const sponsorsWithVideo = useMemo(() => 
    (sponsorships || []).filter(s => s.videoUrl), 
    [sponsorships]
  );

  useEffect(() => {
    if (sponsorsWithVideo.length <= 1) return;
    const timer = setInterval(() => {
      setIndex(prev => (prev + 1) % sponsorsWithVideo.length);
    }, 60000); 
    return () => clearInterval(timer);
  }, [sponsorsWithVideo.length]);

  if (sponsorsWithVideo.length === 0) return null;

  const current = sponsorsWithVideo[index];
  
  const getEmbedUrl = (url: string) => {
    if (url.includes('youtube.com') || url.includes('youtu.be')) {
      const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
      const match = url.match(regExp);
      const id = (match && match[2].length === 11) ? match[2] : null;
      if (id) return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}`;
    }
    return url;
  };

  return (
    <div className="w-full h-full bg-black rounded-[3rem] overflow-hidden shadow-2xl border-4 border-white/5 relative group">
       <iframe 
         src={getEmbedUrl(current.videoUrl!)} 
         className="w-full h-full border-0" 
         allow="autoplay; encrypted-media" 
         allowFullScreen
         title={`Sponsor Video: ${current.name}`}
       />
       <div className="absolute top-8 left-8 flex items-center gap-3">
          <div className="bg-slate-950/80 backdrop-blur-md px-4 py-2 rounded-xl flex items-center gap-3 border border-white/10">
             <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
             <span className="text-[10px] font-black text-white uppercase tracking-widest">ARCUS BROADCAST</span>
          </div>
       </div>
       <div className="absolute bottom-8 left-8 right-8">
          <div className="bg-slate-950/80 backdrop-blur-md p-6 rounded-2xl flex items-center justify-between border border-white/10">
             <div className="flex items-center gap-4">
                {current.logoUrl && <img src={resolveGoogleDriveUrl(current.logoUrl)} className="w-12 h-12 rounded-xl object-contain bg-white p-2" alt="" referrerPolicy="no-referrer" />}
                <div>
                  <p className="text-[10px] font-black text-white/80 uppercase tracking-[0.2em]">{current.title}</p>
                  <p className="text-xl font-black text-white uppercase font-oswald italic tracking-wider">{current.name}</p>
                </div>
             </div>
          </div>
       </div>
    </div>
  );
};

const LiveScoreboard: React.FC<Props> = ({ state, onBack, onViewMedalStandings, startInTVMode = false }) => {
  const { t, lang } = useTranslation();
  const settings: any = state?.settings || {};
  const [activeTab, setActiveTab] = useState<'KUALIFIKASI' | 'ELIMINASI'>('KUALIFIKASI');
  const eventCategories = useMemo(() => {
    if (settings.categoryConfigs && Object.keys(settings.categoryConfigs).length > 0) {
      return sortCategoriesByAge(
        Object.keys(settings.categoryConfigs).filter((c: string) => c !== CategoryType.OFFICIAL),
        settings.categoryConfigs
      );
    }
    return sortCategoriesByAge(
      (Object.keys(CategoryType) as CategoryType[]).filter(c => c !== CategoryType.OFFICIAL),
      settings.categoryConfigs
    );
  }, [settings.categoryConfigs]);
  const [filterCategory, setFilterCategory] = useState<CategoryType | string>(() => {
    if (settings.categoryConfigs && Object.keys(settings.categoryConfigs).length > 0) {
      const cats = sortCategoriesByAge(
        Object.keys(settings.categoryConfigs).filter((c: string) => c !== CategoryType.OFFICIAL),
        settings.categoryConfigs
      );
      if (cats.length > 0) return cats[0];
    }
    return CategoryType.U9_PUTRA;
  });

  useEffect(() => {
    if (eventCategories.length > 0 && !eventCategories.includes(filterCategory as any)) {
      setFilterCategory(eventCategories[0]);
    }
  }, [eventCategories, filterCategory]);

  const [searchTerm, setSearchTerm] = useState('');
  const [activeSession, setActiveSession] = useState<string>('QUAL');
  const [activeElimStageFilter, setActiveElimStageFilter] = useState<string>('BRACKET_ALL');
  const [isTVMode, setIsTVMode] = useState(startInTVMode);
  const [isPaused, setIsPaused] = useState(false);
  const [elimDisplayMode, setElimDisplayMode] = useState<'CARDS' | 'BRACKET'>('BRACKET');
  const [showSearch, setShowSearch] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [showQualifiedOnly, setShowQualifiedOnly] = useState(false);
  const [pageRange, setPageRange] = useState<number | 'ALL'>('ALL');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const pageSize = 25;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const handleScroll = () => {
      setShowScrollTop(el.scrollTop > 250);
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setPageRange('ALL');
    setShowQualifiedOnly(false);
  }, [filterCategory, activeSession]);

  const config = useMemo(
    () => findCategoryConfig(filterCategory, settings.categoryConfigs),
    [filterCategory, settings.categoryConfigs]
  );
  const archersList = state?.archers || [];
  const isModernCategory = isModernWACategory(String(filterCategory), config, settings?.archeryType);
  const isSetSystem = config?.scoringSystem === 'SET_SYSTEM';
  const setTargetPoints = getSetSystemTargetPoints(String(filterCategory), config);

  const manualCategoryArchers = useMemo(
    () => archersList.filter(a => a.category === filterCategory),
    [archersList, filterCategory]
  );

  const isAutoTeamCategory =
    manualCategoryArchers.length === 0 &&
    isTeamCategory(String(filterCategory), config) &&
    (config?.waTeamSource === 'AUTO_CLUB' || config?.waTeamSource === 'AUTO_REGION');

  const autoTeamEntries = useMemo(() => {
    if (!isAutoTeamCategory) return [];
    return buildAutoTeamsFromQualification(
      String(filterCategory),
      config,
      archersList,
      state?.scores || []
    );
  }, [isAutoTeamCategory, filterCategory, config, archersList, state?.scores]);

  const effectiveCategoryArchers = useMemo(
    () => (isAutoTeamCategory ? autoTeamEntries : manualCategoryArchers),
    [isAutoTeamCategory, autoTeamEntries, manualCategoryArchers]
  );

  // TV Mode Auto-Rotation
  useEffect(() => {
    if (!isTVMode || isPaused || eventCategories.length === 0) return;

    const timer = setInterval(() => {
      setFilterCategory(prev => {
        const currentIndex = eventCategories.indexOf(prev as any);
        const nextIndex = (currentIndex + 1) % eventCategories.length;
        return eventCategories[nextIndex] || prev;
      });
      setActiveSession('QUAL');
      
      // Reset scroll when category changes
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 20000); // Cycle every 20 seconds

    return () => clearInterval(timer);
  }, [isTVMode, isPaused, eventCategories]);

  // TV Mode Auto-Scrolling
  useEffect(() => {
    if (!isTVMode || isPaused) return;

    let scrollInterval: NodeJS.Timeout;
    let direction = 1;
    
    const startScrolling = () => {
      scrollInterval = setInterval(() => {
        if (scrollContainerRef.current) {
          const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
          
          if (direction === 1 && scrollTop + clientHeight >= scrollHeight - 2) {
            // Stay at bottom for a bit
            clearInterval(scrollInterval);
            setTimeout(() => {
              direction = -1;
              startScrolling();
            }, 5000);
          } else if (direction === -1 && scrollTop <= 0) {
            // Stay at top for a bit
            clearInterval(scrollInterval);
            setTimeout(() => {
              direction = 1;
              startScrolling();
            }, 5000);
          } else {
            scrollContainerRef.current.scrollBy({ top: direction * 0.5, behavior: 'auto' });
          }
        }
      }, 30); // Very smooth slow scroll
    };

    startScrolling();
    return () => clearInterval(scrollInterval);
  }, [isTVMode, isPaused, filterCategory]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
        setIsTVMode(true);
    } else {
        document.exitFullscreen();
        setIsTVMode(false);
    }
  };

  const availableStages = useMemo(() => getCategoryScoringStages(config), [config]);
  const availableSessions = useMemo(() => availableStages.map(st => st.sessionId), [availableStages]);

  useEffect(() => {
    if (!availableSessions.includes(activeSession)) {
      setActiveSession('QUAL');
    }
  }, [availableSessions, activeSession]);

  const isSmallTarget = config?.targetType === TargetType.PUTA || config?.targetType === TargetType.TRADITIONAL_PUTA;
  const isSixRing = config?.targetType === TargetType.TRADITIONAL_6_RING;
  const isFiveRing = config?.targetType === TargetType.FACE_5_RING;
  const isBandul = config?.targetType === TargetType.BANDUL_JEMPARING || config?.traditionalDivision === 'JEMPARING';
  const isHbaTarget = isHbaTargetType(config?.targetType) || config?.traditionalDivision === 'HBA';
  const hbaPts = isHbaTarget ? getHbaTargetPointValues(config?.targetType, config?.hbaConfig) : [5, 4];
  const labelSix =
    config?.highestScore1 ||
    (isBandul ? 'Molo' : isHbaTarget ? `${hbaPts[0] ?? 5}s` : isSmallTarget ? '2s' : isFiveRing ? '5s' : isSixRing ? '6s' : '10s/X');
  const labelFive =
    config?.highestScore2 ||
    (isBandul ? 'Awak' : isHbaTarget ? `${hbaPts[1] ?? 4}s` : isSmallTarget ? '1s' : isFiveRing ? '4s' : isSixRing ? '5s' : '9s');

  const matches: Match[] = useMemo(() => {
    return (state?.matches as any)?.[filterCategory] || [];
  }, [state?.matches, filterCategory]);

  const configuredElimStages = useMemo(() => {
    return Array.from(
      new Set(
        (config?.eliminationStages || [])
          .map((s: any) => parseInt(String(s), 10))
          .filter((s: number) => !isNaN(s) && s > 0)
      )
    ).sort((a, b) => b - a);
  }, [config?.eliminationStages]);

  const configuredH2hSize = useMemo(() => {
    const val = Number(config?.h2hStartSize || 0);
    return val >= 2 ? val : 0;
  }, [config?.h2hStartSize]);

  const scoredEliminationSeeds = useMemo(() => {
    if (isAutoTeamCategory) {
      return autoTeamEntries.filter(a => (a.total || 0) > 0);
    }
    return buildRankedArchersForElimination(manualCategoryArchers, state?.scores || [], config).filter(a => (a.total || 0) > 0);
  }, [isAutoTeamCategory, autoTeamEntries, manualCategoryArchers, state?.scores, config]);

  const hasSavedMatches = matches.length > 0;
  const maxSavedMatchRound = useMemo(() => {
    if (matches.length === 0) return 0;
    return Math.max(...matches.map(m => parseInt(m.round, 10) || 0));
  }, [matches]);

  const effectiveH2hSize = useMemo(() => {
    if (configuredH2hSize > 0) return configuredH2hSize;
    return maxSavedMatchRound >= 2 ? maxSavedMatchRound : 0;
  }, [configuredH2hSize, maxSavedMatchRound]);

  const isPreviewBracket = !hasSavedMatches && effectiveH2hSize > 0;

  // Bangun seluruh babak eliminasi H2H sesuai pengaturan panitia (64 -> 32 -> 16 -> 8 -> 4 -> Final -> Juara 3)
  const effectiveMatches: Match[] = useMemo(() => {
    if (effectiveH2hSize < 2) return matches;

    let savedPairingSystem: 'WORLD_ARCHERY' | 'TOP4_1V2_3V4' = 'WORLD_ARCHERY';
    const savedTopRound = matches.filter(m => parseInt(m.round, 10) === effectiveH2hSize);
    if (
      effectiveH2hSize === 4 &&
      savedTopRound.some(m => m.pairingSystem === 'TOP4_1V2_3V4' || (m.matchNo === 1 && m.seedRankA === 1 && m.seedRankB === 2))
    ) {
      savedPairingSystem = 'TOP4_1V2_3V4';
    } else if (effectiveH2hSize === 4 && state?.id) {
      try {
        if (localStorage.getItem(`elim_pairing_${state.id}_${filterCategory}`) === 'TOP4_1V2_3V4') {
          savedPairingSystem = 'TOP4_1V2_3V4';
        }
      } catch {}
    }

    const defaultFallbackEnds = isTeamCategory(String(filterCategory), config) ? 4 : 5;
    const savedMap = new Map<string, Match>();
    matches.forEach(m => {
      savedMap.set(`${parseInt(m.round, 10)}_${m.matchNo || 1}`, m);
    });

    const firstRoundPairs = getSeedPairsForSize(effectiveH2hSize, savedPairingSystem);
    const built: Match[] = [];
    let roundSize = effectiveH2hSize;

    while (roundSize >= 2) {
      const roundEnds = getEndsForMatchRound(roundSize, config, defaultFallbackEnds);
      const count = Math.max(1, roundSize / 2);
      for (let i = 1; i <= count; i++) {
        const existing = savedMap.get(`${roundSize}_${i}`);
        if (existing) {
          built.push(existing);
        } else {
          const isFirstRound = roundSize === effectiveH2hSize;
          const pair = isFirstRound ? firstRoundPairs[i - 1] : undefined;
          const seedA = pair?.[0];
          const seedB = pair?.[1];
          built.push({
            id: `preview-${filterCategory}-${roundSize}-${i}`,
            category: String(filterCategory),
            round: String(roundSize),
            matchNo: i,
            archerAId: seedA ? scoredEliminationSeeds[seedA - 1]?.id : undefined,
            archerBId: seedB ? scoredEliminationSeeds[seedB - 1]?.id : undefined,
            seedRankA: seedA,
            seedRankB: seedB,
            pairingSystem: isFirstRound ? savedPairingSystem : undefined,
            scoreA: 0,
            scoreB: 0,
            endsA: Array(roundEnds).fill(0),
            endsB: Array(roundEnds).fill(0),
            status: 'PENDING',
            isShootOff: false
          });
        }
      }
      roundSize /= 2;
    }

    // Tambahkan perebutan Juara 3 jika bagan dimulai minimal 4 Besar
    if (effectiveH2hSize >= 4) {
      const existingBronze = savedMap.get('1_1');
      if (existingBronze) {
        built.push(existingBronze);
      } else {
        const bronzeEnds = getEndsForMatchRound(1, config, defaultFallbackEnds);
        built.push({
          id: `preview-${filterCategory}-1-1`,
          category: String(filterCategory),
          round: '1',
          matchNo: 1,
          scoreA: 0,
          scoreB: 0,
          endsA: Array(bronzeEnds).fill(0),
          endsB: Array(bronzeEnds).fill(0),
          status: 'PENDING',
          isShootOff: false
        });
      }
    }

    return built;
  }, [effectiveH2hSize, matches, filterCategory, state?.id, config?.matchEnds, config?.semifinalEnds, config?.finalEnds, scoredEliminationSeeds]);

  useEffect(() => {
    if (effectiveH2hSize > 0) {
      setActiveElimStageFilter('BRACKET_ALL');
    } else if (configuredElimStages.length > 0) {
      setActiveElimStageFilter(`ELIM_${configuredElimStages[0]}`);
    } else {
      setActiveElimStageFilter('BRACKET_ALL');
    }
  }, [filterCategory, effectiveH2hSize, configuredElimStages]);

  const resolveBracketArcher = (explicitId?: string, seedRank?: number, match?: Match) => {
    if (explicitId) {
      return effectiveCategoryArchers.find(a => a.id === explicitId) || archersList.find(a => a.id === explicitId);
    }
    if (seedRank && match && !match.winnerId && match.scoreA === 0 && match.scoreB === 0 && !match.isShootOff) {
      return scoredEliminationSeeds[seedRank - 1];
    }
    return undefined;
  };

  const getSlotPlaceholder = (match: Match, side: 'A' | 'B') => {
    const roundNum = parseInt(match.round, 10) || 0;
    const matchNo = match.matchNo || 1;
    const seedRank = side === 'A' ? match.seedRankA : match.seedRankB;
    if (seedRank) {
      return {
        title: `Slot Peringkat #${seedRank}`,
        sub: `Menunggu peringkat #${seedRank}`
      };
    }
    if (roundNum === 1) {
      return {
        title: side === 'A' ? 'Kalah Semifinal 1' : 'Kalah Semifinal 2',
        sub: 'Menunggu hasil 4 Besar'
      };
    }
    if (effectiveH2hSize > 0 && roundNum < effectiveH2hSize) {
      const prevRound = roundNum * 2;
      const prevMeta = getElimRoundMeta(prevRound);
      const sourceMatchNo = side === 'A' ? (matchNo * 2 - 1) : (matchNo * 2);
      return {
        title: `Pemenang ${prevMeta.pill} #${sourceMatchNo}`,
        sub: `Lolos dari ${prevMeta.short}`
      };
    }
    return {
      title: 'BYE / Kosong',
      sub: '-'
    };
  };

  const roundsData = useMemo(() => {
    const rounds: Record<string, Match[]> = {};
    effectiveMatches.forEach((m: Match) => {
      if (!rounds[m.round]) rounds[m.round] = [];
      rounds[m.round].push(m);
    });

    const sortedRounds = Object.keys(rounds).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
    const data = sortedRounds
      .filter(r => parseInt(r, 10) > 1)
      .map(r => {
        const roundNum = parseInt(r, 10);
        const meta = getElimRoundMeta(roundNum);
        return {
          label: meta.full,
          shortLabel: meta.short,
          pillLabel: meta.pill,
          round: roundNum,
          matches: rounds[r].sort((a, b) => (a.matchNo || 0) - (b.matchNo || 0))
        };
      });

    if (rounds['1']) {
      const bronzeMeta = getElimRoundMeta(1);
      data.push({
        label: bronzeMeta.full,
        shortLabel: bronzeMeta.short,
        pillLabel: bronzeMeta.pill,
        round: 1,
        matches: rounds['1'].sort((a, b) => (a.matchNo || 0) - (b.matchNo || 0))
      });
    }
    return data;
  }, [effectiveMatches]);

  const visibleRoundsData = useMemo(() => {
    if (activeElimStageFilter.startsWith('ROUND_')) {
      const targetRound = parseInt(activeElimStageFilter.replace('ROUND_', ''), 10);
      return roundsData.filter(r => r.round === targetRound);
    }
    return roundsData;
  }, [roundsData, activeElimStageFilter]);

  const getCutoffInfoForSession = (sessionId: string) => {
    const h2h = effectiveH2hSize;

    if (sessionId === 'QUAL') {
      if (configuredElimStages.length > 0) {
        const firstStage = configuredElimStages[0];
        const firstMeta = getStageLabel(`ELIM_${firstStage}`);
        return {
          size: firstStage,
          label: firstMeta.shortLabel.toUpperCase(),
          fullLabel: `BATAS LOLOS ${firstMeta.label.toUpperCase()}`,
          subLabel: `Lolos ke ${firstMeta.label}`
        };
      }
      if (h2h > 0) {
        return {
          size: h2h,
          label: `${h2h} BESAR`,
          fullLabel: `BATAS LOLOS BABAK ADUAN (${h2h} BESAR)`,
          subLabel: `Lolos ke Bagan Aduan ${h2h} Besar`
        };
      }
      return { size: 0, label: '', fullLabel: '', subLabel: '' };
    }

    if (sessionId.startsWith('ELIM_')) {
      const currentStageSize = parseInt(sessionId.replace('ELIM_', ''), 10);
      const stageIndex = configuredElimStages.indexOf(currentStageSize);

      if (stageIndex !== -1 && stageIndex < configuredElimStages.length - 1) {
        const nextStage = configuredElimStages[stageIndex + 1];
        const nextMeta = getStageLabel(`ELIM_${nextStage}`);
        return {
          size: nextStage,
          label: nextMeta.shortLabel.toUpperCase(),
          fullLabel: `BATAS LOLOS ${nextMeta.label.toUpperCase()}`,
          subLabel: `Lolos ke ${nextMeta.label}`
        };
      }

      if (h2h > 0) {
        return {
          size: h2h,
          label: `${h2h} BESAR`,
          fullLabel: `BATAS LOLOS BABAK ADUAN (${h2h} BESAR)`,
          subLabel: `Lolos ke Bagan Aduan ${h2h} Besar`
        };
      }
    }

    return {
      size: h2h,
      label: h2h > 0 ? `${h2h} BESAR` : '',
      fullLabel: h2h > 0 ? `BATAS LOLOS BABAK ADUAN (${h2h} BESAR)` : '',
      subLabel: ''
    };
  };

  const currentCutoffInfo = useMemo(
    () => getCutoffInfoForSession(activeSession),
    [activeSession, configuredElimStages, effectiveH2hSize]
  );

  const eliminationSize = currentCutoffInfo.size;

  const buildLeaderboardForSession = (sessionKey: string) => {
    const normSession = getNormalizedScoreSession(sessionKey);
    const stageMeta = availableStages.find(st => st.sessionId === normSession);
    const totalEnds = stageMeta?.ends ?? (normSession.startsWith('ELIM_') ? (config?.eliminationEnds || 2) : (config?.ends || 0));
    const scoresList = state.scores || [];

    const data = isAutoTeamCategory && normSession === 'QUAL'
      ? autoTeamEntries.map(team => ({ ...team, endScores: [] as (number | null)[] }))
      : manualCategoryArchers
          .map(archer => {
            const latestByEnd = new Map<number, any>();
            scoresList.forEach(s => {
              if (!s || s.isDeleted) return;
              if (String(s.archerId) !== String(archer.id)) return;
              if (getNormalizedScoreSession(s.sessionId) !== normSession) return;
              const endIdx = Number(s.endIndex ?? 0);
              const existing = latestByEnd.get(endIdx);
              if (!existing || (s.lastUpdated || 0) >= (existing.lastUpdated || 0)) {
                latestByEnd.set(endIdx, s);
              }
            });

            const scores = Array.from(latestByEnd.values());
            const rawTotal = scores.reduce((acc, curr) => acc + (curr.total || 0), 0);
            const total = Math.round((rawTotal + Number.EPSILON) * 100) / 100;

            const manualSixes = scores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
            const manualFives = scores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

            const allArrows = scores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
            const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, config);

            const hasManualOnly = allArrows.length === 0 && scores.some(s => s.count6 !== undefined && s.count6 !== 0);
            const sixes = hasManualOnly ? manualSixes : (allArrows.length > 0 ? arrowSixes : manualSixes);
            const fives = hasManualOnly ? manualFives : (allArrows.length > 0 ? arrowFives : manualFives);

            const endScores = Array.from({ length: totalEnds }).map((_, i) => {
              const s = latestByEnd.get(i);
              return s ? s.total : null;
            });

            return { ...archer, total, sixes, fives, endScores };
          })
          .filter(a => normSession === 'QUAL' || a.total > 0)
          .sort((a, b) => {
            if (b.total !== a.total) return b.total - a.total;
            if (b.sixes !== a.sixes) return b.sixes - a.sixes;
            return b.fives - a.fives;
          });

    return data.map((item, idx, arr) => {
      const isTie = arr.some((other, oIdx) =>
        oIdx !== idx && other.total === item.total && other.sixes === item.sixes && other.fives === item.fives
      );

      let tieLabel = '';
      let displayRank = idx + 1;

      if (isTie) {
        const tieGroup = arr.filter(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
        const firstInTie = arr.findIndex(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
        const posInTie = tieGroup.findIndex(o => o.id === item.id);
        tieLabel = String.fromCharCode(65 + posInTie);
        displayRank = firstInTie + 1;
      }

      const needsShootOff = isTie && (item.total || 0) > 0;

      return { ...item, tieLabel, displayRank, needsShootOff, labelSix, labelFive };
    });
  };

  const leaderBoard = useMemo(
    () => buildLeaderboardForSession(activeSession),
    [state, effectiveCategoryArchers, manualCategoryArchers, autoTeamEntries, isAutoTeamCategory, filterCategory, activeSession, availableStages, config, labelSix, labelFive]
  );

  const activeElimScoringStageId = activeElimStageFilter.startsWith('ELIM_') ? activeElimStageFilter : null;
  const activeElimScoringBoard = useMemo(() => {
    if (!activeElimScoringStageId) return [];
    return buildLeaderboardForSession(activeElimScoringStageId);
  }, [activeElimScoringStageId, state, effectiveCategoryArchers, manualCategoryArchers, autoTeamEntries, isAutoTeamCategory, filterCategory, availableStages, config, labelSix, labelFive]);
  const activeElimScoringCutoff = useMemo(
    () => (activeElimScoringStageId ? getCutoffInfoForSession(activeElimScoringStageId) : { size: 0, label: '', fullLabel: '', subLabel: '' }),
    [activeElimScoringStageId, configuredElimStages, effectiveH2hSize]
  );

  const filteredLeaderBoard = useMemo(() => {
    if (!searchTerm) return leaderBoard;
    const search = searchTerm.toLowerCase();
    return leaderBoard.filter(a => 
      (a.name || '').toLowerCase().includes(search) || 
      (a.club || '').toLowerCase().includes(search) ||
      (a.region || '').toLowerCase().includes(search) ||
      (String(a.targetNo || '') + String(a.position || '')).toLowerCase().includes(search)
    );
  }, [leaderBoard, searchTerm]);

  const displayedLeaderBoard = useMemo(() => {
    if (showQualifiedOnly && eliminationSize > 0) {
      return filteredLeaderBoard.filter((_, idx) => (idx + 1) <= eliminationSize);
    }
    return filteredLeaderBoard;
  }, [filteredLeaderBoard, showQualifiedOnly, eliminationSize]);

  const paginatedLeaderBoard = useMemo(() => {
    if (pageRange === 'ALL' || searchTerm.trim() !== '') {
      return displayedLeaderBoard;
    }
    const pageIdx = typeof pageRange === 'number' ? pageRange : 0;
    const start = pageIdx * pageSize;
    return displayedLeaderBoard.slice(start, start + pageSize);
  }, [displayedLeaderBoard, pageRange, searchTerm]);

  const hasVideoSponsors = useMemo(() => 
    (settings.sponsorships || []).some(s => s.videoUrl), 
    [settings.sponsorships]
  );

  return (
    <div className={`fixed inset-0 z-[100] flex flex-col font-sans transition-colors duration-1000 ${isTVMode ? 'bg-[#0F172A]' : 'bg-[#F8F9FB] text-slate-900'}`}>
      {/* Header */}
      {isTVMode ? (
        <div className="bg-slate-900/50 backdrop-blur-md border-b border-white/5 py-4 shadow-2xl px-3 sm:px-6 lg:px-10 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0 transition-all duration-700">
          <div className="flex items-center gap-2 sm:gap-5 min-w-0">
            <div className="flex items-center gap-2 sm:gap-4 min-w-0">
              <div className="bg-white p-2 rounded-xl shrink-0">
                <ArcusLogo className="w-7 h-7 sm:w-10 sm:h-10 transition-transform duration-700" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-2xl font-black font-oswald uppercase italic tracking-tighter leading-none whitespace-nowrap text-white">
                  ARCUS DIGITAL DISPLAY
                </h1>
                <p className="text-[9px] font-black text-emerald-500 uppercase tracking-[0.3em] mt-1 flex items-center gap-2">
                  <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  REALTIME UPDATING • {getCategoryDisplayName(filterCategory, settings.categoryConfigs, lang)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <SponsorMatras />
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setIsTVMode(false)}
                className="flex items-center gap-3 px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 bg-white text-slate-900 hover:bg-slate-100"
              >
                <Monitor className="w-4 h-4" />
                <span>{t('live.closeTv')}</span>
              </button>
              <button 
                onClick={() => setIsPaused(!isPaused)}
                className={`p-3 rounded-2xl transition-all active:scale-95 ${isPaused ? 'bg-arcus-red text-white shadow-lg shadow-red-500/20' : 'bg-white/10 text-white hover:bg-white/20'}`}
              >
                {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border-b border-slate-200/80 shadow-xs shrink-0">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-3 pb-3 space-y-3">
            {/* Row 1: Event Identity + Actions */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-arcus-red text-white flex items-center justify-center shadow-sm shadow-arcus-red/20 shrink-0">
                  <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xs sm:text-base font-black font-oswald uppercase italic tracking-tight text-slate-900 truncate leading-tight">
                    {settings.tournamentName || 'LIVE SCOREBOARD'}
                  </h1>
                  <p className="text-[9px] sm:text-[10px] font-black text-amber-600 uppercase tracking-[0.2em] flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {t('live.realtimeMonitor')} • {settings.archeryType === 'MODERN_WA'
                      ? 'MODERN ARCHERY (WA)'
                      : `TRADISIONAL${settings.traditionalConfig?.divisions?.length ? ` (${settings.traditionalConfig.divisions.join(' • ')})` : ' (STANDAR TRADISIONAL)'}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {onViewMedalStandings && (
                  <button
                    type="button"
                    onClick={onViewMedalStandings}
                    className="px-2.5 sm:px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
                    title={t('live.medals')}
                  >
                    <Medal className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xs:inline">{t('live.medals')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="px-3 sm:px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('common.close')}</span>
                </button>
              </div>
            </div>

            {/* Row 2: 50/50 Prominent Mode Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('KUALIFIKASI')}
                className={`py-2.5 sm:py-3 px-4 rounded-xl border-2 text-[11px] sm:text-xs font-black uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                  activeTab === 'KUALIFIKASI'
                    ? 'bg-arcus-red border-arcus-red text-white shadow-md shadow-arcus-red/20'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Trophy className={`w-4 h-4 ${activeTab === 'KUALIFIKASI' ? 'text-amber-200' : 'text-arcus-red'}`} />
                <span>{t('live.tabRanking')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ELIMINASI')}
                className={`py-2.5 sm:py-3 px-4 rounded-xl border-2 text-[11px] sm:text-xs font-black uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                  activeTab === 'ELIMINASI'
                    ? 'bg-arcus-red border-arcus-red text-white shadow-md shadow-arcus-red/20'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Swords className={`w-4 h-4 ${activeTab === 'ELIMINASI' ? 'text-amber-200' : 'text-amber-500'}`} />
                <span>{t('live.tabElimination')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div 
        ref={scrollContainerRef}
        className={`flex-1 overflow-auto custom-scrollbar ${isTVMode ? 'bg-[#0F172A] p-0' : 'bg-[#F8F9FB] p-2.5 sm:p-5'}`}
      >
        <div className={`${isTVMode ? 'w-full' : 'w-full max-w-6xl mx-auto'}`}>
           <div className={isTVMode && hasVideoSponsors ? "grid grid-cols-1 lg:grid-cols-2 h-full" : ""}>
              {/* Score Side */}
              <div className={isTVMode && hasVideoSponsors ? "h-full border-r border-white/5 overflow-auto custom-scrollbar" : ""}>
                {!isTVMode ? (
                  <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
                    {/* Scoreboard Card Header & Filters */}
                    <div className="p-3.5 sm:p-5 border-b border-slate-100 space-y-3 bg-white">
                      {/* Title Row + LIVE + QUAL/ELIM + Search Toggle */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
                            <h2 className="text-base sm:text-xl font-black font-oswald uppercase italic tracking-tight text-slate-900 leading-none">
                              {activeTab === 'KUALIFIKASI' ? t('live.titleQual') : t('live.titleElim')}
                            </h2>
                          </div>
                          <p className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-amber-600 mt-1 truncate">
                            {getCategoryDisplayName(filterCategory, settings.categoryConfigs, lang)}
                            {config?.distance ? ` • ${config.distance}` : ''}
                            {activeTab === 'ELIMINASI' && effectiveH2hSize > 0 ? ` • ${effectiveH2hSize} Besar` : ''}
                            {activeTab === 'ELIMINASI' && isModernCategory
                              ? (isSetSystem ? ` • Set System (Target ${setTargetPoints})` : ' • Total Skor Akumulasi')
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <div className="flex items-center gap-1.5">
                            {activeTab === 'KUALIFIKASI' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = !showSearch;
                                  setShowSearch(next);
                                  if (next) {
                                    setTimeout(() => searchInputRef.current?.focus(), 60);
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all ${
                                  showSearch || searchTerm
                                    ? 'bg-slate-900 border-slate-900 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                                title={t('common.search')}
                              >
                                <Search className="w-3 h-3" />
                                <span>{t('common.search')}</span>
                              </button>
                            )}
                            <span className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-arcus-red text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-arcus-red animate-pulse" />
                              LIVE
                            </span>
                          </div>

                          {/* Session / Stage Pill Toggle (Kualifikasi / Penyaringan Eliminasi) */}
                          {activeTab === 'KUALIFIKASI' && availableSessions.length > 1 && (
                            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 flex-wrap justify-end">
                              {availableStages.map(st => (
                                <button
                                  key={st.sessionId}
                                  type="button"
                                  onClick={() => setActiveSession(st.sessionId)}
                                  className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${
                                    activeSession === st.sessionId
                                      ? 'bg-slate-900 text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {st.sessionId === 'QUAL' ? t('live.qualification') : st.shortLabel.toUpperCase()}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Collapsible Search Input */}
                      {activeTab === 'KUALIFIKASI' && (showSearch || searchTerm.trim() !== '') && (
                        <div className="relative animate-in fade-in slide-in-from-top-1 duration-200">
                          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          <input
                            ref={searchInputRef}
                            type="text"
                            placeholder={t('live.searchPlaceholder')}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:bg-white focus:border-arcus-red transition-all"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (searchTerm) {
                                setSearchTerm('');
                              } else {
                                setShowSearch(false);
                              }
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                            title={t('common.close')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Horizontal Category Pills */}
                      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                        {eventCategories.map(cat => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              setFilterCategory(cat);
                              setActiveSession('QUAL');
                            }}
                            className={`px-3.5 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider whitespace-nowrap border-2 transition-all shrink-0 ${
                              filterCategory === cat
                                ? 'bg-arcus-red border-arcus-red text-white shadow-sm shadow-arcus-red/20'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
                            }`}
                          >
                            {getCategoryDisplayName(cat, settings.categoryConfigs, lang)}
                          </button>
                        ))}
                      </div>

                      {/* Rank Focus & Pagination Filter Pills */}
                      {activeTab === 'KUALIFIKASI' && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 py-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setShowQualifiedOnly(false);
                                setPageRange('ALL');
                              }}
                              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 ${
                                !showQualifiedOnly && pageRange === 'ALL'
                                  ? 'bg-amber-400 border-amber-500 text-slate-950 shadow-2xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Semua Rank
                            </button>

                            {eliminationSize > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowQualifiedOnly(true);
                                  setPageRange('ALL');
                                }}
                                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 flex items-center gap-1 ${
                                  showQualifiedOnly
                                    ? 'bg-emerald-600 border-emerald-700 text-white shadow-2xs'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50'
                                }`}
                              >
                                <Trophy className={`w-3 h-3 ${showQualifiedOnly ? 'text-amber-300' : 'text-emerald-600'}`} />
                                <span>Fokus {eliminationSize} Besar</span>
                              </button>
                            )}

                            {filteredLeaderBoard.length > 25 && !showQualifiedOnly && Array.from({ length: Math.ceil(filteredLeaderBoard.length / pageSize) }).map((_, pIdx) => {
                              const startRank = pIdx * pageSize + 1;
                              const endRank = Math.min((pIdx + 1) * pageSize, filteredLeaderBoard.length);
                              const isSelected = pageRange === pIdx;
                              return (
                                <button
                                  key={pIdx}
                                  type="button"
                                  onClick={() => {
                                    setShowQualifiedOnly(false);
                                    setPageRange(pIdx);
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 ${
                                    isSelected
                                      ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  Rank {startRank}–{endRank}
                                </button>
                              );
                            })}
                          </div>

                          <span className="hidden sm:inline-block text-[10px] font-black text-slate-500 uppercase tracking-wider shrink-0">
                            {displayedLeaderBoard.length} Pemanah
                          </span>
                        </div>
                      )}
                    </div>

                      {/* Card Body: Ranking List OR Aduan */}
                    {activeTab === 'KUALIFIKASI' ? (
                      <div className="divide-y divide-slate-100">
                        {filteredLeaderBoard.some(r => r.needsShootOff) && (
                          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-amber-950">
                            <div className="flex items-center gap-2 text-[10px] sm:text-xs font-black uppercase tracking-wider">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>
                                Terdeteksi {filteredLeaderBoard.filter(r => r.needsShootOff).length} Pemanah Nilai Sama — Wajib Shoot-Off
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black uppercase shrink-0">
                              Auto Shoot-Off
                            </span>
                          </div>
                        )}
                        {paginatedLeaderBoard.map((row, idx) => {
                          const actualRankIdx = (pageRange === 'ALL' || searchTerm.trim() !== '' ? 0 : (pageRange as number) * pageSize) + idx;
                          const isLastQualified = eliminationSize > 0 && (actualRankIdx + 1) === eliminationSize;
                          const isQualified = eliminationSize > 0 && (actualRankIdx + 1) <= eliminationSize;
                          const isExpanded = expandedRowId === row.id;
                          const catLabel = getCategoryDisplayName(filterCategory, settings.categoryConfigs, lang);

                          return (
                            <React.Fragment key={row.id}>
                              <div
                                onClick={() => setExpandedRowId(isExpanded ? null : row.id)}
                                className={`cursor-pointer transition-colors px-3.5 sm:px-5 py-3 sm:py-3.5 ${
                                  row.needsShootOff
                                    ? 'bg-amber-50/45 hover:bg-amber-50/75'
                                    : isQualified ? 'bg-emerald-50/20 hover:bg-emerald-50/40' : 'bg-white hover:bg-slate-50/80'
                                }`}
                              >
                                <div className="flex items-start gap-3 sm:gap-4">
                                  {/* Left Rank Box */}
                                  <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center font-black font-oswald text-sm sm:text-base shrink-0 shadow-xs mt-0.5 ${
                                    row.needsShootOff
                                      ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300'
                                      : actualRankIdx === 0
                                        ? 'bg-gradient-to-br from-amber-300 to-yellow-500 text-amber-950'
                                        : actualRankIdx === 1
                                          ? 'bg-gradient-to-br from-slate-200 to-zinc-400 text-slate-900'
                                          : actualRankIdx === 2
                                            ? 'bg-gradient-to-br from-amber-600 to-amber-700 text-white'
                                            : isQualified
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-slate-100 text-slate-600'
                                  }`}>
                                    {row.displayRank || (actualRankIdx + 1)}{row.tieLabel || ''}
                                  </div>

                                  {/* Center Multi-line Info */}
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    {/* Line 1: Name + Target Pill + Qualified Icon */}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs sm:text-sm font-black uppercase tracking-tight text-slate-900 truncate max-w-full">
                                        {row.name}
                                      </span>
                                      {row.targetNo > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[9px] sm:text-[10px] font-black font-oswald tracking-wider shrink-0">
                                          {row.targetNo}{row.position || ''}
                                        </span>
                                      )}
                                      {row.needsShootOff && (
                                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[8px] sm:text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0 animate-pulse">
                                          <AlertTriangle className="w-2.5 h-2.5" /> NILAI SAMA • WAJIB SHOOT-OFF
                                        </span>
                                      )}
                                      {isQualified && (
                                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[8px] font-black uppercase tracking-wider flex items-center gap-0.5 shrink-0">
                                          <Check className="w-2.5 h-2.5 stroke-[3]" /> QUAL
                                        </span>
                                      )}
                                    </div>

                                    {/* Line 2: Club / Region + Category Tag + Countback Pills */}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase truncate max-w-[160px] sm:max-w-xs">
                                        {row.club || '-'}{row.region ? ` • ${row.region}` : ''}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded border border-red-200 bg-red-50/60 text-arcus-red text-[8px] font-black uppercase tracking-wider shrink-0">
                                        {catLabel}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-800 text-[9px] font-black font-oswald shrink-0" title={labelSix}>
                                        {labelSix}:{row.sixes}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200/80 text-blue-700 text-[9px] font-black font-oswald shrink-0" title={labelFive}>
                                        {labelFive}:{row.fives}
                                      </span>
                                    </div>

                                    {(row as any).isTeamEntry && (row as any).teamMembers && (row as any).teamMembers.length > 0 && (
                                        <p className="text-[10px] font-bold text-blue-800 bg-blue-50/70 border border-blue-100 rounded-md px-2 py-0.5 truncate">
                                          {t('live.teamMembers')}: {(row as any).teamMembers.map((tm: any) => tm.name).filter(Boolean).join(' • ')}
                                        </p>
                                      )}

                                      {/* Line 3: Inline End-by-End Mini Score Chips */}
                                    {row.endScores && row.endScores.length > 0 && (
                                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap pt-0.5">
                                        {row.endScores.map((score, sIdx) => (
                                          <div
                                            key={sIdx}
                                            className={`min-w-[1.65rem] sm:min-w-[2rem] px-1.5 py-0.5 sm:py-1 rounded-md text-center font-oswald font-black text-[10px] sm:text-xs leading-tight transition-all ${
                                              score !== null
                                                ? 'bg-slate-900 text-white shadow-2xs'
                                                : 'bg-slate-100 text-slate-400 border border-slate-200/60'
                                            }`}
                                            title={`Rambahan ${sIdx + 1}: ${score !== null ? score : 'Belum diisi'}`}
                                          >
                                            {score !== null ? score : '-'}
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Optional Expanded Per-Arrow Breakdown */}
                                    {isExpanded && (
                                      <div className="mt-2 pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-1.5 text-[10px]">
                                        <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400 mr-1">{t('live.endDetail')}:</span>
                                        {row.endScores && row.endScores.length > 0 ? (
                                          row.endScores.map((score, sIdx) => (
                                            <span key={sIdx} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-bold font-oswald">
                                              R{sIdx + 1}: <strong className="text-slate-950">{score !== null ? score : '-'}</strong>
                                            </span>
                                          ))
                                        ) : (
                                          <span className="text-slate-400 italic">{t('live.noEndData')}</span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* Right Total Score + PTS */}
                                  <div className="text-right shrink-0 pl-1">
                                    <div className="text-xl sm:text-2xl font-black font-oswald italic text-slate-900 leading-none tabular-nums">
                                      {row.total}
                                    </div>
                                    <div className="text-[8px] sm:text-[9px] font-black text-slate-400 uppercase tracking-widest mt-1">
                                      PTS
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Cutoff Line */}
                              {isLastQualified && !showQualifiedOnly && (
                                <div className="bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 text-white py-1.5 px-4 text-center flex items-center justify-center gap-2 shadow-2xs">
                                  <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.2em] font-oswald italic">
                                    {currentCutoffInfo.fullLabel}
                                  </span>
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}

                        {filteredLeaderBoard.length === 0 && (
                          <div className="py-20 sm:py-32 text-center px-4">
                            <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-slate-200">
                              <Monitor className="w-8 h-8 text-slate-400" />
                            </div>
                            <p className="text-base sm:text-xl font-black uppercase font-oswald italic tracking-[0.25em] text-slate-400">
                              {searchTerm ? t('live.noArcherFound') : t('live.waitingScores')}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3.5 sm:p-6 space-y-4">
                        {/* Tahapan Eliminasi Sesuai Pengaturan Panitia */}
                        {(configuredElimStages.length > 0 || roundsData.length > 0) && (
                          <div className="space-y-3 pb-4 border-b border-slate-100">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex flex-col">
                                <h3 className="text-base sm:text-lg font-black font-oswald uppercase italic text-slate-900 tracking-tight">
                                  {t('live.elimStagesTitle')}
                                </h3>
                                <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mt-0.5">
                                  {isPreviewBracket
                                    ? `Pratinjau bagan ${effectiveH2hSize} Besar s/d Final • Slot terisi otomatis dari peringkat sementara`
                                    : effectiveH2hSize > 0
                                      ? `Sistem Gugur dimulai dari ${effectiveH2hSize} Besar${configuredElimStages.length > 0 ? ` (setelah Penyaringan ${configuredElimStages.map(s => getStageLabel(`ELIM_${s}`).shortLabel).join(' → ')})` : ''}`
                                      : `Eliminasi Perangkingan: ${configuredElimStages.map(s => getStageLabel(`ELIM_${s}`).label).join(' → ')}`}
                                </p>
                              </div>

                              {!activeElimScoringStageId && roundsData.length > 0 && (
                                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0 self-start sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() => setElimDisplayMode('BRACKET')}
                                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${elimDisplayMode === 'BRACKET' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-700 hover:text-slate-900'}`}
                                  >
                                    <Swords className="w-3.5 h-3.5 text-arcus-red" />
                                    Bagan (Bracket)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setElimDisplayMode('CARDS')}
                                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${elimDisplayMode === 'CARDS' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-700 hover:text-slate-900'}`}
                                  >
                                    <LayoutList className="w-3.5 h-3.5 text-blue-500" />
                                    Daftar Match
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Navigasi Babak Aktual: Penyaringan Skor + Bagan Aduan (32 Besar, 16 Besar, 8 Besar, 4 Besar, Final, Juara 3) */}
                            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                              {roundsData.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setActiveElimStageFilter('BRACKET_ALL')}
                                  className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 ${
                                    activeElimStageFilter === 'BRACKET_ALL'
                                      ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  Semua Bagan ({effectiveH2hSize} Besar)
                                </button>
                              )}

                              {configuredElimStages.map(stageSize => {
                                const sessKey = `ELIM_${stageSize}`;
                                const isActive = activeElimStageFilter === sessKey;
                                const stageMeta = getStageLabel(sessKey);
                                return (
                                  <button
                                    key={sessKey}
                                    type="button"
                                    onClick={() => setActiveElimStageFilter(sessKey)}
                                    className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 ${
                                      isActive
                                        ? 'bg-purple-700 border-purple-800 text-white shadow-2xs'
                                        : 'bg-purple-50/70 border-purple-200 text-purple-900 hover:bg-purple-100'
                                    }`}
                                  >
                                    {stageMeta.label}
                                  </button>
                                );
                              })}

                              {roundsData.map(r => {
                                const key = `ROUND_${r.round}`;
                                const isActive = activeElimStageFilter === key;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => setActiveElimStageFilter(key)}
                                    className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 ${
                                      isActive
                                        ? r.round === 1
                                          ? 'bg-orange-600 border-orange-700 text-white shadow-2xs'
                                          : 'bg-arcus-red border-arcus-red text-white shadow-2xs'
                                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    {r.pillLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {configuredElimStages.length === 0 && roundsData.length === 0 ? (
                          <div className="py-16 sm:py-28 rounded-2xl border-2 border-dashed border-slate-200 text-center flex flex-col items-center justify-center space-y-3 px-4">
                            <Swords className="w-12 h-12 sm:w-16 sm:h-16 text-slate-300" />
                            <p className="text-base sm:text-xl font-black uppercase text-slate-700 tracking-[0.15em] font-oswald italic">
                              Kategori Ini Hanya Kualifikasi
                            </p>
                            <p className="text-xs font-semibold text-slate-500 max-w-md">
                              Panitia belum mengaktifkan babak penyaringan atau aduan (32/16/8/4 Besar) pada pengaturan kategori ini.
                            </p>
                          </div>
                        ) : activeElimScoringStageId ? (
                          <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                            <div className="px-4 py-3 bg-purple-50 border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Trophy className="w-4 h-4 text-purple-700" />
                                <span className="text-xs font-black uppercase tracking-wider text-purple-950">
                                  Sistem Perangkingan • {getStageLabel(activeElimScoringStageId).label}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold text-purple-700 uppercase">
                                {activeElimScoringBoard.length} Pemanah Terdaftar Skor
                              </span>
                            </div>
                            <div className="divide-y divide-slate-100">
                              {activeElimScoringBoard.map((row, idx) => {
                                const cutSize = activeElimScoringCutoff.size;
                                const isQualified = cutSize > 0 && (idx + 1) <= cutSize;
                                const isLastQualified = cutSize > 0 && (idx + 1) === cutSize;
                                return (
                                  <React.Fragment key={row.id}>
                                    <div className={`px-4 py-3 flex items-center justify-between gap-3 ${row.needsShootOff ? 'bg-amber-50/45' : isQualified ? 'bg-emerald-50/25' : 'bg-white'}`}>
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black font-oswald text-sm shrink-0 ${
                                          row.needsShootOff
                                            ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300'
                                            : idx === 0
                                              ? 'bg-gradient-to-br from-amber-300 to-yellow-500 text-amber-950'
                                              : idx === 1
                                                ? 'bg-gradient-to-br from-slate-200 to-zinc-400 text-slate-900'
                                                : idx === 2
                                                  ? 'bg-gradient-to-br from-amber-600 to-amber-700 text-white'
                                                  : isQualified
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'bg-slate-100 text-slate-600'
                                        }`}>
                                          {row.displayRank || (idx + 1)}{row.tieLabel || ''}
                                        </div>
                                        <div className="min-w-0 space-y-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-xs sm:text-sm font-black uppercase text-slate-900 truncate">
                                              {row.name}
                                            </span>
                                            {row.needsShootOff && (
                                              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[8px] font-black uppercase flex items-center gap-0.5 animate-pulse">
                                                <AlertTriangle className="w-2.5 h-2.5" /> WAJIB SHOOT-OFF
                                              </span>
                                            )}
                                            {isQualified && (
                                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[8px] font-black uppercase">
                                                LOLOS
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                            <span className="font-bold text-slate-500 uppercase truncate">{row.club || '-'}</span>
                                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-black font-oswald">
                                              {labelSix}:{row.sixes}
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-black font-oswald">
                                              {labelFive}:{row.fives}
                                            </span>
                                            {row.endScores && row.endScores.map((sc, sIdx) => (
                                              <span key={sIdx} className={`px-1.5 py-0.5 rounded font-oswald font-black ${sc !== null ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-400'}`}>
                                                {sc !== null ? sc : '-'}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <div className="text-xl font-black font-oswald italic text-slate-900 leading-none tabular-nums">{row.total}</div>
                                        <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mt-1">PTS</div>
                                      </div>
                                    </div>
                                    {isLastQualified && activeElimScoringCutoff.fullLabel && (
                                      <div className="bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 text-white py-1.5 px-4 text-center flex items-center justify-center gap-2">
                                        <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                        <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.2em] font-oswald italic">
                                          {activeElimScoringCutoff.fullLabel}
                                        </span>
                                      </div>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                              {activeElimScoringBoard.length === 0 && (
                                <div className="py-16 text-center text-sm font-black uppercase tracking-widest text-slate-400">
                                  Menunggu skor {getStageLabel(activeElimScoringStageId).label}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : elimDisplayMode === 'BRACKET' ? (
                          <div className="flex gap-10 overflow-x-auto pb-8 pt-2 px-1 no-scrollbar scroll-smooth">
                            {visibleRoundsData.map((round, rIndex) => (
                              <div key={round.round} className="flex flex-col gap-6 min-w-[310px]">
                                <div className="text-center">
                                  <span className={`px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] italic border shadow-md inline-block ${round.round === 1 ? 'bg-orange-600 border-orange-400 text-white' : 'bg-slate-950 border-purple-500 text-white'}`}>
                                    {round.label}
                                  </span>
                                </div>
                                <div className="flex flex-col h-full justify-around gap-6 min-h-[380px]">
                                  {round.matches.map((match) => {
                                    const archerA = resolveBracketArcher(match.archerAId, match.seedRankA, match);
                                    const archerB = resolveBracketArcher(match.archerBId, match.seedRankB, match);
                                    const placeholderA = getSlotPlaceholder(match, 'A');
                                    const placeholderB = getSlotPlaceholder(match, 'B');
                                    const isTied = match.archerAId && match.archerBId && match.scoreA === match.scoreB && (match.scoreA > 0 || match.scoreB > 0);
                                    const hasShootOffRecord = match.isShootOff || match.shootOffA !== undefined || match.shootOffB !== undefined;

                                    return (
                                      <div key={match.id} className="relative group">
                                        <div className={`bg-white rounded-[2rem] border-2 overflow-hidden shadow-sm hover:shadow-xl transition-all ${
                                          isTied && !match.winnerId
                                            ? 'border-amber-500 ring-4 ring-amber-400/40 shadow-amber-500/20 animate-pulse'
                                            : match.winnerId
                                              ? 'border-purple-200 ring-4 ring-purple-50'
                                              : 'border-slate-100'
                                        }`}>
                                          <div className={`px-5 py-2.5 border-b flex justify-between items-center text-[9px] font-black uppercase tracking-widest ${
                                            isTied && !match.winnerId
                                              ? 'bg-amber-500 text-slate-950 font-black'
                                              : hasShootOffRecord
                                                ? 'bg-purple-900 text-white'
                                                : 'bg-slate-50 text-slate-700 border-slate-100'
                                          }`}>
                                            <div className="flex items-center gap-1.5">
                                              <span>Match #{match.matchNo}</span>
                                              {hasShootOffRecord && (
                                                <span className="px-1.5 py-0.5 bg-yellow-400 text-slate-950 rounded text-[7px] font-black uppercase">SHOOT-OFF</span>
                                              )}
                                            </div>
                                            {isTied && !match.winnerId ? (
                                              <span className="flex items-center gap-1 text-slate-950 font-black animate-bounce">
                                                <AlertTriangle className="w-3 h-3 text-red-600 fill-current" /> SHOOT-OFF!
                                              </span>
                                            ) : match.winnerId ? (
                                              <span className="text-emerald-600 flex items-center gap-1">
                                                <Medal className="w-3 h-3" /> SELESAI
                                              </span>
                                            ) : (
                                              <span>{round.shortLabel}</span>
                                            )}
                                          </div>
                                          {hasShootOffRecord && (
                                            <div className="bg-amber-50/80 px-4 py-2 border-b border-amber-200/80 flex items-center justify-between text-[8px] font-black uppercase">
                                              <div className="text-slate-600">
                                                <span className="opacity-60">Regulasi: </span>
                                                <span className="font-bold text-slate-900">{match.scoreA} - {match.scoreB}</span>
                                              </div>
                                              <div className="text-amber-900 bg-amber-200/90 px-2 py-0.5 rounded font-black">
                                                S.O: {match.shootOffA ?? '-'}{match.shootOffClosestA ? ' (X)' : ''} vs {match.shootOffB ?? '-'}{match.shootOffClosestB ? ' (X)' : ''}
                                              </div>
                                            </div>
                                          )}
                                          <div className={`p-5 flex items-center justify-between gap-3 border-b ${match.winnerId && match.winnerId === match.archerAId ? 'bg-purple-50/30' : ''}`}>
                                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-black ${match.winnerId && match.winnerId === match.archerAId ? 'bg-purple-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'}`}>
                                                {match.winnerId && match.winnerId === match.archerAId ? <Check className="w-4 h-4" /> : match.seedRankA ? `#${match.seedRankA}` : 'A'}
                                              </div>
                                              <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                  <span className={`font-black uppercase font-oswald text-xs sm:text-sm italic block truncate leading-tight ${match.winnerId && match.winnerId === match.archerAId ? 'text-purple-700' : archerA ? 'text-slate-900' : 'text-slate-400'}`}>
                                                    {archerA?.name || placeholderA.title}
                                                  </span>
                                                  {archerA && match.seedRankA && (
                                                    <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded text-[7px] font-black shrink-0">#{match.seedRankA}</span>
                                                  )}
                                                  {match.shootOffA !== undefined && (
                                                    <span className="px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded text-[7px] font-black shrink-0">
                                                      SO: {match.shootOffA}{match.shootOffClosestA ? '★' : ''}
                                                    </span>
                                                  )}
                                                </div>
                                                <span className="text-[9px] sm:text-[10px] font-semibold text-slate-600 uppercase tracking-wider mt-1 block truncate">
                                                  {archerA ? `${archerA.club || '-'} ${archerA.targetNo ? `(Bantalan ${archerA.targetNo}${archerA.position || ''})` : ''}` : placeholderA.sub}
                                                </span>
                                              </div>
                                            </div>
                                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl font-black font-oswald border shadow-inner ${
                                              isTied && !match.winnerId ? 'bg-amber-50 border-amber-300 text-amber-800' : match.scoreA > match.scoreB ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-white border-slate-100 text-slate-900'
                                            }`}>
                                              {match.scoreA}
                                            </div>
                                          </div>
                                          <div className={`p-5 flex items-center justify-between gap-3 ${match.winnerId && match.winnerId === match.archerBId ? 'bg-purple-50/30' : ''}`}>
                                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-black ${match.winnerId && match.winnerId === match.archerBId ? 'bg-purple-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'}`}>
                                                {match.winnerId && match.winnerId === match.archerBId ? <Check className="w-4 h-4" /> : match.seedRankB ? `#${match.seedRankB}` : 'B'}
                                              </div>
                                              <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                  <span className={`font-black uppercase font-oswald text-xs sm:text-sm italic block truncate leading-tight ${match.winnerId && match.winnerId === match.archerBId ? 'text-purple-700' : archerB ? 'text-slate-900' : 'text-slate-400'}`}>
                                                    {archerB?.name || placeholderB.title}
                                                  </span>
                                                  {archerB && match.seedRankB && (
                                                    <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded text-[7px] font-black shrink-0">#{match.seedRankB}</span>
                                                  )}
                                                  {match.shootOffB !== undefined && (
                                                    <span className="px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded text-[7px] font-black shrink-0">
                                                      SO: {match.shootOffB}{match.shootOffClosestB ? '★' : ''}
                                                    </span>
                                                  )}
                                                </div>
                                                <span className="text-[9px] sm:text-[10px] font-semibold text-slate-600 uppercase tracking-wider mt-1 block truncate">
                                                  {archerB ? `${archerB.club || '-'} ${archerB.targetNo ? `(Bantalan ${archerB.targetNo}${archerB.position || ''})` : ''}` : placeholderB.sub}
                                                </span>
                                              </div>
                                            </div>
                                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl font-black font-oswald border shadow-inner ${
                                              isTied && !match.winnerId ? 'bg-amber-50 border-amber-300 text-amber-800' : match.scoreB > match.scoreA ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-white border-slate-100 text-slate-900'
                                            }`}>
                                              {match.scoreB}
                                            </div>
                                          </div>
                                        </div>
                                        {rIndex < visibleRoundsData.length - 1 && round.round !== 1 && (
                                          <div className="absolute top-1/2 -right-10 w-10 h-[2px] bg-slate-200 pointer-events-none"></div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="space-y-8">
                            {visibleRoundsData.map((round) => (
                              <div key={round.round} className="space-y-4">
                                <div className="flex items-center gap-3">
                                  <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.2em] italic shadow-xs ${round.round === 1 ? 'bg-orange-600 text-white' : 'bg-slate-950 text-white'}`}>
                                    {round.label}
                                  </span>
                                  <div className="h-px flex-1 bg-slate-200" />
                                  <span className="text-[10px] font-black uppercase text-slate-500">
                                    {round.matches.length} Match
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                                  {round.matches.map((match) => {
                                    const archerA = resolveBracketArcher(match.archerAId, match.seedRankA, match);
                                    const archerB = resolveBracketArcher(match.archerBId, match.seedRankB, match);
                                    const placeholderA = getSlotPlaceholder(match, 'A');
                                    const placeholderB = getSlotPlaceholder(match, 'B');
                                    const isTied = match.archerAId && match.archerBId && match.scoreA === match.scoreB && (match.scoreA > 0 || match.scoreB > 0);
                                    const hasShootOffRecord = match.isShootOff || match.shootOffA !== undefined || match.shootOffB !== undefined;
                                    return (
                                      <div key={match.id} className={`bg-white border-slate-100 border-2 rounded-2xl sm:rounded-[2rem] flex flex-col overflow-hidden transition-all ${
                                        isTied && !match.winnerId ? 'ring-4 ring-amber-400 border-amber-500 shadow-xl shadow-amber-500/20 animate-pulse' : ''
                                      }`}>
                                        <div className={`${isTied && !match.winnerId ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 font-black' : 'bg-slate-900'} px-5 py-3 flex justify-between items-center`}>
                                          <div className="flex items-center gap-2">
                                            <span className={`rounded-full ${isTied && !match.winnerId ? 'bg-white w-2.5 h-2.5 animate-ping' : 'bg-arcus-red w-2 h-2'}`} />
                                            <span className={`font-black uppercase tracking-[0.2em] text-xs ${isTied && !match.winnerId ? 'text-slate-950' : 'text-white'}`}>
                                              Match #{match.matchNo}
                                            </span>
                                            {hasShootOffRecord && (
                                              <span className="px-2 py-0.5 bg-yellow-400 text-slate-950 rounded text-[9px] font-black uppercase">SHOOT-OFF</span>
                                            )}
                                          </div>
                                            <div className="flex items-center gap-2">
                                              {isTied && !match.winnerId ? (
                                                <span className="px-2 py-0.5 bg-white text-orange-700 rounded-md font-black text-[9px] uppercase flex items-center gap-1 animate-bounce">
                                                  <AlertTriangle className="w-3 h-3" /> NILAI SAMA • SHOOT-OFF!
                                                </span>
                                              ) : (
                                                <span className="font-black uppercase tracking-[0.2em] font-oswald italic text-xs text-arcus-sun">
                                                  {round.shortLabel}
                                                </span>
                                              )}
                                            </div>
                                        </div>
                                        <div className="p-4 space-y-3">
                                          <div className={`flex items-center justify-between p-3 rounded-xl border-l-4 ${match.winnerId && match.winnerId === match.archerAId ? 'bg-emerald-500/15 border-emerald-500' : 'bg-slate-50 border-slate-200'}`}>
                                            <div className="min-w-0">
                                              <p className="font-black font-oswald uppercase italic text-sm text-slate-900 truncate">
                                                {archerA?.name || placeholderA.title}
                                              </p>
                                              <p className="text-[10px] font-bold text-slate-500 uppercase truncate">
                                                {archerA ? (archerA.club || '-') : placeholderA.sub}
                                              </p>
                                            </div>
                                            <div className={`text-2xl font-black font-oswald italic ${match.winnerId && match.winnerId === match.archerAId ? 'text-emerald-600' : 'text-slate-900'}`}>{match.scoreA}</div>
                                          </div>
                                          <div className={`flex items-center justify-between p-3 rounded-xl border-l-4 ${match.winnerId && match.winnerId === match.archerBId ? 'bg-emerald-500/15 border-emerald-500' : 'bg-slate-50 border-slate-200'}`}>
                                            <div className="min-w-0">
                                              <p className="font-black font-oswald uppercase italic text-sm text-slate-900 truncate">
                                                {archerB?.name || placeholderB.title}
                                              </p>
                                              <p className="text-[10px] font-bold text-slate-500 uppercase truncate">
                                                {archerB ? (archerB.club || '-') : placeholderB.sub}
                                              </p>
                                            </div>
                                            <div className={`text-2xl font-black font-oswald italic ${match.winnerId && match.winnerId === match.archerBId ? 'text-emerald-600' : 'text-slate-900'}`}>{match.scoreB}</div>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : activeTab === 'KUALIFIKASI' ? (
                  <div className="bg-transparent transition-all duration-700">
                    <div className="block bg-transparent overflow-x-auto custom-scrollbar transition-all duration-700">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-800/30 text-white/80 text-[11px] font-black uppercase tracking-[0.15em] border-b border-slate-200/80">
                            <th className="py-5 text-center px-16 w-48">Rank</th>
                            <th className="py-5 text-center px-6 w-48">TGT</th>
                            <th className="px-6 py-5 w-auto">Nama &amp; Klub Pemanah</th>
                            <th className="px-4 py-5 text-center w-16">{labelSix}</th>
                            <th className="px-4 py-5 text-center w-16">{labelFive}</th>
                            <th className="py-5 text-right px-16 w-36">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {filteredLeaderBoard.map((row, idx) => {
                            const isLastQualified = eliminationSize > 0 && (idx + 1) === eliminationSize;
                            const isQualified = eliminationSize > 0 && (idx + 1) <= eliminationSize;
                            return (
                              <React.Fragment key={row.id}>
                                <tr className="group transition-all duration-300 hover:bg-white/5">
                                  <td className="py-12 px-16">
                                    <div className={`mx-auto rounded-2xl flex items-center justify-center font-black font-oswald shadow-md w-24 h-24 text-6xl ${
                                      idx === 0 ? 'bg-gradient-to-br from-amber-300 to-yellow-500 text-amber-950' : idx === 1 ? 'bg-gradient-to-br from-slate-200 to-zinc-400 text-slate-900' : idx === 2 ? 'bg-gradient-to-br from-amber-600 to-amber-700 text-white' : 'bg-white/10 text-white/90'
                                    }`}>
                                      {row.displayRank || (idx + 1)}{row.tieLabel || ''}
                                    </div>
                                  </td>
                                  <td className="py-12 px-6 text-center">
                                    <span className="font-black font-oswald italic tracking-tighter text-7xl text-arcus-sun">
                                      {row.targetNo > 0 ? `${row.targetNo}${row.position}` : '-'}
                                    </span>
                                  </td>
                                  <td className="py-12 px-6">
                                    <div className="flex flex-col min-w-0">
                                      <div className="flex items-center gap-4 flex-wrap">
                                        <p className="font-black font-oswald italic uppercase leading-tight tracking-tight text-8xl text-white">{row.name}</p>
                                        {row.needsShootOff && (
                                          <span className="bg-amber-400 font-black text-slate-950 rounded-md uppercase tracking-wider px-5 py-2.5 text-base animate-pulse">
                                            NILAI SAMA • SHOOT-OFF
                                          </span>
                                        )}
                                        {isQualified && <span className="bg-emerald-500 font-black text-white rounded-md uppercase tracking-wider px-6 py-3 text-base">QUAL</span>}
                                      </div>
                                      <p className="font-bold uppercase tracking-wider text-2xl text-white/70 mt-3">{row.club || '-'}</p>
                                    </div>
                                  </td>
                                  <td className="text-center py-12 px-4"><span className="font-black font-oswald text-5xl text-white/60">{row.sixes}</span></td>
                                  <td className="text-center py-12 px-4"><span className="font-black font-oswald text-5xl text-white/60">{row.fives}</span></td>
                                  <td className="text-right py-12 px-16"><span className="font-black font-oswald tabular-nums tracking-tighter italic text-[10rem] text-white animate-pulse">{row.total}</span></td>
                                </tr>
                                {isLastQualified && (
                                  <tr>
                                    <td colSpan={6} className="px-0 py-0">
                                      <div className="bg-emerald-500/10 py-4 flex items-center justify-center gap-6">
                                        <div className="h-px flex-1 ml-16 bg-emerald-500/20" />
                                        <div className="flex items-center gap-3">
                                          <Trophy className="w-5 h-5 text-emerald-500" />
                                          <span className="text-xs font-black uppercase tracking-[0.3em] italic text-emerald-500">{currentCutoffInfo.fullLabel}</span>
                                        </div>
                                        <div className="h-px flex-1 mr-16 bg-emerald-500/20" />
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
              <div className="space-y-6 p-4 sm:p-8">
                {roundsData.length === 0 ? (
                  <div className="col-span-full py-20 sm:py-40 rounded-[2rem] sm:rounded-[4rem] border-4 border-dashed border-white/10 text-center flex flex-col items-center justify-center space-y-6">
                     <Swords className="w-12 h-12 sm:w-20 sm:h-20 text-white/20" />
                     <p className="text-xl sm:text-2xl font-black uppercase text-white/60 tracking-[0.2em] font-oswald italic">
                       {configuredElimStages.length > 0
                         ? `Eliminasi Perangkingan: ${configuredElimStages.map(s => getStageLabel(`ELIM_${s}`).label).join(' → ')}`
                         : 'Kategori Ini Hanya Kualifikasi'}
                     </p>
                  </div>
                ) : (
                  <div className="space-y-12">
                    {visibleRoundsData.map((round) => (
                      <div key={round.round} className="space-y-6">
                        <div className="flex items-center gap-4">
                          <span className={`px-6 py-2 rounded-full text-xs sm:text-sm font-black uppercase tracking-[0.25em] italic border ${round.round === 1 ? 'bg-orange-600 border-orange-400 text-white' : 'bg-arcus-red border-red-400 text-white'}`}>
                            {round.label}
                          </span>
                          <div className="h-px flex-1 bg-white/10" />
                        </div>
                        <div className="grid grid-cols-1 gap-6 sm:gap-10">
                          {round.matches.map((match) => {
                            const archerA = resolveBracketArcher(match.archerAId, match.seedRankA, match);
                            const archerB = resolveBracketArcher(match.archerBId, match.seedRankB, match);
                            const placeholderA = getSlotPlaceholder(match, 'A');
                            const placeholderB = getSlotPlaceholder(match, 'B');
                            const isTied = match.archerAId && match.archerBId && match.scoreA === match.scoreB && (match.scoreA > 0 || match.scoreB > 0);
                            const hasShootOffRecord = match.isShootOff || match.shootOffA !== undefined || match.shootOffB !== undefined;

                            return (
                              <div key={match.id} className={`bg-white/5 border border-white/10 rounded-[2rem] flex flex-col overflow-hidden transition-all duration-700 ${
                                isTied && !match.winnerId ? 'ring-4 ring-amber-400 border-amber-500 shadow-xl shadow-amber-500/20 animate-pulse' : ''
                              }`}>
                                <div className={`${
                                  isTied && !match.winnerId
                                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 font-black'
                                    : 'bg-white/5'
                                } backdrop-blur-md px-6 sm:px-10 py-3 sm:py-5 flex justify-between items-center`}>
                                  <div className="flex items-center gap-3 sm:gap-4">
                                    <span className={`rounded-full w-3 h-3 ${isTied && !match.winnerId ? 'bg-white animate-ping' : 'bg-arcus-red'}`} />
                                    <span className={`font-black uppercase tracking-[0.3em] ${isTied && !match.winnerId ? 'text-slate-950 text-base' : 'text-white/70 text-lg'}`}>
                                      Match #{match.matchNo}
                                    </span>
                                    {hasShootOffRecord && (
                                      <span className="px-2.5 py-0.5 bg-yellow-400 text-slate-950 rounded-md text-[9px] font-black uppercase tracking-wider">
                                        SHOOT-OFF
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {isTied && !match.winnerId && (
                                      <span className="px-3 py-1 bg-white text-orange-700 rounded-full font-black text-[9px] uppercase animate-pulse">
                                        ⚠️ SKOR SERI
                                      </span>
                                    )}
                                    <span className={`font-black uppercase tracking-[0.2em] font-oswald italic text-2xl sm:text-3xl ${
                                      isTied && !match.winnerId ? 'text-slate-950' : 'text-arcus-sun'
                                    }`}>{round.shortLabel}</span>
                                  </div>
                                </div>

                                {hasShootOffRecord && (
                                  <div className="px-6 sm:px-10 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3 border-b bg-amber-500/20 border-amber-500/30 text-white">
                                    <div className="flex items-center gap-2">
                                      <AlertTriangle className="w-4 h-4 text-yellow-400" />
                                      <span className="text-xs font-black uppercase tracking-wider">
                                        Skor Regulasi: <span className="font-oswald text-base text-yellow-300">{match.scoreA} - {match.scoreB}</span>
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold uppercase">1 Panah Shoot-Off:</span>
                                      <span className="px-3 py-1 bg-amber-500 text-slate-950 rounded-lg text-sm font-black font-oswald">
                                        {archerA?.name?.split(' ')[0] || 'A'}: {match.shootOffA ?? '-'}{match.shootOffClosestA ? ' (★)' : ''} &nbsp;|&nbsp; {archerB?.name?.split(' ')[0] || 'B'}: {match.shootOffB ?? '-'}{match.shootOffClosestB ? ' (★)' : ''}
                                      </span>
                                    </div>
                                  </div>
                                )}

                                <div className="p-6 sm:p-10 space-y-6">
                                  <div className={`flex items-center justify-between p-6 sm:p-8 rounded-2xl border border-white/10 ${match.winnerId && match.winnerId === match.archerAId ? 'bg-emerald-500/20 border-emerald-500' : 'bg-white/5'}`}>
                                    <div className="flex items-center gap-4 sm:gap-10 min-w-0">
                                      <div className="w-16 h-16 sm:w-24 sm:h-24 text-2xl sm:text-4xl bg-slate-900 rounded-2xl flex items-center justify-center text-white font-black font-oswald italic shadow-2xl shrink-0">
                                        {archerA?.targetNo ? `${archerA.targetNo}${archerA.position || ''}` : match.seedRankA ? `#${match.seedRankA}` : '-'}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="font-black font-oswald uppercase italic leading-tight tracking-tight text-3xl sm:text-6xl text-white truncate">
                                          {archerA?.name || placeholderA.title}
                                        </p>
                                        <p className="font-bold uppercase tracking-wider text-sm sm:text-xl text-white/70 mt-2 truncate">
                                          {archerA ? (archerA.club || '-') : placeholderA.sub}
                                        </p>
                                      </div>
                                    </div>
                                    <div className={`font-black font-oswald italic tracking-tighter tabular-nums text-6xl sm:text-8xl ${match.winnerId && match.winnerId === match.archerAId ? 'text-emerald-400' : 'text-white/90'}`}>
                                      {match.scoreA}
                                    </div>
                                  </div>

                                  <div className="flex justify-center -my-4 relative z-10">
                                    <div className="w-12 h-12 sm:w-16 sm:h-16 text-lg sm:text-2xl bg-arcus-red rounded-full flex items-center justify-center text-white font-black italic shadow-lg border-4 border-slate-900">VS</div>
                                  </div>

                                  <div className={`flex items-center justify-between p-6 sm:p-8 rounded-2xl border border-white/10 ${match.winnerId && match.winnerId === match.archerBId ? 'bg-emerald-500/20 border-emerald-500' : 'bg-white/5'}`}>
                                    <div className="flex items-center gap-4 sm:gap-10 min-w-0">
                                      <div className="w-16 h-16 sm:w-24 sm:h-24 text-2xl sm:text-4xl bg-slate-900 rounded-2xl flex items-center justify-center text-white font-black font-oswald italic shadow-2xl shrink-0">
                                        {archerB?.targetNo ? `${archerB.targetNo}${archerB.position || ''}` : match.seedRankB ? `#${match.seedRankB}` : '-'}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="font-black font-oswald uppercase italic leading-tight tracking-tight text-3xl sm:text-6xl text-white truncate">
                                          {archerB?.name || placeholderB.title}
                                        </p>
                                        <p className="font-bold uppercase tracking-wider text-sm sm:text-xl text-white/70 mt-2 truncate">
                                          {archerB ? (archerB.club || '-') : placeholderB.sub}
                                        </p>
                                      </div>
                                    </div>
                                    <div className={`font-black font-oswald italic tracking-tighter tabular-nums text-6xl sm:text-8xl ${match.winnerId && match.winnerId === match.archerBId ? 'text-emerald-400' : 'text-white/90'}`}>
                                      {match.scoreB}
                                    </div>
                                  </div>
                                </div>

                                {match.winnerId && (
                                  <motion.div
                                    initial={{ opacity: 0, y: 20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-emerald-500/20 text-center border-t border-emerald-500/20 py-6"
                                  >
                                    <p className="font-black text-emerald-400 uppercase tracking-[0.4em] italic flex items-center justify-center gap-4 text-xl">
                                      <Medal className="w-6 h-6" />
                                      WINNER: {(effectiveCategoryArchers.find(a => a.id === match.winnerId) || archersList.find(a => a.id === match.winnerId))?.name}
                                    </p>
                                  </motion.div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
        </div>
        
        {/* Video Side - Only TV Mode with Video Sponsors */}
        {isTVMode && hasVideoSponsors && (
          <div className="h-full p-10 flex flex-col">
             <div className="flex-1">
                <TVVideoSponsor sponsorships={settings.sponsorships} />
             </div>
          </div>
        )}
      </div>
    </div>
  </div>
      
      {/* Footer Info */}
      <div className={`shrink-0 flex items-center justify-between gap-3 transition-all duration-700 ${isTVMode ? 'bg-slate-950/80 backdrop-blur-xl border-t border-white/5 p-5 sm:p-7' : 'bg-white border-t border-slate-200/80 py-2 px-3 sm:py-2.5 sm:px-8'}`}>
          {!isTVMode ? (
            <div className="hidden md:flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-black text-[9.5px] uppercase tracking-wider">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live Scoreboard</span>
              </div>
              <span className="text-xs font-black uppercase text-slate-800 font-oswald italic truncate max-w-xs">
                {settings.tournamentName || 'Arcus Archery System'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-6 sm:gap-12">
                <div className="hidden sm:flex items-center gap-4">
                    <Activity className="w-6 h-6 text-emerald-500 animate-pulse" />
                    <div>
                      <p className={`text-[10px] font-black uppercase tracking-[0.3em] leading-none ${isTVMode ? 'text-white/80' : 'text-slate-700'}`}>System Status</p>
                      <p className={`text-[10px] font-black uppercase tracking-[0.1em] mt-1.5 ${isTVMode ? 'text-white' : 'text-slate-900'}`}>Live Data Feed Optimized</p>
                    </div>
                </div>
                <div className={`flex items-center gap-5 sm:border-l sm:pl-12 ${isTVMode ? 'border-white/10' : 'border-slate-200'}`}>
                    <Clock className="w-6 h-6 text-arcus-sun" />
                    <div>
                      <p className={`text-[10px] font-black uppercase tracking-[0.3em] leading-none ${isTVMode ? 'text-white/80' : 'text-slate-700'}`}>Local Time</p>
                      <p className={`text-xl font-black font-oswald uppercase tracking-wider mt-1 tabular-nums ${isTVMode ? 'text-white' : 'text-slate-900'}`}>
                          {new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </p>
                    </div>
                </div>
            </div>
          )}
          <div className="flex items-center gap-6 w-full sm:w-auto justify-center sm:justify-end min-w-0">
              <FooterSponsorshipSlider tournamentName={settings.tournamentName || 'Turnamen Panahan'} sponsorships={settings.sponsorships} isTVMode={isTVMode} />
          </div>
      </div>

      {/* Floating Scroll-to-Top Button */}
      {showScrollTop && !isTVMode && (
        <button
          type="button"
          onClick={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-16 right-4 sm:bottom-20 sm:right-8 z-50 px-3 py-2 bg-slate-900/90 hover:bg-slate-900 text-white rounded-full shadow-xl backdrop-blur-xs transition-all flex items-center gap-1.5 text-xs font-bold border border-white/20 active:scale-95 animate-fade-in"
          title="Kembali ke Peringkat 1 (Paling Atas)"
        >
          <ArrowUp className="w-3.5 h-3.5 text-arcus-sun" />
          <span className="text-[10px] font-black font-oswald uppercase tracking-wider pr-0.5">Ke Atas</span>
        </button>
      )}
    </div>
  );
};

export default LiveScoreboard;
