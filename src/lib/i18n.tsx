import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Globe, Check, X } from 'lucide-react';

export type AppLanguage = 'id' | 'en' | 'ms';

export const LANGUAGE_STORAGE_KEY = 'arcus_app_language';

export const SUPPORTED_LANGUAGES: { code: AppLanguage; short: string; label: string; nativeLabel: string }[] = [
  { code: 'id', short: 'ID', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia' },
  { code: 'en', short: 'EN', label: 'English', nativeLabel: 'English' },
  { code: 'ms', short: 'MS', label: 'Malay', nativeLabel: 'Bahasa Melayu' }
];

type TranslationDict = Record<string, string>;

const DICTIONARIES: Record<AppLanguage, TranslationDict> = {
  id: {
    // Common
    'common.back': 'Kembali',
    'common.close': 'Tutup',
    'common.save': 'Simpan',
    'common.reset': 'Reset',
    'common.refresh': 'Segarkan Data',
    'common.refreshing': 'Memperbarui...',
    'common.syncing': 'Menyinkronkan...',
    'common.search': 'Cari',
    'common.all': 'Semua',
    'common.print': 'Cetak',
    'common.exportExcel': 'Ekspor Excel',
    'common.csv': 'CSV',
    'common.active': 'Aktif',
    'common.pending': 'Pending',
    'common.verified': 'Terverifikasi',
    'common.waiting': 'Menunggu',
    'common.rejected': 'Ditolak',
    'common.processing': 'Proses',
    'common.language': 'Bahasa',
    'common.openMap': 'Lihat Peta',
    'common.tba': 'TBA',

    // Landing Page
    'nav.events': 'Event',
    'nav.features': 'Fitur',
    'nav.timer': 'Timer Turnamen',
    'nav.scorerAccess': 'Akses Scorer',
    'nav.dashboard': 'Dashboard',
    'nav.loginOrganizer': 'Login Panitia',
    'nav.myDashboard': 'Dashboard Saya',
    'nav.logout': 'Keluar',
    'nav.mobileEvents': 'Event Terkini',
    'nav.mobileFeatures': 'Fitur Sistem',

    'hero.badge': 'SISTEM SCORING PANAHAN DIGITAL',
    'hero.title1': 'REVOLUSI',
    'hero.title2': 'SCORING PANAHAN',
    'hero.subtitle': 'Platform manajemen turnamen panahan modern & tradisional. Scoring real-time, manajemen peserta, dan publikasi hasil dalam satu jangkauan.',
    'hero.scorerBtn': 'AKSES SCORER',
    'hero.exploreBtn': 'JELAJAHI EVENT',

    'events.boardLabel': 'PAPAN TURNAMEN',
    'events.activeTitle': 'EVENT AKTIF',
    'events.updatedAt': 'DATA DIPERBARUI',
    'events.grid': 'Grid',
    'events.calendar': 'Kalender',
    'events.subtitle': 'Menampilkan turnamen terbaru yang diaktivasi oleh penyelenggara.',
    'events.searchPlaceholder': 'Cari nama event, lokasi, atau ID turnamen...',
    'events.showingCount': 'Menampilkan {shown} dari {total} Event',
    'events.notFoundTitle': 'Turnamen Tidak Ditemukan',
    'events.notFoundDesc': 'Tidak ada event yang cocok dengan pencarian "{query}". Silakan coba kata kunci nama atau lokasi lain.',
    'events.resetSearch': 'Reset Pencarian',
    'events.finishedBadge': 'EVENT SELESAI',
    'events.closedBadge': 'PENDAFTARAN DITUTUP',
    'events.openBadge': 'TERBUKA',
    'events.upcomingBadge': 'SEGERA HADIR',
    'events.liveBadge': 'BERLANGSUNG',
    'events.regFinished': 'Event Telah Selesai',
    'events.regClosed': 'Pendaftaran Ditutup',
    'events.regOpen': 'Pendaftaran Dibuka',
    'events.endedAt': 'Pelaksanaan Berakhir',
    'events.until': 'Hingga',
    'events.deadline': 'Batas Akhir',
    'events.registeredCount': '{count} ARCHER TERDAFTAR',
    'events.locationWait': 'Lokasi Menunggu Update',
    'events.datePending': 'Tanggal Pending',
    'events.viewFinalResults': 'LIHAT HASIL AKHIR & JUARA',
    'events.registerNow': 'DAFTAR SEKARANG',
    'events.participantsBtn': 'DAFTAR PESERTA',
    'events.detailsBtn': 'SELENGKAPNYA',
    'events.liveScoreBtn': 'LIVE SCORE',
    'events.shareBtn': 'BAGIKAN TURNAMEN',
    'events.showLess': 'TAMPILKAN LEBIH SEDIKIT (6 EVENT)',
    'events.showAll': 'LIHAT SEMUA EVENT ({total} TURNAMEN)',
    'events.noPublicTitle': 'Tidak ada Turnamen Publik',
    'events.noPublicDesc': 'Saat ini belum ada turnamen aktif yang tersedia untuk publik. Turnamen baru akan muncul di sini setelah diaktivasi oleh penyelenggara melalui Dashboard.',
    'events.checkUpdate': 'Cek Update',
    'events.checking': 'Mencari...',
    'events.createTournament': 'Buat Turnamen',

    'features.kicker': 'KAPABILITAS UTAMA',
    'features.title': 'FITUR UNGGULAN',
    'features.f1Title': 'MOBILE SCORING',
    'features.f1Desc': 'Input skor langsung dari perangkat wasit tanpa kertas.',
    'features.f2Title': 'LIVE BOARD',
    'features.f2Desc': 'Tampilkan skor real-time ke layar besar atau publik.',
    'features.f3Title': 'CATEGORIES',
    'features.f3Desc': 'Sesuaikan kategori & regulasi sesuai kebutuhan.',
    'features.f4Title': 'AUTO STATS',
    'features.f4Desc': 'Statistik akurasi & penentuan juara otomatis.',
    'features.f5Title': 'ELIMINATION',
    'features.f5Desc': 'Manajemen bracket eliminasi otomatis kualifikasi.',
    'features.f6Title': 'PUBLIC PORTAL',
    'features.f6Desc': 'Pendaftaran & hasil web yang mudah diakses.',

    'cta.title1': 'MULAI',
    'cta.title2': 'LEVELING',
    'cta.title3': 'TURNAMEN ANDA',
    'cta.subtitle': 'Bergabunglah dengan ratusan klub panahan yang telah menggunakan Arcus Digital.',
    'cta.button': 'DAFTAR SEKARANG',

    'footer.nav': 'NAVIGASI SISTEM',
    'footer.company': 'PERUSAHAAN',
    'footer.about': 'Tentang Kami',
    'footer.privacy': 'Kebijakan Privasi',
    'footer.terms': 'Syarat & Ketentuan',
    'footer.top': 'Kembali ke Atas',
    'footer.addressLabel': 'ALAMAT PENGEMBANG',

    // Auth & Scorer Login
    'auth.loginTitle': 'Admin Login',
    'auth.registerTitle': 'Daftar Akun',
    'auth.fullName': 'Nama Lengkap / Organisasi',
    'auth.whatsapp': 'Nomor WhatsApp',
    'auth.email': 'Alamat Email',
    'auth.password': 'Kata Sandi',
    'auth.confirmPassword': 'Konfirmasi Kata Sandi',
    'auth.forgotPassword': 'Lupa Password?',
    'auth.signIn': 'Masuk',
    'auth.signUp': 'Daftar Sekarang',
    'auth.processing': 'Memproses...',
    'auth.or': 'Atau',
    'auth.google': 'Lanjutkan dengan Google',
    'auth.noAccount': 'Belum punya akun? Daftar gratis',
    'auth.haveAccount': 'Sudah punya akun? Silakan Login',

    'scorer.title': 'Akses Tim Lapangan',
    'scorer.subtitle': 'Masukkan kode akses 4-digit yang diberikan oleh panitia.',
    'scorer.savedSession': 'Sesi Tersimpan di HP Ini',
    'scorer.switchAccount': 'Ganti Akun',
    'scorer.continue': 'Lanjutkan',
    'scorer.codeLabel': 'Kode Akses (4 Digit)',
    'scorer.allTargets': 'Semua Bantalan',
    'scorer.targetLabel': 'Bantalan',
    'scorer.enterTerminal': 'Buka Terminal Skor',

    // Member Dashboard
    'member.hello': 'Halo, {name}!',
    'member.subtitle': 'Dashboard manajemen turnamen ARCUS.',
    'member.systemSettings': 'PENGATURAN SISTEM',
    'member.cloudSynced': 'Cloud Tersinkron',
    'member.lastSync': 'Terakhir',
    'member.practiceBtn': 'LATIHAN',
    'member.newTournamentBtn': 'TURNAMEN BARU',
    'member.contactSuperAdmin': 'HUBUNGI SUPER ADMIN',

    // Admin Panel
    'admin.titleConfig': 'KONFIGURASI',
    'admin.titleControl': 'KONTROL',
    'admin.unsaved': 'BELUM DISIMPAN',
    'admin.supportActive': 'BANTUAN AKTIF',
    'admin.financeBtn': 'KEUANGAN & BUKTI',
    'admin.financeShort': 'BUKTI',
    'admin.shareBtn': 'BAGIKAN',
    'admin.bigScreen': 'MODE LAYAR BESAR',
    'admin.saveBtn': 'SIMPAN',
    'admin.saveConfig': 'KONFIGURASI',
    'admin.savedToast': 'Pengaturan Berhasil Disimpan',
    'admin.tab.info': 'INFO EVENT',
    'admin.tab.categories': 'KATEGORI',
    'admin.tab.rundown': 'RUNDOWN',
    'admin.tab.participants': 'PESERTA',
    'admin.tab.scoring': 'INPUT SKOR',
    'admin.tab.certsCards': 'E-SERTIFIKAT & KARTU PESERTA',
    'admin.tab.payment': 'PEMBAYARAN',
    'admin.tab.committee': 'PANITIA',
    'admin.tab.sponsorship': 'SPONSORSHIP',
    'admin.tab.timer': 'ARCHERY TIMER',
    'admin.scoringTitle': 'Pusat Penilaian & Rekapitulasi Skor',
    'admin.certsTitle': 'Menu E-Sertifikat & Kartu Peserta',
    'admin.certsSubtitle': 'Dokumen Resmi Turnamen',

    // Event Info
    'info.title': 'Informasi Event',
    'info.register': 'Daftar',
    'info.date': 'Tanggal',
    'info.time': 'Waktu',
    'info.location': 'Lokasi',
    'info.champions': 'Daftar Juara Tiap Kategori',
    'info.officialPodium': 'Hasil Podium Resmi Turnamen',
    'info.medalStandings': 'Klasemen Medali (Daerah / Klub)',
    'info.categories': 'Kategori Lomba',
    'info.noCategories': 'Belum Ada Kategori Lomba',
    'info.rundown': 'Rundown & Jadwal Tanding',
    'info.participantsList': 'Daftar Peserta',
    'info.viewAll': 'Lihat Semua',
    'info.totalParticipants': 'Total Peserta',
    'info.registeredArchers': 'Atlet Terdaftar',
    'info.liveScoreboardBtn': 'Lihat Live Scoreboard',
    'info.entryListBtn': 'Lihat Daftar Peserta',

    // Registration
    'reg.title': 'REGISTRASI',
    'reg.participantsBtn': 'PESERTA',
    'reg.stepBiodata': 'BIODATA',
    'reg.stepPayment': 'PEMBAYARAN',
    'reg.modeIndividual': 'INDIVIDU',
    'reg.modeCollective': 'KOLEKTIF (KLUB)',
    'reg.modeTeam': 'BEREGU (TEAM)',
    'reg.clubName': 'Nama Klub',
    'reg.regionName': 'Nama Daerah (Kota/Kab/Prov)',
    'reg.contactEmail': 'Email Kontak',
    'reg.managerWa': 'Nomor WA Pengurus',
    'reg.successTitle': 'BERHASIL!',
    'reg.saveTicketBtn': 'SIMPAN TIKET / BARCODE HP',
    'reg.downloadInvoiceBtn': 'UNDUH / CETAK INVOICE + BARCODE',
    'reg.checkParticipantsBtn': 'CEK DAFTAR PESERTA',
    'reg.backHomeBtn': 'KEMBALI KE BERANDA',
    'reg.registerAnotherBtn': 'DAFTAR PESERTA LAIN',

    // Entry List
    'entry.title': 'Daftar Peserta',
    'entry.archersTab': 'Daftar Atlet',
    'entry.officialsTab': 'Daftar Official',
    'entry.searchArcher': 'Cari nama atlet, klub, atau daerah...',
    'entry.searchOfficial': 'Cari nama official, klub, atau daerah...',
    'entry.archerLabel': 'Atlet',
    'entry.officialLabel': 'Official',

    // Live Scoreboard
    'live.closeTv': 'Tutup Mode TV',
    'live.realtimeMonitor': 'MONITOR REAL-TIME',
    'live.medals': 'Medali',
    'live.tabRanking': 'RANKING',
    'live.tabElimination': 'ELIMINASI / ADUAN',
    'live.titleQual': 'LIVE SCORE',
    'live.titleElim': 'BABAK ELIMINASI',
    'live.qualification': 'KUALIFIKASI',
    'live.searchPlaceholder': 'Cari nama pemanah, klub, daerah, atau bantalan...',
    'live.teamMembers': 'Anggota Tim',
    'live.endDetail': 'Detail Rambahan',
    'live.noEndData': 'Belum ada data rambahan',
    'live.noArcherFound': 'Pemanah Tidak Ditemukan',
    'live.waitingScores': 'Menunggu Data Skor',
    'live.elimStagesTitle': 'Tahapan Eliminasi Sesuai Pengaturan Panitia',

    // Elimination & Results & Medals
    'elim.title': 'Manajemen Bagan Eliminasi & Shoot-Off',
    'elim.warningTitle': 'PERINGATAN SHOOT-OFF ({count} Match Imbang)',
    'elim.warningDesc': 'Ditemukan nilai seri pada babak aduan! Wajib lakukan tembakan Shoot-Off untuk penentuan pemenang.',
    'elim.alarmBtn': 'Bunyikan Alarm',
    'elim.sheetsBtn': 'Lembar Aduan Fisik',
    'elim.printReportBtn': 'Cetak Laporan Resmi',
    'elim.syncSeeds': 'Sinkronkan Peringkat',
    'elim.compactMode': 'Mode Ringkas',
    'elim.resetBracket': 'Reset Bagan',
    'elim.rank1': 'Juara 1',
    'elim.rank2': 'Juara 2',
    'elim.rank3': 'Juara 3',
    'elim.rank4': 'Juara 4',

    'results.title': 'Hasil Lomba',
    'results.medalStandings': 'KLASEMEN MEDALI',
    'results.printReport': 'CETAK LAPORAN RESMI',
    'results.matchStageTitle': 'Babak Pertandingan',
    'results.matchStageDesc': 'Tampilkan hasil berdasarkan babak (Kualifikasi/Eliminasi)',
    'results.fullLeaderboard': 'Leaderboard Lengkap',
    'results.winner': 'Juara 1',
    'results.silver': 'Perak',
    'results.bronze': 'Perunggu',

    'medals.title': 'Klasemen Medali & Juara Umum',

    // Scoring & Timer
    'scoring.target': 'Bantalan',
    'scoring.quickSave': 'Simpan 1-Klik',
    'scoring.verifyMode': 'Verifikasi',
    'scoring.officer': 'Petugas',
    'scoring.quickTerminal': 'Terminal Skor Cepat',
    'timer.title': 'Archery Timer & Shooting Clock',
    'timer.desc': 'Akses aplikasi Timer Turnamen Resmi pada tab baru untuk memproyeksikan waktu tembak atlet ke layar TV bantalan atau proyektor lapangan.',
    'timer.openBtn': 'Buka Timer Turnamen Resmi',
    'timer.step1': '01. Pengaturan Dual Monitor',
    'timer.step1Desc': 'Luncurkan timer di tab baru, lalu arahkan tab tersebut ke layar monitor kedua atau proyektor bantalan agar terlihat jelas oleh seluruh atlet di garis tembak.',
    'timer.step2': '02. Tampilan Layar Penuh',
    'timer.step2Desc': 'Membuka aplikasi timer di tab penuh memastikan kontrol official dan pemanggilan shooter berjalan lancar tanpa terhalang batasan iframe browser.'
  },

  en: {
    // Common
    'common.back': 'Back',
    'common.close': 'Close',
    'common.save': 'Save',
    'common.reset': 'Reset',
    'common.refresh': 'Refresh Data',
    'common.refreshing': 'Updating...',
    'common.syncing': 'Syncing...',
    'common.search': 'Search',
    'common.all': 'All',
    'common.print': 'Print',
    'common.exportExcel': 'Export Excel',
    'common.csv': 'CSV',
    'common.active': 'Active',
    'common.pending': 'Pending',
    'common.verified': 'Verified',
    'common.waiting': 'Waiting',
    'common.rejected': 'Rejected',
    'common.processing': 'Processing',
    'common.language': 'Language',
    'common.openMap': 'View Map',
    'common.tba': 'TBA',

    // Landing Page
    'nav.events': 'Events',
    'nav.features': 'Features',
    'nav.timer': 'Archery Timer',
    'nav.scorerAccess': 'Scorer Access',
    'nav.dashboard': 'Dashboard',
    'nav.loginOrganizer': 'Organizer Login',
    'nav.myDashboard': 'My Dashboard',
    'nav.logout': 'Logout',
    'nav.mobileEvents': 'Active Events',
    'nav.mobileFeatures': 'System Features',

    'hero.badge': 'DIGITAL ARCHERY SCORING SYSTEM',
    'hero.title1': 'ARCHERY',
    'hero.title2': 'SCORING EVOLUTION',
    'hero.subtitle': 'Modern & traditional archery tournament management platform. Real-time scoring, participant administration, and live publication in one workspace.',
    'hero.scorerBtn': 'SCORER ACCESS',
    'hero.exploreBtn': 'EXPLORE EVENTS',

    'events.boardLabel': 'TOURNAMENT BOARD',
    'events.activeTitle': 'ACTIVE EVENTS',
    'events.updatedAt': 'LAST UPDATED',
    'events.grid': 'Grid',
    'events.calendar': 'Calendar',
    'events.subtitle': 'Showing active tournaments published by organizers.',
    'events.searchPlaceholder': 'Search tournament name, venue, or event ID...',
    'events.showingCount': 'Showing {shown} of {total} Events',
    'events.notFoundTitle': 'No Tournaments Found',
    'events.notFoundDesc': 'No events matched your search "{query}". Please try a different name or venue keyword.',
    'events.resetSearch': 'Reset Search',
    'events.finishedBadge': 'COMPLETED',
    'events.closedBadge': 'REGISTRATION CLOSED',
    'events.openBadge': 'OPEN',
    'events.upcomingBadge': 'COMING SOON',
    'events.liveBadge': 'LIVE NOW',
    'events.regFinished': 'Tournament Completed',
    'events.regClosed': 'Registration Closed',
    'events.regOpen': 'Registration Open',
    'events.endedAt': 'Event Concluded',
    'events.until': 'Until',
    'events.deadline': 'Deadline',
    'events.registeredCount': '{count} REGISTERED ARCHERS',
    'events.locationWait': 'Venue Pending Update',
    'events.datePending': 'Date Pending',
    'events.viewFinalResults': 'VIEW FINAL RESULTS & PODIUM',
    'events.registerNow': 'REGISTER NOW',
    'events.participantsBtn': 'PARTICIPANT LIST',
    'events.detailsBtn': 'EVENT INFO',
    'events.liveScoreBtn': 'LIVE SCORE',
    'events.shareBtn': 'SHARE TOURNAMENT',
    'events.showLess': 'SHOW FEWER (6 EVENTS)',
    'events.showAll': 'VIEW ALL EVENTS ({total} TOURNAMENTS)',
    'events.noPublicTitle': 'No Public Tournaments',
    'events.noPublicDesc': 'There are currently no active public tournaments. New tournaments appear here once activated by an organizer in the Dashboard.',
    'events.checkUpdate': 'Check Updates',
    'events.checking': 'Checking...',
    'events.createTournament': 'Create Tournament',

    'features.kicker': 'CORE CAPABILITIES',
    'features.title': 'KEY FEATURES',
    'features.f1Title': 'MOBILE SCORING',
    'features.f1Desc': 'Paperless arrow-by-arrow entry straight from field devices.',
    'features.f2Title': 'LIVE BOARD',
    'features.f2Desc': 'Broadcast live rankings & brackets to arena screens and fans.',
    'features.f3Title': 'CATEGORIES',
    'features.f3Desc': 'Configure World Archery or Traditional bow divisions & rules.',
    'features.f4Title': 'AUTO STATS',
    'features.f4Desc': 'Instant accuracy breakdowns, tie-breakers, and medal tables.',
    'features.f5Title': 'ELIMINATION',
    'features.f5Desc': 'Automated head-to-head brackets seeded from qualification.',
    'features.f6Title': 'PUBLIC PORTAL',
    'features.f6Desc': 'Seamless online registration, e-tickets, and live results.',

    'cta.title1': 'ELEVATE',
    'cta.title2': 'EVERY ARROW',
    'cta.title3': 'AT YOUR EVENT',
    'cta.subtitle': 'Trusted by archery clubs and tournament organizers across the region.',
    'cta.button': 'GET STARTED',

    'footer.nav': 'SYSTEM NAVIGATION',
    'footer.company': 'ORGANIZATION',
    'footer.about': 'About Us',
    'footer.privacy': 'Privacy Policy',
    'footer.terms': 'Terms & Conditions',
    'footer.top': 'Back to Top',
    'footer.addressLabel': 'DEVELOPER LOCATION',

    // Auth & Scorer Login
    'auth.loginTitle': 'Admin Login',
    'auth.registerTitle': 'Create Account',
    'auth.fullName': 'Full Name / Organization',
    'auth.whatsapp': 'WhatsApp Number',
    'auth.email': 'Email Address',
    'auth.password': 'Password',
    'auth.confirmPassword': 'Confirm Password',
    'auth.forgotPassword': 'Forgot Password?',
    'auth.signIn': 'Sign In',
    'auth.signUp': 'Register Now',
    'auth.processing': 'Processing...',
    'auth.or': 'Or',
    'auth.google': 'Continue with Google',
    'auth.noAccount': 'Need an organizer account? Sign up free',
    'auth.haveAccount': 'Already have an account? Sign in',

    'scorer.title': 'Field Team Access',
    'scorer.subtitle': 'Enter the 4-digit access PIN assigned by the tournament committee.',
    'scorer.savedSession': 'Saved Session on This Device',
    'scorer.switchAccount': 'Switch Account',
    'scorer.continue': 'Continue',
    'scorer.codeLabel': 'Access PIN (4 Digits)',
    'scorer.allTargets': 'All Targets',
    'scorer.targetLabel': 'Target',
    'scorer.enterTerminal': 'Open Scoring Terminal',

    // Member Dashboard
    'member.hello': 'Hello, {name}!',
    'member.subtitle': 'ARCUS tournament management dashboard.',
    'member.systemSettings': 'SYSTEM SETTINGS',
    'member.cloudSynced': 'Cloud Synced',
    'member.lastSync': 'Last',
    'member.practiceBtn': 'PRACTICE',
    'member.newTournamentBtn': 'NEW TOURNAMENT',
    'member.contactSuperAdmin': 'CONTACT SUPER ADMIN',

    // Admin Panel
    'admin.titleConfig': 'CONFIGURATION',
    'admin.titleControl': 'CONTROL',
    'admin.unsaved': 'UNSAVED',
    'admin.supportActive': 'SUPPORT ACTIVE',
    'admin.financeBtn': 'FINANCE & PROOFS',
    'admin.financeShort': 'FINANCE',
    'admin.shareBtn': 'SHARE',
    'admin.bigScreen': 'BIG SCREEN MODE',
    'admin.saveBtn': 'SAVE',
    'admin.saveConfig': 'SETTINGS',
    'admin.savedToast': 'Settings Saved Successfully',
    'admin.tab.info': 'EVENT INFO',
    'admin.tab.categories': 'CATEGORIES',
    'admin.tab.rundown': 'SCHEDULE',
    'admin.tab.participants': 'PARTICIPANTS',
    'admin.tab.scoring': 'SCORING DESK',
    'admin.tab.certsCards': 'E-CERTIFICATES & ID CARDS',
    'admin.tab.payment': 'PAYMENTS',
    'admin.tab.committee': 'STAFF & SCORERS',
    'admin.tab.sponsorship': 'SPONSORSHIP',
    'admin.tab.timer': 'ARCHERY TIMER',
    'admin.scoringTitle': 'Scoring & Score Audit Center',
    'admin.certsTitle': 'E-Certificates & Participant ID Cards',
    'admin.certsSubtitle': 'Official Tournament Documents',

    // Event Info
    'info.title': 'Event Information',
    'info.register': 'Register',
    'info.date': 'Date',
    'info.time': 'Time',
    'info.location': 'Venue',
    'info.champions': 'Category Champions',
    'info.officialPodium': 'Official Tournament Podium',
    'info.medalStandings': 'Medal Standings (Region / Club)',
    'info.categories': 'Competition Categories',
    'info.noCategories': 'No Categories Configured Yet',
    'info.rundown': 'Schedule & Rundown',
    'info.participantsList': 'Participant List',
    'info.viewAll': 'View All',
    'info.totalParticipants': 'Total Participants',
    'info.registeredArchers': 'Registered Archers',
    'info.liveScoreboardBtn': 'Open Live Scoreboard',
    'info.entryListBtn': 'View Participant List',

    // Registration
    'reg.title': 'REGISTRATION',
    'reg.participantsBtn': 'PARTICIPANTS',
    'reg.stepBiodata': 'DETAILS',
    'reg.stepPayment': 'PAYMENT',
    'reg.modeIndividual': 'INDIVIDUAL',
    'reg.modeCollective': 'CLUB BATCH',
    'reg.modeTeam': 'TEAM EVENT',
    'reg.clubName': 'Club Name',
    'reg.regionName': 'Region (City / Province)',
    'reg.contactEmail': 'Contact Email',
    'reg.managerWa': 'Manager WhatsApp',
    'reg.successTitle': 'CONFIRMED!',
    'reg.saveTicketBtn': 'SAVE MOBILE TICKET / BARCODE',
    'reg.downloadInvoiceBtn': 'DOWNLOAD / PRINT INVOICE + BARCODE',
    'reg.checkParticipantsBtn': 'VIEW PARTICIPANT LIST',
    'reg.backHomeBtn': 'BACK TO HOME',
    'reg.registerAnotherBtn': 'REGISTER ANOTHER ARCHER',

    // Entry List
    'entry.title': 'Participant List',
    'entry.archersTab': 'Archers',
    'entry.officialsTab': 'Officials',
    'entry.searchArcher': 'Search archer name, club, or region...',
    'entry.searchOfficial': 'Search official name, club, or region...',
    'entry.archerLabel': 'Archers',
    'entry.officialLabel': 'Officials',

    // Live Scoreboard
    'live.closeTv': 'Close TV Mode',
    'live.realtimeMonitor': 'REAL-TIME MONITOR',
    'live.medals': 'Medals',
    'live.tabRanking': 'RANKING',
    'live.tabElimination': 'ELIMINATION / BRACKET',
    'live.titleQual': 'LIVE SCORE',
    'live.titleElim': 'ELIMINATION BRACKET',
    'live.qualification': 'QUALIFICATION',
    'live.searchPlaceholder': 'Search archer, club, region, or target...',
    'live.teamMembers': 'Team Roster',
    'live.endDetail': 'End Breakdown',
    'live.noEndData': 'No end scores recorded yet',
    'live.noArcherFound': 'No Archers Found',
    'live.waitingScores': 'Waiting for Scores',
    'live.elimStagesTitle': 'Elimination Stages Per Tournament Settings',

    // Elimination & Results & Medals
    'elim.title': 'Elimination Bracket & Shoot-Off Control',
    'elim.warningTitle': 'SHOOT-OFF REQUIRED ({count} Tied Match)',
    'elim.warningDesc': 'Tied score detected in elimination! Perform a Shoot-Off arrow to determine the match winner.',
    'elim.alarmBtn': 'Sound Alarm',
    'elim.sheetsBtn': 'Match Scorecards',
    'elim.printReportBtn': 'Print Official Report',
    'elim.syncSeeds': 'Sync Seeds',
    'elim.compactMode': 'Compact Mode',
    'elim.resetBracket': 'Reset Bracket',
    'elim.rank1': '1st Place (Gold)',
    'elim.rank2': '2nd Place (Silver)',
    'elim.rank3': '3rd Place (Bronze)',
    'elim.rank4': '4th Place',

    'results.title': 'Tournament Results',
    'results.medalStandings': 'MEDAL STANDINGS',
    'results.printReport': 'PRINT OFFICIAL REPORT',
    'results.matchStageTitle': 'Competition Rounds',
    'results.matchStageDesc': 'Display standings by stage (Qualification / Elimination)',
    'results.fullLeaderboard': 'Full Leaderboard',
    'results.winner': 'Winner',
    'results.silver': 'Silver',
    'results.bronze': 'Bronze',

    'medals.title': 'Medal Standings & Overall Champion',

    // Scoring & Timer
    'scoring.target': 'Target',
    'scoring.quickSave': '1-Tap Save',
    'scoring.verifyMode': 'Verify',
    'scoring.officer': 'Scorer',
    'scoring.quickTerminal': 'Field Score Terminal',
    'timer.title': 'Archery Timer & Shooting Clock',
    'timer.desc': 'Launch the official Tournament Timer in a separate tab to project shooting countdowns onto field monitors or arena screens.',
    'timer.openBtn': 'Open Official Tournament Timer',
    'timer.step1': '01. Dual Monitor Setup',
    'timer.step1Desc': 'Open the timer in a new browser tab and drag it onto a secondary monitor or projector facing the shooting line.',
    'timer.step2': '02. Fullscreen Display',
    'timer.step2Desc': 'Running the timer in a dedicated full tab guarantees smooth official controls and audio alerts without browser iframe limits.'
  },

  ms: {
    // Common
    'common.back': 'Kembali',
    'common.close': 'Tutup',
    'common.save': 'Simpan',
    'common.reset': 'Tetapkan Semula',
    'common.refresh': 'Segar Semula',
    'common.refreshing': 'Mengemas kini...',
    'common.syncing': 'Menyegerak...',
    'common.search': 'Cari',
    'common.all': 'Semua',
    'common.print': 'Cetak',
    'common.exportExcel': 'Eksport Excel',
    'common.csv': 'CSV',
    'common.active': 'Aktif',
    'common.pending': 'Menunggu',
    'common.verified': 'Disahkan',
    'common.waiting': 'Menunggu',
    'common.rejected': 'Ditolak',
    'common.processing': 'Proses',
    'common.language': 'Bahasa',
    'common.openMap': 'Lihat Peta',
    'common.tba': 'TBA',

    // Landing Page
    'nav.events': 'Acara',
    'nav.features': 'Ciri-ciri',
    'nav.timer': 'Pemasa Kejohanan',
    'nav.scorerAccess': 'Akses Pengadil',
    'nav.dashboard': 'Papan Pemuka',
    'nav.loginOrganizer': 'Log Masuk Penganjur',
    'nav.myDashboard': 'Papan Pemuka Saya',
    'nav.logout': 'Log Keluar',
    'nav.mobileEvents': 'Acara Terkini',
    'nav.mobileFeatures': 'Ciri Sistem',

    'hero.badge': 'SISTEM PEMARKAHAN MEMANAH DIGITAL',
    'hero.title1': 'REVOLUSI',
    'hero.title2': 'SKOR MEMANAH',
    'hero.subtitle': 'Platform pengurusan kejohanan memanah moden & tradisional. Pemarkahan masa nyata, pengurusan peserta, dan siaran keputusan secara langsung.',
    'hero.scorerBtn': 'AKSES PENGADIL',
    'hero.exploreBtn': 'TEROKA ACARA',

    'events.boardLabel': 'PAPAN KEJOHANAN',
    'events.activeTitle': 'ACARA AKTIF',
    'events.updatedAt': 'DIKEMAS KINI',
    'events.grid': 'Grid',
    'events.calendar': 'Kalendar',
    'events.subtitle': 'Memaparkan kejohanan terkini yang diaktifkan oleh penganjur.',
    'events.searchPlaceholder': 'Cari nama kejohanan, lokasi, atau ID acara...',
    'events.showingCount': 'Memaparkan {shown} daripada {total} Acara',
    'events.notFoundTitle': 'Kejohanan Tidak Ditemui',
    'events.notFoundDesc': 'Tiada acara yang sepadan dengan carian "{query}". Sila cuba kata kunci nama atau lokasi lain.',
    'events.resetSearch': 'Tetapkan Semula Carian',
    'events.finishedBadge': 'TAMAT',
    'events.closedBadge': 'PENDAFTARAN DITUTUP',
    'events.openBadge': 'DIBUKA',
    'events.upcomingBadge': 'AKAN DATANG',
    'events.liveBadge': 'SEDANG BERLANGSUNG',
    'events.regFinished': 'Kejohanan Telah Tamat',
    'events.regClosed': 'Pendaftaran Ditutup',
    'events.regOpen': 'Pendaftaran Dibuka',
    'events.endedAt': 'Acara Tamat',
    'events.until': 'Hingga',
    'events.deadline': 'Tarikh Tutup',
    'events.registeredCount': '{count} PEMANAH BERDAFTAR',
    'events.locationWait': 'Lokasi Menunggu Kemas Kini',
    'events.datePending': 'Tarikh Belum Ditetapkan',
    'events.viewFinalResults': 'LIHAT KEPUTUSAN & PEMENANG',
    'events.registerNow': 'DAFTAR SEKARANG',
    'events.participantsBtn': 'SENARAI PESERTA',
    'events.detailsBtn': 'MAKLUMAT LANJUT',
    'events.liveScoreBtn': 'SKOR LANGSUNG',
    'events.shareBtn': 'KONGSI KEJOHANAN',
    'events.showLess': 'PAPAR SEDIKIT SAHAJA (6 ACARA)',
    'events.showAll': 'LIHAT SEMUA ACARA ({total} KEJOHANAN)',
    'events.noPublicTitle': 'Tiada Kejohanan Awam',
    'events.noPublicDesc': 'Tiada kejohanan aktif buat masa ini. Kejohanan baharu akan dipaparkan di sini selepas diaktifkan oleh penganjur.',
    'events.checkUpdate': 'Semak Kemas Kini',
    'events.checking': 'Menyemak...',
    'events.createTournament': 'Cipta Kejohanan',

    'features.kicker': 'KEUPAYAAN TERAS',
    'features.title': 'CIRI UTAMA',
    'features.f1Title': 'SKOR MUDAH ALIH',
    'features.f1Desc': 'Kemasukan skor anak panah terus dari peranti pengadil di lapangan.',
    'features.f2Title': 'PAPAN LANGSUNG',
    'features.f2Desc': 'Paparkan kedudukan & carta kalah mati secara masa nyata.',
    'features.f3Title': 'KATEGORI',
    'features.f3Desc': 'Tetapkan kategori World Archery atau memanah tradisional.',
    'features.f4Title': 'STATISTIK AUTO',
    'features.f4Desc': 'Pengiraan ketepatan, seri (tie-break), dan jadual pingat automatik.',
    'features.f5Title': 'KALAH MATI',
    'features.f5Desc': 'Carta pusingan penyingkiran dijana terus daripada pusingan kelayakan.',
    'features.f6Title': 'PORTAL AWAM',
    'features.f6Desc': 'Pendaftaran dalam talian, tiket QR, dan keputusan web pantas.',

    'cta.title1': 'TINGKATKAN',
    'cta.title2': 'MUTU',
    'cta.title3': 'KEJOHANAN ANDA',
    'cta.subtitle': 'Sertai kelab memanah dan penganjur yang mempercayai Arcus Digital.',
    'cta.button': 'DAFTAR SEKARANG',

    'footer.nav': 'NAVIGASI SISTEM',
    'footer.company': 'ORGANISASI',
    'footer.about': 'Tentang Kami',
    'footer.privacy': 'Dasar Privasi',
    'footer.terms': 'Terma & Syarat',
    'footer.top': 'Kembali ke Atas',
    'footer.addressLabel': 'LOKASI PEMBANGUN',

    // Auth & Scorer Login
    'auth.loginTitle': 'Log Masuk Admin',
    'auth.registerTitle': 'Daftar Akaun',
    'auth.fullName': 'Nama Penuh / Kelab',
    'auth.whatsapp': 'Nombor WhatsApp',
    'auth.email': 'Alamat E-mel',
    'auth.password': 'Kata Laluan',
    'auth.confirmPassword': 'Sahkan Kata Laluan',
    'auth.forgotPassword': 'Lupa Kata Laluan?',
    'auth.signIn': 'Log Masuk',
    'auth.signUp': 'Daftar Sekarang',
    'auth.processing': 'Memproses...',
    'auth.or': 'Atau',
    'auth.google': 'Teruskan dengan Google',
    'auth.noAccount': 'Belum ada akaun? Daftar percuma',
    'auth.haveAccount': 'Sudah ada akaun? Sila Log Masuk',

    'scorer.title': 'Akses Petugas Lapangan',
    'scorer.subtitle': 'Masukkan kod akses 4-digit yang diberikan oleh penganjur.',
    'scorer.savedSession': 'Sesi Tersimpan di Peranti Ini',
    'scorer.switchAccount': 'Tukar Akaun',
    'scorer.continue': 'Teruskan',
    'scorer.codeLabel': 'Kod Akses (4 Digit)',
    'scorer.allTargets': 'Semua Sasaran',
    'scorer.targetLabel': 'Sasaran',
    'scorer.enterTerminal': 'Buka Terminal Skor',

    // Member Dashboard
    'member.hello': 'Hai, {name}!',
    'member.subtitle': 'Papan pemuka pengurusan kejohanan ARCUS.',
    'member.systemSettings': 'TETAPAN SISTEM',
    'member.cloudSynced': 'Awan Disegerak',
    'member.lastSync': 'Terkini',
    'member.practiceBtn': 'LATIHAN',
    'member.newTournamentBtn': 'KEJOHANAN BAHARU',
    'member.contactSuperAdmin': 'HUBUNGI SUPER ADMIN',

    // Admin Panel
    'admin.titleConfig': 'KONFIGURASI',
    'admin.titleControl': 'KAWALAN',
    'admin.unsaved': 'BELUM DISIMPAN',
    'admin.supportActive': 'BANTUAN AKTIF',
    'admin.financeBtn': 'KEWANGAN & RESIT',
    'admin.financeShort': 'RESIT',
    'admin.shareBtn': 'KONGSI',
    'admin.bigScreen': 'MOD SKRIN BESAR',
    'admin.saveBtn': 'SIMPAN',
    'admin.saveConfig': 'TETAPAN',
    'admin.savedToast': 'Tetapan Berjaya Disimpan',
    'admin.tab.info': 'INFO ACARA',
    'admin.tab.categories': 'KATEGORI',
    'admin.tab.rundown': 'JADUAL',
    'admin.tab.participants': 'PESERTA',
    'admin.tab.scoring': 'INPUT SKOR',
    'admin.tab.certsCards': 'E-SIJIL & KAD PESERTA',
    'admin.tab.payment': 'PEMBAYARAN',
    'admin.tab.committee': 'URUS SETIA',
    'admin.tab.sponsorship': 'TAJAAN',
    'admin.tab.timer': 'ARCHERY TIMER',
    'admin.scoringTitle': 'Pusat Pemarkahan & Semakan Skor',
    'admin.certsTitle': 'Menu E-Sijil & Kad Peserta',
    'admin.certsSubtitle': 'Dokumen Rasmi Kejohanan',

    // Event Info
    'info.title': 'Maklumat Acara',
    'info.register': 'Daftar',
    'info.date': 'Tarikh',
    'info.time': 'Masa',
    'info.location': 'Lokasi',
    'info.champions': 'Senarai Juara Setiap Kategori',
    'info.officialPodium': 'Keputusan Podium Rasmi Kejohanan',
    'info.medalStandings': 'Kedudukan Pingat (Negeri / Kelab)',
    'info.categories': 'Kategori Pertandingan',
    'info.noCategories': 'Tiada Kategori Ditetapkan',
    'info.rundown': 'Atur Cara & Jadual',
    'info.participantsList': 'Senarai Peserta',
    'info.viewAll': 'Lihat Semua',
    'info.totalParticipants': 'Jumlah Peserta',
    'info.registeredArchers': 'Pemanah Berdaftar',
    'info.liveScoreboardBtn': 'Lihat Skor Langsung',
    'info.entryListBtn': 'Lihat Senarai Peserta',

    // Registration
    'reg.title': 'PENDAFTARAN',
    'reg.participantsBtn': 'PESERTA',
    'reg.stepBiodata': 'BIODATA',
    'reg.stepPayment': 'PEMBAYARAN',
    'reg.modeIndividual': 'INDIVIDU',
    'reg.modeCollective': 'BERKUMPULAN (KELAB)',
    'reg.modeTeam': 'BERPASUKAN (TEAM)',
    'reg.clubName': 'Nama Kelab',
    'reg.regionName': 'Negeri / Daerah',
    'reg.contactEmail': 'E-mel Perhubungan',
    'reg.managerWa': 'Nombor WA Pengurus',
    'reg.successTitle': 'BERJAYA!',
    'reg.saveTicketBtn': 'SIMPAN TIKET / KOD BAR',
    'reg.downloadInvoiceBtn': 'MUAT TURUN / CETAK INVOIS + KOD BAR',
    'reg.checkParticipantsBtn': 'SEMAK SENARAI PESERTA',
    'reg.backHomeBtn': 'KEMBALI KE LAMAN UTAMA',
    'reg.registerAnotherBtn': 'DAFTAR PESERTA LAIN',

    // Entry List
    'entry.title': 'Senarai Peserta',
    'entry.archersTab': 'Senarai Pemanah',
    'entry.officialsTab': 'Senarai Pegawai',
    'entry.searchArcher': 'Cari nama pemanah, kelab, atau daerah...',
    'entry.searchOfficial': 'Cari nama pegawai, kelab, atau daerah...',
    'entry.archerLabel': 'Pemanah',
    'entry.officialLabel': 'Pegawai',

    // Live Scoreboard
    'live.closeTv': 'Tutup Mod TV',
    'live.realtimeMonitor': 'PANTAUAN MASA NYATA',
    'live.medals': 'Pingat',
    'live.tabRanking': 'KEDUDUKAN',
    'live.tabElimination': 'KALAH MATI / ADUAN',
    'live.titleQual': 'SKOR LANGSUNG',
    'live.titleElim': 'PUSINGAN KALAH MATI',
    'live.qualification': 'KELAYAKAN',
    'live.searchPlaceholder': 'Cari nama pemanah, kelab, daerah, atau sasaran...',
    'live.teamMembers': 'Ahli Pasukan',
    'live.endDetail': 'Perincian End',
    'live.noEndData': 'Tiada data markah end lagi',
    'live.noArcherFound': 'Pemanah Tidak Ditemui',
    'live.waitingScores': 'Menunggu Data Skor',
    'live.elimStagesTitle': 'Peringkat Kalah Mati Mengikut Tetapan Penganjur',

    // Elimination & Results & Medals
    'elim.title': 'Pengurusan Carta Kalah Mati & Shoot-Off',
    'elim.warningTitle': 'AMARAN SHOOT-OFF ({count} Perlawanan Seri)',
    'elim.warningDesc': 'Skor seri dikesan pada pusingan kalah mati! Lakukan panahan Shoot-Off untuk menentukan pemenang.',
    'elim.alarmBtn': 'Bunyikan Penggera',
    'elim.sheetsBtn': 'Kertas Skor Aduan',
    'elim.printReportBtn': 'Cetak Laporan Rasmi',
    'elim.syncSeeds': 'Segerak Kedudukan',
    'elim.compactMode': 'Mod Padat',
    'elim.resetBracket': 'Tetap Semula Carta',
    'elim.rank1': 'Juara 1',
    'elim.rank2': 'Naib Juara',
    'elim.rank3': 'Tempat ke-3',
    'elim.rank4': 'Tempat ke-4',

    'results.title': 'Keputusan Kejohanan',
    'results.medalStandings': 'KEDUDUKAN PINGAT',
    'results.printReport': 'CETAK LAPORAN RASMI',
    'results.matchStageTitle': 'Peringkat Pertandingan',
    'results.matchStageDesc': 'Papar keputusan mengikut pusingan (Kelayakan/Kalah Mati)',
    'results.fullLeaderboard': 'Kedudukan Penuh',
    'results.winner': 'Juara',
    'results.silver': 'Perak',
    'results.bronze': 'Gangsa',

    'medals.title': 'Kedudukan Pingat & Juara Keseluruhan',

    // Scoring & Timer
    'scoring.target': 'Sasaran',
    'scoring.quickSave': 'Simpan 1-Klik',
    'scoring.verifyMode': 'Pengesahan',
    'scoring.officer': 'Petugas',
    'scoring.quickTerminal': 'Terminal Skor Lapangan',
    'timer.title': 'Archery Timer & Shooting Clock',
    'timer.desc': 'Buka aplikasi Pemasa Kejohanan Rasmi dalam tab baharu untuk memancarkan kiraan masa ke skrin atau projektor lapangan.',
    'timer.openBtn': 'Buka Pemasa Kejohanan Rasmi',
    'timer.step1': '01. Tetapan Dwi Skrin',
    'timer.step1Desc': 'Lancarkan pemasa dalam tab baharu dan seret ke monitor kedua atau projektor agar jelas dilihat oleh semua pemanah.',
    'timer.step2': '02. Paparan Skrin Penuh',
    'timer.step2Desc': 'Menjalankan pemasa dalam tab penuh memastikan kawalan urus setia dan isyarat bunyi berjalan lancar tanpa sekatan pelayar.'
  }
};

export interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'id',
  setLang: () => {},
  t: (key) => DICTIONARIES.id[key] || key
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === 'id' || saved === 'en' || saved === 'ms') {
        return saved;
      }
    } catch {}
    return 'id';
  });

  useEffect(() => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      document.documentElement.lang = lang;
    } catch {}
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      let text = DICTIONARIES[lang]?.[key] ?? DICTIONARIES.id[key] ?? key;
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        });
      }
      return text;
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useTranslation(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function getActiveLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'id' || saved === 'en' || saved === 'ms') {
      return saved;
    }
  } catch {}
  return 'id';
}

const LANGUAGE_FLAGS: Record<AppLanguage, string> = {
  id: '🇮🇩',
  en: '🇬🇧',
  ms: '🇲🇾',
};

export const LandingLanguagePrompt: React.FC = () => {
  const { lang, setLang } = useTranslation();
  const PROMPT_SESSION_KEY = 'arcus_lang_prompt_dismissed';
  const DURATION_MS = 15000;

  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(PROMPT_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [isClosing, setIsClosing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const remainingRef = useRef<number>(DURATION_MS);
  const startedAtRef = useRef<number | null>(null);

  const dismiss = useCallback(() => {
    setIsClosing(true);
    try {
      sessionStorage.setItem(PROMPT_SESSION_KEY, '1');
    } catch {}
    setTimeout(() => {
      setVisible(false);
    }, 250);
  }, []);

  useEffect(() => {
    if (!visible || isPaused || isClosing) return;

    startedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      dismiss();
    }, Math.max(0, remainingRef.current));

    return () => {
      clearTimeout(timer);
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(
          0,
          remainingRef.current - (Date.now() - startedAtRef.current)
        );
        startedAtRef.current = null;
      }
    };
  }, [visible, isPaused, isClosing, dismiss]);

  useEffect(() => {
    if (!visible || isClosing) return;
    const handleScroll = () => {
      if (window.scrollY > 280) {
        dismiss();
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [visible, isClosing, dismiss]);

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Language selection banner"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className={`fixed top-[86px] left-1/2 -translate-x-1/2 z-[95] w-[calc(100vw-2rem)] max-w-2xl bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-xl overflow-hidden transition-all duration-250 ${
        isClosing
          ? 'opacity-0 -translate-y-2 pointer-events-none'
          : 'opacity-100 translate-y-0 animate-in fade-in slide-in-from-top-3 duration-300'
      }`}
    >
      <div className="px-3.5 py-2.5 sm:px-4 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Globe className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight truncate">
                Pilih Bahasa / Language
              </p>
              <p className="text-[10px] text-slate-500 leading-tight hidden sm:block">
                Bahasa tampilan website
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={dismiss}
            aria-label="Close language banner"
            className="sm:hidden p-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
          {SUPPORTED_LANGUAGES.map((item) => {
            const isActive = lang === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLang(item.code);
                  dismiss();
                }}
                className={`flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all border cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <span aria-hidden="true" className="text-xs leading-none">
                  {LANGUAGE_FLAGS[item.code]}
                </span>
                <span>{item.nativeLabel}</span>
                {isActive && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
              </button>
            );
          })}

          <button
            type="button"
            onClick={dismiss}
            aria-label="Close language banner"
            className="hidden sm:flex p-1.5 ml-0.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const FooterLanguageSelector: React.FC = () => {
  const { lang, setLang, t } = useTranslation();

  return (
    <div className="inline-flex items-center gap-2 text-slate-700">
      <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      <label htmlFor="arcus-footer-lang" className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
        {t('common.language')}:
      </label>
      <select
        id="arcus-footer-lang"
        value={lang}
        onChange={(e) => setLang(e.target.value as AppLanguage)}
        className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-slate-900 transition-colors cursor-pointer"
      >
        {SUPPORTED_LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  );
};

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark' | 'compact';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'light',
  className = ''
}) => {
  const { lang, setLang, t } = useTranslation();

  const wrapperClass =
    variant === 'dark'
      ? 'inline-flex items-center bg-white/10 border border-white/15 rounded-lg p-0.5 text-white'
      : 'inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 text-slate-700';

  return (
    <div
      className={`${wrapperClass} ${className}`}
      role="group"
      aria-label={t('common.language')}
      title={t('common.language')}
    >
      {SUPPORTED_LANGUAGES.map((item) => {
        const isActive = lang === item.code;
        const activeClass =
          variant === 'dark'
            ? 'bg-white text-slate-900 shadow-xs'
            : 'bg-slate-900 text-white shadow-xs';
        const inactiveClass =
          variant === 'dark'
            ? 'text-slate-200 hover:text-white hover:bg-white/10'
            : 'text-slate-600 hover:text-slate-900';

        return (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            aria-pressed={isActive}
            title={item.nativeLabel}
            className={`${
              variant === 'compact' ? 'px-1.5 py-1 text-[9px]' : 'px-2 py-1 text-[10px]'
            } font-black uppercase tracking-wider rounded-md transition-all cursor-pointer ${
              isActive ? activeClass : inactiveClass
            }`}
          >
            {item.short}
          </button>
        );
      })}
    </div>
  );
};
