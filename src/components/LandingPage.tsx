import React from 'react';
import { motion } from 'motion/react';
import { 
  Target, Users, Trophy, Zap, ArrowRight, 
  Calendar, MapPin, Menu, X, 
  BarChart3, Smartphone,
  Globe, Clock, Award, Plus,
  ChevronRight,
  ShieldCheck,
  Activity,
  Monitor,
  Share2,
  CalendarDays,
  LayoutGrid,
  RefreshCw,
  AlertTriangle,
  Navigation,
  Search,
  CheckCircle2
} from 'lucide-react';
import { ArcheryEvent, User, CategoryType } from '../types';
import { resolveGoogleDriveUrl } from '../lib/photoService';
import { getGoogleMapsUrl } from '../lib/mapsHelper';
import { isEventRegistrationClosed, isEventFinished, safeFormatDateTime } from '../lib/dateUtils';
import ArcusLogo from './ArcusLogo';
import TournamentCalendar from './TournamentCalendar';
import PWAInstallButton from './PWAInstallButton';
import { useTranslation, LandingLanguagePrompt, FooterLanguageSelector } from '../lib/i18n';

const getEventArcherCount = (event: ArcheryEvent) => {
  const hasLoadedList = (event.archers && event.archers.length > 0) || (event.registrations && event.registrations.length > 0) || event.isDetailedLoaded;
  if (hasLoadedList) {
    const fromArchers = (event.archers || []).filter(a => {
      const status = (a.status || 'PENDING').toUpperCase();
      return !['REJECTED', 'CANCELLED'].includes(status) && a.category !== CategoryType.OFFICIAL;
    });
    const fromRegs = (event.registrations || []).filter((r: any) => {
      const status = (r.status || 'PENDING').toUpperCase();
      return !['REJECTED', 'CANCELLED'].includes(status) && r.regType !== 'OFFICIAL' && r.category !== CategoryType.OFFICIAL;
    });
    const set = new Set([...fromArchers.map(a => a.id), ...fromRegs.map((r: any) => r.id)]);
    return set.size;
  }
  return Number((event as any).registrationCount) || (event.archers || []).length || 0;
};

interface Props {
  events: ArcheryEvent[];
  onViewLive: (eventId: string) => void;
  onViewParticipants: (eventId: string) => void;
  onViewInfo: (eventId: string) => void;
  onRegister: (eventId: string) => void;
  onLogin: () => void;
  onScorerLogin: () => void;
  onCreateEvent: () => void;
  onShare: (eventId: string) => void;
  currentUser?: User | null;
  onLogout?: () => void;
  onRefresh?: () => void;
  isSyncing?: boolean;
  quotaExceeded?: boolean;
  syncStatus?: { source: string, time: string } | null;
}

export default function LandingPage({ 
  events, 
  onViewLive, 
  onViewParticipants, 
  onViewInfo,
  onRegister,
  onLogin, 
  onScorerLogin,
  onCreateEvent,
  onShare,
  currentUser,
  onLogout,
  onRefresh,
  isSyncing,
  quotaExceeded,
  syncStatus
}: Props) {
  const { t } = useTranslation();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<'GRID' | 'CALENDAR'>('GRID');
  const [showAllEvents, setShowAllEvents] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  
  // Debug log untuk memastikan data sampai ke komponen
  React.useEffect(() => {
    console.log("[LandingPage] Props events changed:", {
      total: events?.length || 0,
      ids: (events || []).map(e => e.id)
    });
  }, [events]);

  const activeEvents = React.useMemo(() => {
    return (events || [])
      .map(e => {
        const raw = e as any;
        const baseData = (typeof raw.data === 'function') ? raw.data() : (raw.data || raw);
        const id = raw.id || baseData.id;
        
        const statusStrRaw = (raw.status || baseData.status || (baseData.settings?.status) || 'ACTIVE').toString().trim().toUpperCase();
        let statusStr = statusStrRaw;
        
        if (['PUBLISHED', 'READY', 'OPEN', 'ONGOING', 'STARTED', 'ACTIVE', 'UPCOMING', 'A', '1'].includes(statusStrRaw)) {
          statusStr = 'ACTIVE';
        }

        const settings = baseData.settings || raw.settings || baseData || {};
        const tournamentName = raw.tournamentName || settings.tournamentName || baseData.tournamentName || baseData.name || "Tournament";
        const location = settings.location || baseData.location || "Lokasi Belum Diatur";
        const eventDate = settings.eventDate || baseData.eventDate || "Jadwal Menyusul";
        
        const idTimestamp = (typeof id === 'string' && id.startsWith('evt_')) 
          ? (parseInt(id.split('_')[1], 10) || 0) 
          : 0;
        const createdAt = raw.createdAt || baseData.createdAt || settings.createdAt || idTimestamp || 0;

        const candidateEvent = {
          ...raw,
          ...baseData,
          ...settings,
          id,
          status: statusStr,
          createdAt,
          settings: {
            ...settings,
            tournamentName,
            location,
            eventDate,
            status: statusStr
          }
        };

        const isFinished = isEventFinished(candidateEvent);
        const isRegistrationClosed = isEventRegistrationClosed(candidateEvent);

        return {
          ...candidateEvent,
          isFinished,
          isRegistrationClosed
        };
      })
      .filter(ev => ev.id && ev.status !== 'DELETED' && ev.settings?.isActivated === true)
      .sort((a, b) => {
        // Sort by creation date descending (newest first)
        const timeA = typeof a.createdAt === 'number' ? a.createdAt : (new Date(a.createdAt).getTime() || 0);
        const timeB = typeof b.createdAt === 'number' ? b.createdAt : (new Date(b.createdAt).getTime() || 0);
        
        if (timeA !== timeB) return timeB - timeA;
        
        // Secondary: Alphabetical
        return (a.settings?.tournamentName || "").localeCompare(b.settings?.tournamentName || "");
      });
  }, [events]);

  const filteredEvents = React.useMemo(() => {
    if (!searchQuery.trim()) return activeEvents;
    const q = searchQuery.toLowerCase().trim();
    return activeEvents.filter(ev => {
      const name = (ev.settings?.tournamentName || '').toLowerCase();
      const loc = (ev.settings?.location || '').toLowerCase();
      const desc = (ev.settings?.description || '').toLowerCase();
      const id = (ev.id || '').toLowerCase();
      return name.includes(q) || loc.includes(q) || desc.includes(q) || id.includes(q);
    });
  }, [activeEvents, searchQuery]);

  const displayedEvents = React.useMemo(() => {
    if (showAllEvents) return filteredEvents;
    return filteredEvents.slice(0, 6);
  }, [filteredEvents, showAllEvents]);

  return (
    <div className="min-h-screen bg-[#FBFBFD] font-sans selection:bg-arcus-red selection:text-white overflow-x-hidden">
      {/* Dynamic Grid Background */}
      <div className="fixed inset-0 pointer-events-none z-0 opacity-[0.03]" 
           style={{ backgroundImage: `radial-gradient(#000 1px, transparent 1px)`, backgroundSize: '40px 40px' }} />

      {/* Navigation */}
      <nav className="fixed top-0 w-full bg-white/80 backdrop-blur-xl z-[100] border-b border-slate-100">
        <div className="max-w-[1400px] mx-auto px-6 md:px-12">
          <div className="flex justify-between h-20 items-center">
            <div className="flex items-center gap-4 group cursor-pointer" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center p-2 group-hover:bg-arcus-red transition-all duration-500 shadow-md">
                <ArcusLogo className="w-full h-full text-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-lg font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">ARCUS DIGITAL</span>
                <span className="text-[9px] font-black text-arcus-red uppercase tracking-[0.2em] mt-1">Tournament OS</span>
              </div>
            </div>
            
            <div className="hidden md:flex items-center gap-6">
              <a href="#events" className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-900 transition-colors">{t('nav.events')}</a>
              <a href="#features" className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-900 transition-colors">{t('nav.features')}</a>
              
              <a 
                href="https://ais-pre-ihwvpfbazwbyenzfsn3unw-238734823836.asia-southeast1.run.app/" 
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-teal-600 transition-colors group"
              >
                <Clock className="w-3.5 h-3.5 text-slate-700 group-hover:text-teal-500 transition-colors" /> {t('nav.timer')}
              </a>
              
              <div className="h-4 w-px bg-slate-200" />

              <button 
                onClick={onScorerLogin}
                className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-arcus-red transition-all group"
              >
                <div className="p-1 px-2 border-2 border-slate-100 rounded-lg group-hover:border-arcus-red transition-all">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                {t('nav.scorerAccess')}
              </button>

              <div className="h-4 w-px bg-slate-200" />

              <PWAInstallButton compact />

              {currentUser ? (
                <div className="flex items-center gap-4">
                  <button 
                    onClick={onCreateEvent}
                    className="bg-slate-900 text-white px-6 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-arcus-red transition-all shadow-md active:scale-95 flex items-center gap-2"
                  >
                    {t('nav.dashboard')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-6">
                  <button onClick={onLogin} className="text-[10px] font-black uppercase tracking-[0.15em] text-white bg-slate-900 px-6 py-2.5 rounded-lg shadow-lg hover:bg-arcus-red transition-all uppercase tracking-widest font-black">{t('nav.loginOrganizer')}</button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 md:hidden">
              <button className="w-11 h-11 flex items-center justify-center bg-slate-50 rounded-2xl text-slate-900" onClick={() => setIsMenuOpen(!isMenuOpen)}>
                {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu Overlay */}
        {isMenuOpen && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="md:hidden bg-white border-t border-slate-100 p-6 space-y-6"
          >
            <a href="#events" onClick={() => setIsMenuOpen(false)} className="block text-sm font-black uppercase tracking-widest text-slate-900">{t('nav.mobileEvents')}</a>
            <a href="#features" onClick={() => setIsMenuOpen(false)} className="block text-sm font-black uppercase tracking-widest text-slate-900">{t('nav.mobileFeatures')}</a>
            <a 
              href="https://ais-pre-ihwvpfbazwbyenzfsn3unw-238734823836.asia-southeast1.run.app/" 
              target="_blank" 
              rel="noopener noreferrer" 
              onClick={() => setIsMenuOpen(false)} 
              className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-teal-600 hover:text-teal-700 transition-colors"
            >
              <Clock className="w-4 h-4 text-teal-500 animate-pulse" /> {t('nav.timer')}
            </a>
            <div className="pt-6 border-t border-slate-50 flex flex-col gap-4">
              <PWAInstallButton className="w-full justify-center py-3.5" />
              <button 
                onClick={() => { onScorerLogin(); setIsMenuOpen(false); }}
                className="w-full py-4 bg-slate-50 border border-slate-100 rounded-lg text-xs font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                {t('nav.scorerAccess')}
              </button>
              {currentUser ? (
                <>
                  <button onClick={onCreateEvent} className="w-full py-4 bg-slate-900 text-white rounded-lg text-xs font-black uppercase tracking-widest">{t('nav.myDashboard')}</button>
                  {onLogout && (
                    <button onClick={onLogout} className="w-full py-4 bg-slate-50 rounded-lg text-xs font-black uppercase tracking-widest text-slate-700">{t('nav.logout')}</button>
                  )}
                </>
              ) : (
                <>
                  <button onClick={onLogin} className="w-full py-4 bg-slate-900 text-white rounded-lg text-xs font-black uppercase tracking-widest">{t('nav.loginOrganizer')}</button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </nav>

      {/* Hero Section */}
      <section className="relative pt-32 md:pt-40 pb-20 md:pb-28 px-6 lg:px-12 overflow-hidden">
        <div className="max-w-[1400px] mx-auto relative z-10">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center text-center space-y-6 md:space-y-8"
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-white border border-slate-100 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-arcus-red animate-pulse" />
              <span className="text-[8px] md:text-[9px] font-black uppercase tracking-[0.2em] text-slate-800">{t('hero.badge')}</span>
            </div>

            <h1 className="text-4xl md:text-7xl font-black font-oswald text-slate-900 leading-[1] md:leading-[0.95] tracking-tighter uppercase italic">
              {t('hero.title1')} <br />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-arcus-red to-orange-500">{t('hero.title2')}</span>
            </h1>

            <p className="max-w-xl text-sm md:text-base font-medium text-slate-800 leading-relaxed px-4">
              {t('hero.subtitle')}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto px-4 md:px-0">
              <button 
                onClick={onScorerLogin}
                className="w-full sm:w-auto px-10 py-3.5 bg-arcus-red text-white border-2 border-arcus-red rounded-xl font-black font-oswald uppercase italic text-lg hover:bg-white hover:text-arcus-red transition-all shadow-xl shadow-red-200 flex items-center justify-center gap-3 group active:scale-95"
              >
                <ShieldCheck className="w-5 h-5" />
                {t('hero.scorerBtn')}
              </button>

              <a 
                href="#events"
                className="w-full sm:w-auto px-8 py-3.5 bg-slate-900 hover:bg-slate-800 text-white border-2 border-slate-900 rounded-xl font-black font-oswald uppercase italic text-lg transition-all shadow-xl flex items-center justify-center gap-2 active:scale-95 group"
              >
                <Trophy className="w-5 h-5 text-yellow-400" />
                <span>{t('hero.exploreBtn')}</span>
              </a>
            </div>
          </motion.div>
        </div>

        {/* Decorative elements */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-arcus-red/5 rounded-full blur-[100px] -z-10" />
      </section>

      {/* Floating Scorer FAB for Mobile */}
      {!currentUser && (
        <motion.button 
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={onScorerLogin}
          className="fixed bottom-6 right-6 z-50 w-14 h-14 bg-slate-900 text-white rounded-2xl shadow-2xl flex flex-col items-center justify-center md:hidden border-2 border-arcus-red/20 group"
        >
          <ShieldCheck className="w-6 h-6 text-arcus-red" />
          <span className="text-[6px] font-black uppercase tracking-tighter mt-1">SCORER</span>
        </motion.button>
      )}

      {/* Events Section */}
      <section id="events" className="py-20 md:py-24 px-6 lg:px-12 bg-white relative">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 md:mb-16 gap-6 md:gap-8 border-l-4 border-arcus-red pl-6">
            <div className="space-y-2">
              <div className="tech-label">{t('events.boardLabel')}</div>
              <div className="flex items-center gap-4">
                <h2 className="text-4xl md:text-5xl font-black font-oswald uppercase italic text-slate-900 leading-none">{t('events.activeTitle')}</h2>
                {onRefresh && (
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={onRefresh}
                      disabled={isSyncing}
                      className={`p-2 rounded-lg border border-slate-100 hover:border-arcus-red hover:text-arcus-red transition-all ${isSyncing ? 'animate-spin text-arcus-red' : 'text-slate-700'}`}
                    >
                      <Activity className="w-5 h-5" />
                    </button>
                    {syncStatus && (
                      <div className="flex flex-col">
                        <span className="text-[8px] font-bold text-slate-700 uppercase tracking-tighter mt-1">
                          {t('events.updatedAt')}: {syncStatus.time}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex flex-col md:items-end gap-3">
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => onRefresh && onRefresh()}
                  disabled={isSyncing}
                  className="flex items-center gap-2.5 px-5 py-2.5 bg-white border border-slate-100 rounded-xl text-[9px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red hover:border-arcus-red transition-all active:scale-95 shadow-sm group"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-arcus-red' : 'group-hover:rotate-180 transition-transform duration-500'}`} />
                  {isSyncing ? t('common.refreshing') : t('common.refresh')}
                </button>
                <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                    <button 
                      onClick={() => setViewMode('GRID')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${viewMode === 'GRID' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-700 hover:text-slate-900 hover:bg-white'}`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      {t('events.grid')}
                    </button>
                    <button 
                      onClick={() => setViewMode('CALENDAR')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${viewMode === 'CALENDAR' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-700 hover:text-slate-900 hover:bg-white'}`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      {t('events.calendar')}
                    </button>
                </div>
              </div>
              <p className="max-w-xs text-[9px] md:text-[10px] font-black text-slate-700 uppercase tracking-widest leading-loose md:text-right">
                {t('events.subtitle')}
              </p>
            </div>
          </div>

          {/* Search & Event Filter Bar */}
          {activeEvents.length > 0 && (
            <div className="mb-10 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/70 p-3 sm:p-4 rounded-3xl border border-slate-100">
              <div className="relative w-full sm:max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('events.searchPlaceholder')}
                  className="w-full pl-11 pr-10 py-3 bg-white border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 placeholder:text-slate-600 placeholder:font-medium outline-none focus:border-arcus-red focus:ring-4 focus:ring-red-500/10 transition-all shadow-xs"
                />
                {searchQuery && (
                  <button 
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all"
                    title={t('events.resetSearch')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <span className="px-3.5 py-1.5 bg-white border border-slate-200/80 text-slate-700 rounded-full text-[10px] font-black uppercase tracking-wider shadow-2xs">
                  {t('events.showingCount', { shown: displayedEvents.length, total: filteredEvents.length })}
                </span>
              </div>
            </div>
          )}

          {activeEvents.length > 0 ? (
            viewMode === 'GRID' ? (
              filteredEvents.length === 0 ? (
                <div className="bg-slate-50 rounded-[2.5rem] p-12 text-center border-2 border-dashed border-slate-200 space-y-3 my-8">
                  <Search className="w-10 h-10 mx-auto text-slate-400" />
                  <h4 className="text-xl font-black font-oswald uppercase italic text-slate-800">
                    {t('events.notFoundTitle')}
                  </h4>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto">
                    {t('events.notFoundDesc', { query: searchQuery })}
                  </p>
                  <button 
                    onClick={() => setSearchQuery('')}
                    className="px-5 py-2.5 bg-slate-900 text-white hover:bg-arcus-red rounded-xl text-xs font-black uppercase tracking-wider transition-all"
                  >
                    {t('events.resetSearch')}
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {displayedEvents.map((event, idx) => (
                      <motion.div 
                        key={event.id}
                        initial={{ opacity: 0, y: 30 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: idx * 0.08, duration: 0.7, ease: [0.21, 0.45, 0.32, 0.9] }}
                        className="group bg-white rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-2xl hover:shadow-slate-200/50 transition-all duration-700 relative overflow-hidden"
                      >
                        <div className="p-8">
                      {event.settings?.pamphletUrl && (
                        <div className="mb-6 rounded-2xl overflow-hidden aspect-[4/5] bg-slate-100 border border-slate-100 shadow-inner group-hover:shadow-md transition-shadow">
                          <img 
                            src={resolveGoogleDriveUrl(event.settings.pamphletUrl)} 
                            alt="Event Pamphlet" 
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="flex justify-between items-start mb-6">
                        <div className="w-14 h-14 bg-slate-50 rounded-2xl flex items-center justify-center group-hover:bg-slate-900 group-hover:text-white transition-all duration-500 shadow-inner">
                          <Trophy className="w-7 h-7" />
                        </div>
                        <div className="flex flex-col items-end">
                          <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest ${
                            event.isFinished ? 'bg-slate-900 text-amber-400 shadow-md' :
                            event.isRegistrationClosed ? 'bg-rose-600 text-white shadow-md shadow-rose-200' :
                            event.status === 'ACTIVE' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-200' : 
                            event.status === 'UPCOMING' ? 'bg-blue-600 text-white shadow-lg shadow-blue-200' :
                            event.status === 'ONGOING' ? 'bg-arcus-red text-white shadow-lg shadow-red-200 animate-pulse' :
                            'bg-slate-900 text-white'
                          }`}>
                            {event.isFinished ? t('events.finishedBadge') :
                             event.isRegistrationClosed ? t('events.closedBadge') :
                             event.status === 'ACTIVE' ? t('events.openBadge') : 
                             event.status === 'UPCOMING' ? t('events.upcomingBadge') :
                             event.status === 'ONGOING' ? t('events.liveBadge') :
                             event.status}
                          </span>
                          <div className="mt-2 flex items-center gap-1 text-[8px] font-black text-slate-700 uppercase tracking-tighter">
                            ID: {event.id.slice(-6).toUpperCase()}
                          </div>
                        </div>
                      </div>

                      <h3 className="text-2xl font-black font-oswald uppercase italic tracking-tighter text-slate-900 mb-2 leading-none group-hover:text-arcus-red transition-colors duration-300 min-h-[3rem] line-clamp-2">
                        {event.settings?.tournamentName || 'Untitled Event'}
                      </h3>
                      
                      <p className="text-slate-800 text-xs font-medium mb-8 line-clamp-2 italic leading-relaxed opacity-70">
                        {event.settings?.description || ''}
                      </p>

                      <div className="space-y-4 mb-10 pb-6 border-b border-slate-50">
                        {/* Registration Status */}
                        <div className="flex items-center gap-4 text-slate-600">
                           <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                             event.isFinished ? 'bg-slate-100 text-slate-800' :
                             event.isRegistrationClosed ? 'bg-rose-50 text-rose-600' : 
                             'bg-emerald-50 text-emerald-500'
                           }`}>
                              {event.isFinished ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Zap className="w-4 h-4" />}
                           </div>
                           <div className="flex flex-col">
                              <span className={`text-[10px] font-black uppercase tracking-widest ${
                                event.isFinished ? 'text-slate-800 font-extrabold' :
                                event.isRegistrationClosed ? 'text-rose-600 font-extrabold' : 
                                'text-emerald-500'
                              }`}>
                                 {event.isFinished ? t('events.regFinished') : event.isRegistrationClosed ? t('events.regClosed') : t('events.regOpen')}
                              </span>
                              {event.isFinished ? (
                                <span className="text-[7.5px] font-bold text-slate-500 uppercase tracking-widest">
                                  {t('events.endedAt')} ({event.settings?.eventDate || '-'})
                                </span>
                              ) : event.settings?.registrationDeadline && !event.isRegistrationClosed ? (
                                <span className="text-[7px] font-bold text-slate-700 uppercase tracking-widest">
                                  {t('events.until')}: {safeFormatDateTime(event.settings.registrationDeadline)}
                                </span>
                              ) : event.settings?.registrationDeadline && event.isRegistrationClosed && (
                                <span className="text-[7px] font-bold text-rose-500 uppercase tracking-widest">
                                  {t('events.deadline')}: {safeFormatDateTime(event.settings.registrationDeadline)}
                                </span>
                              )}
                           </div>
                        </div>

                        <div className="flex items-center gap-4 text-slate-600">
                          <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-700">
                            <Users className="w-4 h-4" />
                          </div>
                          <span className="text-[10px] font-black uppercase tracking-widest truncate">
                            {t('events.registeredCount', { count: getEventArcherCount(event) })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-slate-600">
                          <div className="flex items-center gap-4 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-red-600 shrink-0">
                              <MapPin className="w-4 h-4" />
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-widest truncate">{event.settings?.location || t('events.locationWait')}</span>
                          </div>
                          {getGoogleMapsUrl(event.settings?.location, event.settings?.mapsUrl) && (
                            <a
                              href={getGoogleMapsUrl(event.settings?.location, event.settings?.mapsUrl)!}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[9px] uppercase tracking-wider flex items-center gap-1 shrink-0 transition-all shadow-xs active:scale-95"
                              title={t('common.openMap')}
                            >
                              <Navigation className="w-2.5 h-2.5" /> {t('common.openMap')}
                            </a>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-slate-600">
                          <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-700">
                            <Clock className="w-4 h-4" />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] font-black uppercase tracking-widest">{event.settings?.eventDate || t('events.datePending')}</span>
                            {event.settings?.executionTime && (
                              <span className="text-[8px] font-bold text-slate-700 uppercase tracking-widest">{event.settings.executionTime}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {event.isFinished ? (
                        <button 
                          onClick={() => onViewLive(event.id)}
                          className="w-full py-4 flex items-center justify-center gap-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md active:scale-95 mb-3 bg-slate-900 text-amber-400 hover:bg-arcus-red hover:text-white"
                        >
                          <Trophy className="w-4 h-4 text-amber-400" />
                          {t('events.viewFinalResults')}
                        </button>
                      ) : (
                        <button 
                          onClick={() => {
                            if (event.isRegistrationClosed) return;
                            console.log("Register clicked for event:", event.id);
                            onRegister(event.id);
                          }}
                          disabled={event.isRegistrationClosed}
                          className={`w-full py-4 flex items-center justify-center gap-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-xl active:scale-95 mb-3 ${
                            event.isRegistrationClosed 
                              ? 'bg-slate-100 text-slate-700 cursor-not-allowed border border-slate-200 shadow-none' 
                              : 'bg-arcus-red text-white hover:bg-red-600 shadow-red-200'
                          }`}
                        >
                          <Plus className="w-4 h-4" />
                          {event.isRegistrationClosed ? t('events.closedBadge') : t('events.registerNow')}
                        </button>
                      )}

                      <button 
                        onClick={() => onViewParticipants(event.id)}
                        className="w-full py-3 bg-white text-slate-900 border-2 border-slate-100 flex items-center justify-center gap-3 rounded-xl text-[10px] font-black uppercase tracking-widest hover:border-arcus-red hover:text-arcus-red transition-all shadow-sm active:scale-95"
                      >
                        <Users className="w-4 h-4" />
                        {t('events.participantsBtn')}
                      </button>

                      <div className="grid grid-cols-2 gap-2 mt-3">
                        <button 
                          onClick={() => onViewInfo(event.id)}
                          className="py-2.5 bg-slate-50 text-slate-800 border border-slate-100 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-slate-100 hover:text-slate-900 transition-all active:scale-95"
                        >
                          {t('events.detailsBtn')}
                        </button>
                        <button 
                          onClick={() => onViewLive(event.id)}
                          className="py-2.5 bg-slate-900 text-white rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-arcus-red transition-all shadow-sm active:scale-95"
                        >
                          {t('events.liveScoreBtn')}
                        </button>
                        <button 
                          onClick={() => onShare(event.id)}
                          className="col-span-2 py-2 bg-slate-50 text-slate-700 border border-dashed border-slate-200 rounded-lg text-[8px] font-black uppercase tracking-widest hover:border-arcus-red hover:text-arcus-red transition-all flex items-center justify-center gap-2"
                        >
                          <Share2 className="w-3 h-3" />
                          {t('events.shareBtn')}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Button Lihat Semua Event */}
              {filteredEvents.length > 6 && (
                <div className="mt-12 text-center">
                  <button 
                    onClick={() => setShowAllEvents(prev => !prev)}
                    className="inline-flex items-center gap-3 px-8 py-3.5 bg-white border-2 border-slate-900 hover:bg-slate-900 hover:text-white text-slate-900 rounded-2xl font-black font-oswald uppercase italic text-sm tracking-wider transition-all shadow-md hover:shadow-xl active:scale-95 group"
                  >
                    {showAllEvents ? (
                      <>
                        <span>{t('events.showLess')}</span>
                        <ChevronRight className="w-4 h-4 -rotate-90 group-hover:-translate-y-0.5 transition-transform" />
                      </>
                    ) : (
                      <>
                        <span>{t('events.showAll', { total: filteredEvents.length })}</span>
                        <ChevronRight className="w-4 h-4 rotate-90 group-hover:translate-y-0.5 transition-transform" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )) : (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5 }}
            >
              <TournamentCalendar events={filteredEvents} onViewInfo={onViewInfo} />
            </motion.div>
          )
          ) : (
            <div className="bg-white rounded-[2.5rem] p-16 md:p-24 text-center border-2 border-dashed border-slate-200 shadow-sm relative overflow-hidden group">
               <div className="relative z-10">
                  <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-8 text-slate-200 group-hover:scale-110 transition-transform duration-700">
                    <Trophy className="w-12 h-12" />
                  </div>
                  <h3 className="text-3xl font-black font-oswald uppercase italic text-slate-900 tracking-tighter mb-4">
                    {t('events.noPublicTitle')}
                  </h3>
                  <p className="max-w-xl mx-auto text-sm text-slate-800 font-medium leading-relaxed mb-10">
                    {t('events.noPublicDesc')}
                  </p>
                  
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                    <button 
                      onClick={() => onRefresh ? onRefresh() : window.location.reload()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-10 py-4 bg-slate-900 text-white rounded-2xl text-[11px] font-black uppercase tracking-widest hover:bg-arcus-red transition-all shadow-xl active:scale-95 shadow-red-200"
                    >
                      <Activity className="w-4 h-4" />
                      {isSyncing ? t('events.checking') : t('events.checkUpdate')}
                    </button>
                    <button 
                      onClick={onLogin}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-10 py-4 bg-white text-slate-900 border-2 border-slate-100 rounded-2xl text-[11px] font-black uppercase tracking-widest hover:border-slate-900 transition-all active:scale-95"
                    >
                      <Plus className="w-4 h-4 text-arcus-red" />
                      {t('events.createTournament')}
                    </button>
                  </div>

                  {!currentUser && (
                    <div className="mt-12 p-6 bg-slate-50 rounded-2xl border border-slate-100 max-w-lg mx-auto">
                       <div className="flex items-center gap-3 justify-center mb-2">
                          <Monitor className="w-4 h-4 text-slate-700" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-800">Catatan Data</span>
                       </div>
                       <p className="text-[11px] text-slate-700 font-medium italic">
                         Jika Anda penyelenggara dan tidak melihat turnamen Anda di sini, pastikan Anda sudah <span className="text-arcus-red font-bold">Login</span> dan melakukan Sinkronisasi Cloud. Data lokal hanya tersimpan di perangkat ini.
                       </p>
                    </div>
                  )}
               </div>

               {/* Background Decorative */}
               <div className="absolute top-0 right-0 w-64 h-64 bg-arcus-red/5 rounded-full blur-3xl -mr-32 -mt-32" />
               <div className="absolute bottom-0 left-0 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl -ml-32 -mb-32" />
            </div>
          )}
        </div>
      </section>

      {/* Features Section - Simple & Compact */}
      <section id="features" className="py-20 md:py-24 px-6 lg:px-12 bg-slate-950 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-px bg-white/10" />
        <div className="max-w-[1400px] mx-auto">
          <div className="flex flex-col mb-16 md:mb-20 items-center text-center space-y-2">
            <div className="tech-label text-white/70">{t('features.kicker')}</div>
            <h2 className="text-4xl md:text-5xl font-black font-oswald uppercase italic text-white tracking-tighter">{t('features.title')}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
            {[
              { icon: Smartphone, title: t('features.f1Title'), desc: t('features.f1Desc'), color: "bg-blue-600" },
              { icon: Monitor, title: t('features.f2Title'), desc: t('features.f2Desc'), color: "bg-arcus-red" },
              { icon: Target, title: t('features.f3Title'), desc: t('features.f3Desc'), color: "bg-orange-600" },
              { icon: BarChart3, title: t('features.f4Title'), desc: t('features.f4Desc'), color: "bg-emerald-600" },
              { icon: Trophy, title: t('features.f5Title'), desc: t('features.f5Desc'), color: "bg-indigo-600" },
              { icon: Globe, title: t('features.f6Title'), desc: t('features.f6Desc'), color: "bg-purple-600" }
            ].map((f, i) => (
              <div key={i} className="p-8 bg-white/5 border border-white/5 rounded-2xl hover:border-white/20 transition-all duration-300 group flex gap-5">
                <div className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center text-white transition-transform duration-300 group-hover:scale-110 ${f.color}`}>
                  <f.icon className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black font-oswald uppercase italic text-white tracking-tight leading-none">{f.title}</h3>
                  <p className="text-[10px] md:text-xs text-white/80 leading-relaxed font-medium">
                    {f.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section - More Compact */}
      <section className="py-20 md:py-24 px-6 lg:px-12 relative overflow-hidden">
        <div className="max-w-4xl mx-auto rounded-[2.5rem] md:rounded-[3.5rem] bg-slate-900 p-12 md:p-20 text-center relative overflow-hidden group shadow-2xl">
           <div className="absolute inset-0 bg-arcus-red opacity-10 group-hover:opacity-15 transition-opacity duration-500" />
           <motion.div 
            initial={{ opacity: 0, scale: 0.98 }}
            whileInView={{ opacity: 1, scale: 1 }}
            className="relative z-10 space-y-8"
           >
              <h2 className="text-4xl md:text-6xl font-black font-oswald uppercase italic text-white leading-none tracking-tighter">
                {t('cta.title1')} <span className="text-arcus-red">{t('cta.title2')}</span> <br />
                {t('cta.title3')}
              </h2>
              <p className="text-white/80 font-medium max-w-sm mx-auto uppercase tracking-widest text-[9px] leading-relaxed">
                {t('cta.subtitle')}
              </p>
              <button 
                onClick={onCreateEvent}
                className="px-10 py-4 bg-white text-slate-900 rounded-xl md:rounded-2xl font-black font-oswald uppercase italic text-xl hover:bg-arcus-red hover:text-white transition-all shadow-xl active:scale-95"
              >
                {t('cta.button')}
              </button>
           </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-20 md:py-32 bg-white border-t border-slate-50 px-6 lg:px-12">
        <div className="max-w-[1400px] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 md:gap-24 items-start">
            <div className="space-y-12">
              <div className="flex items-center gap-5">
                <div className="w-16 h-16 bg-slate-900 rounded-2xl flex items-center justify-center p-3.5 shadow-xl">
                  <ArcusLogo className="w-full h-full text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-4xl font-black font-oswald uppercase italic leading-none tracking-tighter text-slate-900">ARCUS DIGITAL</span>
                  <span className="text-[10px] font-black text-arcus-red uppercase tracking-[0.4em] mt-1">Tournament Management System</span>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="tech-label opacity-40">{t('footer.nav')}</div>
                  <ul className="space-y-4">
                    <li><a href="#events" className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('nav.events')}</a></li>
                    <li><a href="#features" className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('features.title')}</a></li>
                    <li><button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('footer.top')}</button></li>
                  </ul>
                </div>
                <div className="space-y-6">
                  <div className="tech-label opacity-40">{t('footer.company')}</div>
                  <ul className="space-y-4">
                    <li><button className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('footer.about')}</button></li>
                    <li><button className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('footer.privacy')}</button></li>
                    <li><button className="text-[11px] font-black uppercase tracking-widest text-slate-700 hover:text-arcus-red transition-all">{t('footer.terms')}</button></li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex flex-col md:items-end gap-12 md:text-right">
              <div className="space-y-4">
                <div className="tech-label opacity-40">{t('footer.addressLabel')}</div>
                <div className="flex flex-col md:items-end max-w-sm">
                  <span className="text-sm font-black text-slate-900 leading-relaxed uppercase">
                    Kebumen - Jawa Tengah
                  </span>
                  <span className="text-[9px] font-black text-slate-700 uppercase tracking-widest mt-2">Indonesia</span>
                </div>
              </div>

              <div className="pt-12 border-t border-slate-50 w-full flex flex-col md:items-end gap-4">
                <FooterLanguageSelector />
                <p className="text-[10px] font-black text-slate-600 uppercase tracking-[0.4em] leading-relaxed">
                  Powered by Arcus Archery Core &copy; 2026. <br className="md:hidden" /> All Rights Reserved.
                </p>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <LandingLanguagePrompt />
    </div>
  );
}
