import React, { useMemo, useState } from 'react';
import { 
  Calendar, MapPin, Users, Trophy, Target, 
  ChevronRight, ArrowLeft, Share2, Download, 
  ShieldCheck, Info, Clock, Award, CheckCircle2,
  ExternalLink, Smartphone, Medal
} from 'lucide-react';
import { ArcheryEvent, CategoryType, Match, TargetType } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import ArcusLogo from './ArcusLogo';
import { generateGoogleCalendarLink, generateICalFile } from '../lib/calendarUtils';
import { safeFormatDateTime, isEventRegistrationClosed, isEventFinished } from '../lib/dateUtils';
import { resolveGoogleDriveUrl } from '../lib/photoService';
import { findCategoryConfig } from '../lib/firestoreUtils';
import { computeArrowHighCounts } from '../lib/bracketSeeding';
import { inferTraditionalDivision, TRADITIONAL_DIVISION_META } from '../lib/traditionalRuleEngine';
import { useTranslation } from '../lib/i18n';

interface Props {
  event: ArcheryEvent;
  onBack: () => void;
  onRegister: () => void;
  onShare: () => void;
  onViewParticipants: () => void;
  onViewLiveScoreboard: () => void;
  onViewMedalStandings?: () => void;
}

export default function EventInfo({ event, onBack, onRegister, onShare, onViewParticipants, onViewLiveScoreboard, onViewMedalStandings }: Props) {
  const { t, lang } = useTranslation();
  const isFinished = isEventFinished(event);
  const isRegClosed = isEventRegistrationClosed(event);
  const isRegistrationOpen = event.status !== 'DRAFT' && !isRegClosed && !isFinished;
  
  // Gabungkan peserta dari archers dan registrations secara unik berdasarkan ID (hanya kategori atlet yang valid)
  const activeArchers = React.useMemo(() => {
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

    const map = new Map<string, any>();
    fromRegs.forEach(r => map.set(r.id, r));
    fromArchers.forEach(a => map.set(a.id, { ...(map.get(a.id) || {}), ...a }));

    return Array.from(map.values());
  }, [event.archers, event.registrations]);

  // Total atlet terdaftar yang valid dan selaras 100% dengan daftar peserta
  const hasLoadedList = (event.archers && event.archers.length > 0) || (event.registrations && event.registrations.length > 0) || event.isDetailedLoaded;
  const totalParticipants = hasLoadedList ? activeArchers.length : (event.registrationCount || activeArchers.length || 0);

  const [selectedWinnerCategory, setSelectedWinnerCategory] = useState<string>('ALL');

  // Hitung Juara tiap kategori saat event selesai (prioritas hasil Bagan Aduan, fallback ke peringkat Kualifikasi)
  const categoryChampions = useMemo(() => {
    if (!isFinished) return [];

    const allArchers = activeArchers.length > 0 ? activeArchers : (event.archers || []);
    const scoresList = event.scores || [];
    const matchesMap = (event.matches || {}) as Record<string, Match[]>;
    const configuredCats = event.settings?.categoryConfigs
      ? Object.keys(event.settings.categoryConfigs).filter(c => c !== CategoryType.OFFICIAL)
      : [];
    const archerCats = Array.from(new Set(allArchers.map(a => String(a.category)).filter(c => c && c !== CategoryType.OFFICIAL)));
    const categoryKeys = sortCategoriesByAge(
      Array.from(new Set([...configuredCats, ...archerCats])),
      event.settings?.categoryConfigs
    );

    return categoryKeys.map(cat => {
      const catConfig = findCategoryConfig(cat, event.settings?.categoryConfigs);
      const catArchers = allArchers.filter(a => String(a.category) === cat);

      const rankedArchers = catArchers
        .map(archer => {
          const qualScores = scoresList.filter(s => s.archerId === archer.id && s.sessionId === 'QUAL' && !s.isDeleted);
          const rawTotal = qualScores.reduce((acc, curr) => acc + (curr.total || 0), 0);
          const total = Math.round((rawTotal + Number.EPSILON) * 100) / 100;
          const manualSixes = qualScores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
          const manualFives = qualScores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

          const allArrows = qualScores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
          const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, catConfig);

          const hasManual = qualScores.some(s => s.count6 !== undefined && s.count6 !== 0);
          return {
            ...archer,
            total,
            sixes: hasManual ? manualSixes : arrowSixes,
            fives: hasManual ? manualFives : arrowFives
          };
        })
        .sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total;
          if (b.sixes !== a.sixes) return b.sixes - a.sixes;
          return b.fives - a.fives;
        });

      const catMatches = matchesMap[cat] || [];
      const finalMatch = catMatches.find(m => m.round === '2' && (m.status === 'COMPLETED' || Boolean(m.winnerId)));
      const bronzeMatch = catMatches.find(m => m.round === '1' && (m.status === 'COMPLETED' || Boolean(m.winnerId)));

      let goldId = finalMatch?.winnerId;
      let silverId = finalMatch?.winnerId
        ? (finalMatch.winnerId === finalMatch.archerAId ? finalMatch.archerBId : finalMatch.archerAId)
        : undefined;
      let bronzeId = bronzeMatch?.winnerId;
      let fourthId = bronzeMatch?.winnerId
        ? (bronzeMatch.winnerId === bronzeMatch.archerAId ? bronzeMatch.archerBId : bronzeMatch.archerAId)
        : undefined;

      const isFromBracket = Boolean(goldId || bronzeId);

      if (!isFromBracket) {
        if (rankedArchers[0] && rankedArchers[0].total > 0) goldId = rankedArchers[0].id;
        if (rankedArchers[1] && rankedArchers[1].total > 0) silverId = rankedArchers[1].id;
        if (rankedArchers[2] && rankedArchers[2].total > 0) bronzeId = rankedArchers[2].id;
      }

      const podiumDefs = [
        { rank: 1, label: 'Juara 1', medal: 'Emas', id: goldId },
        { rank: 2, label: 'Juara 2', medal: 'Perak', id: silverId },
        { rank: 3, label: 'Juara 3', medal: 'Perunggu', id: bronzeId },
        ...(isFromBracket && fourthId ? [{ rank: 4, label: 'Juara 4', medal: 'Harapan 1', id: fourthId }] : [])
      ];

      const winners = podiumDefs
        .map(p => {
          if (!p.id) return null;
          const found = rankedArchers.find(a => a.id === p.id) || catArchers.find(a => a.id === p.id);
          if (!found) return null;
          return {
            rank: p.rank,
            label: p.label,
            medal: p.medal,
            archerId: found.id,
            name: found.name,
            club: found.club || 'Individu / Bebas',
            region: found.region || '',
            score: (found as any).total || 0
          };
        })
        .filter((w): w is NonNullable<typeof w> => Boolean(w));

      return {
        category: cat,
        categoryLabel: getCategoryDisplayName(cat, event.settings?.categoryConfigs, lang),
        source: isFromBracket ? 'Babak Aduan' : 'Kualifikasi',
        winners
      };
    }).filter(entry => entry.winners.length > 0);
  }, [isFinished, activeArchers, event.archers, event.scores, event.matches, event.settings?.categoryConfigs, lang]);

  return (
    <div className="min-h-screen bg-slate-50 font-sans selection:bg-arcus-red selection:text-white">
      {/* Header */}
      <div className="bg-white border-b border-slate-100 sticky top-0 z-40 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-2 md:px-12 h-14 md:h-20 flex items-center justify-between">
          <div className="flex items-center gap-1.5 md:gap-6">
            <button 
              onClick={onBack}
              className="p-1.5 md:p-3 text-slate-700 hover:text-slate-900 hover:bg-slate-50 rounded-lg md:rounded-2xl transition-all"
            >
              <ArrowLeft className="w-4 h-4 md:w-6 md:h-6" />
            </button>
            <div className="flex items-center gap-1.5 md:gap-3">
              <ArcusLogo className="w-7 h-7 md:w-10 md:h-10" />
              <div className="flex flex-col">
                <h2 className="text-[10px] md:text-xl font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">{t('info.title')}</h2>
                <span className="text-[5px] md:text-[8px] font-black text-arcus-red uppercase tracking-[0.2em]">{event.settings?.tournamentName || 'Arcus Digital'}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 md:gap-4">
            <button 
              onClick={onShare}
              className="p-1.5 md:p-3 text-slate-700 hover:text-arcus-red hover:bg-slate-50 rounded-lg md:rounded-2xl transition-all"
            >
              <Share2 className="w-3.5 h-3.5 md:w-5 md:h-5" />
            </button>
            {isRegistrationOpen && (
              <button 
                onClick={onRegister}
                className="bg-arcus-red text-white px-3 md:px-8 py-2 md:py-3 rounded-lg md:rounded-2xl text-[7px] md:text-[10px] font-black uppercase tracking-widest hover:bg-slate-900 transition-all shadow-xl shadow-red-200 whitespace-nowrap"
              >
                {t('info.register')}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 md:px-12 py-6 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-12">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6 md:space-y-12">
            {/* Pamphlet Display */}
            {event.settings?.pamphletUrl && (
              <div className="bg-white rounded-3xl overflow-hidden border border-slate-100 shadow-sm group">
                <img 
                  src={resolveGoogleDriveUrl(event.settings.pamphletUrl)} 
                  alt="Event Pamphlet" 
                  className="w-full h-auto object-contain bg-slate-50"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
            
            {/* Hero Card */}
            <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-100 shadow-sm relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-arcus-red/5 -mr-32 -mt-32 rounded-full" />
              <div className="relative z-10">
                {isFinished ? (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-amber-400 text-[8px] md:text-[9px] font-black uppercase tracking-widest mb-4 md:mb-6 shadow-sm">
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                    {t('events.regFinished')}
                  </div>
                ) : isRegClosed ? (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[8px] md:text-[9px] font-black uppercase tracking-widest mb-4 md:mb-6">
                    <Clock className="w-3.5 h-3.5 text-rose-600" />
                    {t('events.regClosed')}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-arcus-red/10 text-arcus-red text-[8px] md:text-[9px] font-black uppercase tracking-widest mb-4 md:mb-6">
                    <Award className="w-3 h-3" />
                    {event.status === 'ACTIVE' ? t('events.liveBadge') : t('events.upcomingBadge')}
                  </div>
                )}
                <h1 className="text-2xl md:text-5xl font-black font-oswald uppercase italic leading-tight mb-6 md:mb-8 tracking-tight text-slate-900">
                  {event.settings?.tournamentName || 'Untitled Event'}
                </h1>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center">
                      <Calendar className="w-5 h-5 text-arcus-red" />
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-slate-700 uppercase tracking-widest mb-0.5">{t('info.date')}</p>
                      <p className="text-sm font-bold text-slate-900 uppercase tracking-wide">{event.settings?.eventDate || t('common.tba')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center">
                      <Clock className="w-5 h-5 text-arcus-red" />
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-slate-700 uppercase tracking-widest mb-0.5">{t('info.time')}</p>
                      <p className="text-sm font-bold text-slate-900 uppercase tracking-wide">{event.settings?.executionTime || '08:00 - Selesai'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center">
                      <MapPin className="w-5 h-5 text-arcus-red" />
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-slate-700 uppercase tracking-widest mb-0.5">{t('info.location')}</p>
                      <p className="text-sm font-bold text-slate-900 uppercase tracking-wide truncate max-w-[120px]">{event.settings?.location || t('events.locationWait')}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Podium / Juara Tiap Kategori (Tampil Otomatis Setelah Event Selesai) */}
            {isFinished && (
              <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-100 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic text-slate-900 flex items-center gap-3">
                      <Trophy className="w-5 h-5 md:w-6 md:h-6 text-amber-500" />
                      {t('info.champions')}
                    </h3>
                    <p className="text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">
                      {t('info.officialPodium')}
                    </p>
                  </div>
                  {onViewMedalStandings && (
                    <button
                      type="button"
                      onClick={onViewMedalStandings}
                      className="px-4 py-2 bg-slate-900 hover:bg-arcus-red text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2 transition-all shadow-sm shrink-0"
                    >
                      <Award className="w-3.5 h-3.5 text-amber-400" />
                      {t('info.medalStandings')}
                    </button>
                  )}

                  {categoryChampions.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                      <button
                        type="button"
                        onClick={() => setSelectedWinnerCategory('ALL')}
                        className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider whitespace-nowrap border transition-all ${
                          selectedWinnerCategory === 'ALL'
                            ? 'bg-slate-900 border-slate-900 text-amber-400 shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-900'
                        }`}
                      >
                        {t('common.all')} ({categoryChampions.length})
                      </button>
                      {categoryChampions.map(c => (
                        <button
                          key={c.category}
                          type="button"
                          onClick={() => setSelectedWinnerCategory(c.category)}
                          className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider whitespace-nowrap border transition-all ${
                            selectedWinnerCategory === c.category
                              ? 'bg-slate-900 border-slate-900 text-amber-400 shadow-xs'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-900'
                          }`}
                        >
                          {c.categoryLabel}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {categoryChampions.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {categoryChampions
                      .filter(c => selectedWinnerCategory === 'ALL' || c.category === selectedWinnerCategory)
                      .map(catEntry => (
                        <div key={catEntry.category} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 md:p-5 space-y-3">
                          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                            <span className="text-xs md:text-sm font-black font-oswald uppercase italic text-slate-900 tracking-wide">
                              {catEntry.categoryLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[8px] font-black uppercase tracking-widest text-slate-600 shrink-0">
                              {catEntry.source}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {catEntry.winners.map(w => (
                              <div
                                key={`${catEntry.category}-${w.rank}-${w.archerId}`}
                                className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                                  w.rank === 1
                                    ? 'bg-gradient-to-r from-amber-50 to-yellow-50/60 border-amber-200'
                                    : w.rank === 2
                                    ? 'bg-white border-slate-200'
                                    : w.rank === 3
                                    ? 'bg-orange-50/50 border-orange-200/80'
                                    : 'bg-white border-slate-100'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-black font-oswald text-xs shrink-0 shadow-2xs ${
                                      w.rank === 1
                                        ? 'bg-amber-400 text-amber-950'
                                        : w.rank === 2
                                        ? 'bg-slate-200 text-slate-800'
                                        : w.rank === 3
                                        ? 'bg-orange-300 text-orange-950'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {w.rank === 1 ? <Trophy className="w-4 h-4" /> : <Medal className="w-4 h-4" />}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${
                                          w.rank === 1
                                            ? 'bg-amber-400/25 text-amber-900'
                                            : w.rank === 2
                                            ? 'bg-slate-200/80 text-slate-700'
                                            : w.rank === 3
                                            ? 'bg-orange-200/80 text-orange-900'
                                            : 'bg-slate-100 text-slate-600'
                                        }`}
                                      >
                                        {w.label}
                                      </span>
                                    </div>
                                    <p className="text-sm font-black font-oswald uppercase italic text-slate-900 truncate mt-0.5">
                                      {w.name}
                                    </p>
                                    <p className="text-[9px] font-bold text-slate-600 uppercase tracking-wider truncate">
                                      {w.club}{w.region ? ` • ${w.region}` : ''}
                                    </p>
                                  </div>
                                </div>

                                {w.score > 0 && (
                                  <div className="text-right shrink-0">
                                    <p className="text-[8px] font-bold text-slate-500 uppercase tracking-widest">Skor</p>
                                    <p className="text-base font-black font-oswald italic text-slate-900 leading-none">{w.score}</p>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                      Belum ada hasil skor atau pemenang yang tercatat untuk event ini.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Categories */}
            <div className="bg-white rounded-3xl p-4 md:p-10 border border-slate-100 shadow-sm">
              <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic text-slate-900 mb-4 md:mb-8 flex items-center gap-3">
                <Target className="w-4 h-4 md:w-6 md:h-6 text-arcus-red" />
                {t('info.categories')}
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-2 gap-1.5 md:gap-4">
                {event?.settings?.categoryConfigs && Object.keys(event.settings.categoryConfigs || {}).filter(c => c !== CategoryType.OFFICIAL).length > 0 ? (
                  sortCategoriesByAge(
                    Object.keys(event.settings.categoryConfigs || {}).filter(cat => cat !== CategoryType.OFFICIAL),
                    event.settings?.categoryConfigs
                  ).map((cat) => {
                    const catCfg = event.settings?.categoryConfigs?.[cat as CategoryType];
                    const tradDiv =
                      event.settings?.archeryType !== 'MODERN_WA'
                        ? inferTraditionalDivision(cat, catCfg)
                        : null;
                    const subMeta = tradDiv
                      ? `${TRADITIONAL_DIVISION_META[tradDiv].shortLabel} • ${catCfg?.distance || '-'}`
                      : (catCfg?.distance || '');
                    return (
                      <div key={cat} className="flex items-center justify-between p-2 md:p-4 bg-slate-50 rounded-lg md:rounded-2xl border border-slate-100 group hover:border-arcus-red transition-all">
                        <div className="flex items-center gap-1.5 md:gap-3 min-w-0">
                          <div className="w-6 h-6 md:w-8 md:h-8 bg-white rounded flex items-center justify-center text-slate-900 text-[8px] md:text-[10px] font-black font-oswald italic group-hover:bg-arcus-red group-hover:text-white transition-all shrink-0">
                            {tradDiv === 'HBA' ? 'HBA' : tradDiv === 'JEMPARING' ? 'JMP' : cat.split('_')[0]}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[7px] md:text-[10px] font-black text-slate-900 uppercase tracking-tight line-clamp-1 md:line-clamp-2 leading-none md:leading-tight block">
                              {getCategoryDisplayName(cat, event.settings?.categoryConfigs, lang)}
                            </span>
                            {subMeta && (
                              <span className="hidden md:block text-[9px] font-semibold text-slate-500 mt-0.5 truncate">
                                {subMeta}
                              </span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="w-2.5 h-2.5 text-slate-600 group-hover:text-arcus-red hidden sm:block shrink-0" />
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-full p-8 text-center bg-slate-50 rounded-[2rem] border border-dashed border-slate-200">
                    <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest">{t('info.noCategories')}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Rundown / Agenda */}
            {event.settings?.rundown && event.settings.rundown.length > 0 && (
              <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-100 shadow-sm space-y-6 md:space-y-8">
                <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic text-slate-900 flex items-center gap-3">
                  <Clock className="w-4 h-4 md:w-6 md:h-6 text-arcus-red" />
                  {t('info.rundown')}
                </h3>
                
                <div className="overflow-hidden border border-slate-100 rounded-2xl md:rounded-[2rem]">
                  <div className="divide-y divide-slate-100">
                    {event.settings.rundown.map((item) => (
                      <div key={item.id} className="p-4 md:p-6 bg-slate-50/50 hover:bg-slate-50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-4 flex-1">
                          <div className="px-3.5 py-2 bg-white rounded-xl shadow-sm text-center border border-slate-100 shrink-0 min-w-[80px]">
                            <p className="text-xs font-black text-slate-800 leading-none">{item.startTime}</p>
                            <p className="text-[9px] font-bold text-slate-700 mt-1 uppercase tracking-wide">s/d {item.endTime}</p>
                          </div>
                          <div className="space-y-1">
                            <h4 className="text-sm md:text-base font-black text-slate-900 uppercase tracking-tight">{item.activity}</h4>
                            <div className="flex flex-wrap items-center gap-2">
                              {item.category && item.category !== 'ALL' && item.category !== 'REST' && item.category !== 'OPENING' && item.category !== 'AWARDS' ? (
                                <span className="px-2 py-0.5 bg-red-50 border border-red-100 rounded text-[8px] font-black text-arcus-red uppercase tracking-widest">
                                  {CATEGORY_LABELS[item.category as CategoryType] || item.category}
                                </span>
                              ) : item.category === 'REST' ? (
                                <span className="px-2 py-0.5 bg-orange-50 border border-orange-100 rounded text-[8px] font-black text-orange-600 uppercase tracking-widest">
                                  Istirahat
                                </span>
                              ) : item.category === 'OPENING' ? (
                                <span className="px-2 py-0.5 bg-blue-50 border border-blue-100 rounded text-[8px] font-black text-blue-600 uppercase tracking-widest">
                                  Pembukaan
                                </span>
                              ) : item.category === 'AWARDS' ? (
                                <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-100 rounded text-[8px] font-black text-emerald-600 uppercase tracking-widest">
                                  Penyerahan Medali
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-[8px] font-black text-slate-800 uppercase tracking-widest">
                                  Umum / Semua Sesi
                                </span>
                              )}
                              
                              {item.date && (
                                <span className="text-[10px] font-bold text-slate-700">
                                  • {item.date}
                                </span>
                              )}
                            </div>
                            {item.notes && (
                              <p className="text-xs font-medium text-slate-800 italic mt-1 font-sans">
                                * {item.notes}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Verified Participants List */}
            <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-lg md:text-2xl font-black font-oswald uppercase italic text-slate-900 flex items-center gap-3">
                  <Users className="w-4 h-4 md:w-6 md:h-6 text-arcus-red" />
                  {t('info.participantsList')}
                </h3>
                <button 
                  onClick={onViewParticipants}
                  className="text-[10px] font-black uppercase tracking-widest text-arcus-red hover:text-slate-900 transition-colors flex items-center gap-2"
                >
                  {t('info.viewAll')} <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {activeArchers.length > 0 ? (
                <div className="space-y-3">
                  {activeArchers.slice(0, 10).map((archer) => (
                    <div key={archer.id} className={`flex items-center justify-between p-4 bg-slate-50 rounded-2xl border transition-all ${['APPROVED', 'PAID', 'CONFIRMED'].includes((archer.status || 'PENDING').toUpperCase()) ? 'border-slate-100 group hover:border-emerald-500' : 'border-slate-100 group hover:border-amber-500'}`}>
                      <div className="flex items-center gap-4">
                        <div className="w-8 h-8 md:w-10 md:h-10 bg-white rounded-xl shadow-sm flex items-center justify-center text-xs md:text-sm font-black font-oswald italic text-slate-700 transition-all">
                          {['APPROVED', 'PAID', 'CONFIRMED'].includes((archer.status || 'PENDING').toUpperCase()) ? (
                            <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 text-emerald-500" />
                          ) : (
                            <Clock className="w-4 h-4 md:w-5 md:h-5 text-amber-500 animate-pulse" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm md:text-lg font-black font-oswald uppercase italic text-slate-900 leading-none">{archer.name}</p>
                          <p className="text-[8px] md:text-[10px] font-bold text-slate-700 uppercase tracking-widest mt-1">{archer.club}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="hidden md:block">
                          <span className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-[8px] font-black text-slate-700 uppercase tracking-widest">
                            {getCategoryDisplayName(archer.category as CategoryType, event.settings?.categoryConfigs, lang)}
                          </span>
                        </div>
                        {['APPROVED', 'PAID', 'CONFIRMED'].includes((archer.status || 'PENDING').toUpperCase()) ? (
                          <span className="px-2 py-1 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded text-[7px] md:text-[8px] font-black uppercase tracking-wider flex items-center gap-1">
                            <CheckCircle2 className="w-1.5 h-1.5 md:w-2 md:h-2" /> {t('common.verified').toUpperCase()}
                          </span>
                        ) : (
                          <span className="px-2 py-1 bg-amber-50 text-amber-600 border border-amber-100 rounded text-[7px] md:text-[8px] font-black uppercase tracking-wider flex items-center gap-1">
                            <Clock className="w-1.5 h-1.5 md:w-2 md:h-2" /> {t('common.waiting').toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {activeArchers.length > 10 && (
                    <button 
                      onClick={onViewParticipants}
                      className="w-full py-4 text-center text-[10px] font-black uppercase tracking-widest text-slate-700 hover:text-slate-900 transition-colors"
                    >
                      + {activeArchers.length - 10} Peserta Lainnya
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-12 text-center bg-slate-50 rounded-[2rem] border border-dashed border-slate-200">
                   <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest leading-loose">
                     Belum ada peserta yang mendaftar.<br/>
                     Daftarkan diri Anda sekarang untuk menjadi yang pertama.
                   </p>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6 md:space-y-8">
            {/* Action Card */}
            <div className="bg-white rounded-[2.5rem] md:rounded-[3rem] p-6 md:p-10 border border-slate-100 shadow-xl shadow-slate-200">
              <div className="text-center mb-6 md:mb-8">
                <p className="text-[8px] md:text-[10px] font-black text-slate-700 uppercase tracking-[0.3em] mb-2">{t('info.totalParticipants')}</p>
                <p className="text-5xl md:text-6xl font-black font-oswald uppercase italic text-slate-900 leading-none">{totalParticipants}</p>
                <p className="text-[8px] md:text-[9px] font-bold text-arcus-red uppercase tracking-widest mt-2">{t('info.registeredArchers')}</p>
              </div>
              
              <div className="space-y-4">
                {isRegistrationOpen ? (
                  <>
                    <button 
                      onClick={onRegister}
                      className="w-full py-5 bg-arcus-red text-white rounded-[2rem] font-black font-oswald uppercase italic text-xl hover:bg-slate-900 transition-all shadow-xl shadow-arcus-red/20 flex items-center justify-center gap-3 active:scale-[0.98]"
                    >
                      {t('events.registerNow')}
                    </button>
                    {event.settings?.registrationDeadline && (
                      <p className="text-[9px] font-black text-slate-700 uppercase tracking-widest text-center">
                        {t('events.deadline')}: {safeFormatDateTime(event.settings?.registrationDeadline)}
                      </p>
                    )}
                  </>
                ) : isFinished ? (
                  <div className="space-y-3">
                    <div className="w-full py-5 bg-slate-900 text-amber-400 rounded-[2rem] font-black font-oswald uppercase italic text-xl text-center shadow-md flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-amber-400" />
                      {t('events.regFinished')}
                    </div>
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest text-center">
                      {t('events.endedAt')} ({event.settings?.eventDate || t('events.finishedBadge')})
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="w-full py-5 bg-rose-50 border border-rose-200 text-rose-700 rounded-[2rem] font-black font-oswald uppercase italic text-xl text-center">
                      {t('events.regClosed')}
                    </div>
                    <p className="text-[9px] font-black text-rose-600 uppercase tracking-widest text-center flex items-center justify-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      {t('events.regClosed')} ({event.settings?.registrationDeadline ? safeFormatDateTime(event.settings.registrationDeadline) : ''})
                    </p>
                  </div>
                )}

                <button 
                  onClick={onViewLiveScoreboard}
                  className="w-full py-5 bg-slate-900 border border-slate-800 text-white hover:bg-arcus-red hover:border-arcus-red rounded-[2rem] font-black font-oswald uppercase italic text-xl transition-all shadow-xl flex items-center justify-center gap-3 active:scale-[0.98]"
                >
                  <Trophy className="w-5 h-5 text-amber-400" />
                  {t('events.liveScoreBtn')}
                </button>

                {onViewMedalStandings && (
                  <button
                    type="button"
                    onClick={onViewMedalStandings}
                    className="w-full py-4 bg-gradient-to-r from-amber-50 to-yellow-50 border-2 border-amber-300 text-slate-900 hover:bg-amber-400 hover:border-amber-400 rounded-[2rem] font-black font-oswald uppercase italic text-lg transition-all shadow-sm flex items-center justify-center gap-2.5 active:scale-[0.98]"
                  >
                    <Medal className="w-5 h-5 text-amber-600" />
                    {t('info.medalStandings')}
                  </button>
                )}

                <div className="grid grid-cols-2 gap-3 pb-4">
                  <a 
                    href={generateGoogleCalendarLink({
                      title: event.settings?.tournamentName || 'Event',
                      description: event.settings?.description || '',
                      location: event.settings?.location || '',
                      startDate: event.settings?.eventDate || ''
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 py-3 bg-blue-50 text-blue-600 rounded-xl text-[8px] font-black uppercase tracking-widest hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                  >
                    Google Cal
                  </a>
                  <button 
                    onClick={() => generateICalFile({
                      title: event.settings?.tournamentName || 'Event',
                      description: event.settings?.description || '',
                      location: event.settings?.location || '',
                      startDate: event.settings?.eventDate || ''
                    })}
                    className="flex items-center justify-center gap-2 py-3 bg-slate-50 text-slate-600 rounded-xl text-[8px] font-black uppercase tracking-widest hover:bg-slate-900 hover:text-white transition-all shadow-sm"
                  >
                    Apple / iCal
                  </button>
                </div>
                {event.settings?.thbUrl && (
                  <a 
                    href={event.settings?.thbUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-5 bg-white text-slate-900 border-2 border-slate-100 rounded-[2rem] font-black font-oswald uppercase italic text-xl hover:border-slate-900 transition-all flex items-center justify-center gap-3 shadow-sm hover:shadow-md"
                  >
                    <Download className="w-5 h-5" />
                    Download THB
                  </a>
                )}
                {event.settings?.waGroupLink && (
                  <a 
                    href={event.settings?.waGroupLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-5 bg-emerald-500 text-white rounded-[2rem] font-black font-oswald uppercase italic text-xl hover:bg-emerald-600 transition-all flex items-center justify-center gap-3 shadow-sm"
                  >
                    <Smartphone className="w-5 h-5" />
                    Grup WA Peserta
                  </a>
                )}
                {event.settings?.contactPhone && (() => {
                  let clean = (event.settings.contactPhone || '').replace(/\D/g, '');
                  if (clean.startsWith('0')) clean = '62' + clean.slice(1);
                  else if (!clean.startsWith('62')) clean = '62' + clean;
                  const text = encodeURIComponent(`Halo Panitia ${event.settings?.tournamentName || 'Turnamen'}, saya ingin bertanya perihal informasi lomba ini.`);
                  return (
                    <a 
                      href={`https://wa.me/${clean}?text=${text}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-[2rem] font-black font-oswald uppercase italic text-lg hover:bg-emerald-100 transition-all flex items-center justify-center gap-3 shadow-xs"
                    >
                      <Smartphone className="w-5 h-5 text-emerald-600" />
                      Hubungi Panitia (WA)
                    </a>
                  );
                })()}
              </div>
            </div>

            {/* Info Card */}
            <div className="bg-slate-900 rounded-[3rem] p-10 text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 -mr-16 -mt-16 rounded-full" />
              <div className="relative z-10 space-y-8">
                <div className="flex items-center gap-4">
                  <ShieldCheck className="w-8 h-8 text-arcus-red" />
                  <div>
                    <p className="text-[10px] font-black text-white/80 uppercase tracking-widest">Status Event</p>
                    <p className="text-xs font-bold uppercase tracking-wider">Terverifikasi Arcus</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Clock className="w-8 h-8 text-arcus-red" />
                  <div>
                    <p className="text-[10px] font-black text-white/80 uppercase tracking-widest">Live Updates</p>
                    <p className="text-xs font-bold uppercase tracking-wider">Real-time Scoring</p>
                  </div>
                </div>
                <div className="pt-4 border-t border-white/10">
                  <p className="text-[9px] font-bold text-white/70 uppercase leading-relaxed tracking-widest">
                    Event ini menggunakan sistem Arcus Digital Tournament OS untuk akurasi data dan transparansi skor.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
