import React, { useState, useMemo, useEffect } from 'react';
import { Trophy, Medal, Download, Printer, ArrowLeft, Target, Award, Info, Trash2, ChevronRight, BarChart3, FileText, FileSpreadsheet, ClipboardCheck } from 'lucide-react';
import { ArcheryEvent, CategoryType, Archer, TargetType, TournamentSettings } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { findCategoryConfig } from '../lib/firestoreUtils';
import {
  buildAutoTeamsFromQualification,
  computeArrowHighCounts,
  getCategoryScoringStages,
  getNormalizedScoreSession,
  getStageLabel
} from '../lib/bracketSeeding';
import { isTeamCategory } from '../lib/worldArcheryPresets';
import { getHbaTargetPointValues, isHbaTargetType } from '../lib/traditionalRuleEngine';
import { toast } from 'sonner';
import ArcusLogo from './ArcusLogo';
import PrintRoundReportModal from './PrintRoundReportModal';
import BeritaAcaraModal from './BeritaAcaraModal';
import { exportToExcel, exportToCSV } from '../lib/excelHelper';
import { useTranslation } from '../lib/i18n';

interface Props {
  state: ArcheryEvent;
  onResetScores: () => void;
  onSaveSettings?: (settings: TournamentSettings) => void | Promise<void>;
  onViewMedalStandings?: () => void;
  onBack: () => void;
}

export default function ResultsPanel({ state, onResetScores, onSaveSettings, onViewMedalStandings, onBack }: Props) {
  const { t, lang } = useTranslation();
  const eventCategories = useMemo(() => {
    if (state.settings?.categoryConfigs && Object.keys(state.settings.categoryConfigs).length > 0) {
      return sortCategoriesByAge(
        Object.keys(state.settings.categoryConfigs).filter(c => c !== CategoryType.OFFICIAL),
        state.settings?.categoryConfigs
      );
    }
    return sortCategoriesByAge(
      (Object.keys(CategoryType) as CategoryType[]).filter(c => c !== CategoryType.OFFICIAL),
      state.settings?.categoryConfigs
    );
  }, [state.settings?.categoryConfigs]);

  const [activeCategory, setActiveCategory] = useState<CategoryType | string>(() => {
    return eventCategories[0] || CategoryType.ADULT_PUTRA;
  });

  useEffect(() => {
    if (eventCategories.length > 0 && !eventCategories.includes(activeCategory as any)) {
      setActiveCategory(eventCategories[0]);
    }
  }, [eventCategories, activeCategory]);

  const [activeSession, setActiveSession] = useState<string>('QUAL');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showBeritaAcaraModal, setShowBeritaAcaraModal] = useState(false);

  const config = useMemo(() => findCategoryConfig(activeCategory, state.settings?.categoryConfigs), [state.settings, activeCategory]);

  const availableSessions = useMemo(() => {
    return getCategoryScoringStages(config).map(st => st.sessionId);
  }, [config]);

  const rankings = useMemo(() => {
    const archersList = state.archers || [];
    const scoresList = state.scores || [];
    const manualArchers = archersList.filter(a => a.category === activeCategory);

    const isAutoTeam =
      manualArchers.length === 0 &&
      activeSession === 'QUAL' &&
      isTeamCategory(String(activeCategory), config) &&
      (config?.waTeamSource === 'AUTO_CLUB' || config?.waTeamSource === 'AUTO_REGION');

    const normSession = getNormalizedScoreSession(activeSession);
    const data = isAutoTeam
      ? buildAutoTeamsFromQualification(String(activeCategory), config, archersList, scoresList)
      : manualArchers
          .map(archer => {
            const scores = scoresList.filter(
              s => s.archerId === archer.id && getNormalizedScoreSession(s.sessionId) === normSession && !s.isDeleted
            );
            const rawTotal = scores.reduce((acc, curr) => acc + curr.total, 0);
            const total = Math.round((rawTotal + Number.EPSILON) * 100) / 100;

            const manualSixes = scores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
            const manualFives = scores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

            const allArrows = scores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
            const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, config);

            const hasManual = allArrows.length === 0 && scores.some(s => s.count6 !== undefined && s.count6 !== 0);
            const sixes = hasManual ? manualSixes : (allArrows.length > 0 ? arrowSixes : manualSixes);
            const fives = hasManual ? manualFives : (allArrows.length > 0 ? arrowFives : manualFives);

            return { ...archer, total, sixes, fives };
          })
          .filter(a => activeSession === 'QUAL' || a.total > 0)
          .sort((a, b) => {
            if (b.total !== a.total) return b.total - a.total;
            if (b.sixes !== a.sixes) return b.sixes - a.sixes;
            return b.fives - a.fives;
          });

    return data.map((item, idx, arr) => {
      const isTie = arr.some((other, oIdx) => 
        oIdx !== idx && other.total === item.total && other.sixes === item.sixes && other.fives === item.fives
      );
      
      let tieLabel = "";
      let displayRank = idx + 1;

      if (isTie) {
        const tieGroup = arr.filter(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
        const firstInTie = arr.findIndex(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
        const posInTie = tieGroup.findIndex(o => o.id === item.id);
        tieLabel = String.fromCharCode(65 + posInTie);
        displayRank = firstInTie + 1;
      }
      
      const needsShootOff = isTie && (item.total || 0) > 0;

      return { ...item, tieLabel, displayRank, needsShootOff };
    });
  }, [state, activeCategory, activeSession, config]);

  const tieBreakLabels = useMemo(() => {
    if (config?.highestScore1 || config?.highestScore2) {
      return {
        highest: config.highestScore1 || '10+X',
        second: config.highestScore2 || 'X'
      };
    }
    const targetType = config?.targetType;
    if (targetType === TargetType.BANDUL_JEMPARING || config?.traditionalDivision === 'JEMPARING') {
      return { highest: 'Molo', second: 'Awak' };
    } else if (isHbaTargetType(targetType) || config?.traditionalDivision === 'HBA') {
      const pts = getHbaTargetPointValues(targetType, config?.hbaConfig);
      return { highest: `${pts[0] ?? 5}s`, second: `${pts[1] ?? 4}s` };
    } else if (targetType === TargetType.PUTA || targetType === TargetType.TRADITIONAL_PUTA) {
      return { highest: '2s', second: '1s' };
    } else if (targetType === TargetType.TRADITIONAL_6_RING) {
      return { highest: '6s', second: '5s' };
    } else if (targetType === TargetType.FACE_5_RING) {
      return { highest: '5s', second: '4s' };
    } else if (targetType === TargetType.FACE_MEGA_MENDUNG) {
      return { highest: '10s', second: '9s' };
    }
    return { highest: 'X+10', second: '9' };
  }, [config]);

  const handlePrint = () => {
    window.print();
  };

  const getExportPayload = () => {
    const allRankings: any[] = [];
    
    // Calculate for all categories
    const archersList = state.archers || [];
    const scoresList = state.scores || [];
    eventCategories.forEach(cat => {
        const catConfig = findCategoryConfig(cat, state.settings?.categoryConfigs);
        const manualArchers = archersList.filter(a => a.category === cat);
        const isAutoTeam =
          manualArchers.length === 0 &&
          activeSession === 'QUAL' &&
          isTeamCategory(String(cat), catConfig) &&
          (catConfig?.waTeamSource === 'AUTO_CLUB' || catConfig?.waTeamSource === 'AUTO_REGION');

        const normExportSession = getNormalizedScoreSession(activeSession);
        const data = isAutoTeam
          ? buildAutoTeamsFromQualification(String(cat), catConfig, archersList, scoresList)
          : manualArchers
              .map(archer => {
                const scores = scoresList.filter(
                  s => s.archerId === archer.id && getNormalizedScoreSession(s.sessionId) === normExportSession && !s.isDeleted
                );
                const rawTotal = scores.reduce((acc, curr) => acc + curr.total, 0);
                const total = Math.round((rawTotal + Number.EPSILON) * 100) / 100;

                const manualSixes = scores.reduce((acc, curr) => acc + (curr.count6 || 0), 0);
                const manualFives = scores.reduce((acc, curr) => acc + (curr.count5 || 0), 0);

                const allArrows = scores.flatMap(s => s.arrows || []).filter(v => v !== undefined && v !== -1);
                const { arrowSixes, arrowFives } = computeArrowHighCounts(allArrows, catConfig);

                const hasManual = allArrows.length === 0 && scores.some(s => s.count6 !== undefined && s.count6 !== 0);
                const sixes = hasManual ? manualSixes : (allArrows.length > 0 ? arrowSixes : manualSixes);
                const fives = hasManual ? manualFives : (allArrows.length > 0 ? arrowFives : manualFives);

                return { ...archer, total, sixes, fives };
              })
              .filter(a => activeSession === 'QUAL' || a.total > 0)
              .sort((a, b) => {
                if (b.total !== a.total) return b.total - a.total;
                if (b.sixes !== a.sixes) return b.sixes - a.sixes;
                return b.fives - a.fives;
              });

        const ranked = data.map((item, idx, arr) => {
          const isTie = arr.some((other, oIdx) => 
            oIdx !== idx && other.total === item.total && other.sixes === item.sixes && other.fives === item.fives
          );
          
          let tieLabel = "";
          let displayRank = idx + 1;
          if (isTie) {
            const tieGroup = arr.filter(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
            const firstInTie = arr.findIndex(o => o.total === item.total && o.sixes === item.sixes && o.fives === item.fives);
            const posInTie = tieGroup.findIndex(o => o.id === item.id);
            tieLabel = String.fromCharCode(65 + posInTie);
            displayRank = firstInTie + 1;
          }
          return { ...item, tieLabel, displayRank, categoryLabel: getCategoryDisplayName(cat, state.settings?.categoryConfigs) };
        });

        allRankings.push(...ranked);
      });

    const tournamentName = state.settings.tournamentName || 'TURNAMEN PANAHAN RESMI';
    const location = state.settings.location || '-';
    const eventDate = state.settings.eventDate 
      ? new Date(state.settings.eventDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
      : '-';
    const sessionLabel = activeSession === 'QUAL'
      ? 'Kualifikasi (Qualification)'
      : getStageLabel(activeSession).label;
    const exportTime = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });

    const metadata = [
      { label: 'Nama Turnamen:', value: tournamentName },
      { label: 'Lokasi / Venue:', value: location },
      { label: 'Tanggal Pelaksanaan:', value: eventDate },
      { label: 'Sesi Pertandingan:', value: sessionLabel },
      { label: 'Waktu Unduh / Ekspor:', value: `${exportTime} WIB` },
      { label: 'Total Peserta Terdata:', value: `${allRankings.length} Peserta` }
    ];

    const headers = ['No', 'Rank Kualifikasi', 'Nomor Bantalan', 'Nama Lengkap Atlet', 'Klub / Instansi', 'Daerah / Asal', 'Kategori', 'Total Skor', 'X+10 / 6s / 2s', '9s / 5s / 1s'];

    const rows = allRankings.map((r, idx) => [
      idx + 1,
      `${r.displayRank}${r.tieLabel}`,
      `${r.targetNo || '-'}${r.position || ''}`,
      r.name || '',
      r.club || '-',
      r.region || '-',
      r.categoryLabel || r.category || '-',
      r.total,
      r.sixes,
      r.fives
    ]);

    const safeBaseFileName = `Hasil_Skor_${tournamentName.replace(/[^a-zA-Z0-9]/g, '_')}_${activeSession}_${new Date().toISOString().split('T')[0]}`;

    return {
      title: 'DOKUMEN RESMI TURNAMEN PANAHAN - REKAPITULASI SKOR KESELURUHAN',
      metadata,
      headers,
      rows,
      safeBaseFileName,
      count: allRankings.length
    };
  };

  const handleExportExcel = () => {
    try {
      const data = getExportPayload();
      exportToExcel({
        fileName: data.safeBaseFileName,
        sheetName: 'Hasil Skor',
        title: data.title,
        metadata: data.metadata,
        headers: data.headers,
        rows: data.rows
      });
      toast.success(`Berhasil mengunduh Excel (.xlsx) dengan ${data.count} data hasil skor!`);
    } catch (err: any) {
      toast.error('Gagal mengunduh Excel: ' + err.message);
    }
  };

  const handleDownloadCSV = () => {
    try {
      const data = getExportPayload();
      exportToCSV({
        fileName: data.safeBaseFileName,
        title: data.title,
        metadata: data.metadata,
        headers: data.headers,
        rows: data.rows
      });
      toast.success(`Berhasil mengunduh CSV dengan ${data.count} data hasil skor!`);
    } catch (err: any) {
      toast.error('Gagal mengunduh CSV: ' + err.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans selection:bg-arcus-red selection:text-white pb-20">
      {/* Header */}
      <div className="bg-white border-b border-slate-100 sticky top-0 z-40 shadow-sm print:hidden">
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
                <h2 className="text-[10px] md:text-xl font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">{t('results.title')}</h2>
                <span className="text-[5px] md:text-[8px] font-black text-arcus-red uppercase tracking-[0.2em]">Tournament OS</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:gap-3 flex-wrap justify-end">
            {onViewMedalStandings && (
              <button 
                onClick={onViewMedalStandings}
                className="bg-slate-900 hover:bg-arcus-red text-white px-3 md:px-4 py-1.5 md:py-2.5 rounded-lg md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest transition-all shadow-md flex items-center gap-1 md:gap-1.5 whitespace-nowrap group"
                title={t('results.medalStandings')}
              >
                <Trophy className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-400 group-hover:scale-110 transition-transform" />
                <span>{t('results.medalStandings')}</span>
              </button>
            )}
            <button 
              onClick={() => setShowBeritaAcaraModal(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 md:px-4 py-1.5 md:py-2.5 rounded-lg md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest transition-all shadow-md flex items-center gap-1 md:gap-1.5 whitespace-nowrap"
              title="Berita Acara Perlombaan Resmi (Excel Multi-Sheet & PDF)"
            >
              <ClipboardCheck className="w-3.5 h-3.5 md:w-4 md:h-4" />
              <span>Berita Acara</span>
            </button>
            <button 
              onClick={() => setShowPrintModal(true)}
              className="bg-red-600 text-white px-3 md:px-4 py-1.5 md:py-2.5 rounded-lg md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-slate-900 transition-all shadow-md flex items-center gap-1 md:gap-1.5 whitespace-nowrap"
              title={t('results.printReport')}
            >
              <Printer className="w-3.5 h-3.5 md:w-4 md:h-4" />
              <span>{t('results.printReport')}</span>
            </button>
            <button 
              onClick={handleExportExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 md:px-4 py-1.5 md:py-2.5 rounded-lg md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest transition-all shadow-md flex items-center gap-1 md:gap-1.5 whitespace-nowrap group"
              title={t('common.exportExcel')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 md:w-4 md:h-4 group-hover:scale-110 transition-transform" />
              <span>{t('common.exportExcel').toUpperCase()}</span>
            </button>
            <button 
              onClick={handleDownloadCSV}
              className="bg-slate-900 text-white px-2.5 md:px-4 py-1.5 md:py-2.5 rounded-lg md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-md flex items-center gap-1 md:gap-1.5 whitespace-nowrap group"
              title={t('common.csv')}
            >
              <Download className="w-3.5 h-3.5 md:w-4 md:h-4 group-hover:scale-110 transition-transform" />
              <span>{t('common.csv')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 md:px-12 py-12">
        {/* Category Selector */}
        <div className="bg-white rounded-3xl p-8 border border-slate-100 shadow-sm mb-8 print:hidden">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-arcus-red">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-oswald uppercase italic text-slate-900 leading-none">{t('results.matchStageTitle')}</h3>
                  <p className="text-[9px] font-bold text-slate-700 uppercase tracking-widest mt-1">{t('results.matchStageDesc')}</p>
                </div>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {availableSessions.map(sess => (
                  <button 
                    key={sess}
                    onClick={() => setActiveSession(sess)}
                    className={`px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${activeSession === sess ? 'bg-slate-900 border-slate-900 text-white shadow-lg' : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-slate-600'}`}
                  >
                    {sess === 'QUAL' ? t('live.qualification') : getStageLabel(sess).label.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar">
              {eventCategories.map(cat => (
                <button 
                  key={cat}
                  onClick={() => {
                    setActiveCategory(cat);
                    setActiveSession('QUAL');
                  }}
                  className={`px-6 py-3 rounded-xl text-[9px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${
                    activeCategory === cat ? 'bg-arcus-red text-white shadow-lg shadow-arcus-red/20' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {getCategoryDisplayName(cat, state.settings?.categoryConfigs, lang)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Podium Section */}
        <div className="mb-16">
          <div className="flex flex-col md:flex-row items-end justify-center gap-6 md:gap-0">
            {/* 2nd Place */}
            {rankings[1] && (
              <div className="flex flex-col items-center order-2 md:order-1">
                <div className="w-28 h-28 bg-slate-100 rounded-2xl flex items-center justify-center mb-4 relative shadow-sm border-2 border-white">
                  <Medal className="w-12 h-12 text-slate-700" />
                  <div className="absolute -bottom-3 bg-slate-900 text-white px-3 py-1 rounded-lg text-[9px] font-black uppercase italic">{t('results.silver')}</div>
                </div>
                <div className="text-center">
                  <p className="text-lg font-black font-oswald uppercase italic text-slate-900 leading-none mb-1">{rankings[1].name}</p>
                  <p className="text-[8px] font-bold text-slate-700 uppercase tracking-widest">{rankings[1].club}{rankings[1].region ? ` • ${rankings[1].region}` : ''}</p>
                  <p className="text-2xl font-black font-oswald text-slate-900 mt-2 italic">{rankings[1].total}</p>
                </div>
              </div>
            )}

            {/* 1st Place */}
            {rankings[0] && (
              <div className="flex flex-col items-center order-1 md:order-2 md:-mx-2 relative z-10">
                <div className="w-40 h-40 bg-arcus-sun rounded-3xl flex items-center justify-center mb-6 relative shadow-lg border-4 border-white">
                  <Trophy className="w-20 h-20 text-black" />
                  <div className="absolute -bottom-4 bg-arcus-red text-white px-6 py-1.5 rounded-xl text-[10px] font-black uppercase italic shadow-md">{t('results.winner')}</div>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-black font-oswald uppercase italic text-slate-900 leading-none mb-1">{rankings[0].name}</p>
                  <p className="text-[9px] font-bold text-slate-700 uppercase tracking-widest">{rankings[0].club}{rankings[0].region ? ` • ${rankings[0].region}` : ''}</p>
                  <p className="text-5xl font-black font-oswald text-arcus-red mt-4 italic tracking-tighter">{rankings[0].total}</p>
                </div>
              </div>
            )}

            {/* 3rd Place */}
            {rankings[2] && (
              <div className="flex flex-col items-center order-3">
                <div className="w-28 h-28 bg-orange-50 rounded-2xl flex items-center justify-center mb-4 relative shadow-sm border-2 border-white">
                  <Medal className="w-12 h-12 text-orange-400" />
                  <div className="absolute -bottom-3 bg-slate-900 text-white px-3 py-1 rounded-lg text-[9px] font-black uppercase italic">{t('results.bronze')}</div>
                </div>
                <div className="text-center">
                  <p className="text-lg font-black font-oswald uppercase italic text-slate-900 leading-none mb-1">{rankings[2].name}</p>
                  <p className="text-[8px] font-bold text-slate-700 uppercase tracking-widest">{rankings[2].club}{rankings[2].region ? ` • ${rankings[2].region}` : ''}</p>
                  <p className="text-2xl font-black font-oswald text-slate-900 mt-2 italic">{rankings[2].total}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Full Leaderboard */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="bg-slate-50 px-8 py-4 flex items-center justify-between border-b border-slate-100">
            <h3 className="text-lg font-black font-oswald uppercase italic text-slate-900 flex items-center gap-3">
              <Award className="w-5 h-5 text-arcus-red" />
              {t('results.fullLeaderboard')}
            </h3>
            <span className="text-[9px] font-bold text-slate-700 uppercase tracking-widest">{getCategoryDisplayName(activeCategory, state.settings?.categoryConfigs, lang)}</span>
          </div>
          {rankings.some(r => r.needsShootOff) && (
            <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 text-amber-950">
              <span className="text-xs font-black uppercase tracking-wider">
                ⚠️ Nilai Sama Terdeteksi ({rankings.filter(r => r.needsShootOff).length} Pemanah) — Wajib Shoot-Off Penentuan Peringkat
              </span>
              <span className="px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black uppercase shrink-0">
                Auto Shoot-Off
              </span>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 text-slate-700 text-[8px] md:text-[9.5px] font-bold uppercase tracking-widest border-b border-slate-100 sticky top-0 z-10">
                  <th className="px-3 md:px-6 py-2 md:py-3 w-12 md:w-16 text-center">Rank</th>
                  <th className="px-3 md:px-6 py-2 md:py-3">Nama Atlet</th>
                  <th className="px-6 py-3 hidden md:table-cell">Klub &amp; Daerah</th>
                  <th className="px-3 md:px-4 py-2 md:py-3 text-center">{tieBreakLabels.highest}</th>
                  <th className="px-3 md:px-4 py-2 md:py-3 text-center">{tieBreakLabels.second}</th>
                  <th className="px-3 md:px-6 py-2 md:py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rankings.map((row, idx) => (
                  <tr key={row.id} className={`group transition-all ${row.needsShootOff ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/80'}`}>
                    <td className="px-2 md:px-6 py-2 md:py-3 text-center">
                      <div className={`w-6 h-6 md:w-8 md:h-8 rounded md:rounded-lg flex items-center justify-center font-black font-oswald italic text-[11px] md:text-sm mx-auto shadow-2xs ${
                        row.needsShootOff ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300' : idx < 3 ? 'bg-arcus-sun text-black' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {row.displayRank}{row.tieLabel}
                      </div>
                    </td>
                    <td className="px-2 md:px-6 py-2 md:py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs sm:text-sm md:text-base font-black font-oswald uppercase italic text-slate-900 leading-tight tracking-tight">{row.name}</p>
                        {row.needsShootOff && (
                          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[8px] sm:text-[9px] font-black uppercase tracking-wider animate-pulse shrink-0">
                            NILAI SAMA • WAJIB SHOOT-OFF
                          </span>
                        )}
                        {row.targetNo && row.targetNo > 0 && (
                          <span className="text-[9px] font-black font-mono text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded shrink-0">
                            🎯 {row.targetNo}{row.position || ''}
                            {(row as any).sessionName ? ` • ${(row as any).sessionName}` : (row.wave && row.wave > 1 ? ` • Sesi ${row.wave}` : '')}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] md:hidden font-semibold text-slate-500 uppercase mt-0.5">{row.club}{row.region ? ` • ${row.region}` : ''}</p>
                      {(row as any).isTeamEntry && (row as any).teamMembers && (row as any).teamMembers.length > 0 && (
                        <p className="text-[10px] font-bold text-blue-700 mt-0.5">
                          Anggota: {(row as any).teamMembers.map((tm: any) => tm.name).filter(Boolean).join(' • ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 md:px-6 py-2 md:py-3 hidden md:table-cell">
                      <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">{row.club}</p>
                      {row.region && (
                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">{row.region}</p>
                      )}
                    </td>
                    <td className="px-2 md:px-4 py-2 md:py-3 text-center">
                      <span className="text-xs md:text-sm font-black font-oswald text-slate-700">{row.sixes}</span>
                    </td>
                    <td className="px-2 md:px-4 py-2 md:py-3 text-center">
                      <span className="text-xs md:text-sm font-black font-oswald text-slate-700">{row.fives}</span>
                    </td>
                    <td className="px-2 md:px-6 py-2 md:py-3 text-right">
                      <span className="text-base md:text-2xl font-black font-oswald text-slate-900 italic tracking-tight">{row.total}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tie Breaker Info */}
        <div className="mt-12 bg-white rounded-[2.5rem] p-8 border border-slate-100 flex items-center gap-6 print:hidden">
          <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-500">
            <Info className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-black font-oswald uppercase italic text-slate-900 tracking-wider">Aturan Tie-Breaker &amp; Auto Shoot-Off</p>
            <p className="text-[10px] font-bold text-slate-700 uppercase tracking-widest mt-1">Jika skor total sama, peringkat diurutkan dari perolehan angka tertinggi. Jika tetap sama persis, sistem otomatis memberi penanda Wajib Shoot-Off.</p>
          </div>
        </div>

        {/* Danger Zone */}
        <div className="mt-20 pt-20 border-t border-slate-200 print:hidden">
          <div className="bg-red-50 rounded-[3rem] p-12 border border-red-100 flex flex-col md:flex-row items-center justify-between gap-8">
            <div>
              <h3 className="text-2xl font-black font-oswald uppercase italic text-red-600 mb-2">Hapus Seluruh Data Skor</h3>
              <p className="text-[10px] font-bold text-red-400 uppercase tracking-widest">Tindakan ini tidak dapat dibatalkan. Semua data skor di cloud dan lokal akan dihapus permanen.</p>
            </div>
            <button 
              onClick={() => {
                if (confirm("Peringatan: Hapus SEMUA skor untuk event ini? Data tidak bisa dikembalikan.")) {
                  onResetScores();
                  toast.success("Skor Dihapus dari Cloud");
                }
              }}
              className="px-10 py-5 bg-red-600 text-white rounded-[2rem] font-black font-oswald uppercase italic text-xl hover:bg-slate-900 transition-all shadow-xl shadow-red-200 flex items-center gap-3"
            >
              <Trash2 className="w-6 h-6" />
              KONFIRMASI RESET TOTAL
            </button>
          </div>
        </div>
      </div>

      {showPrintModal && (
        <PrintRoundReportModal
          event={state}
          initialCategory={activeCategory as CategoryType}
          initialRound={activeSession === 'QUAL' ? 'QUAL_QUALIFIED' : 'QUAL'}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {showBeritaAcaraModal && (
        <BeritaAcaraModal
          isOpen={showBeritaAcaraModal}
          event={state}
          onClose={() => setShowBeritaAcaraModal(false)}
        />
      )}
    </div>
  );
}
