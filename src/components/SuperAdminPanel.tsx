
import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, Calendar, DollarSign, Settings, 
  ShieldCheck, CheckCircle2, 
  AlertCircle, Save, ArrowLeft, Trash2, 
  Search, Eye, ShieldAlert, Activity, Landmark, Check, Mail, Send, RefreshCw,
  Zap, AlertTriangle, Headphones, Wrench, Lock, Power,
  Ticket, Plus, Edit2, Copy, Sparkles, Percent, Tag
} from 'lucide-react';
import { AppState, GlobalSettings, ArcheryEvent, User, AppNotification, CategoryType, PromoCode } from '../types';
import { CATEGORY_LABELS } from '../constants';
import { isSupportAccessActive, getRemainingSupportTime } from '../lib/supportAccess';

interface Props {
  state: AppState;
  onUpdateSettings: (gs: GlobalSettings) => Promise<void> | void;
  onResetSystemData?: () => void;
  onUpdateEvent: (eventId: string, updated: Partial<ArcheryEvent>) => void;
  onDeleteEvent: (eventId: string, reason?: string) => void;
  onDeleteUser: (userId: string) => void;
  onUpdateUser: (user: User) => void;
  onSendNotif: (notif: AppNotification) => void;
  onManageEvent?: (eventId: string) => void;
  onBack: () => void;
}

const SuperAdminPanel: React.FC<Props> = ({ state, onUpdateSettings, onResetSystemData, onUpdateEvent, onDeleteEvent, onDeleteUser, onUpdateUser, onSendNotif, onManageEvent, onBack }) => {
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'EVENTS' | 'USERS' | 'PROMOS' | 'SETTINGS'>('OVERVIEW');
  const [searchTerm, setSearchTerm] = useState('');
  const [localSettings, setLocalSettings] = useState<GlobalSettings>(state.globalSettings);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showSavedFlag, setShowSavedFlag] = useState(false);

  // Promo Code Management State
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<PromoCode | null>(null);
  const [promoFormCode, setPromoFormCode] = useState('');
  const [promoFormType, setPromoFormType] = useState<'FREE_EVENT' | 'PERCENTAGE' | 'FIXED_AMOUNT'>('FREE_EVENT');
  const [promoFormValue, setPromoFormValue] = useState<number>(0);
  const [promoFormDesc, setPromoFormDesc] = useState('');
  const [promoFormMaxUses, setPromoFormMaxUses] = useState<number | ''>('');
  const [promoFormExpiry, setPromoFormExpiry] = useState('');
  const [promoFormActive, setPromoFormActive] = useState(true);
  const [promoFormError, setPromoFormError] = useState('');
  const [copiedPromoCode, setCopiedPromoCode] = useState<string | null>(null);
  const [confirmDeletePromo, setConfirmDeletePromo] = useState<PromoCode | null>(null);

  // Sync localSettings only if not currently edited by the user
  useEffect(() => {
    if (!isDirty && !showSavedFlag && state.globalSettings) {
      setLocalSettings(state.globalSettings);
    }
  }, [state.globalSettings, isDirty, showSavedFlag]);

  const updateSettingField = <K extends keyof GlobalSettings>(key: K, value: GlobalSettings[K]) => {
    setIsDirty(true);
    setLocalSettings(prev => ({ ...prev, [key]: value }));
  };
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<{ id: string, name: string } | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<{ id: string, name: string } | null>(null);
  const [confirmPaymentEvent, setConfirmPaymentEvent] = useState<{
    id: string;
    name: string;
    organizerName: string;
    amount: number;
    nextPaidState: boolean;
  } | null>(null);
  const [testEmail, setTestEmail] = useState('');
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ success: boolean, message: string } | null>(null);
  const [isTestingNotif, setIsTestingNotif] = useState(false);
  const [notifTestResult, setNotifTestResult] = useState<{ success: boolean, message: string } | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<any>(null);
  const [isTestingMidtrans, setIsTestingMidtrans] = useState(false);
  const [midtransTestResult, setMidtransTestResult] = useState<{ success: boolean, message: string } | null>(null);

  useEffect(() => {
    if (activeTab === 'SETTINGS') {
      fetch('/api/smtp-diagnostic')
        .then(res => res.json())
        .then(data => setSmtpStatus(data.config))
        .catch(err => console.error("SMTP diag failed", err));
    }
  }, [activeTab]);

  const isKidsCategory = (cat: string) => {
    return [
      'U18_PUTRA', 'U18_PUTRI', 
      'U12_PUTRA', 'U12_PUTRI', 
      'U9_PUTRA', 'U9_PUTRI'
    ].includes(cat);
  };

  const getEventFee = (e: ArcheryEvent): number => {
    if (e.settings?.isFreeEvent || e.settings?.isPractice) return 0;
    const participantsMap = new Map<string, any>();
    e.registrations?.forEach(p => p?.id && participantsMap.set(p.id, p));
    e.archers?.forEach(p => p?.id && participantsMap.set(p.id, p));

    const participants = Array.from(participantsMap.values());
    if (participants.length === 0 && Number((e as any).registrationCount) > 0) {
      return Number((e as any).registrationCount) * (state.globalSettings?.feeAdult || 0);
    }

    return participants.reduce((a, p) => {
      if (!p) return a;
      const fee = p.platformFee && p.platformFee > 0 
        ? p.platformFee 
        : (isKidsCategory(p.category || '') ? (state.globalSettings?.feeKids || 0) : (state.globalSettings?.feeAdult || 0));
      return a + (Number(fee) || 0);
    }, 0);
  };

  const stats = useMemo(() => {
    const totalEvents = state.events.length;
    const totalUsers = state.users.length;

    const totalArchers = state.events.reduce((acc, e) => {
      const uniqueIds = new Set([
        ...(e.archers || []).map(a => a.id), 
        ...(e.registrations || []).map(r => r.id)
      ]);
      const count = uniqueIds.size > 0 ? uniqueIds.size : (Number((e as any).registrationCount) || 0);
      return acc + count;
    }, 0);

    const potentialFee = state.events.reduce((acc, e) => acc + getEventFee(e), 0);
    
    const collectedFee = state.events
      .filter(e => e.settings?.platformFeePaidToOwner)
      .reduce((acc, e) => acc + getEventFee(e), 0);
    
    return { totalEvents, totalUsers, totalArchers, potentialFee, collectedFee, pendingFee: potentialFee - collectedFee };
  }, [state.events, state.users, state.globalSettings]);

  const handleSaveGlobal = async () => {
    setIsSaving(true);
    try {
      await onUpdateSettings(localSettings);
      setIsDirty(false);
      setShowSavedFlag(true);
      setTimeout(() => setShowSavedFlag(false), 4000);
    } catch (err) {
      console.error("Save global failed", err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestMidtrans = async () => {
    if (!localSettings.paymentGatewayServerKey) {
      setMidtransTestResult({
        success: false,
        message: "Silakan masukkan Server Key Midtrans terlebih dahulu (contoh: SB-Mid-server-...)"
      });
      return;
    }
    setIsTestingMidtrans(true);
    setMidtransTestResult(null);
    try {
      const res = await fetch('/api/admin/test-midtrans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverKey: localSettings.paymentGatewayServerKey,
          isProduction: localSettings.paymentGatewayIsProduction
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMidtransTestResult({ success: true, message: data.message || "Koneksi Midtrans Berhasil & Valid!" });
      } else {
        setMidtransTestResult({ 
          success: false, 
          message: data.message || "Uji coba koneksi gagal. Periksa Server Key & Mode." 
        });
      }
    } catch (err: any) {
      setMidtransTestResult({ success: false, message: err.message || "Terjadi kesalahan saat menguji koneksi." });
    } finally {
      setIsTestingMidtrans(false);
    }
  };

  const handleTestEmail = async () => {
    if (!testEmail) return;
    setIsTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await fetch('/api/send-email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          subject: "ARCUS SMTP Test",
          message: `Halo,\n\nIni adalah email uji coba dari sistem ARCUS Digital Archery.\n\nJika Anda menerima email ini, berarti konfigurasi SMTP Anda sudah benar dan berfungsi dengan baik.\n\nTimestamp: ${new Date().toLocaleString()}`
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestEmailResult({ success: true, message: "Email uji coba berhasil dikirim!" });
      } else {
        setTestEmailResult({ 
          success: false, 
          message: data.message || data.error || "Gagal mengirim email uji coba." 
        });
      }
    } catch (err: any) {
      setTestEmailResult({ success: false, message: err.message || "Terjadi kesalahan sistem." });
    } finally {
      setIsTestingEmail(false);
    }
  };

  const handleTestTournamentNotif = async () => {
    setIsTestingNotif(true);
    setNotifTestResult(null);
    try {
      const res = await fetch('/api/notify-tournament-created', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: 'evt_sample_demo_123',
          tournamentName: 'Kejuaraan Panahan Sriwedari Open 2026',
          organizerName: state.currentUser?.name || 'Panitia Turnamen Panahan',
          organizerEmail: state.currentUser?.email || 'panitia@arcus.id',
          organizerPhone: state.currentUser?.phone || '081234567890',
          location: 'Lapangan Panahan Utama Sriwedari',
          eventDate: new Date(Date.now() + 86400000 * 14).toISOString(),
          isFreeEvent: false,
          description: 'Turnamen Panahan Tingkat Nasional dengan kategori U-15, Barebow, dan Compound.',
          appUrl: localSettings.productionUrl || window.location.origin,
          isTest: true
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNotifTestResult({ 
          success: true, 
          message: data.message || `Notifikasi berhasil dikirim ke: ${data.recipient || localSettings.superAdminEmail || 'Superadmin'}` 
        });
      } else {
        setNotifTestResult({ 
          success: false, 
          message: data.message || data.error || 'Gagal mengirim email notifikasi turnamen.' 
        });
      }
    } catch (err: any) {
      setNotifTestResult({ 
        success: false, 
        message: err.message || 'Terjadi kesalahan sistem saat mengirim notifikasi turnamen.' 
      });
    } finally {
      setIsTestingNotif(false);
    }
  };

  const handleOpenPromoModal = (promo?: PromoCode) => {
    if (promo) {
      setEditingPromo(promo);
      setPromoFormCode(promo.code);
      setPromoFormType(promo.discountType || 'FREE_EVENT');
      setPromoFormValue(promo.discountValue || 0);
      setPromoFormDesc(promo.description || '');
      setPromoFormMaxUses(promo.maxUses !== undefined ? promo.maxUses : '');
      setPromoFormExpiry(promo.expiryDate || '');
      setPromoFormActive(promo.isActive !== false);
    } else {
      setEditingPromo(null);
      setPromoFormCode('');
      setPromoFormType('FREE_EVENT');
      setPromoFormValue(0);
      setPromoFormDesc('');
      setPromoFormMaxUses('');
      setPromoFormExpiry('');
      setPromoFormActive(true);
    }
    setPromoFormError('');
    setIsPromoModalOpen(true);
  };

  const handleCopyPromoCode = (code: string) => {
    try {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(code);
      }
      setCopiedPromoCode(code);
      setTimeout(() => setCopiedPromoCode(null), 2500);
    } catch (e) {
      console.warn("Failed to copy code", e);
    }
  };

  const handleSavePromo = async () => {
    const cleanCode = promoFormCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) {
      setPromoFormError('Kode promo wajib diisi (gunakan huruf kapital, angka, strip, atau underscore).');
      return;
    }

    const currentList = localSettings.promoCodes || [];
    const isDuplicate = currentList.some(p => p.code === cleanCode && p.id !== editingPromo?.id);
    if (isDuplicate) {
      setPromoFormError(`Kode promo "${cleanCode}" sudah terdaftar.`);
      return;
    }

    let updatedList: PromoCode[];
    if (editingPromo) {
      updatedList = currentList.map(p => {
        if (p.id === editingPromo.id) {
          return {
            ...p,
            code: cleanCode,
            discountType: promoFormType,
            discountValue: promoFormType === 'FREE_EVENT' ? 0 : Number(promoFormValue) || 0,
            description: promoFormDesc.trim(),
            maxUses: promoFormMaxUses === '' ? undefined : Math.max(1, Number(promoFormMaxUses)),
            expiryDate: promoFormExpiry ? promoFormExpiry : undefined,
            isActive: promoFormActive
          };
        }
        return p;
      });
    } else {
      const newPromo: PromoCode = {
        id: `promo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        code: cleanCode,
        discountType: promoFormType,
        discountValue: promoFormType === 'FREE_EVENT' ? 0 : Number(promoFormValue) || 0,
        description: promoFormDesc.trim(),
        maxUses: promoFormMaxUses === '' ? undefined : Math.max(1, Number(promoFormMaxUses)),
        expiryDate: promoFormExpiry ? promoFormExpiry : undefined,
        isActive: promoFormActive,
        usedCount: 0,
        createdAt: Date.now()
      };
      updatedList = [newPromo, ...currentList];
    }

    const newSettings = { ...localSettings, promoCodes: updatedList };
    setLocalSettings(newSettings);
    setIsPromoModalOpen(false);
    await onUpdateSettings(newSettings);
  };

  const handleTogglePromoActive = async (id: string) => {
    const currentList = localSettings.promoCodes || [];
    const updatedList = currentList.map(p => p.id === id ? { ...p, isActive: !p.isActive } : p);
    const newSettings = { ...localSettings, promoCodes: updatedList };
    setLocalSettings(newSettings);
    await onUpdateSettings(newSettings);
  };

  const handleDeletePromo = async (id: string) => {
    const currentList = localSettings.promoCodes || [];
    const updatedList = currentList.filter(p => p.id !== id);
    const newSettings = { ...localSettings, promoCodes: updatedList };
    setLocalSettings(newSettings);
    setConfirmDeletePromo(null);
    await onUpdateSettings(newSettings);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 relative">
      {/* Global Saved Flag */}
      {showSavedFlag && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[200] animate-in slide-in-from-top-4 duration-300">
          <div className="bg-emerald-500 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 border-2 border-white">
            <Check className="w-5 h-5" />
            <span className="text-xs font-black uppercase tracking-widest">Konfigurasi Master Tersimpan</span>
          </div>
        </div>
      )}

      {/* Simple Header */}
      <div className="bg-white p-8 rounded-[2.5rem] border shadow-sm flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-3 bg-slate-50 border rounded-2xl text-slate-700 hover:text-slate-900"><ArrowLeft className="w-6 h-6" /></button>
          <div>
            <h2 className="text-2xl font-black font-oswald uppercase italic">Master Control Center</h2>
            <p className="text-[10px] font-black text-arcus-red uppercase tracking-widest">Manajemen Infrastruktur Sistem</p>
          </div>
        </div>
        <div className="flex gap-2 bg-slate-100 p-1.5 rounded-2xl border flex-wrap">
          <button onClick={() => setActiveTab('OVERVIEW')} className={`px-4 sm:px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'OVERVIEW' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>Stats</button>
          <button onClick={() => setActiveTab('EVENTS')} className={`px-4 sm:px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'EVENTS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>Events</button>
          <button onClick={() => setActiveTab('USERS')} className={`px-4 sm:px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'USERS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>Users</button>
          <button onClick={() => setActiveTab('PROMOS')} className={`px-4 sm:px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-1.5 ${activeTab === 'PROMOS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>
            <Ticket className="w-3.5 h-3.5 text-arcus-red" />
            <span>Kode Promo</span>
            {(localSettings.promoCodes || []).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-red-100 text-red-700 font-bold">
                {(localSettings.promoCodes || []).length}
              </span>
            )}
          </button>
          <button onClick={() => setActiveTab('SETTINGS')} className={`px-4 sm:px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${activeTab === 'SETTINGS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700'}`}>Settings</button>
        </div>
      </div>

      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
          <StatCard title="Pendapatan" value={`Rp ${stats.collectedFee.toLocaleString()}`} icon={<DollarSign className="text-green-600" />} />
          <StatCard title="Piutang" value={`Rp ${stats.pendingFee.toLocaleString()}`} icon={<AlertCircle className="text-orange-600" />} />
          <StatCard title="Total Archer" value={stats.totalArchers} icon={<Users className="text-blue-600" />} />
          <StatCard title="Total User" value={stats.totalUsers} icon={<Users className="text-emerald-600" />} />
          <StatCard title="Total Event" value={stats.totalEvents} icon={<Calendar className="text-arcus-red" />} />
        </div>
      )}

      {activeTab === 'EVENTS' && (
        <div className="bg-white rounded-[2.5rem] border shadow-sm overflow-hidden">
          <div className="p-6 border-b bg-slate-50 flex justify-between items-center">
             <h3 className="font-black text-xs uppercase">Semua Event Turnamen</h3>
             <input type="text" placeholder="Cari event..." className="p-2 border rounded-xl text-xs" onChange={e => setSearchTerm(e.target.value)} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-white border-b text-slate-700 font-black uppercase">
                    <th className="p-6">Tournament & Lokasi</th>
                    <th className="p-6">Penyelenggara</th>
                    <th className="p-6">Kategori</th>
                    <th className="p-6 text-center">Peserta</th>
                    <th className="p-6 text-center">Penagihan</th>
                    <th className="p-6 text-center">Konfirmasi</th>
                    <th className="p-6 text-center">Bantuan Teknis</th>
                    <th className="p-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {state.events.filter(e => (e.settings?.tournamentName || '').toLowerCase().includes((searchTerm || '').toLowerCase())).map(event => {
                  const organizer = state.users.find(u => u.id === (event.settings?.organizerId || ''));
                  const activeCategories = Object.keys(event.settings?.categoryConfigs || {}).map(cat => CATEGORY_LABELS[cat as CategoryType]);
                  const hasSupport = isSupportAccessActive(event.settings?.technicalSupport);
                  const timeLeft = getRemainingSupportTime(event.settings?.technicalSupport);
                  const eventFee = getEventFee(event);
                  const isPaid = !!event.settings?.platformFeePaidToOwner;
                  
                    return (
                      <tr key={event.id} className={`transition-colors ${hasSupport ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50'}`}>
                        <td className="p-6">
                          <div className="flex items-center gap-2">
                            <p className="font-black uppercase text-slate-900">{event.settings?.tournamentName || 'Untitled'}</p>
                            {hasSupport && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[7px] font-black uppercase tracking-wider animate-pulse">
                                BANTUAN
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-800 font-bold uppercase flex items-center gap-1 mt-1">
                            <Calendar className="w-3 h-3" /> {event.settings?.eventDate || 'TBA'}
                          </p>
                          <p className="text-[10px] text-slate-700 font-medium uppercase flex items-center gap-1 mt-0.5">
                            <Landmark className="w-3 h-3" /> {event.settings?.location || 'No Location'}
                          </p>
                        </td>
                        <td className="p-6">
                          <p className="font-black uppercase text-xs text-slate-700">{organizer?.name || 'Unknown'}</p>
                          <p className="text-[10px] text-slate-800 font-bold">{organizer?.email || '-'}</p>
                          <p className="text-[10px] text-slate-800 font-bold">{organizer?.phone || '-'}</p>
                        </td>
                        <td className="p-6">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {activeCategories.map((cat, i) => (
                              <span key={i} className="text-[8px] font-black bg-slate-100 px-1.5 py-0.5 rounded uppercase text-slate-800">{cat}</span>
                            ))}
                          </div>
                        </td>
                        <td className="p-6 text-center">
                          <div className="flex flex-col items-center">
                            <span className="font-black text-lg text-slate-900">{event.archers?.length || 0}</span>
                            <span className="text-[8px] font-black uppercase text-slate-700">Archers</span>
                          </div>
                        </td>
                        <td className="p-6 text-center space-y-2">
                          <div className="flex flex-col items-center gap-1">
                            <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                              isPaid
                                ? 'bg-green-100 text-green-700'
                                : eventFee === 0
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-orange-100 text-orange-700'
                            }`}>
                              {isPaid ? 'Lunas' : eventFee === 0 ? 'Gratis' : 'Tertagih'}
                            </span>
                            {eventFee > 0 && (
                              <span className="text-[10px] font-black font-oswald text-slate-800">
                                Rp {eventFee.toLocaleString('id-ID')}
                              </span>
                            )}
                          </div>
                          {!isPaid ? (
                            <button
                              type="button"
                              onClick={() => setConfirmPaymentEvent({
                                id: event.id,
                                name: event.settings?.tournamentName || 'Untitled',
                                organizerName: organizer?.name || 'Unknown',
                                amount: eventFee,
                                nextPaidState: true
                              })}
                              className="w-full px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[9px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1 shadow-sm active:scale-95 transition-all"
                              title="Konfirmasi Pembayaran Event (Tandai Lunas)"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Konfirmasi Bayar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmPaymentEvent({
                                id: event.id,
                                name: event.settings?.tournamentName || 'Untitled',
                                organizerName: organizer?.name || 'Unknown',
                                amount: eventFee,
                                nextPaidState: false
                              })}
                              className="w-full px-3 py-1 bg-slate-100 hover:bg-orange-100 text-slate-600 hover:text-orange-700 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all"
                              title="Batalkan Konfirmasi Pembayaran"
                            >
                              Batalkan Lunas
                            </button>
                          )}
                        </td>
                        <td className="p-6 text-center space-y-2">
                          <div className={`px-2 py-0.5 rounded-md text-[8px] font-black uppercase ${event.settings?.isActivated !== false ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'}`}>
                            {event.settings?.isActivated !== false ? 'Email OK' : 'No Email'}
                          </div>
                          <button
                            onClick={() => onUpdateEvent(event.id, { 
                              settings: { ...event.settings, isConfirmed: !event.settings?.isConfirmed } 
                            })}
                            className={`w-full px-3 py-1 rounded-full text-[9px] font-black uppercase transition-all ${event.settings?.isConfirmed !== false ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                          >
                            {event.settings?.isConfirmed !== false ? 'Terkonfirmasi' : 'Belum Konfirmasi'}
                          </button>
                        </td>
                        <td className="p-6 text-center">
                          {hasSupport ? (
                            <div className="flex flex-col items-center gap-1">
                              <span className="px-2.5 py-1 rounded-full text-[8px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shadow-xs animate-pulse">
                                <Headphones className="w-3 h-3 text-amber-600" /> Bantuan Aktif
                              </span>
                              <span className="font-mono text-[9px] font-black text-amber-800">
                                ⏱️ {timeLeft.formatted}
                              </span>
                              {event.settings?.technicalSupport?.issueNote && (
                                <span className="text-[8px] text-slate-500 italic max-w-[130px] truncate" title={event.settings.technicalSupport.issueNote}>
                                  "{event.settings.technicalSupport.issueNote}"
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-0.5 text-slate-400">
                              <span className="px-2 py-0.5 rounded-full text-[8px] font-bold uppercase bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" /> Terkunci
                              </span>
                              <span className="text-[7.5px] text-slate-400">Privat</span>
                            </div>
                          )}
                        </td>
                        <td className="p-6 text-right space-x-2">
                           {hasSupport && onManageEvent ? (
                             <button
                               onClick={() => onManageEvent(event.id)}
                               className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
                               title="Masuk ke Dashboard Event dalam Mode Bantuan Teknis"
                             >
                               <Wrench className="w-3.5 h-3.5" /> Masuk Bantuan
                             </button>
                           ) : onManageEvent ? (
                             <button
                               onClick={() => {
                                 alert(`Akses terkunci. Penyelenggara event "${event.settings?.tournamentName}" belum mengaktifkan Izin Bantuan Teknis. Minta penyelenggara membuka izin bantuan di tab Akses Panitia jika memerlukan perbaikan.`);
                               }}
                               className="p-2 text-slate-300 hover:text-slate-500 transition-colors inline-block"
                               title="Akses Dashboard Terkunci (Perlu Izin Penyelenggara)"
                             >
                               <Lock className="w-4 h-4" />
                             </button>
                           ) : null}
                           <button 
                             onClick={async () => {
                               if (!confirm(`Reset data untuk "${event.settings?.tournamentName}"? Semua pendaftaran dan skor akan dihapus.`)) return;
                               try {
                                 const res = await fetch(`/api/reset-event/${event.id}`, {
                                   method: 'POST',
                                   headers: { 'Content-Type': 'application/json' },
                                   body: JSON.stringify({ authEmail: state.currentUser?.email })
                                 });
                                 const data = await res.json();
                                 if (data.success) {
                                   alert("Reset berhasil. Silakan refresh halaman.");
                                   window.location.reload();
                                 } else {
                                   alert("Gagal reset: " + data.error);
                                 }
                               } catch (err: any) {
                                 alert("Error: " + err.message);
                               }
                             }}
                             className="p-2 text-orange-400 hover:text-orange-600 transition-colors"
                             title="Reset Data Event"
                           >
                             <RefreshCw className="w-5 h-5" />
                           </button>
                           <button 
                            onClick={() => setConfirmDeleteEvent({ id: event.id, name: event.settings?.tournamentName || event.id })} 
                          className="p-2 hover:text-red-600 transition-colors"
                          title="Hapus Event"
                         >
                          <Trash2 className="w-5 h-5" />
                         </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'USERS' && (
        <div className="bg-white rounded-[2.5rem] border shadow-sm overflow-hidden">
          <div className="p-6 border-b bg-slate-50 flex justify-between items-center">
             <h3 className="font-black text-xs uppercase">Manajemen Pengguna Arcus</h3>
             <div className="flex gap-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-700" />
                  <input 
                    type="text" 
                    placeholder="Cari user..." 
                    className="pl-10 pr-4 py-2 border rounded-xl text-xs focus:ring-2 focus:ring-arcus-red outline-none" 
                    onChange={e => setSearchTerm(e.target.value)} 
                  />
                </div>
             </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-white border-b text-slate-700 font-black uppercase">
                  <th className="p-6">User Info</th>
                  <th className="p-6">Email / WhatsApp</th>
                  <th className="p-6 text-center">Role</th>
                  <th className="p-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {state.users.filter(u => 
                  (u.name || '').toLowerCase().includes((searchTerm || '').toLowerCase()) || 
                  (u.email || '').toLowerCase().includes((searchTerm || '').toLowerCase()) ||
                  (u.phone || '').includes(searchTerm || '')
                ).map(user => (
                  <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-6">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-slate-900 rounded-xl flex items-center justify-center text-white font-black text-sm">
                          {user.name.charAt(0)}
                        </div>
                        <div>
                          <p className="font-black uppercase text-slate-900">{user.name}</p>
                          <p className="text-[9px] text-slate-700 font-bold uppercase">ID: {user.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-6">
                      <p className="font-bold text-slate-600">{user.email || '-'}</p>
                      <p className="text-slate-700">{user.phone || '-'}</p>
                    </td>
                    <td className="p-6 text-center">
                      <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${user.isSuperAdmin ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                        {user.isSuperAdmin ? 'Super Admin' : 'Organizer'}
                      </span>
                    </td>
                    <td className="p-6 text-right">
                       {!user.isSuperAdmin && (
                         <button 
                          onClick={() => setConfirmDeleteUser({ id: user.id, name: user.name })} 
                          className="p-3 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-xl transition-all group"
                          title="Hapus User"
                         >
                          <Trash2 className="w-4 h-4" />
                         </button>
                       )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'PROMOS' && (
        <div className="space-y-8 animate-in fade-in duration-200">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white p-6 sm:p-8 rounded-[2.5rem] shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-arcus-red/20 text-arcus-red flex items-center justify-center border border-red-500/20 shadow-md">
                  <Ticket className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h3 className="text-xl sm:text-2xl font-black font-oswald uppercase italic tracking-wide">
                    Manajemen Kode Promo &amp; Voucher
                  </h3>
                  <p className="text-[10px] font-bold text-red-400 uppercase tracking-widest">
                    Platform Fee &amp; Tournament Benefits
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                Buat kode promo resmi untuk panitia turnamen. Saat panitia memasukkan kode promo ini di formulir pembuatan event, biaya platform dapat digratiskan atau didiskon sesuai aturan yang Anda tentukan.
              </p>
            </div>
            <button
              onClick={() => handleOpenPromoModal()}
              className="px-5 py-3.5 bg-arcus-red hover:bg-red-600 text-white rounded-2xl font-black uppercase text-xs tracking-wider flex items-center gap-2 shadow-xl shadow-red-500/30 active:scale-95 transition-all shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>+ Buat Kode Promo Baru</span>
            </button>
          </div>

          {/* Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-3xl border shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-arcus-red flex items-center justify-center shrink-0">
                <Ticket className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total Kode Promo</p>
                <p className="text-2xl font-black font-oswald text-slate-900">{(localSettings.promoCodes || []).length}</p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Promo Aktif</p>
                <p className="text-2xl font-black font-oswald text-emerald-600">
                  {(localSettings.promoCodes || []).filter(p => p.isActive).length}
                </p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border shadow-xs flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Zap className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total Pemakaian</p>
                <p className="text-2xl font-black font-oswald text-slate-900">
                  {(localSettings.promoCodes || []).reduce((acc, p) => acc + (p.usedCount || 0), 0)} Turnamen
                </p>
              </div>
            </div>
          </div>

          {/* Table / List */}
          <div className="bg-white rounded-[2.5rem] border shadow-xs overflow-hidden">
            <div className="p-6 sm:p-8 border-b flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-black text-base uppercase text-slate-900 font-oswald italic">Daftar Kode Promo</h4>
                <p className="text-xs text-slate-500 font-medium">Salin kode dan bagikan kepada panitia turnamen resmi atau rekanan.</p>
              </div>
              <button
                onClick={() => handleOpenPromoModal()}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-all shadow-xs"
              >
                <Plus className="w-3.5 h-3.5 text-arcus-red" />
                <span>Tambah Kode</span>
              </button>
            </div>

            {(localSettings.promoCodes || []).length === 0 ? (
              <div className="p-16 text-center space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Ticket className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-slate-800">Belum ada kode promo terdaftar</p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Klik tombol "+ Buat Kode Promo Baru" untuk menambahkan kode promo pertama seperti INTERNAL2025 atau voucher khusus klub.
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-black text-slate-500 uppercase tracking-widest border-b">
                      <th className="py-4 px-6">Kode Promo</th>
                      <th className="py-4 px-6">Benefit / Tipe</th>
                      <th className="py-4 px-6">Deskripsi / Peruntukan</th>
                      <th className="py-4 px-6 text-center">Penggunaan</th>
                      <th className="py-4 px-6 text-center">Masa Berlaku</th>
                      <th className="py-4 px-6 text-center">Status</th>
                      <th className="py-4 px-6 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700">
                    {(localSettings.promoCodes || []).map((promo) => {
                      const isExpired = promo.expiryDate && new Date(promo.expiryDate).getTime() < Date.now();
                      const isLimitReached = Boolean(promo.maxUses && promo.maxUses > 0 && promo.usedCount >= promo.maxUses);

                      return (
                        <tr key={promo.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-sm bg-slate-100 text-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 tracking-wider">
                                {promo.code}
                              </span>
                              <button
                                onClick={() => handleCopyPromoCode(promo.code)}
                                title="Salin Kode Promo"
                                className={`p-2 rounded-xl border transition-all ${
                                  copiedPromoCode === promo.code
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-600 shadow-xs'
                                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-300'
                                }`}
                              >
                                {copiedPromoCode === promo.code ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </td>

                          <td className="py-4 px-6">
                            {promo.discountType === 'FREE_EVENT' ? (
                              <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5">
                                <Sparkles className="w-3 h-3 text-emerald-600" />
                                Bebas Biaya (100% Free)
                              </span>
                            ) : promo.discountType === 'PERCENTAGE' ? (
                              <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1.5">
                                <Percent className="w-3 h-3 text-blue-600" />
                                Diskon {promo.discountValue}%
                              </span>
                            ) : (
                              <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-1.5">
                                <Tag className="w-3 h-3 text-purple-600" />
                                Potongan Rp {(promo.discountValue || 0).toLocaleString('id-ID')}
                              </span>
                            )}
                          </td>

                          <td className="py-4 px-6 text-slate-600 max-w-xs truncate">
                            {promo.description || <span className="text-slate-400 italic">Tanpa catatan</span>}
                          </td>

                          <td className="py-4 px-6 text-center">
                            <span className="font-bold font-oswald text-slate-900 text-sm">{promo.usedCount || 0}x</span>
                            <span className="text-[10px] text-slate-400 ml-1">
                              {promo.maxUses ? `/ maks ${promo.maxUses}` : '(tanpa batas)'}
                            </span>
                            {isLimitReached && (
                              <span className="block text-[9px] font-black text-amber-600 uppercase mt-0.5">Kuota Habis</span>
                            )}
                          </td>

                          <td className="py-4 px-6 text-center">
                            {promo.expiryDate ? (
                              <div>
                                <span className="font-medium text-slate-800">{promo.expiryDate}</span>
                                {isExpired && (
                                  <span className="block text-[9px] font-black text-red-600 uppercase mt-0.5">Kadaluwarsa</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Selamanya</span>
                            )}
                          </td>

                          <td className="py-4 px-6 text-center">
                            <button
                              onClick={() => handleTogglePromoActive(promo.id)}
                              className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all inline-flex items-center gap-1.5 ${
                                promo.isActive && !isExpired && !isLimitReached
                                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${promo.isActive && !isExpired && !isLimitReached ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'}`}></span>
                              {promo.isActive && !isExpired && !isLimitReached ? 'Aktif' : 'Nonaktif'}
                            </button>
                          </td>

                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => handleOpenPromoModal(promo)}
                                className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 transition-all"
                                title="Edit Kode Promo"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setConfirmDeletePromo(promo)}
                                className="p-2 bg-red-50 hover:bg-red-100 rounded-xl text-red-600 transition-all"
                                title="Hapus Kode Promo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'SETTINGS' && (
        <div className="bg-white rounded-[2.5rem] border shadow-sm p-10 space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            <div className="space-y-6">
               <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-black text-xs uppercase text-slate-700">Biaya Layanan Platform</h4>
                  <span className="text-[9px] font-bold text-slate-700 uppercase">Tarif per archer</span>
               </div>
               <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-100">
                     <label className="text-[9px] font-black uppercase text-slate-800">Fee Dewasa (Umum/Senior)</label>
                     <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-700">Rp</span>
                        <input 
                          type="number" 
                          min="0"
                          step="500"
                          placeholder="0"
                          value={localSettings.feeAdult === 0 ? '' : localSettings.feeAdult} 
                          onChange={e => updateSettingField('feeAdult', parseInt(e.target.value) || 0)} 
                          className="w-full pl-10 pr-3 py-3 bg-white border border-slate-200 rounded-xl font-black text-sm outline-none focus:ring-2 ring-arcus-red/20" 
                        />
                     </div>
                     <p className="text-[10px] font-bold text-slate-700">
                       {localSettings.feeAdult > 0 ? `Rp ${localSettings.feeAdult.toLocaleString('id-ID')} / archer` : 'Gratis (Rp 0)'}
                     </p>
                  </div>
                  <div className="space-y-1.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-100">
                     <label className="text-[9px] font-black uppercase text-slate-800">Fee Anak (U9, U12, U18)</label>
                     <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-700">Rp</span>
                        <input 
                          type="number" 
                          min="0"
                          step="500"
                          placeholder="0"
                          value={localSettings.feeKids === 0 ? '' : localSettings.feeKids} 
                          onChange={e => updateSettingField('feeKids', parseInt(e.target.value) || 0)} 
                          className="w-full pl-10 pr-3 py-3 bg-white border border-slate-200 rounded-xl font-black text-sm outline-none focus:ring-2 ring-arcus-red/20" 
                        />
                     </div>
                     <p className="text-[10px] font-bold text-slate-700">
                       {localSettings.feeKids > 0 ? `Rp ${localSettings.feeKids.toLocaleString('id-ID')} / archer` : 'Gratis (Rp 0)'}
                     </p>
                  </div>
               </div>
               <div className="space-y-1.5">
                  <label className="text-[9px] font-black uppercase text-slate-700">Production URL (Link Berbagi)</label>
                  <input 
                    type="url" 
                    placeholder="Contoh: https://arcus-archery.id" 
                    value={localSettings.productionUrl || ''} 
                    onChange={e => updateSettingField('productionUrl', e.target.value)} 
                    className="w-full p-4 bg-slate-50 border rounded-2xl font-bold text-sm" 
                  />
                  <p className="text-[8px] font-bold text-slate-700 uppercase leading-relaxed">
                    URL ini akan digunakan sebagai dasar link pendaftaran dan info turnamen saat dibagikan. Jika kosong, sistem akan menggunakan domain saat ini.
                  </p>
               </div>
            </div>
            <div className="space-y-6">
               <h4 className="font-black text-xs uppercase text-slate-700 border-b pb-2">Rekening Settlement Pusat</h4>
               <div className="space-y-4">
                  <input type="text" placeholder="No. Rekening" value={localSettings.bankAccountNumber} onChange={e => setLocalSettings({...localSettings, bankAccountNumber: e.target.value})} className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs" />
                  <input type="text" placeholder="Nama Pemilik" value={localSettings.bankAccountName} onChange={e => setLocalSettings({...localSettings, bankAccountName: e.target.value})} className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs" />
               </div>
            </div>
          </div>

          <div className="space-y-6 border-t pt-10">
             <h4 className="font-black text-xs uppercase text-slate-700">Kontak Support WhatsApp</h4>
              <div className="max-w-md space-y-1.5">
                 <label className="text-[9px] font-black uppercase text-slate-700">Nomor WA Support</label>
                 <input 
                   type="text" 
                   placeholder="Contoh: 0812XXXXXXXX" 
                   value={localSettings.contactSupport || ''} 
                   onChange={e => setLocalSettings({...localSettings, contactSupport: e.target.value})} 
                   className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs" 
                 />
                 <p className="text-[8px] font-medium text-slate-700 italic leading-snug mt-1 uppercase">Nomor ini akan tampil di footer aplikasi dan panel bantuan untuk memudahkan pengguna menghubungi Anda.</p>
              </div>
           </div>

          {/* Payment Gateway Configuration with Master Kill-Switch */}
          <div className="space-y-6 border-t pt-10">
             {/* Master Header & Toggle */}
             <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-6 bg-slate-50 border border-slate-200 rounded-3xl">
                <div className="space-y-1">
                   <div className="flex items-center gap-2">
                      <h4 className="font-black text-sm uppercase text-slate-800">Master Sakelar Payment Gateway</h4>
                      <span className={`text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                        (localSettings.paymentGatewayEnabled !== false && localSettings.paymentGatewayProvider !== 'NONE')
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {(localSettings.paymentGatewayEnabled !== false && localSettings.paymentGatewayProvider !== 'NONE') ? 'STATUS: AKTIF (AUTO)' : 'STATUS: NONAKTIF (MANUAL)'}
                      </span>
                   </div>
                   <p className="text-[11px] text-slate-600 max-w-2xl leading-relaxed">
                     Superadmin dapat mematikan payment gateway kapan saja. Jika dinonaktifkan, semua transaksi pendaftaran turnamen & aktivasi turnamen dialihkan ke transfer bank manual dan panitia/admin wajib memverifikasi manual.
                   </p>
                </div>

                {/* Quick Action Buttons */}
                <div className="flex items-center gap-2 shrink-0">
                   <button
                     type="button"
                     onClick={() => {
                       setIsDirty(true);
                       setLocalSettings(prev => ({
                         ...prev,
                         paymentGatewayEnabled: false,
                         paymentGatewayProvider: 'NONE'
                       }));
                     }}
                     className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center gap-2 ${
                       (localSettings.paymentGatewayEnabled === false || localSettings.paymentGatewayProvider === 'NONE')
                         ? 'bg-amber-600 text-white shadow-md'
                         : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300'
                     }`}
                   >
                     <ShieldAlert className="w-4 h-4" />
                     <span>Nonaktifkan (Mode Manual)</span>
                   </button>

                   <button
                     type="button"
                     onClick={() => {
                       setIsDirty(true);
                       setLocalSettings(prev => ({
                         ...prev,
                         paymentGatewayEnabled: true,
                         paymentGatewayProvider: prev.paymentGatewayProvider === 'NONE' ? 'MIDTRANS' : prev.paymentGatewayProvider
                       }));
                     }}
                     className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center gap-2 ${
                       (localSettings.paymentGatewayEnabled !== false && localSettings.paymentGatewayProvider !== 'NONE')
                         ? 'bg-emerald-600 text-white shadow-md'
                         : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-300'
                     }`}
                   >
                     <Zap className="w-4 h-4" />
                     <span>Aktifkan (Midtrans)</span>
                   </button>
                </div>
             </div>

             {/* Dynamic Status Explanation Banner */}
             {(localSettings.paymentGatewayEnabled === false || localSettings.paymentGatewayProvider === 'NONE') ? (
               <div className="p-5 bg-amber-50 border border-amber-200 rounded-3xl flex items-start gap-4">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center text-amber-700 shrink-0 mt-0.5">
                     <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 text-xs text-amber-900 leading-relaxed">
                     <p className="font-black uppercase tracking-wide">
                        🛡️ Payment Gateway Dinonaktifkan (Sistem Aman untuk Turnamen)
                     </p>
                     <p>
                        Saat ini peserta turnamen <strong>TIDAK DAPAT</strong> memilih tombol Payment Gateway, dan pilihan Midtrans disembunyikan. Semua peserta wajib melakukan transfer manual ke nomor rekening panitia turnamen dan mengunggah bukti transfer.
                     </p>
                     <p className="font-bold">
                        Status pendaftaran peserta akan tetap <span className="underline">Menunggu Verifikasi (PENDING)</span> sampai panitia event menyetujuinya secara manual. Ini menjamin tidak ada peserta yang terdaftar otomatis tanpa pembayaran nyata saat Midtrans belum di-ACC.
                     </p>
                  </div>
               </div>
             ) : (
               <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-3xl flex items-start gap-4">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0 mt-0.5">
                     <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 text-xs text-emerald-900 leading-relaxed">
                     <p className="font-black uppercase tracking-wide">
                        ⚡ Payment Gateway Aktif (Pembayaran Instan Otomatis)
                     </p>
                     <p>
                        Peserta turnamen dapat memilih tombol <strong>PAYMENT GATEWAY</strong> dan melakukan pembayaran langsung via Midtrans Snap (QRIS, VA Bank, GoPay/ShopeePay).
                     </p>
                     <p className="font-bold">
                        Peserta yang berhasil membayar akan <span className="underline">otomatis disetujui (APPROVED)</span> langsung oleh sistem.
                     </p>
                  </div>
               </div>
             )}
             
             {/* Configuration Detail Grid */}
             <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-1.5">
                   <div className="flex items-center justify-between">
                      <label className="text-[9px] font-black uppercase text-slate-700">Provider Gateway</label>
                      <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-md ${localSettings.paymentGatewayIsProduction ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                         {localSettings.paymentGatewayIsProduction ? 'Production' : 'Sandbox'}
                      </span>
                   </div>
                   <select 
                     value={localSettings.paymentGatewayProvider} 
                     onChange={e => {
                       const val = e.target.value as any;
                       setIsDirty(true);
                       setLocalSettings(prev => ({
                         ...prev,
                         paymentGatewayProvider: val,
                         paymentGatewayEnabled: val !== 'NONE'
                       }));
                     }}
                     className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs outline-none focus:ring-2 ring-arcus-red/20"
                   >
                      <option value="NONE">Nonaktif (Manual Only)</option>
                      <option value="MIDTRANS">Midtrans (Indonesia)</option>
                      <option value="XENDIT">Xendit (Indonesia)</option>
                      <option value="STRIPE">Stripe (Global)</option>
                   </select>
                   <p className="text-[8px] font-bold text-slate-500">Pilih "Nonaktif" untuk mematikan semua gateway pembayaran.</p>
                </div>
                <div className="space-y-1.5">
                   <label className="text-[9px] font-black uppercase text-slate-700">Server Key / Secret (Wajib)</label>
                   <input 
                     type="text" 
                     placeholder="Mid-server-..." 
                     value={localSettings.paymentGatewayServerKey || ''} 
                     onChange={e => updateSettingField('paymentGatewayServerKey', e.target.value.trim())}
                     className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs font-mono outline-none focus:ring-2 ring-arcus-red/20" 
                   />
                   <p className="text-[8px] font-bold text-slate-700">Dari: Midtrans Dashboard &gt; Settings &gt; Access Keys</p>
                </div>
                <div className="space-y-1.5">
                   <label className="text-[9px] font-black uppercase text-slate-700">Client Key / Public (Wajib)</label>
                   <input 
                     type="text" 
                     placeholder="Mid-client-..." 
                     value={localSettings.paymentGatewayClientKey || ''} 
                     onChange={e => updateSettingField('paymentGatewayClientKey', e.target.value.trim())}
                     className="w-full p-4 bg-slate-50 border rounded-2xl font-black text-xs font-mono outline-none focus:ring-2 ring-arcus-red/20" 
                   />
                   <p className="text-[8px] font-bold text-slate-700">Dari: Midtrans Dashboard &gt; Settings &gt; Access Keys</p>
                </div>
             </div>

             {/* Test Midtrans Connection Action */}
             <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="space-y-1">
                   <h5 className="font-black text-xs text-slate-700">Uji Validitas Server Key Midtrans</h5>
                   <p className="text-[10px] text-slate-800 font-medium">Tes apakah Server Key Anda dapat berkomunikasi dengan API Midtrans ({localSettings.paymentGatewayIsProduction ? 'Production' : 'Sandbox'}).</p>
                </div>
                <button
                  type="button"
                  onClick={handleTestMidtrans}
                  disabled={isTestingMidtrans || !localSettings.paymentGatewayServerKey}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all shrink-0"
                >
                  {isTestingMidtrans ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Menguji...
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5" /> Tes Koneksi Midtrans
                    </>
                  )}
                </button>
             </div>

             {midtransTestResult && (
               <div className={`p-4 rounded-2xl border text-xs font-bold flex items-start gap-3 animate-in fade-in duration-300 ${
                 midtransTestResult.success ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-red-50 text-red-800 border-red-200'
               }`}>
                 {midtransTestResult.success ? <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />}
                 <div className="space-y-1">
                   <p>{midtransTestResult.message}</p>
                   {midtransTestResult.success && (
                     <p className="text-[10px] font-medium text-emerald-700">Jangan lupa klik tombol <strong>Simpan Perubahan Konfigurasi Global</strong> di bawah agar tersimpan permanen!</p>
                   )}
                 </div>
               </div>
             )}
             
             <div className="flex items-center gap-3 p-4 bg-blue-50 rounded-2xl border border-blue-100">
                <ShieldAlert className="w-5 h-5 text-blue-600 shrink-0" />
                <div className="flex-1">
                  <p className="text-[10px] font-medium text-blue-700 leading-relaxed">
                    <strong>PENTING:</strong> Di Midtrans Sandbox, Server Key selalu diawali dengan <code>SB-Mid-server-</code> dan Client Key diawali dengan <code>SB-Mid-client-</code>.
                  </p>
                  <p className="text-[9px] font-black text-blue-800 uppercase mt-2">
                    Webhook URL: <code className="bg-white/60 px-2 py-0.5 rounded ml-1 underline">{window.location.origin}/api/payment/webhook</code>
                  </p>
                  <p className="text-[8px] font-medium text-blue-500 italic">
                    * Tempelkan URL ini di "Notification URL" Dashboard Midtrans Anda (Settings &gt; Configuration).
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-2 shrink-0">
                   <span className="text-[9px] font-black uppercase text-slate-700">Production?</span>
                   <button 
                     type="button"
                     onClick={() => updateSettingField('paymentGatewayIsProduction', !localSettings.paymentGatewayIsProduction)}
                     className={`w-12 h-6 rounded-full relative transition-all ${localSettings.paymentGatewayIsProduction ? 'bg-red-500' : 'bg-slate-300'}`}
                   >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${localSettings.paymentGatewayIsProduction ? 'left-7' : 'left-1'}`} />
                   </button>
                </div>
             </div>
          </div>

          <div className="space-y-6 border-t pt-10">
             <div className="flex items-center justify-between">
                <h4 className="font-black text-xs uppercase text-slate-700">Uji Coba Pengiriman Email (SMTP)</h4>
                {smtpStatus && (
                  <div className="flex items-center gap-2">
                    <span className={`text-[8px] font-black uppercase px-2 py-1 rounded-md ${smtpStatus.host === 'NOT SET' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-600'}`}>
                       {smtpStatus.host}
                    </span>
                    {smtpStatus.isGmail && (
                      <span className={`text-[8px] font-black uppercase px-2 py-1 rounded-md ${smtpStatus.passLooksLikeAppPassword ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'}`}>
                        {smtpStatus.passLooksLikeAppPassword ? 'App Password OK' : 'Bukan App Password?'}
                      </span>
                    )}
                  </div>
                )}
             </div>
             <div className="flex flex-col md:flex-row gap-4 items-end">
                <div className="flex-1 space-y-1.5">
                   <label className="text-[9px] font-black uppercase text-slate-700">Email Tujuan</label>
                   <div className="relative">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-700" />
                      <input 
                        type="email" 
                        placeholder="Masukkan email untuk testing..." 
                        value={testEmail} 
                        onChange={e => setTestEmail(e.target.value)}
                        className="w-full pl-12 pr-4 py-4 bg-slate-50 border rounded-2xl font-bold text-xs outline-none focus:ring-2 ring-arcus-red/10" 
                      />
                   </div>
                </div>
                <button 
                  onClick={handleTestEmail}
                  disabled={isTestingEmail || !testEmail}
                  className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-black uppercase text-[10px] tracking-widest flex items-center gap-2 hover:bg-black transition-all disabled:opacity-50"
                >
                  {isTestingEmail ? <Send className="w-4 h-4 animate-pulse" /> : <Send className="w-4 h-4" />}
                  Kirim Test
                </button>
             </div>
             {testEmailResult && (
                <div className={`p-4 rounded-2xl border flex flex-col gap-3 animate-in fade-in slide-in-from-top-2 ${testEmailResult.success ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-red-50 border-red-100 text-red-700'}`}>
                   <div className="flex items-center gap-3">
                      {testEmailResult.success ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                      <p className="text-[10px] font-bold uppercase tracking-tight">{testEmailResult.message}</p>
                   </div>
                   {!testEmailResult.success && testEmailResult.message.includes("App Password") && (
                     <div className="bg-white/50 p-4 rounded-xl space-y-2 text-[10px]">
                        <p className="font-black text-red-900 border-b pb-1">SOLUSI UNTUK GMAIL:</p>
                        <ol className="list-decimal ml-4 space-y-1 font-medium">
                           <li>Pastikan <strong>2-Step Verification</strong> aktif di Akun Google Anda.</li>
                           <li>Buka <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Google App Passwords</a>.</li>
                           <li>Buat password baru (pilih "Lainnya", namai "ARCUS").</li>
                           <li>Gunakan kode 16 digit yang muncul sebagai <strong>SMTP_PASS</strong> di Settings {'\u003E'} Env Vars.</li>
                           <li><strong>JANGAN</strong> gunakan password login Gmail standar Anda.</li>
                        </ol>
                     </div>
                   )}
                </div>
             )}
          </div>

          <div className="space-y-6 border-t pt-10">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-black text-xs uppercase text-slate-700">Notifikasi Email Superadmin (Turnamen Baru)</h4>
                  <p className="text-[10px] text-slate-500 mt-0.5">Kirim email otomatis ke superadmin seketika saat ada pengguna yang membuat turnamen baru.</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[9px] font-black uppercase text-slate-600">
                    {localSettings.notifyOnTournamentCreated !== false ? 'Aktif' : 'Nonaktif'}
                  </span>
                  <button 
                    type="button"
                    onClick={() => updateSettingField('notifyOnTournamentCreated', localSettings.notifyOnTournamentCreated === false ? true : false)}
                    className={`w-12 h-6 rounded-full relative transition-all ${localSettings.notifyOnTournamentCreated !== false ? 'bg-arcus-red' : 'bg-slate-300'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${localSettings.notifyOnTournamentCreated !== false ? 'left-7' : 'left-1'}`} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div className="space-y-1.5">
                  <label className="text-[9px] font-black uppercase text-slate-700">Alamat Email Superadmin Penerima Notifikasi</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input 
                      type="text" 
                      placeholder="poedji.sugianto@gmail.com (atau pisahkan koma untuk multiple)" 
                      value={localSettings.superAdminEmail ?? 'poedji.sugianto@gmail.com'} 
                      onChange={e => updateSettingField('superAdminEmail', e.target.value)}
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border rounded-2xl font-bold text-xs outline-none focus:ring-2 ring-arcus-red/10" 
                    />
                  </div>
                  <p className="text-[8px] font-bold text-slate-500 uppercase leading-relaxed">
                    Setiap kali seseorang membuat turnamen baru, sistem akan mengirimkan email pemberitahuan berisi nama turnamen, kontak penyelenggara, tanggal, dan link akses.
                  </p>
                </div>

                <div className="space-y-2 bg-slate-50 p-5 rounded-2xl border border-slate-200/80">
                  <h5 className="font-black text-xs text-slate-800 uppercase flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-arcus-red" />
                    Uji Coba Notifikasi Turnamen
                  </h5>
                  <p className="text-[10px] text-slate-600 leading-relaxed">
                    Kirim contoh email notifikasi turnamen baru langsung ke email superadmin di samping untuk memastikan format dan pengiriman berfungsi sempurna.
                  </p>
                  <button 
                    type="button"
                    onClick={handleTestTournamentNotif}
                    disabled={isTestingNotif}
                    className="mt-2 w-full py-3 bg-arcus-red hover:bg-black text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-md shadow-red-500/10 disabled:opacity-50"
                  >
                    {isTestingNotif ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Mengirim Notifikasi...
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" /> Kirim Tes Notifikasi Turnamen
                      </>
                    )}
                  </button>
                </div>
              </div>

              {notifTestResult && (
                <div className={`p-4 rounded-2xl border text-xs font-bold flex items-start gap-3 animate-in fade-in slide-in-from-top-2 ${
                  notifTestResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
                }`}>
                  {notifTestResult.success ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" /> : <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />}
                  <div className="space-y-1">
                    <p>{notifTestResult.message}</p>
                    {notifTestResult.success && (
                      <p className="text-[10px] font-normal text-emerald-700">
                        Periksa kotak masuk (atau folder spam/promotions) email Anda untuk melihat tampilan email pemberitahuan turnamen.
                      </p>
                    )}
                  </div>
                </div>
              )}
          </div>

          <div className="space-y-6 border-t pt-10">
             <h4 className="font-black text-xs uppercase text-red-600">Zona Bahaya (Danger Zone)</h4>
             <div className="p-8 bg-red-50 border border-red-100 rounded-3xl space-y-4">
                <div className="flex items-center gap-4">
                   <ShieldAlert className="w-8 h-8 text-red-600" />
                   <div>
                      <p className="text-sm font-black text-red-900 uppercase italic">Hard Reset Database</p>
                      <p className="text-[10px] font-medium text-red-700/60 leading-none mt-1">HAPUS PERMANEN SEMUA DATA EVENT DAN PROFIL DARI CLOUD</p>
                   </div>
                </div>
                <p className="text-[9px] font-bold text-red-700 leading-relaxed uppercase">
                   Gunakan fitur ini hanya jika Anda ingin benar-benar memulai sistem dari nol. Semua turnamen, pendaftaran, dan skor akan dihapus. Akun Anda sendiri tidak akan dihapus.
                </p>
                <button 
                  onClick={onResetSystemData}
                  className="bg-red-600 text-white px-8 py-3 rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-black transition-all shadow-lg shadow-red-600/20"
                >
                  Ya, Reset Seluruh Sistem
                </button>
             </div>
          </div>

          <button 
            onClick={handleSaveGlobal}
            disabled={isSaving}
            className={`w-full py-6 rounded-3xl font-black uppercase text-xs tracking-widest shadow-xl flex items-center justify-center gap-3 transition-all ${
              isSaving 
                ? 'bg-slate-400 text-white cursor-not-allowed' 
                : isDirty 
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20' 
                  : 'bg-arcus-red hover:bg-black text-white shadow-arcus-red/20'
            }`}
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" /> Menyimpan Pengaturan ke Database Cloud...
              </>
            ) : (
              <>
                <Save className="w-5 h-5" /> {isDirty ? 'Simpan Perubahan Konfigurasi Global' : 'Simpan Konfigurasi Global'}
              </>
            )}
          </button>
        </div>
      )}

      {/* Confirmation Modals */}
      {confirmDeleteEvent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[3rem] shadow-2xl p-10 text-center space-y-8 animate-in zoom-in-95">
            <div className="w-20 h-20 rounded-3xl bg-red-50 border-2 border-red-100 flex items-center justify-center mx-auto shadow-xl">
              <Trash2 className="w-10 h-10 text-red-500" />
            </div>
            <div className="space-y-3">
              <h3 className="text-2xl font-black font-oswald uppercase italic tracking-tight text-slate-900">Hapus Event?</h3>
              <p className="text-slate-800 font-medium leading-relaxed">
                Hapus permanen event <strong>"{confirmDeleteEvent.name}"</strong>? Semua data pendaftaran dan skor akan hilang selamanya.
              </p>
            </div>

            <div className="space-y-2 text-left">
              <label className="text-[10px] font-black uppercase text-slate-700 ml-2">Alasan Penghapusan</label>
              <textarea 
                value={deleteReason}
                onChange={e => setDeleteReason(e.target.value)}
                placeholder="Berikan alasan mengapa event ini dihapus..."
                className="w-full p-4 bg-slate-50 border rounded-2xl text-xs font-medium focus:ring-2 focus:ring-red-500 outline-none min-h-[100px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button onClick={() => { setConfirmDeleteEvent(null); setDeleteReason(''); }} className="py-4 bg-slate-100 text-slate-800 rounded-2xl font-black uppercase text-[10px]">Batal</button>
              <button 
                onClick={() => {
                  onDeleteEvent(confirmDeleteEvent.id, deleteReason);
                  setConfirmDeleteEvent(null);
                  setDeleteReason('');
                }} 
                disabled={!deleteReason.trim()}
                className={`py-4 text-white rounded-2xl font-black uppercase text-[10px] shadow-xl transition-all ${deleteReason.trim() ? 'bg-red-600 shadow-red-600/20' : 'bg-slate-300 shadow-none cursor-not-allowed'}`}
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[3rem] shadow-2xl p-10 text-center space-y-8 animate-in zoom-in-95">
            <div className="w-20 h-20 rounded-3xl bg-red-50 border-2 border-red-100 flex items-center justify-center mx-auto shadow-xl">
              <ShieldAlert className="w-10 h-10 text-red-500" />
            </div>
            <div className="space-y-3">
              <h3 className="text-2xl font-black font-oswald uppercase italic tracking-tight text-slate-900">Hapus Pengguna?</h3>
              <p className="text-slate-800 font-medium leading-relaxed">
                Hapus akun <strong>"{confirmDeleteUser.name}"</strong> secara permanen? User ini tidak akan bisa login lagi.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <button onClick={() => setConfirmDeleteUser(null)} className="py-4 bg-slate-100 text-slate-800 rounded-2xl font-black uppercase text-[10px]">Batal</button>
              <button 
                onClick={() => {
                  onDeleteUser(confirmDeleteUser.id);
                  setConfirmDeleteUser(null);
                }} 
                className="py-4 bg-red-600 text-white rounded-2xl font-black uppercase text-[10px] shadow-xl shadow-red-600/20"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmPaymentEvent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[3rem] shadow-2xl p-8 sm:p-10 text-center space-y-6 animate-in zoom-in-95">
            <div className={`w-20 h-20 rounded-3xl border-2 flex items-center justify-center mx-auto shadow-xl ${
              confirmPaymentEvent.nextPaidState
                ? 'bg-emerald-50 border-emerald-100'
                : 'bg-orange-50 border-orange-100'
            }`}>
              {confirmPaymentEvent.nextPaidState ? (
                <CheckCircle2 className="w-10 h-10 text-emerald-600" />
              ) : (
                <DollarSign className="w-10 h-10 text-orange-600" />
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-2xl font-black font-oswald uppercase italic tracking-tight text-slate-900">
                {confirmPaymentEvent.nextPaidState ? 'Konfirmasi Pembayaran?' : 'Batalkan Status Lunas?'}
              </h3>
              <p className="text-slate-700 text-xs font-medium leading-relaxed">
                {confirmPaymentEvent.nextPaidState ? (
                  <>Tandai tagihan platform event <strong>"{confirmPaymentEvent.name}"</strong> sebagai <strong>LUNAS</strong>?</>
                ) : (
                  <>Kembalikan status pembayaran event <strong>"{confirmPaymentEvent.name}"</strong> menjadi <strong>TERTAGIH</strong>?</>
                )}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-bold uppercase text-[10px]">Penyelenggara</span>
                <span className="font-black text-slate-900 text-right">{confirmPaymentEvent.organizerName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-bold uppercase text-[10px]">Total Tagihan</span>
                <span className="font-black font-oswald text-base text-emerald-700">
                  {confirmPaymentEvent.amount > 0
                    ? `Rp ${confirmPaymentEvent.amount.toLocaleString('id-ID')}`
                    : 'Gratis (Rp 0)'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setConfirmPaymentEvent(null)}
                className="py-4 bg-slate-100 text-slate-800 rounded-2xl font-black uppercase text-[10px]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetEvent = state.events.find(e => e.id === confirmPaymentEvent.id);
                  if (targetEvent) {
                    onUpdateEvent(targetEvent.id, {
                      settings: {
                        ...targetEvent.settings,
                        platformFeePaidToOwner: confirmPaymentEvent.nextPaidState
                      }
                    });
                    onSendNotif({
                      id: `notif_pay_${Date.now()}`,
                      title: confirmPaymentEvent.nextPaidState ? 'Pembayaran Dikonfirmasi' : 'Status Lunas Dibatalkan',
                      message: confirmPaymentEvent.nextPaidState
                        ? `Pembayaran event "${confirmPaymentEvent.name}" telah dikonfirmasi LUNAS.`
                        : `Status pembayaran event "${confirmPaymentEvent.name}" diubah kembali menjadi TERTAGIH.`,
                      type: confirmPaymentEvent.nextPaidState ? 'SUCCESS' : 'WARNING',
                      timestamp: Date.now(),
                      read: false
                    });
                  }
                  setConfirmPaymentEvent(null);
                }}
                className={`py-4 text-white rounded-2xl font-black uppercase text-[10px] shadow-xl ${
                  confirmPaymentEvent.nextPaidState
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                    : 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/20'
                }`}
              >
                {confirmPaymentEvent.nextPaidState ? 'Ya, Lunas' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Promo Code Create / Edit Modal */}
      {isPromoModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl p-6 sm:p-8 space-y-6 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-arcus-red/10 text-arcus-red flex items-center justify-center">
                  <Ticket className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-oswald uppercase italic tracking-wide text-slate-900">
                    {editingPromo ? 'Edit Kode Promo' : 'Buat Kode Promo Baru'}
                  </h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {editingPromo ? `ID: ${editingPromo.id}` : 'Atur benefit & kuota pemakaian voucher'}
                  </p>
                </div>
              </div>
            </div>

            {promoFormError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{promoFormError}</span>
              </div>
            )}

            <div className="space-y-4">
              {/* Kode Promo */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                  Kode Promo (Kupon) <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={promoFormCode}
                  onChange={e => setPromoFormCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: INTERNAL2025, PANAHAN50, BINAAN"
                  className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-black font-mono tracking-wider uppercase outline-none focus:border-arcus-red transition-all"
                />
                <p className="text-[10px] text-slate-500 italic">Kode unik yang akan diketikkan panitia saat membuat turnamen.</p>
              </div>

              {/* Tipe Benefit */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                  Tipe Benefit / Diskon Platform Fee
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPromoFormType('FREE_EVENT')}
                    className={`p-3 rounded-2xl border text-center transition-all ${
                      promoFormType === 'FREE_EVENT'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-400/30 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 font-bold'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 mx-auto mb-1 text-emerald-600" />
                    <span className="text-[10px] uppercase block leading-tight">100% Free (Internal)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPromoFormType('PERCENTAGE')}
                    className={`p-3 rounded-2xl border text-center transition-all ${
                      promoFormType === 'PERCENTAGE'
                        ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-400/30 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 font-bold'
                    }`}
                  >
                    <Percent className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                    <span className="text-[10px] uppercase block leading-tight">Diskon Persen</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPromoFormType('FIXED_AMOUNT')}
                    className={`p-3 rounded-2xl border text-center transition-all ${
                      promoFormType === 'FIXED_AMOUNT'
                        ? 'bg-purple-50 border-purple-500 text-purple-900 ring-2 ring-purple-400/30 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 font-bold'
                    }`}
                  >
                    <Tag className="w-4 h-4 mx-auto mb-1 text-purple-600" />
                    <span className="text-[10px] uppercase block leading-tight">Potongan Rupiah</span>
                  </button>
                </div>
              </div>

              {/* Nilai Diskon jika bukan Free */}
              {promoFormType !== 'FREE_EVENT' && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                    {promoFormType === 'PERCENTAGE' ? 'Persentase Diskon (%)' : 'Besaran Potongan (Rp)'}
                  </label>
                  <div className="relative">
                    {promoFormType === 'FIXED_AMOUNT' && (
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Rp</span>
                    )}
                    <input 
                      type="number" 
                      min="0"
                      max={promoFormType === 'PERCENTAGE' ? 100 : undefined}
                      value={promoFormValue}
                      onChange={e => setPromoFormValue(Number(e.target.value))}
                      placeholder={promoFormType === 'PERCENTAGE' ? '50' : '5000'}
                      className={`w-full p-3.5 ${promoFormType === 'FIXED_AMOUNT' ? 'pl-10' : ''} bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold outline-none focus:border-arcus-red transition-all`}
                    />
                  </div>
                </div>
              )}

              {/* Deskripsi */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                  Deskripsi / Peruntukan Voucher
                </label>
                <input 
                  type="text" 
                  value={promoFormDesc}
                  onChange={e => setPromoFormDesc(e.target.value)}
                  placeholder="Contoh: Khusus Kejuaraan Daerah Pengcab Surakarta"
                  className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium outline-none focus:border-arcus-red transition-all"
                />
              </div>

              {/* Kuota & Tanggal Kedaluwarsa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                    Batas Kuota Pemakaian
                  </label>
                  <input 
                    type="number" 
                    min="1"
                    value={promoFormMaxUses}
                    onChange={e => setPromoFormMaxUses(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="Kosong = Tanpa Batas"
                    className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium outline-none focus:border-arcus-red transition-all"
                  />
                  <p className="text-[9px] text-slate-400">Jumlah turnamen yang boleh pakai.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                    Masa Berlaku Sampai
                  </label>
                  <input 
                    type="date" 
                    value={promoFormExpiry}
                    onChange={e => setPromoFormExpiry(e.target.value)}
                    className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium outline-none focus:border-arcus-red transition-all"
                  />
                  <p className="text-[9px] text-slate-400">Kosong = Berlaku selamanya.</p>
                </div>
              </div>

              {/* Status Switch */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-900 block">Status Kode Promo</span>
                  <span className="text-[10px] text-slate-500">Jika nonaktif, panitia tidak bisa menggunakan kode ini.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPromoFormActive(!promoFormActive)}
                  className={`w-12 h-6 rounded-full transition-all relative ${promoFormActive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-xs ${promoFormActive ? 'left-7' : 'left-1'}`} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <button 
                type="button"
                onClick={() => setIsPromoModalOpen(false)} 
                className="py-3.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-2xl font-black uppercase text-xs transition-all"
              >
                Batal
              </button>
              <button 
                type="button"
                onClick={handleSavePromo} 
                className="py-3.5 bg-arcus-red hover:bg-red-600 text-white rounded-2xl font-black uppercase text-xs tracking-wider shadow-lg shadow-red-500/20 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Kode Promo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Promo Confirmation Modal */}
      {confirmDeletePromo && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl p-8 text-center space-y-6 animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center mx-auto text-red-500 shadow-sm">
              <Trash2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black font-oswald uppercase italic tracking-tight text-slate-900">
                Hapus Kode Promo?
              </h3>
              <p className="text-slate-600 text-xs leading-relaxed">
                Yakin ingin menghapus kode promo <strong className="text-slate-900 font-mono bg-slate-100 px-2 py-0.5 rounded">"{confirmDeletePromo.code}"</strong>? Kode ini tidak akan dapat digunakan lagi oleh panitia.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button 
                onClick={() => setConfirmDeletePromo(null)} 
                className="py-3 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl font-black uppercase text-xs transition-all"
              >
                Batal
              </button>
              <button 
                onClick={() => handleDeletePromo(confirmDeletePromo.id)} 
                className="py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-black uppercase text-xs shadow-md shadow-red-600/20 active:scale-95 transition-all"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const StatCard: React.FC<{ title: string; value: string | number; icon: React.ReactNode }> = ({ title, value, icon }) => (
  <div className="bg-white p-6 rounded-[2rem] border shadow-sm flex items-center gap-4">
    <div className="p-4 bg-slate-50 rounded-2xl">{icon}</div>
    <div>
      <p className="text-[9px] font-black text-slate-700 uppercase tracking-widest">{title}</p>
      <p className="text-xl font-black font-oswald text-slate-900">{value}</p>
    </div>
  </div>
);

export default SuperAdminPanel;
