import React, { useState, useMemo } from 'react';
import { Search, ArrowLeft, Users, Trophy, Target, ChevronRight, Filter, CheckCircle2, Info, RefreshCw, QrCode, MessageCircle, Award, Loader2 } from 'lucide-react';
import { ArcheryEvent, CategoryType, Archer } from '../types';
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import ArcusLogo from './ArcusLogo';
import ParticipantTicketModal from './ParticipantTicketModal';
import { downloadArcherCertificatePdf } from '../lib/certificatePdf';
import { toast } from 'sonner';
import { useTranslation } from '../lib/i18n';

interface Props {
  event: ArcheryEvent;
  onBack: () => void;
  onRefresh?: () => void;
  isSyncing?: boolean;
  organizerPhone?: string;
}

export default function EntryList({ event, onBack, onRefresh, isSyncing, organizerPhone }: Props) {
  const { t, lang } = useTranslation();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryType | 'ALL'>('ALL');
  const [viewMode, setViewMode] = useState<'ARCHERS' | 'OFFICIALS'>('ARCHERS');
  const committeePhone = (event.settings?.contactPhone || organizerPhone || '').trim();

  const handleContactCommittee = () => {
    if (!committeePhone) {
      if (event.settings?.waGroupLink) {
        window.open(event.settings.waGroupLink, '_blank');
        return;
      }
      toast.info('Nomor WhatsApp panitia penyelenggara belum dicantumkan untuk turnamen ini. Silakan hubungi official kontingen Anda.');
      return;
    }

    let clean = committeePhone.replace(/\D/g, '');
    if (clean.startsWith('0')) {
      clean = '62' + clean.slice(1);
    } else if (!clean.startsWith('62')) {
      clean = '62' + clean;
    }
    const message = encodeURIComponent(`Halo Panitia ${event.settings?.tournamentName || 'Turnamen'}, saya peserta/official ingin bertanya perihal informasi peserta & start list lomba.`);
    window.open(`https://wa.me/${clean}?text=${message}`, '_blank');
  };

  const [selectedTicketParticipant, setSelectedTicketParticipant] = useState<Archer | null>(null);
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);

  const handleDownloadCertificate = async (archer: Archer) => {
    if (downloadingCertId) return;
    setDownloadingCertId(archer.id);
    try {
      await downloadArcherCertificatePdf(event, archer);
      toast.success(`E-Sertifikat PDF (${archer.name}) berhasil diunduh!`);
    } catch (err: any) {
      console.error('Download E-Sertifikat PDF error:', err);
      toast.error('Gagal mengunduh file PDF E-Sertifikat. Silakan coba lagi.');
    } finally {
      setDownloadingCertId(null);
    }
  };

  const categories = useMemo(() => {
    const fromConfig = event.settings?.categoryConfigs
      ? Object.keys(event.settings.categoryConfigs).filter(cat => cat !== CategoryType.OFFICIAL)
      : [];
    if (fromConfig.length > 0) {
      return sortCategoriesByAge(fromConfig, event.settings?.categoryConfigs);
    }
    return sortCategoriesByAge(
      (Object.keys(CategoryType) as CategoryType[]).filter(cat => cat !== CategoryType.OFFICIAL),
      event.settings?.categoryConfigs
    );
  }, [event.settings?.categoryConfigs]);

  const archers = useMemo(() => {
    const fromArchers = (event.archers || []).filter(a => a.category !== CategoryType.OFFICIAL);
    const fromRegs = (event.registrations || [])
      .filter((r: any) => r.regType !== 'OFFICIAL' && r.category !== CategoryType.OFFICIAL)
      .map((r: any) => ({
        ...r,
        category: r.category as CategoryType,
        targetNo: r.targetNo || 0,
        wave: r.wave || 1
      }));
    const map = new Map<string, any>();
    fromRegs.forEach((item: any) => map.set(item.id, item));
    fromArchers.forEach((item: any) => {
      const existing = map.get(item.id);
      map.set(item.id, {
        ...(existing || {}),
        ...item,
        checkedIn: Boolean(existing?.checkedIn || item.checkedIn),
        checkInTimestamp: item.checkInTimestamp || existing?.checkInTimestamp
      });
    });
    return Array.from(map.values());
  }, [event.archers, event.registrations]);

  const isParticipantCertEnabled = Boolean(event.settings?.certificateConfig?.allowParticipantDownload);

  const officials = useMemo(() => {
    const fromArchers = (event.archers || []).filter(a => a.category === CategoryType.OFFICIAL);
    const fromOfficials = event.officials || [];
    const fromRegs = (event.registrations || [])
      .filter((r: any) => r.regType === 'OFFICIAL' || r.category === CategoryType.OFFICIAL);
    const combined = [...fromArchers, ...fromOfficials, ...fromRegs];
    const unique = Array.from(new Map(combined.map(item => [item.id, item])).values());
    return unique;
  }, [event.archers, event.officials, event.registrations]);

  const currentList = viewMode === 'ARCHERS' ? archers : officials;

  const filteredData = useMemo(() => {
    const list = currentList.filter(item => {
      const q = searchTerm.toLowerCase();
      const matchesSearch = (item.name || '').toLowerCase().includes(q) || 
                           (item.club || '').toLowerCase().includes(q) ||
                           ((item as any).region || '').toLowerCase().includes(q);
      const matchesCategory = viewMode === 'OFFICIALS' || activeCategory === 'ALL' || item.category === activeCategory;
      return matchesSearch && matchesCategory;
    });

    if (viewMode === 'ARCHERS') {
      return (list as Archer[]).sort((a, b) => {
        if (activeCategory === 'ALL') {
          const catA = a.category || '';
          const catB = b.category || '';
          if (catA !== catB) {
            const idxA = categories.indexOf(catA);
            const idxB = categories.indexOf(catB);
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            return catA.localeCompare(catB);
          }
        }

        const wA = a.wave || 1;
        const wB = b.wave || 1;
        if (wA !== wB) return wA - wB;

        const tA = (a.targetNo === 0 || a.targetNo === undefined) ? 9999 : a.targetNo;
        const tB = (b.targetNo === 0 || b.targetNo === undefined) ? 9999 : b.targetNo;
        if (tA !== tB) return tA - tB;

        return (a.position || "").localeCompare(b.position || "");
      });
    }

    return list;
  }, [currentList, searchTerm, activeCategory, viewMode, categories]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    filteredData.forEach(item => {
      const cat = item.category || '';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return counts;
  }, [filteredData]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
      case 'APPROVED':
      case 'CONFIRMED':
        return <span className="px-2 py-1 bg-emerald-50 text-emerald-600 rounded text-[8px] font-black uppercase tracking-widest border border-emerald-100 flex items-center gap-1"><CheckCircle2 className="w-2 h-2" /> {t('common.verified').toUpperCase()}</span>;
      case 'PENDING':
        return <span className="px-2 py-1 bg-amber-50 text-amber-600 rounded text-[8px] font-black uppercase tracking-widest border border-amber-100 flex items-center gap-1"><Info className="w-2 h-2" /> {t('common.waiting').toUpperCase()}</span>;
      case 'REJECTED':
        return <span className="px-2 py-1 bg-red-50 text-red-600 rounded text-[8px] font-black uppercase tracking-widest border border-red-100 italic">{t('common.rejected').toUpperCase()}</span>;
      default:
        return <span className="px-2 py-1 bg-slate-50 text-slate-700 rounded text-[8px] font-black uppercase tracking-widest border border-slate-100">{t('common.processing').toUpperCase()}</span>;
    }
  };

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
                <h2 className="text-[10px] md:text-xl font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">{t('entry.title')}</h2>
                <span className="text-[5px] md:text-[8px] font-black text-arcus-red uppercase tracking-[0.2em]">Tournament OS</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:gap-3">
            <button 
              onClick={() => onRefresh ? onRefresh() : window.location.reload()}
              disabled={isSyncing}
              className={`p-1 px-2 md:p-3 md:px-5 bg-emerald-50 text-emerald-600 rounded-lg md:rounded-2xl border border-emerald-100 text-[7px] md:text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-emerald-100 transition-all ${isSyncing ? 'opacity-50' : ''}`}
            >
              <RefreshCw className={`w-2.5 h-2.5 md:w-4 md:h-4 ${isSyncing ? 'animate-spin' : ''}`} /> {isSyncing ? t('common.syncing').toUpperCase() : t('common.refresh').toUpperCase()}
            </button>
            <div className="flex items-center gap-1 md:gap-2 px-2 md:px-6 py-1.5 md:py-3 bg-slate-50 rounded-lg md:rounded-2xl border border-slate-100 whitespace-nowrap">
              {viewMode === 'ARCHERS' ? <Users className="w-2.5 h-2.5 md:w-4 md:h-4 text-arcus-red" /> : <Users className="w-2.5 h-2.5 md:w-4 md:h-4 text-blue-600" />}
              <span className="text-[7px] md:text-[10px] font-black text-slate-900 uppercase tracking-widest">{filteredData.length} <span className="hidden xs:inline">{viewMode === 'ARCHERS' ? t('entry.archerLabel') : t('entry.officialLabel')}</span></span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 md:px-12 py-8 md:py-12">
        {/* Toggle View */}
        <div className="flex gap-4 mb-8">
          <button 
            onClick={() => { setViewMode('ARCHERS'); setActiveCategory('ALL'); }}
            className={`flex-1 py-4 rounded-2xl md:rounded-3xl border-2 transition-all flex flex-col items-center gap-2 ${
              viewMode === 'ARCHERS' 
                ? 'bg-arcus-red border-arcus-red text-white shadow-xl shadow-red-200 active:scale-95' 
                : 'bg-red-50/50 border-red-100 text-arcus-red hover:bg-red-50 hover:border-red-200'
            }`}
          >
            <Trophy className={`w-5 h-5 ${viewMode === 'ARCHERS' ? 'text-white' : 'text-arcus-red'}`} />
            <span className={`text-[10px] md:text-xs font-black uppercase tracking-widest ${viewMode === 'ARCHERS' ? 'text-white' : 'text-arcus-red'}`}>{t('entry.archersTab')}</span>
          </button>
          <button 
            onClick={() => { setViewMode('OFFICIALS'); setActiveCategory('ALL'); }}
            className={`flex-1 py-4 rounded-2xl md:rounded-3xl border-2 transition-all flex flex-col items-center gap-2 ${
              viewMode === 'OFFICIALS' 
                ? 'bg-blue-600 border-blue-600 text-white shadow-xl shadow-blue-200 active:scale-95' 
                : 'bg-blue-50/50 border-blue-100 text-blue-600 hover:bg-blue-50 hover:border-blue-200'
            }`}
          >
            <Users className={`w-5 h-5 ${viewMode === 'OFFICIALS' ? 'text-white' : 'text-blue-600'}`} />
            <span className={`text-[10px] md:text-xs font-black uppercase tracking-widest ${viewMode === 'OFFICIALS' ? 'text-white' : 'text-blue-600'}`}>{t('entry.officialsTab')}</span>
          </button>
        </div>

        {/* Search & Filter */}
        <div className={`mb-8 pl-4 border-l-4 ${viewMode === 'ARCHERS' ? 'border-arcus-red' : 'border-blue-600'}`}>
          <div className="flex flex-col lg:flex-row gap-6 items-center">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-900" />
              <input 
                type="text" 
                placeholder={viewMode === 'ARCHERS' ? t('entry.searchArcher') : t('entry.searchOfficial')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-6 py-3 bg-white border border-slate-200 rounded-xl font-bold text-sm text-slate-900 outline-none focus:border-arcus-red transition-all shadow-sm"
              />
            </div>
            {viewMode === 'ARCHERS' && (
              <div className="flex gap-1.5 md:gap-2 overflow-x-auto no-scrollbar w-full lg:w-auto pb-2 lg:pb-0">
                <button 
                  onClick={() => setActiveCategory('ALL')}
                  className={`px-3 md:px-5 py-2 md:py-2.5 rounded-lg text-[7px] md:text-[9px] font-black uppercase tracking-widest transition-all border ${
                    activeCategory === 'ALL' ? 'bg-arcus-red border-arcus-red text-white shadow-sm' : 'bg-white border-slate-100 text-slate-900 hover:text-arcus-red hover:border-arcus-red'
                  }`}
                >
                  {t('common.all')}
                </button>
                {categories.map(cat => (
                  <button 
                    key={cat}
                    onClick={() => setActiveCategory(cat as any)}
                    className={`px-3 md:px-5 py-2 md:py-2.5 rounded-lg text-[7px] md:text-[9px] font-black uppercase tracking-widest whitespace-nowrap transition-all border ${
                      activeCategory === cat ? 'bg-arcus-red border-arcus-red text-white shadow-sm' : 'bg-white border-slate-100 text-slate-900 hover:text-arcus-red hover:border-arcus-red'
                    }`}
                  >
                    {getCategoryDisplayName(cat, event.settings?.categoryConfigs, lang)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Participant Table */}
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm md:text-base">
              <thead>
                <tr className="bg-slate-50 text-slate-900 text-[9px] md:text-[10px] font-bold uppercase tracking-widest border-b border-slate-100">
                  <th className="px-4 md:px-10 py-3 md:py-6 w-12 md:w-16">No</th>
                  <th className="px-4 md:px-10 py-3 md:py-6">{viewMode === 'ARCHERS' ? 'Archer' : 'Official Name'}</th>
                  <th className="px-4 md:px-10 py-3 md:py-6 hidden md:table-cell">Klub &amp; Daerah</th>
                  {viewMode === 'ARCHERS' && <th className="px-4 md:px-10 py-3 md:py-6 hidden sm:table-cell">Category</th>}
                  {viewMode === 'ARCHERS' && <th className="px-4 md:px-10 py-3 md:py-6 text-center">Target</th>}
                  <th className="px-4 md:px-10 py-3 md:py-6 text-right">Status</th>
                  <th className="px-3 md:px-6 py-3 md:py-6 text-center">{viewMode === 'ARCHERS' && isParticipantCertEnabled ? 'Tiket & E-Sertifikat' : 'Tiket'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredData.map((item, idx) => {
                  const isGroupedAll = viewMode === 'ARCHERS' && activeCategory === 'ALL';
                  const isNewCategory = isGroupedAll && (idx === 0 || filteredData[idx - 1].category !== item.category);
                  let displayIdx = idx + 1;
                  if (isGroupedAll) {
                    let countBefore = 0;
                    for (let i = idx - 1; i >= 0; i--) {
                      if (filteredData[i].category === item.category) countBefore++;
                      else break;
                    }
                    displayIdx = countBefore + 1;
                  }
                  return (
                    <React.Fragment key={item.id}>
                      {isNewCategory && idx > 0 && (
                        <tr aria-hidden="true" className="bg-slate-100">
                          <td colSpan={7} className="h-3 p-0 border-y border-slate-200/80" />
                        </tr>
                      )}
                      {isNewCategory && (
                        <tr className="bg-slate-900 text-white">
                          <td colSpan={7} className="px-4 md:px-10 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <span className="w-1.5 h-4 bg-arcus-red rounded-full shrink-0" />
                                <span className="text-xs md:text-sm font-black font-oswald uppercase italic tracking-wider">
                                  {getCategoryDisplayName(item.category, event.settings?.categoryConfigs, lang)}
                                </span>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[9px] md:text-[10px] font-black uppercase tracking-wider">
                                {categoryCounts.get(item.category || '') || 0} {t('entry.archerLabel')}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                      <tr className="group hover:bg-slate-50 transition-all">
                        <td className="px-4 md:px-10 py-3 md:py-6">
                          <div className={`w-8 h-8 md:w-10 md:h-10 bg-slate-100 rounded-lg md:rounded-xl flex items-center justify-center font-black font-oswald italic text-xs md:text-base text-slate-700 group-hover:text-white transition-all ${viewMode === 'ARCHERS' ? 'group-hover:bg-arcus-red' : 'group-hover:bg-blue-600'}`}>
                            {displayIdx}
                          </div>
                        </td>
                        <td className="px-4 md:px-10 py-3 md:py-6">
                          <p className="text-sm md:text-xl font-black font-oswald uppercase italic text-slate-900 leading-none tracking-tight">{item.name}</p>
                          <p className="text-[7px] font-bold text-slate-700 md:hidden uppercase mt-1">
                            {item.club}{(item as any).region ? ` • ${(item as any).region}` : ''}
                          </p>
                        </td>
                        <td className="px-10 py-6 hidden md:table-cell">
                          <p className="text-[10px] font-black text-slate-800 uppercase tracking-widest">{item.club}</p>
                          {(item as any).region && (
                            <p className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">{(item as any).region}</p>
                          )}
                        </td>
                        {viewMode === 'ARCHERS' && (
                          <td className="px-10 py-6 hidden sm:table-cell">
                            <span className="px-4 py-2 bg-slate-100 rounded-xl text-[9px] font-black text-slate-800 uppercase tracking-widest">
                              {getCategoryDisplayName(item.category, event.settings?.categoryConfigs, lang)}
                            </span>
                          </td>
                        )}
                    {viewMode === 'ARCHERS' && (
                      <td className="px-4 md:px-10 py-3 md:py-6 text-center">
                        <div className="flex flex-col items-center justify-center">
                          <span className="text-lg md:text-2xl font-black font-oswald text-arcus-red italic leading-none">
                            {(item as any).targetNo > 0 ? `${(item as any).targetNo}${(item as any).position}` : '-'}
                          </span>
                          {((item as any).sessionName || ((item as any).wave && (item as any).wave > 1)) && (
                            <span className="text-[7.5px] font-black text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded uppercase mt-1 tracking-tight">
                              {(item as any).sessionName || `Sesi ${(item as any).wave}`}
                            </span>
                          )}
                        </div>
                      </td>
                    )}
                    <td className="px-4 md:px-10 py-3 md:py-6 text-right">
                      <div className="flex items-center justify-end">
                        {getStatusBadge(item.status)}
                      </div>
                    </td>
                    <td className="px-3 md:px-6 py-3 md:py-6 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedTicketParticipant(item as Archer)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-800 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all shadow-sm active:scale-95 group/btn"
                          title="Lihat / Simpan Tiket Barcode"
                        >
                          <QrCode className="w-3.5 h-3.5 text-red-600 group-hover/btn:text-white" />
                          <span className="hidden sm:inline">Tiket</span>
                        </button>
                        {viewMode === 'ARCHERS' &&
                          isParticipantCertEnabled &&
                          Boolean((item as Archer).checkedIn) &&
                          (item.status || '').toUpperCase() !== 'REJECTED' && (
                          <button
                            onClick={() => handleDownloadCertificate(item as Archer)}
                            disabled={downloadingCertId !== null}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-slate-950 border border-amber-200 hover:border-amber-500 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all shadow-sm active:scale-95 group/cert disabled:opacity-60"
                            title="Download E-Sertifikat PDF"
                          >
                            {downloadingCertId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin" />
                            ) : (
                              <Award className="w-3.5 h-3.5 text-amber-600 group-hover/cert:text-slate-950" />
                            )}
                            <span>{downloadingCertId === item.id ? 'PDF...' : 'E-Sertifikat'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredData.length === 0 && (
            <div className="py-24 text-center">
              <Users className="w-16 h-16 text-slate-100 mx-auto mb-6" />
              <p className="text-xl font-black font-oswald uppercase italic text-slate-600">Tidak Ada {viewMode === 'ARCHERS' ? 'Peserta' : 'Official'} Ditemukan</p>
            </div>
          )}
        </div>

        {/* Info Banner */}
        <div className={`mt-12 rounded-[2.5rem] p-8 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden ${viewMode === 'ARCHERS' ? 'bg-slate-900' : 'bg-blue-900 border-b-8 border-blue-800'}`}>
          <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 -mr-16 -mt-16 rounded-full" />
          <div className="flex items-center gap-6 relative z-10">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white ${viewMode === 'ARCHERS' ? 'bg-arcus-red' : 'bg-blue-500'}`}>
              {viewMode === 'ARCHERS' ? <Info className="w-6 h-6" /> : <Users className="w-6 h-6" />}
            </div>
            <div>
              <p className="text-sm font-black font-oswald uppercase italic text-white tracking-wider">{viewMode === 'ARCHERS' ? 'Informasi Start List' : 'Informasi Official Area'}</p>
              <p className="text-[10px] font-bold text-white/80 uppercase tracking-widest mt-1">
                {viewMode === 'ARCHERS' 
                  ? "Nomor bantalan akan diupdate oleh panitia setelah pendaftaran ditutup."
                  : "Official terdaftar mendapatkan akses ke area steril atlit selama perlombaan berlangsung."}
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={handleContactCommittee}
            className={`px-8 py-4 bg-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all relative z-10 flex items-center justify-center gap-2 shadow-sm ${viewMode === 'ARCHERS' ? 'text-slate-900 hover:bg-arcus-red hover:text-white' : 'text-blue-900 hover:bg-blue-500 hover:text-white'}`}
          >
            <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Hubungi Panitia Penyelenggara</span>
          </button>
        </div>
      </div>

      {/* Participant Ticket / Barcode Modal */}
      {selectedTicketParticipant && (
        <ParticipantTicketModal
          isOpen={Boolean(selectedTicketParticipant)}
          onClose={() => setSelectedTicketParticipant(null)}
          tournamentName={event.settings?.tournamentName}
          tournamentDate={event.settings?.eventDate}
          tournamentLocation={event.settings?.location}
          mapsUrl={event.settings?.mapsUrl}
          logoUrl={event.settings?.logoUrl}
          secondaryLogoUrl={event.settings?.secondaryLogoUrl}
          clubLogoUrl={event.settings?.clubLogoUrl}
          participants={[{
            id: selectedTicketParticipant.id,
            name: selectedTicketParticipant.name,
            club: selectedTicketParticipant.club,
            category: selectedTicketParticipant.category,
            registrationNo: selectedTicketParticipant.registrationNo || selectedTicketParticipant.id,
            status: selectedTicketParticipant.status,
            targetNo: selectedTicketParticipant.targetNo,
            position: selectedTicketParticipant.position,
            wave: selectedTicketParticipant.wave,
            sessionName: (selectedTicketParticipant as any).sessionName,
            ktaNumber: (selectedTicketParticipant as any).ktaNumber
          }]}
        />
      )}
    </div>
  );
}
