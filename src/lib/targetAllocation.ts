import { ArcheryEvent, Archer, ParticipantRegistration, CategoryType, AutoTargetConfig, CategoryTargetBlock, TargetFillOrder, RegistrationStatus } from '../types';
import { CATEGORY_LABELS, sortCategoriesByAge } from '../constants';

export interface TargetSlotResult {
  targetNo: number;
  position: 'A' | 'B' | 'C' | 'D';
  wave: number;
  sessionName: string;
}

const DEFAULT_POSITIONS: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];

export function resolveWaveSessionName(
  wave: number,
  waveLabels?: Record<number, string>
): string {
  return waveLabels?.[wave] || `Sesi ${wave}`;
}

/**
 * Otomatis membagi total bantalan ke kategori-kategori (untuk Model 2)
 * berdasarkan kuota peserta atau dibagi rata
 */
export function generateDefaultCategoryBlocks(
  categories: (CategoryType | string)[],
  totalTargets: number,
  categoryConfigs?: Record<string, { quota?: number }>
): Partial<Record<CategoryType | string, CategoryTargetBlock>> {
  const result: Partial<Record<CategoryType | string, CategoryTargetBlock>> = {};
  if (!categories || categories.length === 0 || totalTargets <= 0) return result;

  // Filter kategori valid (kecuali OFFICIAL) dan urutkan menurut usia
  const activeCats = sortCategoriesByAge(
    categories.filter(c => c !== CategoryType.OFFICIAL),
    categoryConfigs as any
  );
  if (activeCats.length === 0) return result;

  // Cek apakah ada kuota
  const quotas = activeCats.map(c => categoryConfigs?.[c]?.quota || 0);
  const totalQuota = quotas.reduce((a, b) => a + b, 0);

  let currentStart = 1;

  if (totalQuota > 0) {
    // Alokasi proporsional berdasarkan kuota
    let remainingTargets = totalTargets;
    activeCats.forEach((cat, idx) => {
      const q = categoryConfigs?.[cat]?.quota || 0;
      let allocated = 1;
      if (idx === activeCats.length - 1) {
        allocated = Math.max(1, remainingTargets);
      } else {
        allocated = Math.max(1, Math.round((q / totalQuota) * totalTargets));
        if (remainingTargets - allocated < (activeCats.length - 1 - idx)) {
          allocated = Math.max(1, remainingTargets - (activeCats.length - 1 - idx));
        }
      }
      const endTarget = Math.min(totalTargets, currentStart + allocated - 1);
      result[cat] = {
        startTarget: currentStart,
        endTarget,
        sessionName: `Bantalan ${currentStart}-${endTarget}`
      };
      remainingTargets -= (endTarget - currentStart + 1);
      currentStart = endTarget + 1;
    });
  } else {
    // Bagi rata jika tidak ada kuota
    const targetsPerCat = Math.max(1, Math.floor(totalTargets / activeCats.length));
    activeCats.forEach((cat, idx) => {
      const startTarget = currentStart;
      const endTarget = (idx === activeCats.length - 1)
        ? totalTargets
        : Math.min(totalTargets, startTarget + targetsPerCat - 1);
      result[cat] = {
        startTarget,
        endTarget,
        sessionName: `Bantalan ${startTarget}-${endTarget}`
      };
      currentStart = endTarget + 1;
    });
  }

  return result;
}

/**
 * Deduplicate peserta berdasarkan ID dan kecualikan yang berstatus REJECTED
 */
function buildUniqueAssignedList(
  list: (Archer | ParticipantRegistration)[]
): (Archer | ParticipantRegistration)[] {
  const byId = new Map<string, Archer | ParticipantRegistration>();

  list.forEach((item, idx) => {
    if (!item || item.status === RegistrationStatus.REJECTED) return;
    if (item.category === 'OFFICIAL' || item.category === CategoryType.OFFICIAL) return;
    const key = item.id || `__idx_${idx}`;
    const prev = byId.get(key);
    if (!prev) {
      byId.set(key, item);
    } else if ((!prev.targetNo || prev.targetNo <= 0) && item.targetNo && item.targetNo > 0) {
      byId.set(key, item);
    }
  });

  return Array.from(byId.values()).filter(
    p => Boolean(p.targetNo && p.targetNo > 0 && p.position)
  );
}

/**
 * Menghitung slot bantalan berikutnya untuk satu peserta.
 * Jika semua bantalan (1..totalTargets atau startTarget..endTarget) penuh,
 * otomatis kembali ke Bantalan pertama pada Sesi 2 (wave 2), Sesi 3, dst.
 */
export function getNextTargetSlot(
  category: string,
  event: ArcheryEvent,
  simulatedExistingList?: (Archer | ParticipantRegistration)[],
  options?: { ignoreDisabled?: boolean }
): TargetSlotResult | null {
  const settings = event.settings;
  const rawConfig = settings?.autoTargetConfig;

  // Jika fitur dinonaktifkan dan tidak diminta fallback manual
  if (!options?.ignoreDisabled && (!rawConfig || !rawConfig.enabled)) return null;

  // Official tidak dapat nomor bantalan lomba
  if (category === 'OFFICIAL' || category === CategoryType.OFFICIAL) return null;

  const config: AutoTargetConfig = rawConfig || {
    enabled: true,
    model: 'MODEL_1_DEDICATED_SESSION',
    archersPerTarget: settings?.archersPerTarget || 4,
    fillOrder: 'SEQUENTIAL',
    assignTrigger: 'ALL_REGISTRATIONS'
  };

  const totalTargets = Math.max(1, Number(settings?.totalTargets) || 10);
  const archersPerTarget = Math.min(
    4,
    Math.max(1, Number(config.archersPerTarget) || Number(settings?.archersPerTarget) || 4)
  );
  const fillOrder: TargetFillOrder = config.fillOrder || 'PARALLEL';
  const positions = DEFAULT_POSITIONS.slice(0, archersPerTarget);

  const rawList = simulatedExistingList || [
    ...(event.archers || []),
    ...(event.registrations || [])
  ];
  const uniqueAssigned = buildUniqueAssignedList(rawList);

  const model = config.model || 'MODEL_1_DEDICATED_SESSION';

  // ==========================================
  // MODEL 1: BEDA SESI / JAM PER KATEGORI
  // Setiap kategori menggunakan Bantalan 1 s/d totalTargets.
  // Setelah Bantalan totalTargets penuh, otomatis mulai dari Bantalan 1 lagi pada Sesi 2, 3, dst.
  // ==========================================
  if (model === 'MODEL_1_DEDICATED_SESSION') {
    const assignedInCat = uniqueAssigned.filter(p => p.category === category);
    const occupiedKeys = new Set<string>();
    assignedInCat.forEach(p => {
      const w = Math.max(1, Number(p.wave) || 1);
      const t = Number(p.targetNo) || 0;
      const pos = String(p.position || 'A').toUpperCase();
      if (t > 0) occupiedKeys.add(`${w}_${t}_${pos}`);
    });

    const waveCapacity = totalTargets * archersPerTarget;
    const maxSearch = assignedInCat.length + waveCapacity + 100;

    for (let slotIdx = 0; slotIdx <= maxSearch; slotIdx++) {
      const wave = Math.floor(slotIdx / waveCapacity) + 1;
      const slotInWave = slotIdx % waveCapacity;

      let targetOffset = 0;
      let posOffset = 0;

      if (fillOrder === 'PARALLEL') {
        targetOffset = slotInWave % totalTargets;
        posOffset = Math.floor(slotInWave / totalTargets);
      } else {
        targetOffset = Math.floor(slotInWave / archersPerTarget);
        posOffset = slotInWave % archersPerTarget;
      }

      const targetNo = 1 + targetOffset;
      const position = positions[posOffset % positions.length] || 'A';
      const slotKey = `${wave}_${targetNo}_${position}`;

      if (!occupiedKeys.has(slotKey)) {
        const waveLabel = resolveWaveSessionName(wave, config.waveLabels);
        return {
          targetNo,
          position,
          wave,
          sessionName: waveLabel
        };
      }
    }
  }

  // ==========================================
  // MODEL 2: PEMBAGIAN BLOK BANTALAN BERSAMAAN
  // Bantalan fisik dibagi per kategori (misal Putra 1-5, Putri 6-10).
  // Jika blok penuh, otomatis kembali ke bantalan awal blok pada Sesi 2, 3, dst.
  // ==========================================
  if (model === 'MODEL_2_SPLIT_BLOCKS') {
    let block = config.categoryBlocks?.[category as CategoryType];

    if (!block || !block.startTarget || !block.endTarget || block.startTarget > block.endTarget) {
      const activeCats = sortCategoriesByAge(
        Object.keys(event.settings?.categoryConfigs || {}) as CategoryType[],
        event.settings?.categoryConfigs
      );
      const defaultBlocks = generateDefaultCategoryBlocks(
        activeCats,
        totalTargets,
        event.settings?.categoryConfigs as any
      );
      block = defaultBlocks[category as CategoryType] || {
        startTarget: 1,
        endTarget: totalTargets,
        sessionName: 'Sesi Utama'
      };
    }

    const startTarget = Math.min(totalTargets, Math.max(1, Number(block.startTarget) || 1));
    const endTarget = Math.min(totalTargets, Math.max(startTarget, Number(block.endTarget) || totalTargets));
    const numTargetsInBlock = endTarget - startTarget + 1;

    // Cek seluruh peserta non-official agar bantalan fisik di wave yang sama tidak bentrok
    const occupiedKeys = new Set<string>();
    uniqueAssigned.forEach(p => {
      const w = Math.max(1, Number(p.wave) || 1);
      const t = Number(p.targetNo) || 0;
      const pos = String(p.position || 'A').toUpperCase();
      if (t > 0) occupiedKeys.add(`${w}_${t}_${pos}`);
    });

    const blockCapacity = numTargetsInBlock * archersPerTarget;
    const maxSearch = uniqueAssigned.length + blockCapacity + 100;

    for (let slotIdx = 0; slotIdx <= maxSearch; slotIdx++) {
      const wave = Math.floor(slotIdx / blockCapacity) + 1;
      const slotInBlock = slotIdx % blockCapacity;

      let targetOffset = 0;
      let posOffset = 0;

      if (fillOrder === 'PARALLEL') {
        targetOffset = slotInBlock % numTargetsInBlock;
        posOffset = Math.floor(slotInBlock / numTargetsInBlock);
      } else {
        targetOffset = Math.floor(slotInBlock / archersPerTarget);
        posOffset = slotInBlock % archersPerTarget;
      }

      const targetNo = startTarget + targetOffset;
      const position = positions[posOffset % positions.length] || 'A';
      const slotKey = `${wave}_${targetNo}_${position}`;

      if (!occupiedKeys.has(slotKey)) {
        const waveLabel = resolveWaveSessionName(wave, config.waveLabels);
        const sessionName = block.sessionName
          ? (wave > 1 ? `${block.sessionName} (${waveLabel})` : block.sessionName)
          : waveLabel;

        return {
          targetNo,
          position,
          wave,
          sessionName
        };
      }
    }
  }

  return null;
}

/**
 * Mengalokasikan seluruh peserta secara massal (untuk tombol sinkronisasi ulang di Admin Panel)
 */
export function reallocateAllParticipants(
  event: ArcheryEvent,
  overrideConfig?: AutoTargetConfig
): { updatedArchers: Archer[]; updatedRegistrations: ParticipantRegistration[] } {
  const config = overrideConfig || event.settings.autoTargetConfig;
  if (!config || !config.enabled) {
    return {
      updatedArchers: event.archers || [],
      updatedRegistrations: event.registrations || []
    };
  }

  const archers = [...(event.archers || [])];
  const registrations = [...(event.registrations || [])];

  const simulatedList: (Archer | ParticipantRegistration)[] = [];

  const cats = new Set<string>();
  archers.forEach(a => { if (a.category && a.category !== 'OFFICIAL') cats.add(a.category); });
  registrations.forEach(r => { if (r.category && r.category !== 'OFFICIAL') cats.add(r.category); });

  const updatedArchersMap = new Map<string, Archer>();
  const updatedRegsMap = new Map<string, ParticipantRegistration>();

  cats.forEach(cat => {
    const catArchers = archers
      .filter(a => a.category === cat && a.status !== RegistrationStatus.REJECTED)
      .sort((a, b) => (a.timestamp || a.createdAt || 0) - (b.timestamp || b.createdAt || 0));
    const catRegs = registrations
      .filter(r => r.category === cat && r.status !== RegistrationStatus.REJECTED)
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    const allInCat: (Archer | ParticipantRegistration)[] = [];
    const seenIds = new Set<string>();

    catArchers.forEach(a => {
      seenIds.add(a.id);
      allInCat.push(a);
    });
    catRegs.forEach(r => {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        allInCat.push(r);
      }
    });

    allInCat.forEach(p => {
      const slot = getNextTargetSlot(
        cat,
        {
          ...event,
          settings: { ...event.settings, autoTargetConfig: config }
        },
        simulatedList
      );

      if (slot) {
        const allocated = {
          ...p,
          targetNo: slot.targetNo,
          position: slot.position,
          wave: slot.wave,
          sessionName: slot.sessionName
        };
        simulatedList.push(allocated as any);

        if (archers.some(a => a.id === p.id)) {
          updatedArchersMap.set(p.id, allocated as Archer);
        }
        if (registrations.some(r => r.id === p.id)) {
          updatedRegsMap.set(p.id, allocated as ParticipantRegistration);
        }
      }
    });
  });

  return {
    updatedArchers: archers.map(a => updatedArchersMap.get(a.id) || a),
    updatedRegistrations: registrations.map(r => updatedRegsMap.get(r.id) || r)
  };
}

