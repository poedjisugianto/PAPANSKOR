import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { ArcheryEvent, GlobalSettings, ParticipantRegistration, CategoryType, RegistrationStatus } from '../types';
import { uploadImageAsset } from '../lib/photoService';
import { auth } from '../firebase';

declare global {
  interface Window {
    snap: {
      pay: (token: string, options: any) => void;
    };
  }
}
import { CATEGORY_LABELS, getCategoryDisplayName, sortCategoriesByAge } from '../constants';
import { isValidDate, isEventRegistrationClosed, isEventFinished, safeFormatDateTime } from '../lib/dateUtils';
import { 
  ArrowLeft, User, Mail, ShieldCheck, CreditCard, 
  Upload, Check, AlertCircle, Zap, Sparkles, 
  Target, Trophy, Users, Activity, Info, FileText, Landmark, Smartphone,
  Camera, Loader2, ExternalLink, ShieldAlert, QrCode, RefreshCw, Printer, AlertTriangle,
  CheckCircle2, Clock
} from 'lucide-react';
import { Barcode } from './Barcode';
import { QRCodeSVG } from 'qrcode.react';
import ParticipantTicketModal, { TicketParticipant } from './ParticipantTicketModal';
import { isTeamCategory, getTeamMatchFormat, getRequiredTeamRoster } from '../lib/worldArcheryPresets';
import { useTranslation } from '../lib/i18n';

interface Props {
  event: ArcheryEvent;
  globalSettings: GlobalSettings;
  onRegister: (r: ParticipantRegistration[]) => void;
  onBack: () => void;
  onViewParticipants: () => void;
}

export default function OnlineRegistration({ event, globalSettings, onRegister, onBack, onViewParticipants }: Props) {
  const { t, lang } = useTranslation();
  const allConfiguredCategories = sortCategoriesByAge(
    event.settings?.categoryConfigs && Object.keys(event.settings.categoryConfigs).length > 0
      ? Object.keys(event.settings.categoryConfigs).filter(cat => cat !== CategoryType.OFFICIAL) 
      : (Object.keys(CategoryType) as CategoryType[]).filter(cat => cat !== CategoryType.OFFICIAL),
    event.settings?.categoryConfigs
  );

  const individualCategories = allConfiguredCategories.filter(cat => {
    const cfg = event.settings?.categoryConfigs?.[cat];
    return !isTeamCategory(cat, cfg);
  });

  const teamCategories = allConfiguredCategories.filter(cat => {
    const cfg = event.settings?.categoryConfigs?.[cat];
    return isTeamCategory(cat, cfg) && cfg?.waTeamSource !== 'AUTO_CLUB' && cfg?.waTeamSource !== 'AUTO_REGION';
  });

  const categories = individualCategories.length > 0 ? individualCategories : allConfiguredCategories;

  const [regMode, setRegMode] = useState<'INDIVIDUAL' | 'COLLECTIVE' | 'TEAM'>(() =>
    individualCategories.length === 0 && teamCategories.length > 0 ? 'TEAM' : 'INDIVIDUAL'
  );
  const [step, setStep] = useState(1);
  const [recentRegistrations, setRecentRegistrations] = useState<ParticipantRegistration[]>([]);
  const [showInvoice, setShowInvoice] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [activePaymentSession, setActivePaymentSession] = useState<{
    orderId: string;
    redirectUrl: string;
    token?: string;
    registrations: ParticipantRegistration[];
    isReal?: boolean;
    qrData?: string;
  } | null>(null);
  const [isCheckingPayment, setIsCheckingPayment] = useState(false);
  
  const isRegistrationClosed = isEventRegistrationClosed(event);
  const isFinished = isEventFinished(event);

  const isKtaRequired = Boolean(event.settings?.requireKta);

  const getCategoryRegisteredCount = (cat: string) => {
    return (event.registrations || []).filter(
      r => r.category === cat && 
      r.status !== RegistrationStatus.REJECTED
    ).length;
  };

  const getCategoryQuota = (cat: string): number | undefined => {
    return event.settings?.categoryConfigs?.[cat as CategoryType]?.quota;
  };

  const isCategoryFull = (cat: string): boolean => {
    const quota = getCategoryQuota(cat);
    if (quota === undefined || quota === null || quota <= 0) return false;
    return getCategoryRegisteredCount(cat) >= quota;
  };

  const getSimulatedCountForCategory = (cat: string) => {
    const dbCount = getCategoryRegisteredCount(cat);
    const localCount = collectiveMembers.filter(m => m.category === cat).length;
    return dbCount + localCount;
  };

  const [collectiveMembers, setCollectiveMembers] = useState<{name: string, ktaNumber?: string, category: string, photoUrl?: string}[]>([]);
  const [newMember, setNewMember] = useState({ name: '', ktaNumber: '', category: '', photoUrl: '' });
  const [teamFormData, setTeamFormData] = useState<{
    category: string;
    teamName: string;
    members: { name: string; ktaNumber: string; gender: 'PUTRA' | 'PUTRI' }[];
  }>({
    category: '',
    teamName: '',
    members: []
  });
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [paymentErrorDetail, setPaymentErrorDetail] = useState<{ title: string; message: string; isAuthError?: boolean } | null>(null);

  const isGlobalGatewayActive = (globalSettings.paymentGatewayEnabled ?? (globalSettings.paymentGatewayProvider !== 'NONE')) && globalSettings.paymentGatewayProvider !== 'NONE';
  const isGatewayEnabled = isGlobalGatewayActive && event.settings?.enableGateway !== false;

  const [formData, setFormData] = useState<{
    name: string;
    ktaNumber: string;
    email: string;
    phone: string;
    club: string;
    region: string;
    category: string;
    paymentProof: string;
    paymentType: 'MANUAL' | 'GATEWAY';
    selectedPaymentMethodId: string;
    regType: 'ARCHER' | 'OFFICIAL';
    photoUrl?: string;
  }>({
    name: '', ktaNumber: '', email: '', phone: '', club: '', region: '', category: '', paymentProof: '',
    paymentType: isGatewayEnabled ? 'GATEWAY' : 'MANUAL', 
    selectedPaymentMethodId: '', regType: 'ARCHER', photoUrl: ''
  });

  useEffect(() => {
    if (!isGatewayEnabled && formData.paymentType === 'GATEWAY') {
      setFormData(prev => ({ ...prev, paymentType: 'MANUAL' }));
    }
  }, [isGatewayEnabled, formData.paymentType]);

  useEffect(() => {
    if (!showInvoice) return;
    const handleBeforePrint = () => {
      document.body.classList.add('printing-active');
    };
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-active');
    };
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-active');
    };
  }, [showInvoice]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>, isForNewMember: boolean = false) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsUploadingPhoto(true);
      try {
        const randomId = Math.random().toString(36).substring(2, 11);
        const eventFolder = event.id || 'general';
        const result = await uploadImageAsset(
          file,
          `registrations/${eventFolder}/photo_${Date.now()}_${randomId}`,
          { maxDim: 360, quality: 0.78, fallbackMaxDim: 250, fallbackQuality: 0.65 }
        );

        if (result.storedInCloud) {
          toast.success("Foto berhasil diunggah ke Storage");
        } else {
          toast.success("Foto diproses");
        }

        if (isForNewMember) {
          setNewMember(prev => ({ ...prev, photoUrl: result.url }));
        } else {
          setFormData(prev => ({ ...prev, photoUrl: result.url }));
        }
      } catch (err: any) {
        toast.error("Gagal memproses foto: " + err.message);
      } finally {
        setIsUploadingPhoto(false);
      }
    }
  };

  // Removed localStorage sync to prevent "stale" form data complaints

  const ensureSnapLoaded = (clientKey: string, isProduction: boolean): Promise<any> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).snap) {
        return resolve((window as any).snap);
      }
      const snapSrc = isProduction ? "https://app.midtrans.com/snap/snap.js" : "https://app.sandbox.midtrans.com/snap/snap.js";
      const existing = document.getElementById('midtrans-snap');
      if (existing) {
        if (existing.getAttribute('data-client-key') === clientKey && (window as any).snap) {
          return resolve((window as any).snap);
        }
        existing.remove();
      }

      const script = document.createElement('script');
      script.src = snapSrc;
      script.id = 'midtrans-snap';
      script.setAttribute('data-client-key', clientKey);
      script.async = true;
      script.onload = () => {
        resolve((window as any).snap || null);
      };
      script.onerror = () => {
        console.warn("[MIDTRANS] Failed to load snap.js");
        resolve(null);
      };
      document.body.appendChild(script);

      setTimeout(() => {
        resolve((window as any).snap || null);
      }, 3000);
    });
  };

  useEffect(() => {
    if (isGatewayEnabled && globalSettings.paymentGatewayProvider === 'MIDTRANS') {
      const clientKey = (globalSettings.paymentGatewayClientKey && globalSettings.paymentGatewayClientKey !== 'YOUR_MIDTRANS_CLIENT_KEY') 
        ? globalSettings.paymentGatewayClientKey 
        : "Mid-client-dZqaZ7wEUS4n0Cxc";
      const isProduction = globalSettings.paymentGatewayIsProduction === true || String(globalSettings.paymentGatewayIsProduction) === "true";
      ensureSnapLoaded(clientKey, isProduction);
    }
  }, [isGatewayEnabled, globalSettings.paymentGatewayClientKey, globalSettings.paymentGatewayProvider, globalSettings.paymentGatewayIsProduction]);

  const handleSelectTeamCategory = (catKey: string) => {
    if (!catKey) {
      setTeamFormData({ category: '', teamName: '', members: [] });
      return;
    }
    const cfg = event.settings?.categoryConfigs?.[catKey];
    const fmt = getTeamMatchFormat(catKey, cfg) || 'TEAM_PUTRA';
    const roster = getRequiredTeamRoster(fmt);
    setTeamFormData(prev => ({
      category: catKey,
      teamName: prev.teamName || (formData.club ? `${formData.club} ${fmt === 'MIXED_TEAM' ? 'MIXED' : fmt === 'TEAM_PUTRA' ? 'PUTRA' : 'PUTRI'}` : ''),
      members: roster.slots.map((s, idx) => ({
        name: prev.members[idx]?.name || '',
        ktaNumber: prev.members[idx]?.ktaNumber || '',
        gender: s.gender
      }))
    }));
  };

  useEffect(() => {
    if (categories.length > 0) {
      if (formData.category && !categories.includes(formData.category)) {
        setFormData(prev => ({ ...prev, category: '' }));
      }
      if (newMember.category && newMember.category !== 'OFFICIAL' && !categories.includes(newMember.category)) {
        setNewMember(prev => ({ ...prev, category: '' }));
      }
    }
    if (teamFormData.category && !teamCategories.includes(teamFormData.category)) {
      setTeamFormData({ category: '', teamName: '', members: [] });
    }
  }, [categories, teamCategories, formData.category, newMember.category, teamFormData.category]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      toast.error("File terlalu besar (Maks 15MB)");
      return;
    }

    setIsUploadingProof(true);
    try {
      const randomId = Math.random().toString(36).substring(2, 11);
      const eventFolder = event.id || 'general';
      const result = await uploadImageAsset(
        file,
        `registrations/${eventFolder}/proof_${Date.now()}_${randomId}`,
        { maxDim: 1200, quality: 0.78, fallbackMaxDim: 750, fallbackQuality: 0.62 }
      );

      setFormData(prev => ({ ...prev, paymentProof: result.url }));
      if (result.storedInCloud) {
        toast.success("Bukti transfer berhasil disimpan ke Firebase Storage");
      } else {
        toast.success("Bukti pembayaran siap diunggah");
      }
    } catch (err: any) {
      console.error("Gagal memproses bukti transfer:", err);
      toast.error("Gagal memproses bukti transfer: " + (err?.message || "format tidak didukung"));
    } finally {
      setIsUploadingProof(false);
      e.target.value = '';
    }
  };

  const availableManualMethods = (event.settings?.paymentMethods && event.settings.paymentMethods.length > 0)
    ? event.settings.paymentMethods
    : [{ 
        id: 'global_default', 
        provider: globalSettings.bankProvider, 
        accountNumber: globalSettings.bankAccountNumber, 
        accountName: globalSettings.bankAccountName 
      }];

  const activeMethod = availableManualMethods.find((m: any) => m.id === formData.selectedPaymentMethodId) || availableManualMethods[0];

  const [isSimulatingPayment, setIsSimulatingPayment] = useState(false);
  const [simulatedQR, setSimulatedQR] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const completeSimulation = async (newReg: ParticipantRegistration) => {
    setIsSimulatingPayment(false);
    setIsSubmitting(true);
    try {
      setRecentRegistrations([newReg]);
      await onRegister([newReg]);
      localStorage.removeItem(`reg_draft_${event.id}`);
      localStorage.removeItem(`reg_step_${event.id}`);
      setStep(3);
    } catch (err) {
      toast.error("Gagal simpan data");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetRegistration = () => {
    setFormData({
      name: '', ktaNumber: '', email: '', phone: '', club: '', region: '', category: '', paymentProof: '',
      paymentType: 'MANUAL', selectedPaymentMethodId: '', regType: 'ARCHER', photoUrl: ''
    });
    setTeamFormData({ category: '', teamName: '', members: [] });
    setCollectiveMembers([]);
    setAgreedToTerms(false);
    setStep(1);
    setActivePaymentSession(null);
  };

  const checkPaymentStatus = async (silent = false) => {
    if (!activePaymentSession) return;
    if (!silent) setIsCheckingPayment(true);
    try {
      const res = await fetch(`/api/payment/status/${activePaymentSession.orderId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.status === 'PAID') {
          toast.success("Sip! Pembayaran berhasil terverifikasi.");
          const approvedRegs = activePaymentSession.registrations.map(r => ({
            ...r,
            status: RegistrationStatus.APPROVED,
            paymentId: activePaymentSession.orderId
          }));
          setRecentRegistrations(approvedRegs);
          await onRegister(approvedRegs);
          setActivePaymentSession(null);
          setStep(3);
        } else {
          if (!silent) {
            toast.info("Status pembayaran: Masih PENDING. Silakan bayar melalui portal pembayaran.");
          }
        }
      }
    } catch (err) {
      console.error("Gagal periksa pembayaran:", err);
    } finally {
      if (!silent) setIsCheckingPayment(false);
    }
  };

  useEffect(() => {
    if (!activePaymentSession) return;
    const interval = setInterval(() => {
      checkPaymentStatus(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [activePaymentSession]);

  const handleSubmit = async (e: React.FormEvent) => {
    if (e) e.preventDefault();

    if (isRegistrationClosed) {
      toast.error("Maaf, pendaftaran sudah ditutup karena melewati batas tanggal pendaftaran.");
      return;
    }

    if (!agreedToTerms) {
      toast.error("Anda harus menyetujui Syarat & Ketentuan untuk melanjutkan");
      return;
    }

    if (!formData.club.trim() || !formData.region.trim()) {
      toast.error("Nama Klub dan Nama Daerah wajib diisi.");
      return;
    }

    if (regMode === 'INDIVIDUAL') {
      if (formData.regType === 'ARCHER') {
        if (!formData.category) {
          toast.error("Silakan pilih kategori divisi lomba terlebih dahulu.");
          return;
        }
        const quota = getCategoryQuota(formData.category);
        if (quota !== undefined && quota !== null && quota > 0) {
          const count = getCategoryRegisteredCount(formData.category);
          if (count >= quota) {
            toast.error(`Kategori ${getCategoryDisplayName(formData.category, event.settings?.categoryConfigs)} sudah penuh (maksimal ${quota} pemanah).`);
            return;
          }
        }
      }
    } else if (regMode === 'TEAM') {
      if (!teamFormData.category) {
        toast.error("Silakan pilih nomor beregu terlebih dahulu.");
        return;
      }
      if (!teamFormData.teamName.trim()) {
        toast.error("Nama Regu / Tim wajib diisi.");
        return;
      }
      const emptyMember = teamFormData.members.find(m => !m.name.trim());
      if (emptyMember || teamFormData.members.length === 0) {
        toast.error("Seluruh nama anggota pemanah dalam regu wajib dilengkapi.");
        return;
      }
      const quota = getCategoryQuota(teamFormData.category);
      if (quota !== undefined && quota !== null && quota > 0) {
        const count = getCategoryRegisteredCount(teamFormData.category);
        if (count >= quota) {
          toast.error(`Kuota regu untuk ${getCategoryDisplayName(teamFormData.category, event.settings?.categoryConfigs)} sudah penuh (maksimal ${quota} tim).`);
          return;
        }
      }
    } else {
      // Untuk kolektif, periksa kuota masing-masing kategori satu-satu
      const catCounts: Record<string, number> = {};
      for (const m of collectiveMembers) {
        if (m.category === 'OFFICIAL') continue;
        catCounts[m.category] = (catCounts[m.category] || 0) + 1;
      }

      for (const cat of Object.keys(catCounts)) {
        const quota = getCategoryQuota(cat);
        if (quota !== undefined && quota !== null && quota > 0) {
          const currentCount = getCategoryRegisteredCount(cat);
          const additionCount = catCounts[cat];
          if (currentCount + additionCount > quota) {
            toast.error(`Kategori ${getCategoryDisplayName(cat, event.settings?.categoryConfigs)} melebihi kuota. Kuota sisa/tersedia: ${quota - currentCount} pemanah, Anda mencoba mendaftarkan ${additionCount} pemanah.`);
            return;
          }
        }
      }
    }
    
    // Check for duplicates in current event data
    const isDuplicate = (name: string, cat: string) => {
      const lowerName = name.toLowerCase().trim();
      return (
        (event.registrations || []).some(r => r.name.toLowerCase().trim() === lowerName && r.category === cat) ||
        (event.archers || []).some(a => a.name.toLowerCase().trim() === lowerName && a.category === cat) ||
        (event.officials || []).some(o => o.name.toLowerCase().trim() === lowerName && o.category === cat)
      );
    };

    if (regMode === 'INDIVIDUAL') {
      if (isDuplicate(formData.name, formData.regType === 'OFFICIAL' ? 'OFFICIAL' : formData.category)) {
        toast.error("Nama ini sudah terdaftar di kategori tersebut.");
        return;
      }
    } else if (regMode === 'TEAM') {
      if (isDuplicate(teamFormData.teamName, teamFormData.category)) {
        toast.error(`Nama Regu "${teamFormData.teamName}" sudah terdaftar di nomor beregu tersebut.`);
        return;
      }
    } else {
      const duplicateMember = collectiveMembers.find(m => isDuplicate(m.name, m.category));
      if (duplicateMember) {
        toast.error(`Anggota "${duplicateMember.name}" sudah terdaftar di kategori ${duplicateMember.category}.`);
        return;
      }
    }

    if (isKtaRequired) {
      if (regMode === 'INDIVIDUAL' && formData.regType === 'ARCHER' && !formData.ktaNumber.trim()) {
        toast.error("Nomor KTA wajib diisi untuk atlet karena turnamen ini berstatus Event Resmi!");
        return;
      }
      if (regMode === 'TEAM') {
        const missingKta = teamFormData.members.find(m => !m.ktaNumber.trim());
        if (missingKta) {
          toast.error(`Nomor KTA untuk anggota regu "${missingKta.name}" wajib diisi!`);
          return;
        }
      }
      if (regMode === 'COLLECTIVE') {
        const missingKta = collectiveMembers.find(m => m.category !== 'OFFICIAL' && (!m.ktaNumber || !m.ktaNumber.trim()));
        if (missingKta) {
          toast.error(`Nomor KTA untuk atlet "${missingKta.name}" wajib diisi!`);
          return;
        }
      }
    }
    
    if (isUploadingProof || isUploadingPhoto) {
      toast.info("Mohon tunggu, gambar masih sedang diunggah ke Storage...");
      return;
    }

    if (formData.paymentType === 'MANUAL' && !formData.paymentProof) {
      toast.error("Silakan unggah bukti pembayaran terlebih dahulu");
      return;
    }

    const registrations: ParticipantRegistration[] = [];
    const year = new Date().getFullYear();
    const eventName = event.settings?.tournamentName || "Kejuaraan Panahan";
    const words = eventName.trim().split(/\s+/);
    const abbreviation = words
      .map(word => {
        const clean = word.replace(/[^a-zA-Z0-9]/g, '');
        return clean ? clean[0].toUpperCase() : '';
      })
      .join('') || "ARC";
    const baseCount = event.registrations?.length || 0;

    if (regMode === 'INDIVIDUAL') {
      const orderNum = baseCount + 1;
      const registrationNo = `${abbreviation}-${orderNum.toString().padStart(3, '0')}`;
      
      let regFee = 0;
      if (formData.regType === 'OFFICIAL') {
        regFee = event.settings?.officialFee || 0;
      } else {
        const config = event.settings?.categoryConfigs?.[formData.category as CategoryType];
        regFee = config?.registrationFee || 0;
      }
      
      const isKids = [
        CategoryType.U18_PUTRA, CategoryType.U18_PUTRI, CategoryType.U15_PUTRA, CategoryType.U15_PUTRI,
        CategoryType.U12_PUTRA, CategoryType.U12_PUTRI, CategoryType.U9_PUTRA, CategoryType.U9_PUTRI,
      ].includes(formData.category as CategoryType) || /_(U18|U15|U12|U10|U9)_/.test(formData.category);

      const platformFee = isKids ? globalSettings.feeKids : globalSettings.feeAdult;
      const totalPaid = regFee;

      registrations.push({
        id: 'reg_' + Math.random().toString(36).substr(2, 9),
        registrationNo,
        name: formData.name,
        ktaNumber: formData.ktaNumber.trim() ? formData.ktaNumber.trim().toUpperCase() : undefined,
        email: formData.email,
        phone: formData.phone,
        club: formData.club.trim(),
        region: formData.region.trim().toUpperCase(),
        category: formData.regType === 'OFFICIAL' ? 'OFFICIAL' : formData.category,
        regType: formData.regType,
        paymentProof: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
        paymentProofUrl: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
        photoUrl: formData.photoUrl || "",
        totalPaid,
        platformFee,
        status: RegistrationStatus.PENDING,
        paymentType: formData.paymentType,
        timestamp: Date.now()
      });
    } else if (regMode === 'TEAM') {
      const orderNum = baseCount + 1;
      const registrationNo = `${abbreviation}-TM-${orderNum.toString().padStart(3, '0')}`;
      const config = event.settings?.categoryConfigs?.[teamFormData.category as CategoryType];
      const regFee = config?.registrationFee || 0;
      const isKids = /_(U18|U15|U12|U10|U9)_/.test(teamFormData.category);
      const platformFee = isKids ? globalSettings.feeKids : globalSettings.feeAdult;
      const totalPaid = regFee;

      const cleanTeamName = teamFormData.teamName.trim().toUpperCase();
      const ktaSummary = teamFormData.members
        .map(m => m.ktaNumber.trim().toUpperCase())
        .filter(Boolean)
        .join(', ');

      registrations.push({
        id: 'reg_tm_' + Math.random().toString(36).substr(2, 9),
        registrationNo,
        name: cleanTeamName,
        isTeamEntry: true,
        teamName: cleanTeamName,
        teamMembers: teamFormData.members.map(m => ({
          name: m.name.trim().toUpperCase(),
          ktaNumber: m.ktaNumber.trim() ? m.ktaNumber.trim().toUpperCase() : undefined,
          gender: m.gender
        })),
        ktaNumber: ktaSummary || undefined,
        email: formData.email,
        phone: formData.phone,
        club: formData.club.trim(),
        region: formData.region.trim().toUpperCase(),
        category: teamFormData.category,
        regType: 'ARCHER',
        paymentProof: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
        paymentProofUrl: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
        photoUrl: formData.photoUrl || "",
        totalPaid,
        platformFee,
        status: RegistrationStatus.PENDING,
        paymentType: formData.paymentType,
        timestamp: Date.now()
      });
    } else {
      // Collective logic
      if (collectiveMembers.length === 0) {
        toast.error("Tambahkan minimal satu anggota");
        return;
      }

      collectiveMembers.forEach((member, idx) => {
        const orderNum = baseCount + 1 + idx;
        const registrationNo = `${abbreviation}-${orderNum.toString().padStart(3, '0')}`;
        
        let regFee = 0;
        const isOfficial = member.category === CategoryType.OFFICIAL || member.category === 'OFFICIAL';
        if (isOfficial) {
          regFee = event.settings?.officialFee || 0;
        } else {
          const config = event.settings?.categoryConfigs?.[member.category as CategoryType];
          regFee = config?.registrationFee || 0;
        }
        
        const isKids = [
          CategoryType.U18_PUTRA, CategoryType.U18_PUTRI, CategoryType.U15_PUTRA, CategoryType.U15_PUTRI,
          CategoryType.U12_PUTRA, CategoryType.U12_PUTRI, CategoryType.U9_PUTRA, CategoryType.U9_PUTRI,
        ].includes(member.category as CategoryType) || /_(U18|U15|U12|U10|U9)_/.test(member.category);

        const platformFee = isKids ? globalSettings.feeKids : globalSettings.feeAdult;
        const totalPaid = regFee;

        registrations.push({
          id: 'reg_' + Math.random().toString(36).substr(2, 9),
          registrationNo,
          name: member.name,
          ktaNumber: member.ktaNumber?.trim() ? member.ktaNumber.trim().toUpperCase() : undefined,
          email: formData.email, // Use club contact email
          phone: formData.phone, // Use club contact phone
          club: formData.club.trim(),
          region: formData.region.trim().toUpperCase(),
          category: member.category,
          regType: (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) ? 'OFFICIAL' : 'ARCHER',
          paymentProof: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
          paymentProofUrl: formData.paymentType === 'MANUAL' ? (formData.paymentProof || "") : "",
          photoUrl: member.photoUrl || "",
          totalPaid,
          platformFee,
          status: RegistrationStatus.PENDING,
          paymentType: formData.paymentType,
          timestamp: Date.now()
        });
      });
    }

    const totalAmount = registrations.reduce((sum, r) => sum + r.totalPaid, 0);

    if (formData.paymentType === 'GATEWAY') {
      setIsSubmitting(true);
      const loadingToastId = toast.loading("Menghubungkan ke gerbang pembayaran Midtrans...");
      try {
        console.log("Initiating payment gateway for:", totalAmount);

        const res = await fetch('/api/payment/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            amount: totalAmount,
            method: 'GATEWAY',
            provider: globalSettings.paymentGatewayProvider || 'MIDTRANS',
            customerDetails: { name: formData.name || formData.club, email: formData.email },
            itemDetails: registrations.map(r => ({ id: r.category || 'REG', price: r.totalPaid, quantity: 1, name: `Reg ${r.name} - ${r.category}` }))
          })
        });
        
        toast.dismiss(loadingToastId);

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          const errMsg = errorData.error || errorData.message || "Gagal membuat transaksi pembayaran di server";
          const is401 = res.status === 401 || errMsg.includes("401") || errMsg.includes("Server Key");
          setPaymentErrorDetail({
            title: is401 ? "Autentikasi Midtrans Gagal" : "Gagal Membuka Pembayaran",
            message: errMsg,
            isAuthError: is401
          });
          throw new Error(errMsg);
        }
        
        const data = await res.json();
        
        if (data.success) {
          // Immediately save registrations as PENDING in the database so data is not lost even if user closes popup
          const pendingRegs = registrations.map(r => ({
            ...r,
            status: RegistrationStatus.PENDING,
            paymentId: data.transactionId
          }));

          try {
            await onRegister(pendingRegs);
            console.log("[ONLINE-REG] Initial pending registration saved successfully");
          } catch (initRegErr) {
            console.warn("[ONLINE-REG] Initial pending registration save warning:", initRegErr);
          }

          // Set active payment session for backup modal / failover
          setActivePaymentSession({
            orderId: data.transactionId,
            redirectUrl: data.redirectUrl || '',
            token: data.token,
            registrations: pendingRegs,
            isReal: !!data.isReal,
            qrData: data.qrData
          });

          const clientKey = (globalSettings.paymentGatewayClientKey && globalSettings.paymentGatewayClientKey !== 'YOUR_MIDTRANS_CLIENT_KEY') 
            ? globalSettings.paymentGatewayClientKey 
            : "Mid-client-dZqaZ7wEUS4n0Cxc";
          const isProduction = globalSettings.paymentGatewayIsProduction === true || String(globalSettings.paymentGatewayIsProduction) === "true";

          const snapInstance = await ensureSnapLoaded(clientKey, isProduction);

          // Standard Snap popup if available
          if (data.token && snapInstance) {
            console.log("Snap token received, opening Midtrans Snap popup...");
            try {
              snapInstance.pay(data.token, {
                onSuccess: async (result: any) => { 
                  console.log("Payment success", result);
                  const approvedRegs = registrations.map(r => ({ ...r, status: RegistrationStatus.APPROVED, paymentId: result.transaction_id || data.transactionId }));
                  setRecentRegistrations(approvedRegs);
                  await onRegister(approvedRegs); 
                  setActivePaymentSession(null);
                  setStep(3); 
                  setIsSubmitting(false);
                },
                onPending: (result: any) => { 
                  console.log("Payment pending", result);
                  const pendingSaved = registrations.map(r => ({ ...r, status: RegistrationStatus.PENDING, paymentId: result.transaction_id || data.transactionId }));
                  setRecentRegistrations(pendingSaved);
                  setActivePaymentSession(null);
                  setStep(3); 
                  setIsSubmitting(false);
                },
                onError: (result: any) => { 
                  console.error("Payment error", result);
                  toast.error("Pembayaran Gagal atau Dibatalkan. Pendaftaran Anda tetap tercatat (Menunggu Pembayaran).");
                  setRecentRegistrations(pendingRegs);
                  setStep(3);
                  setIsSubmitting(false);
                },
                onClose: () => {
                  console.log("Payment popup closed");
                  toast.info("Pendaftaran Anda telah tersimpan dengan status 'Menunggu Pembayaran'.");
                  setRecentRegistrations(pendingRegs);
                  setStep(3);
                  setIsSubmitting(false);
                }
              });
            } catch (snapErr) {
              console.warn("Snap pay error, falling back to direct redirect:", snapErr);
              if (data.redirectUrl) {
                window.open(data.redirectUrl, '_blank');
              }
              setRecentRegistrations(pendingRegs);
              setStep(3);
              setIsSubmitting(false);
            }
          } else if (data.redirectUrl) {
            console.log("Opening Midtrans payment page directly via redirectUrl:", data.redirectUrl);
            setRecentRegistrations(pendingRegs);
            setStep(3);
            setIsSubmitting(false);
            const opened = window.open(data.redirectUrl, '_blank');
            if (!opened) {
              // If popup blocker stopped window.open, navigate directly
              window.location.href = data.redirectUrl;
            }
          }
        } else {
          console.warn("API returned success = false", data);
          const errMsg = data.error || data.message || "Gagal membuat transaksi pembayaran.";
          setPaymentErrorDetail({
            title: "Gagal Membuka Pembayaran",
            message: errMsg,
            isAuthError: errMsg.includes("401") || errMsg.includes("Server Key")
          });
          toast.error(errMsg);
          setIsSubmitting(false);
        }
      } catch (err: any) {
        toast.dismiss(loadingToastId);
        console.error("Payment registration error:", err);
        if (!paymentErrorDetail) {
          setPaymentErrorDetail({
            title: "Kendala Sistem Pembayaran",
            message: err.message || "Terjadi kesalahan saat memproses transaksi.",
            isAuthError: (err.message || "").includes("401") || (err.message || "").includes("Server Key")
          });
        }
        setIsSubmitting(false);
      }
    } else {
      setIsSubmitting(true);
      console.log("Manual registration started", registrations.length, "regs");
      try {
        // Refresh event context before registering to ensure data is absolute live
        // We add a try-catch specifically for this pre-check so it doesn't block registration if it fails
        try {
          const token = auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
          const freshRes = await fetch(`/api/event-details/${event.id}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined
          });
          if (freshRes.ok) {
            const freshData = await freshRes.json();
            console.log("Cloud verify success", !!freshData.success);
          }
        } catch (fetchErr) {
          console.warn("Cloud pre-verify failed (non-critical):", fetchErr);
        }

        setRecentRegistrations(registrations);
        await onRegister(registrations);
        console.log("onRegister success, switching to step 3");
        setStep(3);
      } catch (err: any) {
        console.error("Manual registration error:", err);
        toast.error(err.message || "Gagal sinkron cloud. Silakan coba lagi.");
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const renderInvoiceContent = () => (
    <div className="space-y-6 text-slate-900">
      {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-slate-100 pb-5 gap-4">
              <div>
                <h2 className="text-xl font-black font-oswald text-slate-900 italic tracking-wide uppercase">ARCUS ARCHERY</h2>
                <p className="text-[10px] font-bold text-slate-700 uppercase tracking-widest">REGISTRATION INVOICE</p>
              </div>
              <div className="text-left md:text-right text-xs">
                <p className="font-extrabold text-slate-800">
                  No. Invoice: <span className="font-mono text-arcus-red italic">{recentRegistrations[0]?.registrationNo || `INV-${Date.now().toString().slice(-6)}`}</span>
                </p>
                <p className="text-[10px] font-bold text-slate-700">
                  Tanggal: {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
            </div>

            {/* Tournament Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200/50 text-xs">
              <div className="space-y-1">
                <p className="text-[8px] font-black text-slate-700 uppercase">Turnamen / Event</p>
                <p className="font-extrabold text-slate-800 uppercase leading-tight">{event.settings?.tournamentName || 'Turnamen Panahan Arcus'}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[8px] font-black text-slate-700 uppercase">Kontak Pembayar</p>
                <p className="font-extrabold text-slate-800">{formData.name || 'Pendaftar'} ({formData.club || 'Umum'})</p>
                <p className="text-[10px] font-bold text-slate-800 leading-none">{formData.phone || '-'}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[8px] font-black text-slate-700 uppercase">Metode Pembayaran</p>
                <p className="font-extrabold text-slate-800">
                  {formData.paymentType === 'GATEWAY' ? 'Payment Gateway (Midtrans)' : 'Transfer Bank Manual'}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[8px] font-black text-slate-700 uppercase">Status Pembayaran</p>
                {(() => {
                  const sampleStatus = recentRegistrations[0]?.status || RegistrationStatus.PENDING;
                  const isPaid = sampleStatus === RegistrationStatus.APPROVED || sampleStatus === 'PAID';
                  return (
                    <span className={`inline-block px-2 py-0.5 rounded text-[8px] font-black uppercase ${isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {isPaid ? 'LUNAS / DISETUJUI' : 'MENUNGGU VERIFIKASI / PENDING'}
                    </span>
                  );
                })()}
              </div>
            </div>

            {/* Items List */}
            <div className="space-y-3">
              <p className="text-[9px] font-black text-slate-700 uppercase tracking-widest leading-none">Rincian Komponen Pendaftar</p>
              <div className="border border-slate-100 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 font-bold text-slate-700 text-[10px] uppercase">
                      <th className="p-3">Nama</th>
                      <th className="p-3">Kategori</th>
                      <th className="p-3 text-right">Biaya Registrasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const items = recentRegistrations.length > 0 
                        ? recentRegistrations 
                        : (regMode === 'INDIVIDUAL' 
                            ? [{
                                id: 'temp_inv',
                                name: formData.name || 'Pendaftar',
                                ktaNumber: formData.ktaNumber || undefined,
                                category: formData.regType === 'OFFICIAL' ? 'OFFICIAL' : formData.category,
                                club: formData.club || '-',
                                totalPaid: ((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0),
                                platformFee: ([
                                  CategoryType.U18_PUTRA, CategoryType.U18_PUTRI, CategoryType.U15_PUTRA, CategoryType.U15_PUTRI,
                                  CategoryType.U12_PUTRA, CategoryType.U12_PUTRI, CategoryType.U9_PUTRA, CategoryType.U9_PUTRI,
                                ].includes(formData.category as CategoryType) || /_(U18|U15|U12|U10|U9)_/.test(formData.category)) ? globalSettings.feeKids : globalSettings.feeAdult,
                                status: formData.paymentType === 'GATEWAY' ? RegistrationStatus.APPROVED : RegistrationStatus.PENDING,
                                paymentType: formData.paymentType,
                                timestamp: Date.now()
                              }]
                            : regMode === 'TEAM'
                              ? [{
                                  id: 'temp_inv_tm',
                                  name: teamFormData.teamName || 'Regu Panahan',
                                  isTeamEntry: true,
                                  teamMembers: teamFormData.members,
                                  category: teamFormData.category,
                                  club: formData.club || '-',
                                  totalPaid: (event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0),
                                  platformFee: globalSettings.feeAdult,
                                  status: formData.paymentType === 'GATEWAY' ? RegistrationStatus.APPROVED : RegistrationStatus.PENDING,
                                  paymentType: formData.paymentType,
                                  timestamp: Date.now()
                                }]
                            : collectiveMembers.map((m, idx) => {
                                const regFee = (m.category === 'OFFICIAL' || m.category === CategoryType.OFFICIAL) 
                                  ? (event.settings?.officialFee || 0) 
                                  : (event.settings?.categoryConfigs?.[m.category as CategoryType]?.registrationFee || 0);
                                const isKids = [
                                  CategoryType.U18_PUTRA, CategoryType.U18_PUTRI, CategoryType.U15_PUTRA, CategoryType.U15_PUTRI,
                                  CategoryType.U12_PUTRA, CategoryType.U12_PUTRI, CategoryType.U9_PUTRA, CategoryType.U9_PUTRI,
                                ].includes(m.category as CategoryType) || /_(U18|U15|U12|U10|U9)_/.test(m.category);
                                const pFee = isKids ? globalSettings.feeKids : globalSettings.feeAdult;
                                return {
                                  id: `temp_inv_${idx}`,
                                  name: m.name,
                                  ktaNumber: m.ktaNumber || undefined,
                                  category: m.category,
                                  club: formData.club || '-',
                                  totalPaid: regFee,
                                  platformFee: pFee,
                                  status: formData.paymentType === 'GATEWAY' ? RegistrationStatus.APPROVED : RegistrationStatus.PENDING,
                                  paymentType: formData.paymentType,
                                  timestamp: Date.now()
                                };
                              })
                          );

                      return items.map((item, idx) => {
                        return (
                          <tr key={idx} className="hover:bg-slate-50/50">
                            <td className="p-3 font-bold text-slate-800">
                              <div>{item.name}</div>
                              {Array.isArray((item as any).teamMembers) && (item as any).teamMembers.length > 0 && (
                                <div className="text-[9px] font-semibold text-slate-600 mt-0.5">
                                  Anggota: {(item as any).teamMembers.map((tm: any) => tm.name).filter(Boolean).join(', ')}
                                </div>
                              )}
                              {(item as any).ktaNumber && !(item as any).isTeamEntry && (
                                <div className="text-[8px] font-mono text-blue-700 font-bold mt-0.5">
                                  KTA: {(item as any).ktaNumber}
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-slate-700 font-extrabold uppercase text-[9px] tracking-wide">
                              <div>{item.category === 'OFFICIAL' ? 'OFFICIAL / PANITIA' : (getCategoryDisplayName(item.category, event.settings?.categoryConfigs))}</div>
                              {(item as any).targetNo ? (
                                <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 text-[8px] font-black border border-purple-200">
                                  <span>🎯 Bantalan {(item as any).targetNo}{(item as any).position || ''}</span>
                                  {((item as any).sessionName || (item as any).wave) && (
                                    <span className="text-purple-700 font-bold">({(item as any).sessionName || `Sesi ${(item as any).wave}`})</span>
                                  )}
                                </div>
                              ) : null}
                            </td>
                            <td className="p-3 text-right font-extrabold text-slate-900">Rp {item.totalPaid.toLocaleString()}</td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Total Calculation */}
            <div className="border-t border-dashed border-slate-200 pt-4 flex flex-col items-end text-xs space-y-1">
              <div className="flex justify-between w-full max-w-xs text-slate-800 font-semibold">
                <span>Total Biaya Pendaftaran:</span>
                <span>
                  Rp {(() => {
                    if (recentRegistrations.length > 0) {
                      return recentRegistrations.reduce((s, r) => s + (r.totalPaid || 0), 0).toLocaleString();
                    }
                    if (regMode === 'INDIVIDUAL') {
                      return ((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0).toLocaleString();
                    } else if (regMode === 'TEAM') {
                      return (event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0).toLocaleString();
                    } else {
                      return collectiveMembers.reduce((sum, member) => {
                        const regFee = (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) 
                          ? (event.settings?.officialFee || 0) 
                          : (event.settings?.categoryConfigs?.[member.category as CategoryType]?.registrationFee || 0);
                        return sum + regFee;
                      }, 0).toLocaleString();
                    }
                  })()}
                </span>
              </div>
              <div className="flex justify-between w-full max-w-xs border-t border-slate-200 pt-2 text-slate-900 font-black">
                <span className="uppercase text-[9px] tracking-wide">TOTAL PEMBAYARAN:</span>
                <span className="text-arcus-red text-sm font-mono italic">
                  Rp {(() => {
                    if (recentRegistrations.length > 0) {
                      return recentRegistrations.reduce((s, r) => s + (r.totalPaid || 0), 0).toLocaleString();
                    }
                    if (regMode === 'INDIVIDUAL') {
                      return ((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0).toLocaleString();
                    } else if (regMode === 'TEAM') {
                      return (event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0).toLocaleString();
                    } else {
                      return collectiveMembers.reduce((sum, member) => {
                        const regFee = (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) 
                          ? (event.settings?.officialFee || 0) 
                          : (event.settings?.categoryConfigs?.[member.category as CategoryType]?.registrationFee || 0);
                        return sum + regFee;
                      }, 0).toLocaleString();
                    }
                  })()}
                </span>
              </div>
            </div>

            {/* Barcode & QR Code Section for Daftar Ulang */}
            <div className="border-t-2 border-dashed border-slate-200 pt-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black font-oswald text-slate-900 uppercase tracking-wide">
                    BARCODE DAFTAR ULANG / CHECK-IN RESMI
                  </h4>
                  <p className="text-[9px] text-slate-500 font-semibold">
                    Tunjukkan barcode di bawah ini kepada panitia saat registrasi ulang di lokasi pertandingan.
                  </p>
                </div>
                <span className="px-2.5 py-1 bg-red-100 text-red-700 rounded-full text-[8px] font-black uppercase tracking-wider shrink-0">
                  WAJIB DISIMPAN
                </span>
              </div>

              {/* Grid of participant barcodes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(() => {
                  const items = recentRegistrations.length > 0 
                    ? recentRegistrations 
                    : (regMode === 'INDIVIDUAL' 
                        ? [{
                            id: recentRegistrations[0]?.id || `reg_${Date.now()}`,
                            registrationNo: recentRegistrations[0]?.registrationNo || `REG-${Date.now().toString().slice(-6)}`,
                            name: formData.name || 'Pendaftar',
                            category: formData.regType === 'OFFICIAL' ? 'OFFICIAL' : formData.category,
                            club: formData.club || '-',
                            targetNo: recentRegistrations[0]?.targetNo,
                            position: recentRegistrations[0]?.position,
                            wave: recentRegistrations[0]?.wave,
                            sessionName: recentRegistrations[0]?.sessionName
                          }]
                        : regMode === 'TEAM'
                          ? [{
                              id: `reg_tm_${Date.now()}`,
                              registrationNo: `REG-TM-${Date.now().toString().slice(-6)}`,
                              name: teamFormData.teamName || 'Regu',
                              category: teamFormData.category,
                              club: formData.club || '-'
                            }]
                        : collectiveMembers.map((m, idx) => ({
                            id: `reg_${Date.now()}_${idx}`,
                            registrationNo: `REG-${Date.now().toString().slice(-6)}-${idx + 1}`,
                            name: m.name,
                            category: m.category,
                            club: formData.club || '-'
                          }))
                      );

                  return items.map((item: any, idx) => {
                    const barcodeVal = item.id || item.registrationNo || `REG-${idx + 1}`;
                    const catLabel = item.category === 'OFFICIAL' ? 'OFFICIAL / PANITIA' : (getCategoryDisplayName(item.category, event.settings?.categoryConfigs));
                    return (
                      <div key={idx} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 flex flex-col items-center justify-between text-center space-y-2">
                        <div className="w-full text-left border-b border-slate-200/60 pb-1.5 flex justify-between items-center">
                          <div className="truncate pr-2">
                            <p className="font-extrabold text-slate-900 text-[11px] truncate uppercase">{item.name}</p>
                            <p className="text-[8px] font-black text-slate-500 uppercase">{catLabel}</p>
                          </div>
                          <span className="text-[8px] font-mono font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded shrink-0">
                            {item.registrationNo || barcodeVal}
                          </span>
                        </div>

                        {item.targetNo ? (
                          <div className="w-full bg-purple-100/90 border border-purple-200 rounded-lg py-1 px-2.5 flex items-center justify-between text-[8.5px] font-black text-purple-900 uppercase">
                            <span>🎯 Target: {item.targetNo}{item.position || ''}</span>
                            <span>{item.sessionName || (item.wave && item.wave > 1 ? `Sesi ${item.wave}` : 'Sesi Utama')}</span>
                          </div>
                        ) : null}

                        {/* Barcode & QR Display */}
                        <div className="flex items-center justify-center gap-3 w-full py-1">
                          <div className="bg-white p-1 rounded-lg border border-slate-200 shrink-0 shadow-sm">
                            <QRCodeSVG value={barcodeVal} size={54} level="M" />
                          </div>
                          <div className="flex-1 overflow-hidden flex flex-col items-center justify-center">
                            <Barcode 
                              value={barcodeVal} 
                              width={1.2} 
                              height={34} 
                              fontSize={9} 
                              displayValue={true} 
                            />
                          </div>
                        </div>

                        <p className="text-[7.5px] font-bold text-slate-500 uppercase tracking-tight">
                          Pindai saat daftar ulang di lokasi
                        </p>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Instructions Callout */}
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-slate-700 text-[10px] space-y-1">
                <div className="flex items-center gap-1.5 text-amber-900 font-black uppercase text-[10px]">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  PERINTAH PENTING UNTUK PESERTA & OFFICIAL:
                </div>
                <p className="leading-relaxed text-slate-600 font-medium">
                  Harap simpan lembar Invoice ini atau tangkapan layar (screenshot) barcode di atas. Saat tiba di lokasi turnamen, tunjukkan barcode kepada panitia di meja registrasi untuk dipindai (scan) agar status kehadiran Anda langsung <strong>otomatis tercatat HADIR (Check-in)</strong>.
                </p>
              </div>
            </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 relative overflow-hidden">
      <div className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 md:px-8 h-12 md:h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button 
              type="button"
              tabIndex={-1}
              onClick={onBack} 
              className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl text-slate-700 hover:text-arcus-red transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex flex-col">
              <h1 className="text-xs md:text-lg font-black font-oswald uppercase italic text-slate-900 tracking-tighter leading-none">{t('reg.title')}</h1>
              <p className="text-[6px] md:text-[8px] font-black text-slate-700 uppercase tracking-[0.2em] italic truncate max-w-[100px] md:max-w-[200px]">{event.settings?.tournamentName}</p>
            </div>
          </div>
          <button onClick={onViewParticipants} className="px-3 py-2 bg-slate-900 text-white rounded-lg text-[7px] md:text-[9px] font-black uppercase tracking-widest flex items-center gap-2">
            <Users className="w-2.5 h-2.5 md:w-3 md:h-3" /> {t('reg.participantsBtn')}
          </button>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-4 py-2 md:py-4 relative z-10">
        {step === 3 && (
          <div className="text-center py-10 md:py-16 space-y-6 md:space-y-8 animate-in fade-in zoom-in-95 duration-1000">
            <div className="relative inline-block">
              <div className="absolute inset-0 bg-emerald-500 blur-3xl opacity-20" />
              <div className="relative w-20 h-20 md:w-24 md:h-24 bg-emerald-500 rounded-3xl flex items-center justify-center text-white mx-auto shadow-2xl">
                <Check className="w-10 h-10 md:w-12 md:h-12 stroke-[3]" />
              </div>
            </div>
            
            <div className="space-y-2">
              <h1 className="text-3xl md:text-5xl font-black font-oswald text-slate-900 uppercase italic leading-none">{t('reg.successTitle')}</h1>
              <p className="text-sm md:text-xl text-slate-800 font-bold italic tracking-tight max-w-xs md:max-w-md mx-auto">
                Selamat <strong>{recentRegistrations[0]?.name || (regMode === 'TEAM' ? teamFormData.teamName : formData.name) || formData.club}</strong>, pendaftaran Anda telah tercatat.
              </p>
            </div>

            <div className="bg-white p-6 md:p-8 rounded-[2.5rem] shadow-xl border border-slate-100 max-w-sm mx-auto space-y-6">
              <div className="space-y-3">
                <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest leading-none">Pendaftaran Anda Berhasil</p>
                
                {/* Banner Nomor Bantalan Resmi */}
                {recentRegistrations.some(r => r.targetNo) && (
                  <div className="p-4 bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-300 rounded-2xl text-left space-y-2.5 shadow-sm animate-in zoom-in-95">
                    <div className="flex items-center justify-between border-b border-purple-200/80 pb-1.5">
                      <div className="flex items-center gap-1.5 text-purple-950">
                        <Target className="w-4 h-4 text-purple-600" />
                        <span className="text-[10px] font-black uppercase tracking-wider font-oswald">Bantalan Resmi Lapangan</span>
                      </div>
                      <span className="text-[8px] font-black bg-purple-600 text-white px-2 py-0.5 rounded uppercase">
                        Auto-Assigned
                      </span>
                    </div>
                    <div className="space-y-2 divide-y divide-purple-100">
                      {recentRegistrations.filter(r => r.targetNo).map((r, idx) => (
                        <div key={idx} className="pt-2 first:pt-0 flex items-center justify-between">
                          <div className="truncate pr-2">
                            <p className="text-xs font-black text-slate-900 truncate">{r.name}</p>
                            <p className="text-[9px] font-bold text-purple-700 uppercase">{getCategoryDisplayName(r.category, event.settings?.categoryConfigs, lang)}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-base font-black font-oswald text-purple-800 bg-white px-2.5 py-1 rounded-xl border border-purple-300 shadow-sm inline-block">
                              🎯 {r.targetNo}{r.position || ''}
                            </span>
                            {(r.sessionName || (r.wave && r.wave > 1)) && (
                              <span className="text-[8px] font-bold text-slate-600 block mt-0.5">
                                {r.sessionName || `Sesi ${r.wave}`}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TOMBOL SIMPAN / UNDUH TIKET BARCODE HP */}
                <button 
                  onClick={() => setShowTicketModal(true)} 
                  className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-black uppercase text-xs hover:bg-emerald-700 transition-all flex items-center justify-center gap-3 shadow-xl shadow-emerald-600/25 active:scale-95"
                >
                  <QrCode className="w-4 h-4" /> {t('reg.saveTicketBtn')}
                </button>

                {/* Info Box Barcode untuk Daftar Ulang */}
                <div className="p-3.5 bg-amber-50 border border-amber-200/80 rounded-2xl text-left space-y-1">
                  <div className="flex items-center gap-1.5 text-amber-900 text-[10px] font-black uppercase tracking-wider">
                    <Smartphone className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Wajib Disimpan untuk Daftar Ulang
                  </div>
                  <p className="text-[9px] text-slate-600 font-semibold leading-relaxed">
                    Simpan Barcode di atas atau di Invoice. Tunjukkan barcode saat tiba di lokasi untuk <strong>absen / daftar ulang otomatis</strong>.
                  </p>
                </div>

                <button 
                  onClick={() => setShowInvoice(true)} 
                  className="w-full py-3.5 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs hover:bg-slate-800 transition-all flex items-center justify-center gap-3 shadow-md"
                >
                  <FileText className="w-4 h-4" /> {t('reg.downloadInvoiceBtn')}
                </button>

                <button 
                  onClick={onViewParticipants} 
                  className="w-full py-3 bg-slate-100 text-slate-700 rounded-2xl font-black uppercase text-xs hover:bg-slate-200 transition-all flex items-center justify-center gap-3"
                >
                  <Users className="w-4 h-4" /> {t('reg.checkParticipantsBtn')}
                </button>

                <p className="text-[9px] font-bold text-slate-500 italic">Pastikan nama Anda sudah muncul di daftar peserta.</p>
              </div>

              {event.settings?.waGroupLink && (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest leading-none">GABUNG GRUP WHATSAPP</p>
                  <a 
                    href={event.settings.waGroupLink}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-3 w-full py-4 bg-emerald-500 text-white rounded-2xl font-black uppercase text-xs hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/20"
                  >
                    <Smartphone className="w-4 h-4" /> KLIK GABUNG GRUP WA
                  </a>
                </div>
              )}
              
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <button 
                  onClick={resetRegistration} 
                  className="w-full py-4 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-2xl font-black uppercase text-xs hover:bg-emerald-100 transition-all"
                >
                  {t('reg.registerAnotherBtn')}
                </button>
                <button 
                  onClick={onBack} 
                  className="w-full py-4 bg-slate-100 text-slate-700 rounded-2xl font-black uppercase text-xs hover:bg-slate-200 transition-all"
                >
                  {t('reg.backHomeBtn')}
                </button>
              </div>
            </div>
          </div>
        )}

        {step !== 3 && isRegistrationClosed ? (
          <div className="bg-white p-8 md:p-12 rounded-[2.5rem] shadow-xl text-center space-y-6 border border-slate-100 my-4 animate-in fade-in duration-300">
            <div className={`w-20 h-20 rounded-3xl mx-auto flex items-center justify-center shadow-lg ${
              isFinished 
                ? 'bg-slate-900 text-amber-400 ring-4 ring-amber-400/20' 
                : 'bg-rose-50 text-rose-600 border border-rose-200'
            }`}>
              {isFinished ? <Trophy className="w-10 h-10" /> : <ShieldAlert className="w-10 h-10" />}
            </div>
            
            <div className="space-y-3 max-w-lg mx-auto">
              <span className={`inline-block px-3.5 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${
                isFinished ? 'bg-slate-900 text-amber-400' : 'bg-rose-100 text-rose-700'
              }`}>
                {isFinished ? 'Event Telah Selesai' : 'Pendaftaran Online Ditutup'}
              </span>
              <h3 className="text-2xl md:text-3xl font-black font-oswald uppercase italic text-slate-900 leading-tight">
                {isFinished ? 'Pelaksanaan Event Telah Berakhir' : 'Batas Waktu Pendaftaran Berakhir'}
              </h3>
              <p className="text-xs md:text-sm text-slate-600 font-medium leading-relaxed">
                {isFinished 
                  ? `Turnamen "${event.settings?.tournamentName || 'Arcus'}" telah selesai dilaksanakan sesuai jadwal (${event.settings?.eventDate || 'Selesai'}). Sistem pendaftaran online kini telah ditutup.`
                  : `Pendaftaran online untuk turnamen ini telah ditutup secara otomatis oleh sistem karena melewati batas akhir pendaftaran pada ${event.settings?.registrationDeadline ? safeFormatDateTime(event.settings.registrationDeadline) : 'jadwal yang ditentukan panitia'}.`
                }
              </p>
            </div>

            {event.settings?.contactPhone && (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600 max-w-md mx-auto space-y-1">
                <p className="font-bold text-slate-800">Butuh bantuan atau informasi resmi?</p>
                <p>Silakan hubungi panitia melalui hotline WhatsApp di nomor: <b>{event.settings.contactPhone}</b></p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 justify-center max-w-md mx-auto pt-2">
              <button
                type="button"
                onClick={onViewParticipants}
                className="flex-1 py-4 px-6 bg-slate-900 text-white rounded-2xl font-black font-oswald uppercase italic tracking-wider hover:bg-arcus-red transition-all shadow-md flex items-center justify-center gap-2 active:scale-95 text-sm"
              >
                <Users className="w-4 h-4 text-amber-400" />
                Lihat Peserta Terdaftar
              </button>
              <button
                type="button"
                onClick={onBack}
                className="flex-1 py-4 px-6 bg-slate-100 text-slate-700 rounded-2xl font-black font-oswald uppercase italic tracking-wider hover:bg-slate-200 transition-all flex items-center justify-center gap-2 active:scale-95 text-sm"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Beranda
              </button>
            </div>
          </div>
        ) : step !== 3 && (
          <div className="space-y-6">
            <div className="flex items-center justify-center gap-6 mb-6">
              {[1, 2].map(i => (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-sm transition-all ${step >= i ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-100'}`}>{i}</div>
                  <span className={`text-[7px] font-black uppercase tracking-widest ${step >= i ? 'text-slate-900' : 'text-slate-600'}`}>{i === 1 ? t('reg.stepBiodata') : t('reg.stepPayment')}</span>
                </div>
              ))}
            </div>

            {step === 1 && (
              <form onSubmit={(e) => { 
                e.preventDefault(); 
                if (!formData.club.trim()) {
                  toast.error("Nama Klub wajib diisi!");
                  return;
                }
                if (!formData.region.trim()) {
                  toast.error("Nama Daerah (Kota/Kabupaten/Provinsi) wajib diisi!");
                  return;
                }
                if (isKtaRequired) {
                  if (regMode === 'INDIVIDUAL' && formData.regType === 'ARCHER' && !formData.ktaNumber.trim()) {
                    toast.error("Nomor KTA wajib diisi untuk atlet karena turnamen ini berstatus Event Resmi!");
                    return;
                  }
                  if (regMode === 'TEAM') {
                    const missingKta = teamFormData.members.find(m => !m.ktaNumber.trim());
                    if (missingKta) {
                      toast.error(`Nomor KTA untuk anggota regu "${missingKta.name || 'Atlet'}" wajib diisi!`);
                      return;
                    }
                  }
                  if (regMode === 'COLLECTIVE') {
                    if (collectiveMembers.length === 0) {
                      toast.error("Tambahkan minimal satu anggota terlebih dahulu");
                      return;
                    }
                    const missingKta = collectiveMembers.find(m => m.category !== 'OFFICIAL' && (!m.ktaNumber || !m.ktaNumber.trim()));
                    if (missingKta) {
                      toast.error(`Nomor KTA untuk atlet "${missingKta.name}" wajib diisi!`);
                      return;
                    }
                  }
                }
                if (regMode === 'TEAM') {
                  if (!teamFormData.category) {
                    toast.error("Pilih nomor beregu terlebih dahulu.");
                    return;
                  }
                  if (!teamFormData.teamName.trim()) {
                    toast.error("Nama Regu / Tim wajib diisi.");
                    return;
                  }
                  if (teamFormData.members.length === 0 || teamFormData.members.some(m => !m.name.trim())) {
                    toast.error("Lengkapi nama seluruh pemanah anggota regu.");
                    return;
                  }
                }
                setStep(2); 
              }} className="bg-white p-4 md:p-6 rounded-[2rem] shadow-xl space-y-4">
                <div className="flex gap-2 bg-slate-50 p-1 rounded-xl">
                  <button type="button" onClick={() => setRegMode('INDIVIDUAL')} className={`flex-1 py-2.5 rounded-lg font-black text-[10px] transition-all ${regMode === 'INDIVIDUAL' ? 'bg-slate-900 text-white shadow-md' : 'text-slate-700'}`}>{t('reg.modeIndividual')}</button>
                  <button type="button" onClick={() => setRegMode('COLLECTIVE')} className={`flex-1 py-2.5 rounded-lg font-black text-[10px] transition-all ${regMode === 'COLLECTIVE' ? 'bg-slate-900 text-white shadow-md' : 'text-slate-700'}`}>{t('reg.modeCollective')}</button>
                  {teamCategories.length > 0 && (
                    <button type="button" onClick={() => setRegMode('TEAM')} className={`flex-1 py-2.5 rounded-lg font-black text-[10px] transition-all ${regMode === 'TEAM' ? 'bg-sky-600 text-white shadow-md' : 'text-sky-800 hover:bg-sky-50'}`}>{t('reg.modeTeam')}</button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">{t('reg.clubName')} <span className="text-red-500">*</span></span>
                    <input 
                      required 
                      type="text"
                      placeholder={t('reg.clubName').toUpperCase()} 
                      value={formData.club} 
                      onChange={e => setFormData({...formData, club: e.target.value.toUpperCase()})} 
                      className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none focus:border-arcus-red text-[11px]" 
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">{t('reg.regionName')} <span className="text-red-500">*</span></span>
                    <input 
                      required 
                      type="text"
                      placeholder={t('reg.regionName').toUpperCase()} 
                      value={formData.region} 
                      onChange={e => setFormData({...formData, region: e.target.value.toUpperCase()})} 
                      className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none focus:border-arcus-red text-[11px]" 
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">{t('reg.contactEmail')}</span>
                    <input required type="email" placeholder="EMAIL" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none focus:border-arcus-red text-[11px]" />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">{t('reg.managerWa')}</span>
                    <input 
                      required 
                      type="text"
                      placeholder="NOMOR TELEPON (WA)" 
                      value={formData.phone} 
                      onChange={e => setFormData({...formData, phone: e.target.value})} 
                      className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none focus:border-arcus-red text-[11px]" 
                    />
                  </div>
                  
                  {regMode === 'INDIVIDUAL' ? (
                    <>
                      <div className="md:col-span-2 bg-slate-50 p-1 rounded-xl flex gap-1">
                        <button type="button" onClick={() => setFormData({...formData, regType: 'ARCHER'})} className={`flex-1 py-2 rounded-lg font-black text-[9px] transition-all ${formData.regType === 'ARCHER' ? 'bg-arcus-red text-white' : 'text-slate-700'}`}>ATLET</button>
                        <button type="button" onClick={() => setFormData({...formData, regType: 'OFFICIAL', category: 'OFFICIAL'})} className={`flex-1 py-2 rounded-lg font-black text-[9px] transition-all ${formData.regType === 'OFFICIAL' ? 'bg-blue-600 text-white' : 'text-slate-700'}`}>OFFICIAL</button>
                      </div>
                      <div className="md:col-span-2 space-y-0.5">
                        <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">Nama Peserta</span>
                        <input required type="text" placeholder="NAMA LENGKAP" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value.toUpperCase()})} className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none focus:border-arcus-red text-[11px]" />
                      </div>
                      {formData.regType === 'ARCHER' ? (
                        <div className="md:col-span-2 space-y-0.5">
                          <div className="flex items-center justify-between ml-2">
                            <span className="text-[7.5px] font-black text-slate-700 uppercase italic">
                              Nomor KTA (Kartu Tanda Anggota) {isKtaRequired && <span className="text-red-500 font-black">*</span>}
                            </span>
                            <span className={`text-[7px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider ${
                              isKtaRequired 
                                ? 'text-red-700 bg-red-50 border-red-200 font-black' 
                                : 'text-slate-500 bg-slate-100 border-slate-200'
                            }`}>
                              {isKtaRequired ? 'Wajib Diisi (Event Resmi)' : 'Tidak Wajib (Bisa Diabaikan)'}
                            </span>
                          </div>
                          <input 
                            type="text" 
                            required={isKtaRequired}
                            placeholder={isKtaRequired ? "CONTOH: KTA-2024-001 (WAJIB DIISI)" : "CONTOH: KTA-2024-001 ATAU NO KTA KLUB (BISA DIABAIKAN)"} 
                            value={formData.ktaNumber} 
                            onChange={e => setFormData({...formData, ktaNumber: e.target.value.toUpperCase()})} 
                            className={`w-full p-2.5 bg-slate-50 rounded-xl font-black italic border outline-none focus:border-arcus-red text-[11px] placeholder:font-normal placeholder:italic placeholder:text-slate-400 ${
                              isKtaRequired && !formData.ktaNumber.trim() ? 'border-amber-400' : 'border-slate-100'
                            }`} 
                          />
                        </div>
                      ) : (
                        <div className="md:col-span-2 p-3 bg-blue-50/70 rounded-xl border border-blue-100 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                            <div>
                              <p className="text-[9px] font-black text-blue-900 uppercase">Khusus Official / Pendamping Atlet</p>
                              <p className="text-[7.5px] font-bold text-blue-700">Tidak perlu mengisi nomor KTA (Keluarga/Official bebas KTA).</p>
                            </div>
                          </div>
                          <span className="text-[7.5px] font-black uppercase tracking-wider text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200 shrink-0">
                            Bebas KTA
                          </span>
                        </div>
                      )}
                      {formData.regType === 'ARCHER' && (
                        <div className="md:col-span-2 space-y-0.5">
                          <span className="text-[7.5px] font-black text-slate-700 uppercase ml-2 italic">Kategori</span>
                          <select required value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} className="w-full p-2.5 bg-slate-50 rounded-xl font-black italic border border-slate-100 outline-none appearance-none text-[11px]">
                            <option value="">PILIH KATEGORI</option>
                            {categories.map(cat => {
                              const count = getCategoryRegisteredCount(cat);
                              const quota = getCategoryQuota(cat);
                              const isFull = quota !== undefined && quota !== null && quota > 0 && count >= quota;
                              const label = getCategoryDisplayName(cat, event.settings?.categoryConfigs);
                              const quotaStr = quota !== undefined && quota !== null && quota > 0 
                                ? ` (Sisa Slot: ${quota - count}/${quota}${isFull ? ' - PENUH' : ''})` 
                                : '';
                              return (
                                <option key={cat} value={cat} disabled={isFull}>
                                  {label}{quotaStr}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}
                      <div className="md:col-span-2 flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                        <span className="text-[9px] font-black text-slate-600 uppercase tracking-widest mb-2">Foto Peserta (Untuk Kartu ID Card)</span>
                        <div className="flex items-center gap-4">
                          <div className="relative w-16 h-16 rounded-2xl bg-slate-200 border-2 border-white overflow-hidden shadow-md flex items-center justify-center text-slate-700 shrink-0">
                            {formData.photoUrl ? (
                              <img src={formData.photoUrl} alt="Preview" className="w-full h-full object-cover" />
                            ) : (
                              <Camera className="w-6 h-6" />
                            )}
                            {isUploadingPhoto && (
                              <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white">
                                <Loader2 className="w-4 h-4 animate-spin" />
                              </div>
                            )}
                          </div>
                          <div className="text-left">
                            <label className="cursor-pointer bg-slate-900 text-white hover:bg-arcus-red px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all inline-block">
                              {formData.photoUrl ? "Ganti Foto" : "Pilih Foto Anda"}
                              <input type="file" accept="image/*" onChange={(e) => handlePhotoChange(e, false)} className="hidden" />
                            </label>
                            <p className="text-[7.5px] font-bold text-slate-700 mt-1 uppercase">Sangat direkomendasikan rasio 3x4 atau pasfoto formal.</p>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="md:col-span-2 space-y-4 pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <h4 className="text-[10px] font-black text-slate-900 uppercase">Daftar Anggota Klub ({collectiveMembers.length})</h4>
                      </div>
                      
                      {collectiveMembers.length > 0 && (
                        <div className="space-y-2 max-h-40 overflow-y-auto pr-2">
                          {collectiveMembers.map((m, i) => (
                            <div key={i} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-slate-700">
                                  {m.photoUrl ? (
                                    <img src={m.photoUrl} alt="" className="w-full h-full object-cover" />
                                  ) : (
                                    <User className="w-4 h-4" />
                                  )}
                                </div>
                                <div className="text-left">
                                  <p className="text-[10px] font-black text-slate-900 uppercase italic">{m.name}</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <span className="text-[8px] font-bold text-slate-700 uppercase">{getCategoryDisplayName(m.category, event.settings?.categoryConfigs)}</span>
                                    {m.ktaNumber && (
                                      <span className="text-[7.5px] font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-100">
                                        KTA: {m.ktaNumber}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <button onClick={() => setCollectiveMembers(prev => prev.filter((_, idx) => idx !== i))} className="p-1.5 text-slate-300 hover:text-arcus-red transition-colors">
                                <AlertCircle className="w-4 h-4 rotate-45" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                        <p className="text-[8px] font-black text-slate-700 uppercase italic text-center">Tambah Anggota Baru</p>
                        <div className="grid grid-cols-1 gap-2">
                          <input type="text" placeholder="NAMA ANGGOTA" value={newMember.name} onChange={e => setNewMember({...newMember, name: e.target.value.toUpperCase()})} className="w-full p-2.5 bg-white rounded-xl font-black italic border border-slate-200 text-[10px]" />
                          
                          <select value={newMember.category} onChange={e => setNewMember({...newMember, category: e.target.value})} className="w-full p-2.5 bg-white rounded-xl font-black italic border border-slate-200 text-[10px]">
                            <option value="">PILIH KATEGORI</option>
                            {categories.map(cat => {
                              const count = getSimulatedCountForCategory(cat);
                              const quota = getCategoryQuota(cat);
                              const isFull = quota !== undefined && quota !== null && quota > 0 && count >= quota;
                              const label = getCategoryDisplayName(cat, event.settings?.categoryConfigs);
                              const quotaStr = quota !== undefined && quota !== null && quota > 0 
                                ? ` (Sisa Slot: ${quota - count}/${quota}${isFull ? ' - PENUH' : ''})` 
                                : '';
                              return (
                                <option key={cat} value={cat} disabled={isFull}>
                                  {label}{quotaStr}
                                </option>
                              );
                            })}
                            {!categories.includes(CategoryType.OFFICIAL as any) && (
                              <option value={CategoryType.OFFICIAL}>{CATEGORY_LABELS[CategoryType.OFFICIAL]}</option>
                            )}
                          </select>

                          {newMember.category === 'OFFICIAL' ? (
                            <div className="p-2.5 bg-blue-50/70 rounded-xl border border-blue-100 flex items-center justify-between">
                              <div className="flex items-center gap-1.5">
                                <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <div>
                                  <p className="text-[8.5px] font-black text-blue-900 uppercase">Khusus Official / Pendamping</p>
                                  <p className="text-[7.5px] font-bold text-blue-700">Tidak perlu mengisi nomor KTA.</p>
                                </div>
                              </div>
                              <span className="text-[7px] font-black uppercase tracking-wider text-blue-700 bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200 shrink-0">
                                Bebas KTA
                              </span>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[7.5px] font-black text-slate-700 uppercase italic">
                                  Nomor KTA {isKtaRequired && <span className="text-red-500 font-black">*</span>}
                                </span>
                                <span className={`text-[7px] font-bold px-1.5 py-0.2 rounded border uppercase tracking-wider ${
                                  isKtaRequired 
                                    ? 'text-red-700 bg-red-50 border-red-200 font-black' 
                                    : 'text-slate-500 bg-slate-100 border-slate-200'
                                }`}>
                                  {isKtaRequired ? 'Wajib (Atlet)' : 'Tidak Wajib / Opsional'}
                                </span>
                              </div>
                              <input 
                                type="text" 
                                placeholder={isKtaRequired ? "NOMOR KTA ATLET (WAJIB DIISI UNTUK EVENT RESMI)" : "NO KTA ATLET (BISA DIABAIKAN / LATBER)"} 
                                value={newMember.ktaNumber} 
                                onChange={e => setNewMember({...newMember, ktaNumber: e.target.value.toUpperCase()})} 
                                className={`w-full p-2.5 bg-white rounded-xl font-black italic border text-[10px] placeholder:font-normal placeholder:italic placeholder:text-slate-400 ${
                                  isKtaRequired && !newMember.ktaNumber.trim() ? 'border-amber-400' : 'border-slate-200'
                                }`} 
                              />
                            </div>
                          )}
                          
                          <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
                            <div className="w-10 h-10 rounded-xl bg-slate-100 overflow-hidden flex items-center justify-center text-slate-700 shrink-0">
                              {newMember.photoUrl ? (
                                <img src={newMember.photoUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <Camera className="w-4 h-4" />
                              )}
                            </div>
                            <div className="flex-1 text-left">
                              <label className="cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-[8px] font-black uppercase tracking-widest transition-all block text-center border border-slate-200">
                                {newMember.photoUrl ? "Ganti Foto Anggota" : "Unggah Foto Anggota"}
                                <input type="file" accept="image/*" onChange={(e) => handlePhotoChange(e, true)} className="hidden" />
                              </label>
                            </div>
                          </div>

                          <button 
                            type="button" 
                            onClick={() => {
                              if (!newMember.name || !newMember.category) {
                                toast.error("Isi nama dan kategori");
                                return;
                              }
                              if (isKtaRequired && newMember.category !== 'OFFICIAL' && (!newMember.ktaNumber || !newMember.ktaNumber.trim())) {
                                toast.error("Nomor KTA wajib diisi untuk atlet karena turnamen ini berstatus Event Resmi!");
                                return;
                              }
                              if (newMember.category !== 'OFFICIAL') {
                                const quota = getCategoryQuota(newMember.category);
                                if (quota !== undefined && quota !== null && quota > 0) {
                                  const simulatedCount = getSimulatedCountForCategory(newMember.category);
                                  if (simulatedCount >= quota) {
                                    toast.error(`Kategori ${getCategoryDisplayName(newMember.category, event.settings?.categoryConfigs)} sudah penuh (maksimal ${quota} pemanah).`);
                                    return;
                                  }
                                }
                              }
                              setCollectiveMembers([...collectiveMembers, { ...newMember }]);
                              setNewMember({ name: '', ktaNumber: '', category: '', photoUrl: '' });
                            }}
                            className="w-full py-2.5 bg-slate-900 text-white rounded-xl font-black uppercase text-[10px]"
                          >
                            TAMBAH KE DAFTAR
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {regMode === 'TEAM' && (
                    <div className="md:col-span-2 space-y-4 pt-4 border-t border-slate-100">
                      <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-[10px] font-black uppercase text-sky-950 tracking-wider">Pendaftaran Khusus Beregu (Team &amp; Mixed Team)</p>
                            <p className="text-[9px] font-semibold text-sky-800">Daftarkan 1 tim sekaligus beserta susunan pemanah.</p>
                          </div>
                          <span className="px-2 py-0.5 bg-sky-600 text-white rounded text-[8px] font-black uppercase">1x Biaya Tim</span>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[8px] font-black text-slate-700 uppercase ml-1">Pilih Nomor Beregu <span className="text-red-500">*</span></span>
                          <select
                            required
                            value={teamFormData.category}
                            onChange={e => handleSelectTeamCategory(e.target.value)}
                            className="w-full p-2.5 bg-white rounded-xl font-black italic border border-sky-200 outline-none text-[11px] text-slate-900"
                          >
                            <option value="">PILIH NOMOR BEREGU</option>
                            {teamCategories.map(cat => {
                              const count = getCategoryRegisteredCount(cat);
                              const quota = getCategoryQuota(cat);
                              const isFull = quota !== undefined && quota !== null && quota > 0 && count >= quota;
                              const label = getCategoryDisplayName(cat, event.settings?.categoryConfigs);
                              const fee = event.settings?.categoryConfigs?.[cat as CategoryType]?.registrationFee || 0;
                              const quotaStr = quota !== undefined && quota !== null && quota > 0
                                ? ` (Slot Tim: ${quota - count}/${quota}${isFull ? ' - PENUH' : ''})`
                                : '';
                              return (
                                <option key={cat} value={cat} disabled={isFull}>
                                  {label} — Rp {fee.toLocaleString()}{quotaStr}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {teamFormData.category && (
                          <div className="space-y-3 pt-1">
                            <div className="space-y-0.5">
                              <span className="text-[8px] font-black text-slate-700 uppercase ml-1">Nama Regu / Tim <span className="text-red-500">*</span></span>
                              <input
                                required
                                type="text"
                                placeholder="CONTOH: KLUB PANAHAN A / KOTA SLEMAN TIM 1"
                                value={teamFormData.teamName}
                                onChange={e => setTeamFormData(prev => ({ ...prev, teamName: e.target.value.toUpperCase() }))}
                                className="w-full p-2.5 bg-white rounded-xl font-black italic border border-sky-200 outline-none focus:border-sky-600 text-[11px]"
                              />
                            </div>

                            {(() => {
                              const cfg = event.settings?.categoryConfigs?.[teamFormData.category];
                              const fmt = getTeamMatchFormat(teamFormData.category, cfg) || 'TEAM_PUTRA';
                              const roster = getRequiredTeamRoster(fmt);
                              return (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between px-1">
                                    <span className="text-[8.5px] font-black uppercase text-slate-800">Susunan Anggota Regu:</span>
                                    <span className="text-[8px] font-bold text-sky-800">{roster.label}</span>
                                  </div>
                                  {teamFormData.members.map((member, mIdx) => (
                                    <div key={mIdx} className="p-3 bg-white rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <div className="space-y-0.5">
                                        <span className="text-[7.5px] font-black text-slate-600 uppercase">
                                          {roster.slots[mIdx]?.label || `Anggota ${mIdx + 1}`} <span className="text-red-500">*</span>
                                        </span>
                                        <input
                                          required
                                          type="text"
                                          placeholder="NAMA LENGKAP ATLET"
                                          value={member.name}
                                          onChange={e => {
                                            const val = e.target.value.toUpperCase();
                                            setTeamFormData(prev => ({
                                              ...prev,
                                              members: prev.members.map((item, idx) => idx === mIdx ? { ...item, name: val } : item)
                                            }));
                                          }}
                                          className="w-full p-2 bg-slate-50 rounded-lg font-black italic border border-slate-200 text-[10px] outline-none focus:border-sky-600"
                                        />
                                      </div>
                                      <div className="space-y-0.5">
                                        <span className="text-[7.5px] font-black text-slate-600 uppercase">
                                          Nomor KTA {isKtaRequired ? <span className="text-red-500">*</span> : '(Opsional)'}
                                        </span>
                                        <input
                                          type="text"
                                          required={isKtaRequired}
                                          placeholder={isKtaRequired ? 'WAJIB NOMOR KTA' : 'NO KTA (OPSIONAL)'}
                                          value={member.ktaNumber}
                                          onChange={e => {
                                            const val = e.target.value.toUpperCase();
                                            setTeamFormData(prev => ({
                                              ...prev,
                                              members: prev.members.map((item, idx) => idx === mIdx ? { ...item, ktaNumber: val } : item)
                                            }));
                                          }}
                                          className="w-full p-2 bg-slate-50 rounded-lg font-black italic border border-slate-200 text-[10px] outline-none focus:border-sky-600"
                                        />
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <button 
                  type="submit" 
                  disabled={
                    isRegistrationClosed ||
                    (regMode === 'COLLECTIVE' && collectiveMembers.length === 0) ||
                    (regMode === 'TEAM' && (!teamFormData.category || !teamFormData.teamName.trim() || teamFormData.members.some(m => !m.name.trim())))
                  } 
                  className={`w-full py-3.5 rounded-xl font-black uppercase tracking-widest transition-all shadow-lg active:scale-95 text-[10px] disabled:opacity-50 ${isRegistrationClosed ? 'bg-rose-600 hover:bg-rose-600 text-white cursor-not-allowed' : 'bg-slate-900 text-white hover:bg-arcus-red'}`}
                >
                  {isRegistrationClosed ? 'Pendaftaran Ditutup (Batas Waktu Lewat)' : 'Lanjut ke Pembayaran'}
                </button>
              </form>
            )}

            {step === 2 && (
              <div className="bg-white p-4 md:p-6 rounded-[2rem] shadow-xl space-y-5">
                {/* Rincian Biaya Pendaftaran */}
                <div className="bg-slate-50 border border-slate-200/60 rounded-2 relative p-4 md:p-5 space-y-3.5 rounded-2xl">
                  <div className="flex items-center gap-2 border-b border-dashed border-slate-200 pb-2.5">
                    <FileText className="w-4.5 h-4.5 text-slate-900" />
                    <h4 className="text-[10px] md:text-xs font-black text-slate-900 uppercase tracking-wider italic">Rincian Biaya Pembayaran</h4>
                  </div>

                  <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                    {regMode === 'INDIVIDUAL' ? (
                      <div className="flex items-start justify-between text-[11px] md:text-xs">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-800 leading-tight">{formData.name || 'Pendaftar'}</p>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-[8px] font-black text-slate-700 uppercase tracking-wider leading-none">
                              {formData.regType === 'OFFICIAL' ? 'OFFICIAL / PANITIA' : (formData.category ? (getCategoryDisplayName(formData.category, event.settings?.categoryConfigs)) : 'BELUM PILIH KATEGORI')}
                            </p>
                            {formData.ktaNumber && (
                              <span className="text-[7.5px] font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                KTA: {formData.ktaNumber}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right space-y-0.5">
                          <p className="font-extrabold text-slate-900">
                            Rp {((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ) : regMode === 'TEAM' ? (
                      <div className="flex items-start justify-between text-[11px] md:text-xs">
                        <div className="space-y-1">
                          <p className="font-black text-slate-900 uppercase leading-tight">{teamFormData.teamName || 'Regu Panahan'}</p>
                          <p className="text-[8px] font-black text-sky-800 uppercase tracking-wider leading-none">
                            {teamFormData.category ? getCategoryDisplayName(teamFormData.category, event.settings?.categoryConfigs) : 'BELUM PILIH NOMOR BEREGU'}
                          </p>
                          <p className="text-[9px] font-semibold text-slate-600">
                            Anggota: {teamFormData.members.map(m => m.name).filter(Boolean).join(', ')}
                          </p>
                        </div>
                        <div className="text-right space-y-0.5 shrink-0">
                          <p className="font-extrabold text-slate-900">
                            Rp {(event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ) : (
                      collectiveMembers.map((member, idx) => {
                        const regFee = (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) 
                          ? (event.settings?.officialFee || 0) 
                          : (event.settings?.categoryConfigs?.[member.category as CategoryType]?.registrationFee || 0);

                        return (
                          <div key={idx} className="flex items-start justify-between text-[11px] md:text-xs border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                            <div className="space-y-0.5">
                              <p className="font-bold text-slate-800 leading-tight">{member.name}</p>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-[8px] font-black text-slate-700 uppercase tracking-wider leading-none">
                                  {member.category === 'OFFICIAL' ? 'OFFICIAL / PANITIA' : (getCategoryDisplayName(member.category, event.settings?.categoryConfigs))}
                                </p>
                                {member.ktaNumber && (
                                  <span className="text-[7.5px] font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                                    KTA: {member.ktaNumber}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="text-right space-y-0.5">
                              <p className="font-extrabold text-slate-900">Rp {regFee.toLocaleString()}</p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-dashed border-slate-200 pt-2.5 space-y-1.5 text-[10px] md:text-xs">
                    <div className="flex justify-between items-center text-slate-800 font-bold">
                      <span>Total Biaya Pendaftaran:</span>
                      <span>
                        Rp {(() => {
                          if (regMode === 'INDIVIDUAL') {
                            return ((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0).toLocaleString();
                          } else if (regMode === 'TEAM') {
                            return (event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0).toLocaleString();
                          } else {
                            return collectiveMembers.reduce((sum, member) => {
                              const regFee = (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) 
                                ? (event.settings?.officialFee || 0) 
                                : (event.settings?.categoryConfigs?.[member.category as CategoryType]?.registrationFee || 0);
                              return sum + regFee;
                            }, 0).toLocaleString();
                          }
                        })()}
                      </span>
                    </div>

                    <div className="flex justify-between items-center border-t border-slate-200 pt-2 text-slate-900">
                      <span className="font-extrabold uppercase text-[9px] md:text-[10px] tracking-wide">TOTAL YANG HARUS DIBAYAR:</span>
                      <span className="font-black text-xs md:text-sm text-arcus-red font-mono italic">
                        Rp {(() => {
                          if (regMode === 'INDIVIDUAL') {
                            return ((formData.regType === 'OFFICIAL' ? event.settings?.officialFee : event.settings?.categoryConfigs?.[formData.category as CategoryType]?.registrationFee) || 0).toLocaleString();
                          } else if (regMode === 'TEAM') {
                            return (event.settings?.categoryConfigs?.[teamFormData.category as CategoryType]?.registrationFee || 0).toLocaleString();
                          } else {
                            return collectiveMembers.reduce((sum, member) => {
                              const regFee = (member.category === 'OFFICIAL' || member.category === CategoryType.OFFICIAL) 
                                ? (event.settings?.officialFee || 0) 
                                : (event.settings?.categoryConfigs?.[member.category as CategoryType]?.registrationFee || 0);
                              return sum + regFee;
                            }, 0).toLocaleString();
                          }
                        })()}
                      </span>
                    </div>
                  </div>
                </div>

                {isGatewayEnabled ? (
                  <div className="flex bg-slate-100 p-1 rounded-xl">
                    <button onClick={() => setFormData({...formData, paymentType: 'MANUAL'})} className={`flex-1 py-2.5 rounded-lg font-black text-[9px] transition-all ${formData.paymentType === 'MANUAL' ? 'bg-white text-slate-900 shadow-md' : 'text-slate-700'}`}>TRANSFER MANUAL</button>
                    <button onClick={() => setFormData({...formData, paymentType: 'GATEWAY'})} className={`flex-1 py-2.5 rounded-lg font-black text-[9px] transition-all ${formData.paymentType === 'GATEWAY' ? 'bg-arcus-red text-white shadow-md' : 'text-slate-700'}`}>PAYMENT GATEWAY</button>
                  </div>
                ) : (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-center space-y-2">
                    <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center mx-auto text-slate-700">
                      <Landmark className="w-5 h-5" />
                    </div>
                    <p className="text-[10px] font-black text-slate-900 uppercase italic">Pembayaran via Transfer Bank</p>
                    <p className="text-[8px] font-bold text-slate-700 uppercase leading-none">Pembayaran instan sedang tidak aktif untuk turnamen ini</p>
                  </div>
                )}

                {formData.paymentType === 'MANUAL' ? (
                  <div className="space-y-4">
                    <div className="text-center p-4 bg-slate-950 rounded-2xl text-white relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-3 opacity-10"><Landmark className="w-10 h-10" /></div>
                      <p className="text-[8px] font-black text-slate-800 uppercase tracking-widest">{activeMethod.provider}</p>
                      <p className="text-xl md:text-2xl font-black font-mono text-arcus-red my-0.5 tracking-widest italic">{activeMethod.accountNumber}</p>
                      <p className="text-[8px] font-bold text-white/70 uppercase italic leading-none">A/N {activeMethod.accountName}</p>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between px-2">
                        <p className="text-[8px] font-black text-slate-700 uppercase italic">Upload Bukti Transfer</p>
                        <p className="text-[6px] font-bold text-slate-600 uppercase italic">Simpan Otomatis ke Cloud</p>
                      </div>
                      <div className="relative group">
                        <input type="file" accept="image/*" onChange={handleFileChange} disabled={isUploadingProof} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-wait" />
                        <div className={`p-4 border-2 border-dashed rounded-xl transition-all flex flex-col items-center gap-2 ${formData.paymentProof ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                          {isUploadingProof ? (
                            <>
                              <Loader2 className="w-5 h-5 text-slate-700 animate-spin" />
                              <p className="text-[9px] font-black text-slate-700 uppercase">Mengunggah Bukti ke Storage...</p>
                            </>
                          ) : formData.paymentProof ? (
                            <>
                              <img src={formData.paymentProof} alt="Preview Bukti" className="h-20 w-auto max-w-full object-contain rounded-lg border border-emerald-300 shadow-xs bg-white" />
                              <div className="flex items-center gap-1.5">
                                <div className="p-1 bg-emerald-500 rounded-full text-white"><Check className="w-2.5 h-2.5" /></div>
                                <p className="text-[9px] font-black text-emerald-700 uppercase">Bukti Terunggah (Klik untuk Ganti)</p>
                              </div>
                            </>
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-slate-600" />
                              <p className="text-[9px] font-black text-slate-700 uppercase">Klik/Drag Bukti Transfer</p>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 bg-slate-950 rounded-2xl text-center space-y-2.5 relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-br from-arcus-red/10 to-transparent" />
                    <Zap className="w-8 h-8 text-arcus-red mx-auto animate-pulse relative z-10" />
                    <h3 className="text-lg font-black text-white uppercase italic relative z-10">Pembayaran Instan</h3>
                    <p className="text-white/80 text-[9px] italic relative z-10 tracking-tight">Portal pembayaran aman Midtrans.</p>
                  </div>
                )}

                <div className="flex items-start gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <input type="checkbox" id="terms" checked={agreedToTerms} onChange={e => setAgreedToTerms(e.target.checked)} className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-arcus-red focus:ring-arcus-red transition-all cursor-pointer" />
                  <label htmlFor="terms" className="text-[8.5px] text-slate-800 italic leading-snug cursor-pointer select-none">
                    Saya menyatakan data benar dan menyetujui seluruh <strong>Syarat & Ketentuan</strong> Arcus Archery.
                  </label>
                </div>

                <div className="flex gap-2">
                  <button onClick={() => setStep(1)} className="px-5 py-3.5 bg-slate-50 text-slate-700 rounded-xl font-black uppercase text-[10px] hover:bg-slate-100 transition-all">Kembali</button>
                  <button 
                    onClick={handleSubmit} 
                    disabled={isSubmitting || isUploadingProof || isUploadingPhoto || isRegistrationClosed} 
                    className={`flex-1 py-3.5 rounded-xl font-black uppercase text-[10px] transition-all shadow-lg active:scale-95 disabled:opacity-50 ${isRegistrationClosed ? 'bg-rose-600 hover:bg-rose-600 text-white cursor-not-allowed' : 'bg-arcus-red text-white hover:bg-red-600'}`}
                  >
                    {isUploadingProof || isUploadingPhoto ? 'Mengunggah Gambar...' : isSubmitting ? 'Memproses...' : isRegistrationClosed ? 'Batas Waktu Lewat' : 'Proses Pendaftaran'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      
      {activePaymentSession && (
        <div className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2rem] w-full max-w-md p-6 md:p-8 space-y-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-300">
            
            {/* Header */}
            <div className="text-center space-y-2">
              <div className="w-12 h-12 bg-rose-50 rounded-2xl flex items-center justify-center mx-auto text-rose-500">
                <CreditCard className="w-6 h-6 animate-pulse" />
              </div>
              <h3 className="text-xl font-black font-oswald uppercase italic tracking-tight text-slate-900">Portal Pembayaran Aman</h3>
              <p className="text-[10px] font-black uppercase text-slate-700 tracking-wider">Midtrans Gateway</p>
            </div>

            {/* Total Amount to Pay */}
            <div className="bg-rose-50 border border-rose-100 rounded-2xl p-5 text-center space-y-1.5 shadow-sm">
              <span className="text-[9px] font-black uppercase text-rose-500 tracking-widest">TOTAL YANG HARUS DIBAYAR</span>
              <p className="text-3xl font-black font-oswald text-rose-600 italic leading-none">
                Rp {activePaymentSession.registrations.reduce((sum, r) => sum + (r.totalPaid || 0), 0).toLocaleString()}
              </p>
            </div>

            {/* Info Box */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-slate-700 uppercase">Deteksi Sandbox / Sandbox Iframe</p>
                  <p className="text-[9px] font-medium text-slate-800 leading-normal">
                    Karena keterbatasan iFrame browser pada layar preview sandbox, popup Midtrans Snap dapat terhalang muat secara langsung. 
                    Klik tombol di bawah ini untuk membuka halaman pembayaran resmi secara mandiri.
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-700">ORDER ID:</span>
                <span className="font-extrabold text-slate-900">{activePaymentSession.orderId}</span>
              </div>
            </div>

            {/* Action Buttons – Multi-routing for Sandbox/WebView Iframe compatibility */}
            {activePaymentSession.redirectUrl && (
              <div className="space-y-2.5">
                {/* Method 1: Open in New Tab (Target Blank) */}
                <a 
                  href={activePaymentSession.redirectUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2.5 w-full py-4 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl font-black uppercase text-[11px] transition-all shadow-lg shadow-rose-600/20 group cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  <span>Metode 1: Buka di Tab Baru</span>
                </a>

                {/* Method 2: Same Window Redirect (Absolute Bypass for Popup Blockers) */}
                <button
                  onClick={() => {
                    toast.loading("Mengalihkan ke portal pembayaran Midtrans...");
                    setTimeout(() => {
                      window.location.href = activePaymentSession.redirectUrl;
                    }, 500);
                  }}
                  className="flex items-center justify-center gap-2.5 w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-black uppercase text-[11px] transition-all shadow-md group cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '3s' }} />
                  <span>Metode 2: Buka di Layar Ini (Rekomendasi HP)</span>
                </button>

                {/* Method 3: Copy URL manually */}
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(activePaymentSession.redirectUrl);
                    toast.success("Link pembayaran disalin! Silakan tempel (paste) di browser Anda.");
                  }}
                  className="flex items-center justify-center gap-2 w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold uppercase text-[10px] transition-all cursor-pointer"
                >
                  <span>Salin Link Pembayaran</span>
                </button>
              </div>
            )}

            {/* Simulated Block Check Status */}
            <div className="space-y-3 pt-2 text-center">
              <div className="flex items-center justify-center gap-2 text-slate-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="text-[10px] font-bold uppercase tracking-wider animate-pulse">Menghubungkan & Memantau Status...</span>
              </div>

              <div className="flex gap-2">
                <button 
                  onClick={() => checkPaymentStatus(false)}
                  disabled={isCheckingPayment}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-xl font-black uppercase text-[10px] transition-all flex items-center justify-center gap-2"
                >
                  <RefreshCw className={`w-3 h-3 ${isCheckingPayment ? 'animate-spin' : ''}`} />
                  {isCheckingPayment ? 'Memperbarui...' : 'Cek Status'}
                </button>

                <button 
                  onClick={async () => {
                    try {
                      setIsCheckingPayment(true);
                      const approvedRegs = activePaymentSession.registrations.map(r => ({
                        ...r,
                        status: RegistrationStatus.APPROVED,
                        paymentId: activePaymentSession.orderId
                      }));
                      await onRegister(approvedRegs);
                      setActivePaymentSession(null);
                      setStep(3);
                      toast.success("Simulasi Sukses: Pendaftaran telah disetujui!");
                    } catch (e) {
                      toast.error("Gagal melakukan simulasi pembayaran.");
                    } finally {
                      setIsCheckingPayment(false);
                    }
                  }}
                  className="flex-1 py-3 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-700 rounded-xl font-black uppercase text-[10px] transition-all"
                >
                  Simulasikan Sukses
                </button>
              </div>
            </div>

            {/* Cancel Button */}
            <div className="text-center pt-2">
              <button 
                onClick={() => {
                  setActivePaymentSession(null);
                  setIsSubmitting(false);
                }} 
                className="text-slate-700 hover:text-slate-600 text-[10px] font-black uppercase tracking-wider transition-all"
              >
                Batal & Kembali ke Pendaftaran
              </button>
            </div>

          </div>
        </div>
      )}

      {isSimulatingPayment && (
        <div className="fixed inset-0 z-[100] bg-slate-900/90 backdrop-blur flex items-center justify-center p-6">
          <div className="bg-white p-8 rounded-3xl w-full max-w-sm text-center space-y-6 shadow-2xl">
            <h3 className="text-2xl font-black font-oswald italic">SIMULASI PEMBAYARAN</h3>
            <img src={simulatedQR || ""} alt="QR" className="w-48 h-48 mx-auto border-4 border-slate-100 rounded-2xl" />
                  <button 
                    onClick={async () => {
                      try {
                        const evName = event.settings?.tournamentName || "Kejuaraan Panahan Tradisional";
                        const wordsList = evName.trim().split(/\s+/);
                        const abbrevPattern = wordsList
                          .map(word => {
                            const clean = word.replace(/[^a-zA-Z0-9]/g, '');
                            return clean ? clean[0].toUpperCase() : '';
                          })
                          .join('') || "ARC";
                        const simBaseCount = event.registrations?.length || 0;
                        const orderNum = simBaseCount + 1;
                        const simRegistrationNo = `${abbrevPattern}-${orderNum.toString().padStart(3, '0')}`;

                        const newReg = { 
                          id: 'sim_' + Date.now(), 
                          registrationNo: simRegistrationNo, 
                          name: formData.name || 'SIMULASI USER', 
                          email: formData.email, 
                          club: formData.club, 
                          region: formData.region.trim().toUpperCase(),
                          category: formData.category || 'UMUM', 
                          totalPaid: 0, 
                          platformFee: 0, 
                          status: RegistrationStatus.APPROVED, 
                          paymentType: 'GATEWAY' as const, 
                          timestamp: Date.now() 
                        };
                        await completeSimulation(newReg);
                      } catch (e) {
                        toast.error("Gagal simpan simulasi");
                      }
                    }} 
                    className="w-full py-4 bg-emerald-500 text-white rounded-xl font-black uppercase"
                  >
                    Berhasil (Mock)
                  </button>
            <button onClick={() => setIsSimulatingPayment(false)} className="text-slate-700 text-xs font-bold uppercase">Batal</button>
          </div>
        </div>
      )}

      {showInvoice && (
        <>
          {/* Onscreen Invoice Modal (hidden on print) */}
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto no-print animate-in fade-in duration-300">
            <div id="printable-invoice-container" className="bg-white rounded-[2rem] shadow-2xl w-full max-w-2xl p-6 md:p-8 space-y-6 relative border border-slate-100 max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
              {renderInvoiceContent()}

              {/* Action Buttons */}
              <div className="flex gap-2.5 justify-end border-t border-slate-100 pt-5 no-print">
                <button 
                  onClick={() => setShowInvoice(false)} 
                  className="px-5 py-3 bg-slate-100 text-slate-800 rounded-xl font-bold uppercase text-[10px] hover:bg-slate-200 transition-all"
                >
                  Tutup
                </button>
                <button 
                  onClick={() => {
                    document.body.classList.add('printing-active');
                    setTimeout(() => window.print(), 80);
                  }} 
                  className="px-5 py-3 bg-slate-900 text-white rounded-xl font-black uppercase text-[10px] hover:bg-arcus-red transition-all flex items-center gap-2 shadow-lg animate-pulse"
                >
                  <Printer className="w-3.5 h-3.5" /> CETAK / SIMPAN BUKTI
                </button>
              </div>
            </div>
          </div>

          {/* Pure Print Portal in document.body (Only visible on browser print) */}
          {typeof document !== 'undefined' && createPortal(
            <div className="print-area-portal">
              <div className="w-full bg-white flex flex-col items-center justify-start pt-6 px-4">
                <div className="bg-white rounded-2xl border-2 border-slate-900 w-full max-w-2xl p-6 space-y-6 text-slate-900 shadow-none">
                  {renderInvoiceContent()}
                </div>
              </div>
            </div>,
            document.body
          )}
        </>
      )}

      {/* Payment Error Diagnostic Modal */}
      {paymentErrorDetail && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center mb-5 mx-auto">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <h3 className="text-lg font-black text-slate-900 text-center uppercase tracking-tight mb-2">
              {paymentErrorDetail.title}
            </h3>

            <div className="bg-red-50/70 border border-red-100 rounded-2xl p-4 mb-5 text-left">
              <p className="text-xs text-red-900 font-bold leading-relaxed">
                {paymentErrorDetail.message}
              </p>
            </div>

            {paymentErrorDetail.isAuthError ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 mb-6 text-left space-y-2">
                <p className="text-[11px] font-black uppercase text-slate-700">Langkah Memperbaiki Koneksi Midtrans:</p>
                <ol className="text-[10px] text-slate-600 space-y-1.5 list-decimal pl-4 font-medium">
                  <li>Buka <strong>Midtrans Sandbox Dashboard</strong> (<code>dashboard.sandbox.midtrans.com</code>).</li>
                  <li>Buka menu <strong>Settings &gt; Access Keys</strong>.</li>
                  <li>Salin <strong>Server Key</strong> (diawali dengan <code className="bg-slate-200 px-1 rounded">SB-Mid-server-</code>) dan <strong>Client Key</strong> (<code className="bg-slate-200 px-1 rounded">SB-Mid-client-</code>).</li>
                  <li>Buka <strong>Super Admin Panel &gt; Tab Pengaturan Master &gt; Konfigurasi Payment Gateway</strong> di ARCUS.</li>
                  <li>Tempelkan Server Key &amp; Client Key, lalu klik <strong>"Tes Koneksi Midtrans"</strong> dan klik <strong>"Simpan Perubahan"</strong>.</li>
                </ol>
              </div>
            ) : (
              <p className="text-[11px] text-slate-800 text-center mb-6">
                Silakan coba lagi beberapa saat lagi atau pilih metode <strong>Transfer Manual</strong> untuk melanjutkan pendaftaran.
              </p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setPaymentErrorDetail(null)}
                className="flex-1 py-3.5 bg-slate-900 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-2xl transition-all shadow-lg"
              >
                Saya Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Participant E-Ticket & Barcode Modal */}
      {showTicketModal && (
        <ParticipantTicketModal
          isOpen={showTicketModal}
          onClose={() => setShowTicketModal(false)}
          tournamentName={event.settings?.tournamentName}
          tournamentDate={event.settings?.eventDate}
          tournamentLocation={event.settings?.location}
          mapsUrl={event.settings?.mapsUrl}
          logoUrl={event.settings?.logoUrl}
          secondaryLogoUrl={event.settings?.secondaryLogoUrl}
          clubLogoUrl={event.settings?.clubLogoUrl}
          participants={(() => {
            if (recentRegistrations.length > 0) {
              return recentRegistrations.map(r => ({
                id: r.id,
                name: r.name,
                club: r.club || formData.club,
                category: r.category,
                registrationNo: r.registrationNo || r.id,
                status: r.status,
                ktaNumber: r.ktaNumber
              }));
            }
            if (regMode === 'INDIVIDUAL') {
              return [{
                id: `reg_${Date.now()}`,
                name: formData.name || 'Peserta',
                club: formData.club || 'Umum',
                category: formData.regType === 'OFFICIAL' ? 'OFFICIAL' : formData.category,
                registrationNo: `REG-${Date.now().toString().slice(-6)}`,
                status: RegistrationStatus.PENDING,
                ktaNumber: formData.ktaNumber
              }];
            }
            if (regMode === 'TEAM') {
              return [{
                id: `reg_tm_${Date.now()}`,
                name: teamFormData.teamName || 'Regu',
                club: formData.club || 'Umum',
                category: teamFormData.category,
                registrationNo: `REG-TM-${Date.now().toString().slice(-6)}`,
                status: RegistrationStatus.PENDING,
                ktaNumber: teamFormData.members.map(m => m.ktaNumber).filter(Boolean).join(', ')
              }];
            }
            return collectiveMembers.map((m, idx) => ({
              id: `reg_${Date.now()}_${idx}`,
              name: m.name,
              club: formData.club || 'Umum',
              category: m.category,
              registrationNo: `REG-${Date.now().toString().slice(-6)}-${idx + 1}`,
              status: RegistrationStatus.PENDING,
              ktaNumber: m.ktaNumber
            }));
          })()}
          onOpenInvoice={() => setShowInvoice(true)}
        />
      )}
    </div>
  );
}
