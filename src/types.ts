export enum UserRole {
  ADMIN = 'ADMIN',
  ORGANIZER = 'ORGANIZER',
  JUDGE = 'JUDGE',
  SCORER = 'SCORER',
  PARTICIPANT = 'PARTICIPANT',
  SUPERADMIN = 'SUPERADMIN',
  MASTER_ADMIN = 'MASTER_ADMIN'
}

export enum CategoryType {
  U9_PUTRA = 'U9_PUTRA',
  U9_PUTRI = 'U9_PUTRI',
  U12_PUTRA = 'U12_PUTRA',
  U12_PUTRI = 'U12_PUTRI',
  U15_PUTRA = 'U15_PUTRA',
  U15_PUTRI = 'U15_PUTRI',
  U18_PUTRA = 'U18_PUTRA',
  U18_PUTRI = 'U18_PUTRI',
  ADULT_PUTRA = 'ADULT_PUTRA',
  ADULT_PUTRI = 'ADULT_PUTRI',
  OFFICIAL = 'OFFICIAL'
}

export enum PaymentType {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  GATEWAY = 'GATEWAY'
}

export enum TargetType {
  FACE_122 = 'FACE_122',
  FACE_80 = 'FACE_80',
  FACE_60 = 'FACE_60',
  FACE_40 = 'FACE_40',
  FACE_3X20 = 'FACE_3X20',
  FACE_5_RING = 'FACE_5_RING',
  FACE_MEGA_MENDUNG = 'FACE_MEGA_MENDUNG',
  STANDARD = 'STANDARD',
  PUTA = 'PUTA',
  TRADITIONAL_6_RING = 'TRADITIONAL_6_RING',
  TRADITIONAL_PUTA = 'TRADITIONAL_PUTA',
  BANDUL_JEMPARING = 'BANDUL_JEMPARING',
  HBA_TARGET = 'HBA_TARGET',
  HBA_ABILASA_7_5M = 'HBA_ABILASA_7_5M',
  HBA_ABILASA_10M = 'HBA_ABILASA_10M',
  HBA_SUPER_SEMAR = 'HBA_SUPER_SEMAR'
}

export interface User {
  id: string;
  email: string;
  name: string;
  password?: string;
  isOrganizer?: boolean;
  isSuperAdmin?: boolean;
  isVerified?: boolean;
  club?: string;
  phone?: string;
  role?: UserRole;
  photoURL?: string;
}

export interface PromoCode {
  id: string;
  code: string; // e.g. "INTERNAL2025", uppercase
  discountType: 'FREE_EVENT' | 'PERCENTAGE' | 'FIXED_AMOUNT'; // FREE_EVENT = bebas biaya platform 100%
  discountValue?: number; // e.g. 50 (%) or Rp 5.000
  description?: string; // e.g. "Promo Khusus Klub Fespati Daerah"
  isActive: boolean;
  maxUses?: number; // 0 or undefined for unlimited
  usedCount: number;
  expiryDate?: string; // ISO date string (YYYY-MM-DD)
  createdAt: number;
}

export interface GlobalSettings {
  feeAdult: number;
  feeKids: number;
  maintenanceMode: boolean;
  contactSupport: string;
  bankProvider: string;
  bankAccountNumber: string;
  bankAccountName: string;
  dataRetentionDays: number;
  practiceRetentionDays: number;
  paymentGatewayEnabled?: boolean;
  paymentGatewayProvider: 'NONE' | 'MIDTRANS' | 'XENDIT' | 'STRIPE';
  paymentGatewayIsProduction: boolean;
  paymentGatewayServerKey?: string;
  paymentGatewayClientKey?: string;
  platformFeePercentage: number;
  productionUrl?: string;
  superAdminEmail?: string;
  notifyOnTournamentCreated?: boolean;
  promoCodes?: PromoCode[];
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
  timestamp: number;
  read: boolean;
  recipientId?: string;
  senderId?: string;
}

export interface ScoreEntry {
  archerId: string;
  targetNo?: number;
  position?: string;
  wave?: number;
  scores?: number[];
  total: number;
  hits?: number;
  bulls?: number;
  timestamp?: number;
  scorerId?: string;
  sessionId?: string | number;
  endIndex?: number;
  count6?: number;
  count5?: number;
  arrows?: (number | "X")[];
  lastUpdated?: number;
  isDeleted?: boolean;
  // Optional HBA (Horseback Archery) run evaluation metrics
  runTimeSec?: number;
  targetPoints?: number;
  timeBonus?: number;
  overtimePenalty?: number;
  multiHitBonus?: number;
  gaitPenalty?: number;
  gaitFaultCount?: number;
  isDisqualifiedRun?: boolean;
  // Optional Jemparing Bandul metrics
  moloCount?: number;
  awakCount?: number;
  sandangBonus?: number;
}

export interface ScoreLog {
  id: string;
  archerId: string;
  oldScores?: number[];
  newScores?: number[];
  timestamp: number;
  reason: string;
  adminId?: string;
  sessionId?: string | number;
  oldTotal?: number;
  newTotal?: number;
  operatorName?: string;
  endIndex?: number;
}

export enum RegistrationStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CONFIRMED = 'CONFIRMED'
}

export interface ParticipantRegistration {
  id: string;
  registrationNo?: string;
  ktaNumber?: string; // No KTA (Kartu Tanda Anggota) Klub / Induk Organisasi
  name: string;
  email: string;
  phone?: string;
  club: string;
  region?: string;
  category: string;
  status: RegistrationStatus;
  paymentProof?: string;
  paymentProofUrl?: string;
  photoUrl?: string;
  timestamp?: number;
  totalPaid?: number;
  platformFee?: number;
  paymentType?: string;
  regType?: 'ARCHER' | 'OFFICIAL';
  _syncPending?: boolean;
  checkedIn?: boolean;
  checkInTimestamp?: number;
  targetNo?: number;
  position?: string;
  wave?: number;
  sessionName?: string;
  isTeamEntry?: boolean;
  teamName?: string;
  teamMembers?: {
    name: string;
    ktaNumber?: string;
    gender?: 'PUTRA' | 'PUTRI';
    photoUrl?: string;
  }[];
}

export interface Archer extends ParticipantRegistration {
  targetNo: number;
  position: string;
  wave: number;
  pin: string;
  phone?: string;
  eventId?: string;
  totalPaid?: number;
  platformFee?: number;
  createdAt?: number;
  updatedAt?: number;
  checkedIn?: boolean;
  checkInTimestamp?: number;
  sessionName?: string;
}

export interface Match {
  id: string;
  category: string;
  round: string;
  matchNo?: number;
  archerAId?: string;
  archerBId?: string;
  scoreA: number;
  scoreB: number;
  endsA: number[];
  endsB: number[];
  winnerId?: string;
  status: 'PENDING' | 'LIVE' | 'COMPLETED';
  // Penentuan Skor Seri / Tie-Break (Pilihan: Shoot-Off atau Countback Poin Tertinggi)
  tieBreakMethod?: 'SHOOT_OFF' | 'COUNTBACK';
  isShootOff?: boolean;
  shootOffA?: number | string; // Nilai panah tembakan shoot-off atlet A (cth: 10, 'X', 9, 8)
  shootOffB?: number | string; // Nilai panah tembakan shoot-off atlet B (cth: 10, 'X', 9, 8)
  shootOffClosestA?: boolean; // Tanda panah A lebih dekat ke titik tengah / X (closest to center)
  shootOffClosestB?: boolean; // Tanda panah B lebih dekat ke titik tengah / X (closest to center)
  shootOffDistanceA?: number; // Jarak panah A ke pusat target dalam mm (opsional)
  shootOffDistanceB?: number; // Jarak panah B ke pusat target dalam mm (opsional)
  shootOffNote?: string; // Catatan keputusan wasit / judge
  // Perolehan Jumlah Poin Tertinggi (Countback Angka 6 & 5 / Poin Kualifikasi)
  countback6_A?: number; // Jumlah perolehan angka 6 / X atlet A
  countback6_B?: number; // Jumlah perolehan angka 6 / X atlet B
  countback5_A?: number; // Jumlah perolehan angka 5 / 10 atlet A
  countback5_B?: number; // Jumlah perolehan angka 5 / 10 atlet B
  countbackTotal_A?: number; // Total skor akumulasi / kualifikasi A
  countbackTotal_B?: number; // Total skor akumulasi / kualifikasi B
  tieBreakWinnerReason?: string; // Keterangan pemenang tie break (cth: "Menang Shoot-Off (10 vs 9)", "Menang Countback Jumlah Angka 6 (4 vs 2)")
  // Pengaturan & target seed peringkat otomatis sebelum pertandingan dimulai
  seedRankA?: number;
  seedRankB?: number;
  pairingSystem?: BracketPairingSystem;
  // Skor panah asli per end (untuk Set System: poin set disimpan di endsA/endsB, skor panah di sini)
  arrowSumsA?: number[];
  arrowSumsB?: number[];
}

export type BracketPairingSystem = 'WORLD_ARCHERY' | 'TOP4_1V2_3V4';

export type TournamentFlowMode = 'RANKING_POINTS_STAGE' | 'DIRECT_SHOOT_OFF';

export type TournamentArcheryType = 'MODERN_WA' | 'TRADITIONAL';
export type ModernDivision = 'RECURVE' | 'COMPOUND' | 'BAREBOW' | 'NASIONAL';
export type ModernAgeClass = 'UMUM' | 'U18' | 'U15' | 'U12' | 'U10';
export type ModernMatchFormat = 'INDIVIDUAL_PUTRA' | 'INDIVIDUAL_PUTRI' | 'TEAM_PUTRA' | 'TEAM_PUTRI' | 'MIXED_TEAM';
export type ModernTeamSource = 'REGISTERED_TEAM' | 'AUTO_CLUB' | 'AUTO_REGION';

export interface ModernTournamentConfig {
  divisions?: ModernDivision[];
  ageClasses?: ModernAgeClass[];
  includeIndividual?: boolean;
  includeTeamPutraPutri?: boolean;
  includeMixedTeam?: boolean;
  teamSource?: ModernTeamSource;
  isIndoor?: boolean;
  customDistanceOverride?: string;
}

export type TraditionalDivision = 'GROUND' | 'HBA' | 'JEMPARING';
export type HbaFramework = 'IHAA' | 'PO_PORDASI' | 'HYBRID';
export type HbaTrackType =
  | 'PANCA_ABILASA'
  | 'SUPER_SEMAR'
  | 'TABLA'
  | 'KABAK'
  | 'RAID_233'
  | 'TOWER_90'
  | 'KOREAN_SERIAL'
  | 'HUNGARIAN'
  | 'POLISH'
  | 'PORDASI_CIRCLE'
  | 'CUSTOM';
export type HbaLocalClass = 'PEMULA_LOKAL' | 'JUNIOR' | 'PUTRI' | 'AMATIR' | 'PRO_UMUM' | 'NONE';
export type HbaGaitType = 'CANTER' | 'GALLOP' | 'TROT_OR_CANTER' | 'WALK_OR_TROT_PEMULA' | 'FREE';

export interface HbaRuleEngineConfig {
  framework: HbaFramework;
  trackType: HbaTrackType;
  localClass?: HbaLocalClass;
  trackLengthMeters: number;
  parTimeSec: number;
  maxTimeSec: number;
  zeroOnOverMaxTime: boolean;
  timeBonusPerSec: number;
  overtimePenaltyPerSec: number;
  requireHitForTimeBonus: boolean;
  minHitsForTimeBonus: number;
  scaleTimeBonusByHitRatio?: boolean;
  multiHitBonusPts: number;
  multiHitMinHits: number;
  gaitRequirement: HbaGaitType;
  gaitFaultPenaltyPts: number;
  targetPointValues: number[];
  unlimitedArrows?: boolean;
  allowNegativeScore?: boolean;
  runsCount?: number;
  notes?: string;
}

export interface JemparingRuleConfig {
  posture: 'BERSILA_PUTRA' | 'BERSILA_BERSIMPUH_PUTRI' | 'BEBAS';
  moloPoints: number; // Kepala / Molo (default 3)
  awakPoints: number; // Badan / Awak (default 1)
  sandangBonusPts?: number; // Bonus tambahan bila >= minSandangHits dalam 1 rambahan (default 0)
  minSandangHits?: number; // Jumlah anak panah perkenaan dalam 1 rambahan untuk predikat Sandang (default 2)
  notes?: string;
}

export interface TraditionalTournamentConfig {
  divisions: TraditionalDivision[];
  defaultAuthority?: 'FESPATI' | 'HYBRID_IHAA_PORDASI';
  hbaDefaultFramework?: HbaFramework;
  hbaDefaultLocalClass?: HbaLocalClass;
  includeGroundCategories?: boolean;
  includeHbaCategories?: boolean;
  includeJemparingCategories?: boolean;
}

export interface CategoryConfig {
  registrationFee: number;
  distance: string;
  arrows: number;
  ends: number;
  targetType: TargetType;
  quota?: number; // Kuota maksimal peserta kategori ini
  customName?: string; // Nama kustom untuk kategori buatan (misal: "Barebow Umum", "Master 50+")
  isCustom?: boolean; // Tanda kategori ini adalah kategori custom
  // Mode Modern Archery (World Archery)
  archeryMode?: TournamentArcheryType;
  isModernLocked?: boolean;
  waDivision?: ModernDivision;
  waAgeClass?: ModernAgeClass;
  waMatchFormat?: ModernMatchFormat;
  waTeamSource?: ModernTeamSource;
  waDefaultDistance?: string;
  // Mode Tradisional (Ground, HBA Berkuda, Jemparing)
  traditionalDivision?: TraditionalDivision;
  ruleAuthority?: string;
  hbaConfig?: HbaRuleEngineConfig;
  jemparingConfig?: JemparingRuleConfig;
  // Kolom Poin Tertinggi Lembar Skor & Rekap Hasil (Contoh: "10" & "X", "6" & "5", "2" & "1")
  highestScore1?: string; 
  highestScore2?: string;
  // Mode Alur Pertandingan
  tournamentFlowMode?: TournamentFlowMode; // Mode Perangkingan Poin (Shoot-Off mulai Aduan) vs Mode Shoot-Off Langsung (Sejak Eliminasi)
  // Konfigurasi aduan/Eliminasi
  h2hStartSize: 2 | 4 | 8 | 16 | 32 | 64 | 0; // 0 berarti tidak ada aduan
  eliminationStages: number[]; // Contoh: [32, 16] berarti ada penyaringan skor top 32 lalu top 16 baru masuk aduan
  eliminationEnds?: number; // Jumlah rambahan babak penyaringan eliminasi skor (misal: 2 rambahan)
  eliminationArrows?: number; // Jumlah panah per rambahan penyaringan eliminasi (misal: 6 panah)
  // Pengaturan Penentuan Seri / Shoot-Off & Aduan
  tieBreakMethod?: 'SHOOT_OFF' | 'COUNTBACK' | 'BOTH'; // Default penentu seri (Shoot-Off, Countback 6&5, atau Fleksibel)
  shootOffArrows?: number; // Jumlah panah shoot-off (1 panah / 3 panah)
  scoringSystem?: 'SET_SYSTEM' | 'TOTAL_SCORE'; // Sistem poin set (2-1-0 hingga 6 pts) atau total skor kumulatif
  matchEnds?: number; // Jumlah rambahan babak eliminasi / default aduan (default 5)
  semifinalEnds?: number; // Jumlah rambahan khusus babak Semifinal (4 Besar)
  finalEnds?: number; // Jumlah rambahan khusus babak Final & Perebutan Juara 3
  matchArrowsPerEnd?: number; // Jumlah panah per rambahan aduan (default 3)
}

export interface Sponsorship {
  id: string;
  name: string;
  title: string;
  logoUrl?: string;
  videoUrl?: string;
}

export interface RundownItem {
  id: string;
  category: string; // Bisa 'ALL' atau nama kategori spesifik/CategoryType
  activity: string;
  startTime: string; // e.g., '08:00'
  endTime: string; // e.g., '09:30'
  date?: string; // e.g., '2026-06-01'
  notes?: string;
}

export type CertificateTemplateStyle = 'ROYAL_GOLD' | 'MODERN_SPORT' | 'TRADITIONAL_HERITAGE' | 'MINIMAL_CLEAN' | 'CUSTOM_BACKGROUND';

export interface CertificateSignatory {
  id: string;
  name: string;
  role: string;
  signatureUrl?: string; // Gambar TTD digital (URL/DataURL)
}

export interface CertificateConfig {
  templateStyle?: CertificateTemplateStyle;
  customBackgroundUrl?: string; // Unggah gambar blanko sertifikat sendiri dari panitia
  useCustomBackgroundOnly?: boolean; // Jika true, sembunyikan border & ornamen bawaan agar blanko custom tampil murni
  printTextOnlyMode?: boolean; // Mode khusus cetak teks saja (untuk dicetak ke kertas sertifikat fisik yang sudah berdesain)
  title?: string; // e.g. "SERTIFIKAT PENGHARGAAN"
  subtitle?: string; // e.g. "Diberikan dengan penuh kehormatan dan apresiasi kepada:"
  bodyTextTemplate?: string; // Template teks narasi sertifikat
  showTournamentLogo?: boolean;
  showClubLogo?: boolean;
  showSecondaryLogo?: boolean;
  showMedalBadge?: boolean;
  showQrVerification?: boolean;
  showDateLocation?: boolean;
  signatories?: CertificateSignatory[];
  customStampUrl?: string; // Gambar stempel/cap panitia atau klub
  primaryTextColor?: string; // Warna teks nama penerima (default #0f172a)
  nameOffsetY?: number; // Penyesuaian posisi vertikal nama (pixel offset +/- untuk pas di blanko custom)
  nameFontSize?: 'sm' | 'md' | 'lg' | 'xl'; // Ukuran nama pemanah
  titleFontSize?: 'sm' | 'md' | 'lg' | 'xl'; // Ukuran judul sertifikat
  bodyFontSize?: 'sm' | 'md' | 'lg' | 'xl'; // Ukuran font narasi deskripsi dan keterangan
  logoSize?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'; // Ukuran logo di bagian atas
  qrCodeSize?: 'sm' | 'md' | 'lg' | 'xl'; // Ukuran barcode/QR verifikasi
  fontFamily?: 'PLAYFAIR' | 'CINZEL' | 'GARAMOND' | 'OSWALD' | 'MONTSERRAT'; // Jenis font sertifikat
  sectionSpacing?: 'COMPACT' | 'BALANCED' | 'SPREAD'; // Jarak antar bagian (Header - Nama - TTD)
  sectionGap?: number; // Nilai jarak dalam pixel antara bagian atas, tengah, dan bawah
  manualCertNumberFormat?: string; // Format nomor manual, misal: "001/PAN-KEBUMEN/2026"
  manualCertNumbers?: Record<string, string>; // Nomor sertifikat manual spesifik per archerId
  participantPredicateStyle?: 'PESERTA_ONLY' | 'WITH_RANK';
  participantCustomLabel?: string;
  layoutDensity?: 'COMPACT' | 'BALANCED' | 'SPACIOUS';
  contentGap?: number; // Jarak antar baris/elemen tengah dalam pixel (default: 4px untuk padat)
  centerOffsetY?: number; // Penyesuaian posisi vertikal seluruh blok tengah (-80 s/d +80 px)
  allowParticipantDownload?: boolean; // Saklar buka/tutup akses download E-Sertifikat mandiri peserta hadir (default: false)
}

export interface TechnicalSupportAccess {
  enabled: boolean;
  grantedAt?: number;
  expiresAt?: number; // timestamp in milliseconds
  durationHours?: number; // 2, 6, 24
  issueNote?: string;
  grantedByEmail?: string;
}

export type AutoTargetModel = 'MODEL_1_DEDICATED_SESSION' | 'MODEL_2_SPLIT_BLOCKS';
export type TargetFillOrder = 'PARALLEL' | 'SEQUENTIAL';
export type TargetAssignTrigger = 'ALL_REGISTRATIONS' | 'APPROVED_ONLY';

export interface CategoryTargetBlock {
  startTarget: number;
  endTarget: number;
  sessionName?: string;
}

export interface AutoTargetConfig {
  enabled: boolean;
  model: AutoTargetModel; // MODEL 1 (Beda Sesi/Jam) vs MODEL 2 (Bagi Blok Bantalan)
  archersPerTarget?: number; // 2 (A-B), 3 (A-C), 4 (A-D)
  fillOrder?: TargetFillOrder; // PARALLEL (merata 1A, 2A.. lalu 1B) vs SEQUENTIAL (1A, 1B, 1C..)
  assignTrigger?: TargetAssignTrigger; // ALL_REGISTRATIONS (semua saat daftar) vs APPROVED_ONLY (hanya lunas)
  categoryBlocks?: Partial<Record<CategoryType, CategoryTargetBlock>>; // Range bantalan per kategori untuk Model 2
  waveLabels?: Record<number, string>; // Label sesi per wave (misal 1: "Sesi 1 (Pagi)", 2: "Sesi 2 (Siang)")
}

export interface TournamentSettings {
  tournamentName: string;
  organizerId: string;
  archeryType?: TournamentArcheryType;
  modernConfig?: ModernTournamentConfig;
  traditionalConfig?: TraditionalTournamentConfig;
  isPractice?: boolean;
  archersPerTarget: number;
  totalTargets: number;
  totalArrows: number;
  arrowsPerEnd: number;
  totalEnds: number;
  thbLink?: string;
  platformFeePaidToOwner?: boolean;
  location?: string;
  mapsUrl?: string; // Link Google Maps / Share pin lokasi turnamen
  logoUrl?: string; // Logo Utama Event / Turnamen (URL / Google Drive)
  secondaryLogoUrl?: string; // Logo INORGA / Induk Organisasi (URL / Google Drive)
  clubLogoUrl?: string; // Logo Klub Penyelenggara / Tuan Rumah
  eventDate?: string;
  executionTime?: string;
  isFreeEvent?: boolean;
  usedPromoCode?: string; // Kode promo yang dipakai saat pembuatan turnamen
  isActivated?: boolean;
  isConfirmed?: boolean;
  activationCode?: string;
  description?: string;
  registrationDeadline?: string;
  createdAt?: number;
  paymentMethods?: any[];
  pamphletUrl?: string;
  thbUrl?: string;
  contactPhone?: string; // Nomor WhatsApp Panitia Penyelenggara / Hotline Lomba
  enableGateway?: boolean;
  officialFee?: number;
  categoryConfigs?: Partial<Record<CategoryType | string, CategoryConfig>>;
  waGroupLink?: string;
  requireKta?: boolean; // true = Wajib Isi Nomor KTA (Event Resmi), false / undefined = Tidak Wajib Isi Nomor KTA (Latber / Open)
  lastResetAt?: number;
  sponsorships?: Sponsorship[];
  rundown?: RundownItem[];
  technicalSupport?: TechnicalSupportAccess;
  certificateConfig?: CertificateConfig;
  autoTargetConfig?: AutoTargetConfig;
  scorerActiveFilter?: {
    activeWaves?: number[];
    activeCategories?: string[];
  };
}

export interface DisbursementRequest {
  id: string;
  organizerId: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  timestamp: number;
}

export interface ArcheryEvent {
  id: string;
  status: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'ONGOING' | 'UPCOMING' | 'DELETED';
  settings: TournamentSettings;
  archers: Archer[];
  officials?: ParticipantRegistration[];
  registrations: ParticipantRegistration[];
  scores: ScoreEntry[];
  scoreLogs: ScoreLog[];
  matches: Record<CategoryType | string, Match[]>;
  scorerAccess?: any;
  disbursementRequests?: DisbursementRequest[];
  ownerId?: string;
  localUpdatedAt?: string;
  isSharded?: boolean;
  registrationCount?: number;
  officialCount?: number;
  isDetailedLoaded?: boolean;
}

export interface AppState {
  events: ArcheryEvent[];
  users: User[];
  currentUser: User | null;
  activeEventId: string | null;
  globalSettings: GlobalSettings;
  notifications: AppNotification[];
  isDataLoaded?: boolean;
  activeScorer?: any;
  submissions?: any[];
  shards?: any[];
  drafts?: {
    scoring?: Record<string, (number | 'X')[]>; // key: archerId_endIndex
    adminSettings?: Record<string, TournamentSettings>; // key: eventId
    activeCategory?: Record<string, CategoryType | string>; // key: viewName
  };
}

export interface PaymentMethod {
  id: string;
  provider: string;
  accountName: string;
  accountNumber: string;
  type?: PaymentType;
}

export type ScorerAccess = {
  id: string;
  name: string;
  pin: string;
  eventId?: string;
  accessCode?: string;
  permissions?: string[];
  assignedTargets?: number[]; // list of target numbers, e.g. [1, 2]
  targetRangeStart?: number;
  targetRangeEnd?: number;
  assignmentMode?: 'ALL' | 'RANGE' | 'CUSTOM';
};
