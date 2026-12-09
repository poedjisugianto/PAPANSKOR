import * as XLSX from 'xlsx';

export interface ExcelMetadataRow {
  label: string;
  value: string | number;
}

export interface ExportTableOptions {
  fileName: string;
  sheetName?: string;
  title: string;
  metadata?: ExcelMetadataRow[];
  headers: string[];
  rows: (string | number | null | undefined)[][];
  colWidths?: number[];
}

/**
 * Export data to a true Microsoft Excel (.xlsx) file with clean table layout,
 * document headers in separate cells, auto-adjusted column widths, and proper cell types.
 */
export function exportToExcel(options: ExportTableOptions) {
  const {
    fileName,
    sheetName = 'Data Turnamen',
    title,
    metadata = [],
    headers,
    rows,
    colWidths
  } = options;

  // Build matrix of data
  const sheetData: (string | number | null | undefined)[][] = [];

  // 1. Title row
  sheetData.push([title]);

  // 2. Metadata rows (Key in col A, Value in col B)
  metadata.forEach(item => {
    sheetData.push([item.label, item.value]);
  });

  // 3. Blank spacer row
  sheetData.push([]);

  // 4. Table Header Row (Each header is in its own cell / column)
  sheetData.push(headers);

  // 5. Table Data Rows (Each value is in its own cell / column)
  rows.forEach(row => {
    sheetData.push(row);
  });

  // Create WorkSheet
  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Auto-calculate column widths if not explicitly provided
  const maxCols = Math.max(headers.length, 2);
  const calculatedWidths: { wch: number }[] = [];

  for (let c = 0; c < maxCols; c++) {
    if (colWidths && colWidths[c]) {
      calculatedWidths.push({ wch: colWidths[c] });
      continue;
    }

    let maxLen = 10;
    // Check header length
    if (headers[c]) {
      maxLen = Math.max(maxLen, String(headers[c]).length);
    }
    // Check row data length
    rows.forEach(r => {
      if (r[c] !== undefined && r[c] !== null) {
        maxLen = Math.max(maxLen, String(r[c]).length);
      }
    });

    // Add padding
    calculatedWidths.push({ wch: Math.min(Math.max(maxLen + 3, 10), 45) });
  }

  ws['!cols'] = calculatedWidths;

  // Create WorkBook
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));

  // Write file
  const fullFileName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, fullFileName);
}

export interface MultiSheetExcelOptions {
  fileName: string;
  sheets: Omit<ExportTableOptions, 'fileName'>[];
}

/**
 * Export multiple tables into a single multi-sheet Microsoft Excel (.xlsx) workbook.
 */
export function exportMultiSheetExcel(options: MultiSheetExcelOptions) {
  const { fileName, sheets } = options;
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach((sheet, idx) => {
    const {
      sheetName = `Sheet ${idx + 1}`,
      title,
      metadata = [],
      headers,
      rows,
      colWidths
    } = sheet;

    const sheetData: (string | number | null | undefined)[][] = [];
    sheetData.push([title]);
    metadata.forEach(item => {
      sheetData.push([item.label, item.value]);
    });
    sheetData.push([]);
    if (headers.length > 0) {
      sheetData.push(headers);
    }
    rows.forEach(row => {
      sheetData.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    const maxCols = Math.max(headers.length, 2);
    const calculatedWidths: { wch: number }[] = [];

    for (let c = 0; c < maxCols; c++) {
      if (colWidths && colWidths[c]) {
        calculatedWidths.push({ wch: colWidths[c] });
        continue;
      }
      let maxLen = 12;
      if (headers[c]) {
        maxLen = Math.max(maxLen, String(headers[c]).length);
      }
      rows.forEach(r => {
        if (r[c] !== undefined && r[c] !== null) {
          maxLen = Math.max(maxLen, String(r[c]).length);
        }
      });
      if (c <= 1) {
        metadata.forEach(m => {
          const val = c === 0 ? m.label : m.value;
          if (val !== undefined && val !== null) {
            maxLen = Math.max(maxLen, String(val).length);
          }
        });
      }
      calculatedWidths.push({ wch: Math.min(Math.max(maxLen + 3, 10), 55) });
    }

    ws['!cols'] = calculatedWidths;

    const baseClean = sheetName.replace(/[\\/*?:[\]]/g, '').trim() || `Sheet ${idx + 1}`;
    let finalSheetName = baseClean.substring(0, 31);
    let suffix = 2;
    while (usedNames.has(finalSheetName)) {
      const tag = `_${suffix++}`;
      finalSheetName = baseClean.substring(0, 31 - tag.length) + tag;
    }
    usedNames.add(finalSheetName);

    XLSX.utils.book_append_sheet(wb, ws, finalSheetName);
  });

  const fullFileName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, fullFileName);
}

/**
 * Export data to a CSV file with UTF-8 BOM and standard delimiter
 */
export function exportToCSV(options: ExportTableOptions) {
  const {
    fileName,
    title,
    metadata = [],
    headers,
    rows
  } = options;

  const csvRows: string[] = [];

  // Title
  csvRows.push(`"${title.replace(/"/g, '""')}"`);

  // Metadata
  metadata.forEach(m => {
    csvRows.push(`"${m.label.replace(/"/g, '""')}","${String(m.value).replace(/"/g, '""')}"`);
  });

  csvRows.push('""'); // Empty line

  // Headers
  csvRows.push(headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','));

  // Rows
  rows.forEach(r => {
    const formatted = r.map(val => {
      if (val === null || val === undefined) return '""';
      if (typeof val === 'number') return val;
      return `"${String(val).replace(/"/g, '""')}"`;
    });
    csvRows.push(formatted.join(','));
  });

  const fullFileName = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  const csvContent = '\uFEFF' + csvRows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('download', fullFileName);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ParsedArcherRow {
  tempId: string;
  name: string;
  ktaNumber?: string;
  club: string;
  region: string;
  category: string;
  categoryLabel: string;
  targetNo?: number;
  position: 'A' | 'B' | 'C' | 'D';
  wave: number;
  phone?: string;
  email?: string;
  selected: boolean;
  isValid: boolean;
  validationError?: string;
}

/**
 * Downloads a pre-formatted Excel template for participant imports
 */
export function downloadArcherImportTemplate(
  availableCategories: { key: string; label: string }[] = []
) {
  const headers = [
    'Nama Lengkap',
    'No KTA',
    'Klub / Instansi',
    'Daerah / Kota / Provinsi',
    'Kategori',
    'Nomor Bantalan',
    'Posisi',
    'Sesi (Wave)',
    'Nomor WhatsApp',
    'Email'
  ];

  const sampleRows = [
    [
      'Ahmad Fauzi',
      'KTA-2024-001',
      'Fast Archery Club',
      'Kota Yogyakarta',
      availableCategories[0]?.label || 'Dewasa Putra',
      1,
      'A',
      1,
      '081234567890',
      'ahmad@example.com'
    ],
    [
      'Siti Nurhaliza',
      'KTA-2024-002',
      'Surabaya Archery Team',
      'Kota Surabaya',
      availableCategories[1]?.label || 'Dewasa Putri',
      1,
      'B',
      1,
      '081298765432',
      'siti@example.com'
    ],
    [
      'Bambang Pamungkas',
      '',
      'Focus Archery Academy',
      'Kota Bandung',
      availableCategories[2]?.label || 'U18 Putra',
      2,
      'A',
      1,
      '085612345678',
      'bambang@example.com'
    ],
    [
      'Aisyah Maharani',
      'KTA-ANNUR-089',
      'An-Nur Archery Club',
      'Kab. Sleman',
      availableCategories[3]?.label || 'U12 Putri',
      2,
      'B',
      1,
      '087812345678',
      'aisyah@example.com'
    ],
    [
      'Rizky Pratama',
      'KTA-2024-005',
      'Nusantara Bow Club',
      'DKI Jakarta',
      availableCategories[0]?.label || 'Dewasa Putra',
      3,
      'A',
      1,
      '081399887766',
      'rizky@example.com'
    ]
  ];

  const wb = XLSX.utils.book_new();

  // Sheet 1: Template Peserta
  const ws1Data = [
    ['TEMPLATE RESMI IMPORT PESERTA PANAHAN'],
    ['Petunjuk: Kolom Nama Lengkap, Klub, dan Daerah wajib diisi. Kolom No KTA penting untuk event resmi (opsional jika belum memiliki).'],
    [],
    headers,
    ...sampleRows
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(ws1Data);
  ws1['!cols'] = [
    { wch: 26 }, // Nama
    { wch: 22 }, // No KTA
    { wch: 26 }, // Klub
    { wch: 24 }, // Daerah
    { wch: 22 }, // Kategori
    { wch: 16 }, // Bantalan
    { wch: 10 }, // Posisi
    { wch: 14 }, // Sesi
    { wch: 18 }, // WA
    { wch: 24 }  // Email
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Template Peserta');

  // Sheet 2: Panduan & Daftar Kategori
  const catRows: (string | number)[][] = [
    ['PANDUAN PENGISIAN TEMPLATE IMPORT PESERTA'],
    [],
    ['Nama Kolom', 'Keterangan', 'Contoh Nilai'],
    ['Nama Lengkap', 'Wajib. Nama lengkap atlet / peserta.', 'Ahmad Fauzi'],
    ['No KTA', 'Opsional / Dianjurkan saat Event Resmi. Nomor Kartu Tanda Anggota / ID Atlet Klub.', 'KTA-2024-001'],
    ['Klub / Instansi', 'Wajib. Nama klub, perguruan, atau sekolah.', 'Fast Archery Club'],
    ['Daerah / Kota / Provinsi', 'Wajib. Nama kabupaten/kota/provinsi asal untuk klasemen per daerah.', 'Kota Yogyakarta'],
    ['Kategori', 'Pilih sesuai daftar kategori lomba.', 'Dewasa Putra / U18 Putra / Barebow'],
    ['Nomor Bantalan', 'Opsional. Nomor bantalan panahan (angka 1, 2, 3...).', '1'],
    ['Posisi', 'Opsional. Pilihan posisi berdiri: A, B, C, atau D.', 'A'],
    ['Sesi (Wave)', 'Opsional. Gelombang tembakan (default: 1).', '1'],
    ['Nomor WhatsApp', 'Opsional. Nomor telepon/WhatsApp untuk pemberitahuan.', '081234567890'],
    ['Email', 'Opsional. Alamat email peserta.', 'peserta@email.com'],
    [],
    ['DAFTAR KATEGORI YANG TERSEDIA / DIREKOMENDASIKAN:'],
    ['Kode Sistem', 'Nama Tampilan Kategori']
  ];

  availableCategories.forEach(cat => {
    catRows.push([cat.key, cat.label]);
  });

  const ws2 = XLSX.utils.aoa_to_sheet(catRows);
  ws2['!cols'] = [{ wch: 24 }, { wch: 50 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Panduan Kategori');

  XLSX.writeFile(wb, 'Template_Import_Peserta_Panahan.xlsx');
}

interface CategoryAttributes {
  division: 'RECURVE' | 'COMPOUND' | 'BAREBOW' | 'NASIONAL' | null;
  age: 'U9' | 'U10' | 'U12' | 'U15' | 'U18' | 'UMUM' | 'MASTER' | null;
  gender: 'PUTRA' | 'PUTRI' | 'MIXED' | null;
  format: 'INDIVIDUAL' | 'TEAM' | 'MIXED';
  tokens: string[];
}

const FILLER_TOKENS = new Set([
  'individu',
  'individual',
  'panahan',
  'archery',
  'kategori',
  'category',
  'kelas',
  'class',
  'divisi',
  'division',
  'kelompok',
  'usia',
  'bow',
  'wa',
  'dan',
  'and',
  'or',
  'of',
  'the',
  'm',
  'meter'
]);

function tokenizeCategoryText(input: string): string[] {
  const normalized = input
    .toLowerCase()
    .replace(/([a-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([a-z])/g, '$1 $2')
    .replace(/(dewasa|umum|adult|senior|master|recurve|compound|barebow|nasional|standard)(putra|putri|pa|pi)\b/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!normalized) return [];

  const rawTokens = normalized.split(/\s+/).filter(Boolean);
  const merged: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const cur = rawTokens[i];
    const next = rawTokens[i + 1];
    if ((cur === 'u' || cur === 'under') && next && /^(9|10|12|15|18)$/.test(next)) {
      merged.push(`u${next}`);
      i++;
      continue;
    }
    if (/^\d+$/.test(cur) && next === 'm') {
      merged.push(`${cur}m`);
      i++;
      continue;
    }
    merged.push(cur);
  }

  return merged;
}

function extractCategoryAttributes(input: string): CategoryAttributes {
  const tokens = tokenizeCategoryText(input);
  const tokenSet = new Set(tokens);
  const joined = tokens.join(' ');

  let division: CategoryAttributes['division'] = null;
  if (tokenSet.has('recurve') || tokenSet.has('rec')) {
    division = 'RECURVE';
  } else if (tokenSet.has('compound') || tokenSet.has('comp') || tokenSet.has('cmp')) {
    division = 'COMPOUND';
  } else if (tokenSet.has('barebow') || tokenSet.has('bb') || tokenSet.has('bare')) {
    division = 'BAREBOW';
  } else if (
    tokenSet.has('nasional') ||
    tokenSet.has('standard') ||
    tokenSet.has('standar') ||
    tokenSet.has('standardbow') ||
    tokenSet.has('standarbow') ||
    tokenSet.has('stdbow')
  ) {
    division = 'NASIONAL';
  }

  let age: CategoryAttributes['age'] = null;
  if (tokenSet.has('u9')) age = 'U9';
  else if (tokenSet.has('u10')) age = 'U10';
  else if (tokenSet.has('u12')) age = 'U12';
  else if (tokenSet.has('u15')) age = 'U15';
  else if (tokenSet.has('u18')) age = 'U18';
  else if (
    tokenSet.has('dewasa') ||
    tokenSet.has('umum') ||
    tokenSet.has('adult') ||
    tokenSet.has('senior') ||
    tokenSet.has('open')
  ) {
    age = 'UMUM';
  } else if (tokenSet.has('master') || tokenSet.has('veteran')) {
    age = 'MASTER';
  }

  let format: CategoryAttributes['format'] = 'INDIVIDUAL';
  if (tokenSet.has('mix') || tokenSet.has('mixed') || tokenSet.has('campuran')) {
    format = 'MIXED';
  } else if (tokenSet.has('team') || tokenSet.has('beregu') || tokenSet.has('regu')) {
    format = 'TEAM';
  }

  let gender: CategoryAttributes['gender'] = null;
  if (format === 'MIXED') {
    gender = 'MIXED';
  } else if (
    tokenSet.has('putra') ||
    tokenSet.has('pa') ||
    tokenSet.has('pria') ||
    tokenSet.has('men') ||
    tokenSet.has('man') ||
    tokenSet.has('male') ||
    tokenSet.has('laki') ||
    tokenSet.has('lelaki') ||
    tokenSet.has('cowok') ||
    tokenSet.has('boy') ||
    tokenSet.has('boys') ||
    /\blaki\s+laki\b/.test(joined)
  ) {
    gender = 'PUTRA';
  } else if (
    tokenSet.has('putri') ||
    tokenSet.has('pi') ||
    tokenSet.has('wanita') ||
    tokenSet.has('women') ||
    tokenSet.has('woman') ||
    tokenSet.has('female') ||
    tokenSet.has('perempuan') ||
    tokenSet.has('cewek') ||
    tokenSet.has('girl') ||
    tokenSet.has('girls')
  ) {
    gender = 'PUTRI';
  }

  return {
    division,
    age,
    gender,
    format,
    tokens: tokens.filter(t => !FILLER_TOKENS.has(t))
  };
}

/**
 * Intelligent category matcher against known category list
 */
function matchCategory(
  rawCat: string,
  categories: { key: string; label: string }[]
): { key: string; label: string } {
  const trimmedRaw = rawCat.trim();
  if (!trimmedRaw) {
    return categories[0] || { key: 'ADULT_PUTRA', label: 'Dewasa Putra' };
  }

  const cleanRaw = trimmedRaw.toLowerCase().replace(/[^a-z0-9]/g, '');

  // 1. Direct exact key or label match
  const directKey = categories.find(
    c => c.key.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanRaw
  );
  if (directKey) return directKey;

  const directLabel = categories.find(
    c => c.label.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanRaw
  );
  if (directLabel) return directLabel;

  // 2. Direct token-set equivalence (handles reordered words like "Putri Dewasa" or "U-15 Putra")
  const rawAttr = extractCategoryAttributes(trimmedRaw);
  const rawMeaningfulKey = [...new Set(rawAttr.tokens)].sort().join('|');
  if (rawMeaningfulKey) {
    const exactTokenMatch = categories.find(c => {
      const labelTokens = [...new Set(extractCategoryAttributes(c.label).tokens)].sort().join('|');
      return labelTokens === rawMeaningfulKey;
    });
    if (exactTokenMatch) return exactTokenMatch;
  }

  // 3. Structured attribute scoring (handles abbreviations, aliases, Indonesian/English terms, and WA presets)
  const categoryAttrs = categories.map(cat => ({
    cat,
    attr: extractCategoryAttributes(`${cat.key} ${cat.label}`)
  }));

  const hasAnyDivisionInEvent = categoryAttrs.some(item => item.attr.division !== null);
  const hasExactU9InEvent = categoryAttrs.some(item => item.attr.age === 'U9');
  const hasExactU10InEvent = categoryAttrs.some(item => item.attr.age === 'U10');
  const hasTeamFormatInEvent = categoryAttrs.some(item => item.attr.format !== 'INDIVIDUAL');

  let bestScore = -1;
  let bestMatches: { key: string; label: string }[] = [];

  for (const { cat, attr } of categoryAttrs) {
    if (rawAttr.gender && attr.gender && rawAttr.gender !== attr.gender) {
      continue;
    }
    if (rawAttr.format === 'MIXED' && attr.format !== 'MIXED') {
      continue;
    }
    if (rawAttr.format !== 'MIXED' && attr.format === 'MIXED') {
      continue;
    }
    if (rawAttr.format === 'TEAM' && attr.format !== 'TEAM') {
      continue;
    }
    if (rawAttr.format === 'INDIVIDUAL' && hasTeamFormatInEvent && attr.format === 'TEAM') {
      continue;
    }

    if (rawAttr.division && attr.division && rawAttr.division !== attr.division) {
      continue;
    }
    if (
      rawAttr.division &&
      !attr.division &&
      hasAnyDivisionInEvent &&
      categoryAttrs.some(item => item.attr.division === rawAttr.division)
    ) {
      continue;
    }

    let ageScore = 0;
    if (rawAttr.age && attr.age) {
      if (rawAttr.age === attr.age) {
        ageScore = 60;
      } else if (
        (rawAttr.age === 'U9' && attr.age === 'U10' && !hasExactU9InEvent) ||
        (rawAttr.age === 'U10' && attr.age === 'U9' && !hasExactU10InEvent)
      ) {
        ageScore = 25;
      } else {
        continue;
      }
    }

    let score = ageScore;
    let matchedAttributes = ageScore > 0 ? 1 : 0;

    if (rawAttr.division && attr.division === rawAttr.division) {
      score += 60;
      matchedAttributes++;
    }

    if (rawAttr.gender && attr.gender === rawAttr.gender) {
      score += 50;
      matchedAttributes++;
    }

    if (rawAttr.format === attr.format) {
      score += attr.format === 'INDIVIDUAL' ? 10 : 30;
    }

    const candTokenSet = new Set(attr.tokens);
    const sharedTokens = rawAttr.tokens.filter(t => candTokenSet.has(t)).length;
    const maxTokens = Math.max(rawAttr.tokens.length, attr.tokens.length, 1);
    const overlapRatio = sharedTokens / maxTokens;
    score += Math.round(overlapRatio * 25);

    const candDistinguishingCount =
      (attr.division ? 1 : 0) + (attr.age ? 1 : 0) + (attr.gender ? 1 : 0);

    const isConfident =
      matchedAttributes >= 2 ||
      (matchedAttributes === 1 && candDistinguishingCount <= 1 && overlapRatio >= 0.5) ||
      overlapRatio >= 0.85;

    if (!isConfident) continue;

    if (score > bestScore) {
      bestScore = score;
      bestMatches = [cat];
    } else if (score === bestScore) {
      bestMatches.push(cat);
    }
  }

  if (bestMatches.length === 1) {
    return bestMatches[0];
  }

  if (bestMatches.length > 1) {
    if (!rawAttr.division) {
      const nonWaMatch = bestMatches.find(m => !m.key.startsWith('WA_'));
      if (nonWaMatch) return nonWaMatch;
    }
    return bestMatches[0];
  }

  // Preserve unmatched custom category text instead of overwriting with Dewasa Putra
  return {
    key: trimmedRaw,
    label: trimmedRaw
  };
}

function normalizeGenderInput(rawGender: string): string {
  const clean = rawGender.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return '';
  if (
    clean === 'l' ||
    clean === 'lk' ||
    clean === 'laki' ||
    clean === 'lakilaki' ||
    clean === 'pria' ||
    clean === 'm' ||
    clean === 'male' ||
    clean === 'men' ||
    clean === 'man' ||
    clean === 'boy' ||
    clean === 'boys' ||
    clean === 'cowok' ||
    clean === 'pa' ||
    clean === 'putra' ||
    clean === 'lelaki'
  ) {
    return 'Putra';
  }
  if (
    clean === 'p' ||
    clean === 'pr' ||
    clean === 'perempuan' ||
    clean === 'wanita' ||
    clean === 'f' ||
    clean === 'female' ||
    clean === 'women' ||
    clean === 'woman' ||
    clean === 'girl' ||
    clean === 'girls' ||
    clean === 'cewek' ||
    clean === 'pi' ||
    clean === 'putri'
  ) {
    return 'Putri';
  }
  if (clean === 'mix' || clean === 'mixed' || clean === 'campuran') {
    return 'Campuran';
  }
  return rawGender.trim();
}

function classifyHeaderCell(cellText: string): string | null {
  const trimmed = cellText.trim();
  if (!trimmed || trimmed.length > 60) return null;
  const clean = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return null;

  if (
    clean.includes('kta') ||
    clean.includes('idcard') ||
    clean.includes('fespati') ||
    clean.includes('perpani') ||
    clean.includes('anggotano') ||
    clean === 'noanggota' ||
    clean.includes('kartuanggota')
  ) {
    return 'kta';
  }

  if (
    clean.includes('kategori') ||
    clean.includes('category') ||
    clean === 'kat' ||
    clean === 'cat' ||
    clean === 'kelas' ||
    clean === 'class' ||
    clean.includes('kelastanding') ||
    clean.includes('kelompok') ||
    clean.includes('nomorlomba') ||
    clean === 'grup' ||
    clean === 'group'
  ) {
    return 'category';
  }

  if (
    clean.includes('divisi') ||
    clean.includes('division') ||
    clean === 'busur' ||
    clean === 'jenisbusur' ||
    clean === 'bow'
  ) {
    return 'division';
  }

  if (
    clean === 'gender' ||
    clean.includes('jeniskelamin') ||
    clean === 'kelamin' ||
    clean === 'jk' ||
    clean === 'sex' ||
    clean === 'putraputri'
  ) {
    return 'gender';
  }

  if (
    (clean.includes('daerah') ||
      clean.includes('region') ||
      clean.includes('asal') ||
      clean.includes('kota') ||
      clean.includes('kabupaten') ||
      clean.includes('provinsi') ||
      clean.includes('domisili') ||
      clean.includes('wilayah') ||
      clean.includes('pengcab') ||
      clean.includes('pengprov')) &&
    !clean.includes('klub') &&
    !clean.includes('club')
  ) {
    return 'region';
  }

  if (
    clean.includes('klub') ||
    clean.includes('club') ||
    clean.includes('kontingen') ||
    clean.includes('instansi') ||
    clean.includes('sekolah')
  ) {
    return 'club';
  }

  if (
    (clean.includes('nama') ||
      clean === 'name' ||
      clean === 'peserta' ||
      clean === 'archer' ||
      clean === 'atlet' ||
      clean === 'athlete') &&
    !clean.includes('klub') &&
    !clean.includes('club') &&
    !clean.includes('kategori') &&
    !clean.includes('category') &&
    !clean.includes('daerah') &&
    !clean.includes('region') &&
    !clean.includes('kota') &&
    !clean.includes('kab') &&
    !clean.includes('provinsi') &&
    !clean.includes('divisi') &&
    !clean.includes('division') &&
    !clean.includes('kelas') &&
    !clean.includes('class') &&
    !clean.includes('kelompok') &&
    !clean.includes('instansi') &&
    !clean.includes('sekolah') &&
    !clean.includes('kontingen') &&
    !clean.includes('ortu') &&
    !clean.includes('orangtua') &&
    !clean.includes('wali') &&
    !clean.includes('pelatih') &&
    !clean.includes('coach') &&
    !clean.includes('manager')
  ) {
    return 'name';
  }

  if (clean.includes('bantalan') || clean.includes('target')) {
    return 'target';
  }

  if (clean === 'posisi' || clean === 'position' || clean === 'pos' || clean.includes('posisibantalan')) {
    return 'position';
  }

  if (clean.includes('gelombang') || clean.includes('wave') || clean.includes('sesi') || clean.includes('session')) {
    return 'wave';
  }

  if (
    clean.includes('telepon') ||
    clean.includes('phone') ||
    clean === 'hp' ||
    clean === 'nohp' ||
    clean === 'wa' ||
    clean === 'nowa' ||
    clean.includes('whatsapp') ||
    clean.includes('kontak')
  ) {
    return 'phone';
  }

  if (clean.includes('email') || clean.includes('mail') || clean.includes('surel')) {
    return 'email';
  }

  return null;
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV file into typed participant rows
 */
export async function parseArchersFromExcel(
  file: File,
  availableCategories: { key: string; label: string }[],
  defaultCategoryKey?: string
): Promise<{
  rows: ParsedArcherRow[];
  totalRawRows: number;
  headersFound: string[];
}> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('File Excel tidak memiliki lembar kerja (worksheet).');
  }

  let sheet = wb.Sheets[wb.SheetNames[0]];
  let rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false });

  if ((!rawData || rawData.length < 2) && wb.SheetNames.length > 1) {
    for (const sheetName of wb.SheetNames) {
      const candidateSheet = wb.Sheets[sheetName];
      const candidateData: any[][] = XLSX.utils.sheet_to_json(candidateSheet, { header: 1, blankrows: false });
      if (candidateData && candidateData.length >= 2) {
        sheet = candidateSheet;
        rawData = candidateData;
        break;
      }
    }
  }

  if (!rawData || rawData.length === 0) {
    throw new Error('File Excel kosong atau tidak memiliki data.');
  }

  // Score candidate header rows in the first 20 rows so title/instruction rows are skipped accurately
  let headerRowIndex = -1;
  let bestHeaderScore = 0;

  for (let i = 0; i < Math.min(rawData.length, 20); i++) {
    const row = rawData[i];
    if (!Array.isArray(row)) continue;

    const rolesFound = new Set<string>();
    row.forEach(cell => {
      const role = classifyHeaderCell(String(cell || ''));
      if (role) rolesFound.add(role);
    });

    if (rolesFound.size < 2) continue;

    let score = rolesFound.size * 10;
    if (rolesFound.has('name')) score += 15;
    if (rolesFound.has('category') || rolesFound.has('division')) score += 10;
    if (rolesFound.has('club') || rolesFound.has('region')) score += 5;

    if (score > bestHeaderScore) {
      bestHeaderScore = score;
      headerRowIndex = i;
    }
  }

  if (headerRowIndex === -1 && rawData.length > 0) {
    headerRowIndex = 0;
  }

  const rawHeaders = (rawData[headerRowIndex] || []).map(h => String(h || '').trim());

  // Map header columns flexibly
  let nameCol = -1;
  let ktaCol = -1;
  let clubCol = -1;
  let regionCol = -1;
  let catCol = -1;
  let divCol = -1;
  let genderCol = -1;
  let targetCol = -1;
  let posCol = -1;
  let waveCol = -1;
  let phoneCol = -1;
  let emailCol = -1;

  rawHeaders.forEach((h, idx) => {
    const role = classifyHeaderCell(h);
    if (!role) return;

    if (role === 'kta' && ktaCol === -1) ktaCol = idx;
    else if (role === 'category' && catCol === -1) catCol = idx;
    else if (role === 'division' && divCol === -1) divCol = idx;
    else if (role === 'gender' && genderCol === -1) genderCol = idx;
    else if (role === 'region' && regionCol === -1) regionCol = idx;
    else if (role === 'club' && clubCol === -1) clubCol = idx;
    else if (role === 'name' && nameCol === -1) nameCol = idx;
    else if (role === 'target' && targetCol === -1) targetCol = idx;
    else if (role === 'position' && posCol === -1) posCol = idx;
    else if (role === 'wave' && waveCol === -1) waveCol = idx;
    else if (role === 'phone' && phoneCol === -1) phoneCol = idx;
    else if (role === 'email' && emailCol === -1) emailCol = idx;
  });

  // Fallbacks by position if headers were generic (skip leading sequence column like "No")
  if (nameCol === -1 && rawHeaders.length > 0) {
    const firstClean = (rawHeaders[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if ((firstClean === 'no' || firstClean === 'nomor' || firstClean === 'id') && rawHeaders.length > 1) {
      nameCol = 1;
    } else {
      nameCol = 0;
    }
  }
  if (clubCol === -1 && rawHeaders.length > 1) {
    clubCol = nameCol === 0 ? 1 : nameCol + 1 < rawHeaders.length ? nameCol + 1 : 0;
  }

  const defaultCategory = availableCategories.find(c => c.key === defaultCategoryKey) || availableCategories[0] || { key: 'ADULT_PUTRA', label: 'Dewasa Putra' };

  const parsedRows: ParsedArcherRow[] = [];
  const dataRows = rawData.slice(headerRowIndex + 1);

  dataRows.forEach((row, rIdx) => {
    if (!Array.isArray(row) || row.length === 0) return;

    const rawName = nameCol >= 0 ? String(row[nameCol] || '').trim() : '';
    const rawKta = ktaCol >= 0 ? String(row[ktaCol] || '').trim() : '';
    const rawClub = clubCol >= 0 ? String(row[clubCol] || '').trim() : '';
    const rawRegion = regionCol >= 0 ? String(row[regionCol] || '').trim() : '';
    const rawCatVal = catCol >= 0 ? String(row[catCol] || '').trim() : '';
    const rawDivVal = divCol >= 0 ? String(row[divCol] || '').trim() : '';
    const rawGenderVal = genderCol >= 0 ? normalizeGenderInput(String(row[genderCol] || '')) : '';
    const rawTarget = targetCol >= 0 ? row[targetCol] : undefined;
    const rawPos = posCol >= 0 ? String(row[posCol] || '').trim().toUpperCase() : '';
    const rawWave = waveCol >= 0 ? row[waveCol] : undefined;
    const rawPhone = phoneCol >= 0 ? String(row[phoneCol] || '').trim() : '';
    const rawEmail = emailCol >= 0 ? String(row[emailCol] || '').trim() : '';

    // Combine division, category, and gender columns cleanly when split across columns
    const categoryParts: string[] = [];
    if (rawDivVal) categoryParts.push(rawDivVal);
    if (rawCatVal) {
      const catLower = rawCatVal.toLowerCase();
      if (!rawDivVal || !catLower.includes(rawDivVal.toLowerCase())) {
        categoryParts.push(rawCatVal);
      } else {
        categoryParts.length = 0;
        categoryParts.push(rawCatVal);
      }
    }
    const combinedBeforeGender = categoryParts.join(' ').trim();
    if (rawGenderVal) {
      const existingGender = extractCategoryAttributes(combinedBeforeGender).gender;
      if (!existingGender) {
        categoryParts.push(rawGenderVal);
      }
    }
    const effectiveRawCat = categoryParts.join(' ').trim();

    // If completely empty row, ignore
    if (!rawName && !rawClub && !rawRegion && !effectiveRawCat && !rawPhone && !rawKta) return;

    const matchedCat = effectiveRawCat ? matchCategory(effectiveRawCat, availableCategories) : defaultCategory;

    let targetNo: number | undefined = undefined;
    if (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') {
      const parsedNum = parseInt(String(rawTarget).replace(/[^0-9]/g, ''), 10);
      if (!isNaN(parsedNum) && parsedNum > 0) {
        targetNo = parsedNum;
      }
    }

    let position: 'A' | 'B' | 'C' | 'D' = 'A';
    if (rawPos) {
      const firstChar = rawPos[0];
      if (['A', 'B', 'C', 'D'].includes(firstChar)) {
        position = firstChar as 'A' | 'B' | 'C' | 'D';
      }
    }

    let wave = 1;
    if (rawWave !== undefined && rawWave !== null && rawWave !== '') {
      const parsedWave = parseInt(String(rawWave).replace(/[^0-9]/g, ''), 10);
      if (!isNaN(parsedWave) && parsedWave > 0) {
        wave = parsedWave;
      }
    }

    const isValid = rawName.length >= 2;
    let validationError: string | undefined = undefined;
    if (!isValid) {
      validationError = 'Nama peserta tidak boleh kosong (minimal 2 karakter)';
    }

    parsedRows.push({
      tempId: `imp_${Date.now()}_${rIdx}_${Math.random().toString(36).substring(2, 7)}`,
      name: rawName,
      ktaNumber: rawKta || undefined,
      club: rawClub || '-',
      region: rawRegion,
      category: matchedCat.key,
      categoryLabel: matchedCat.label,
      targetNo,
      position,
      wave,
      phone: rawPhone || '-',
      email: rawEmail || '-',
      selected: isValid,
      isValid,
      validationError
    });
  });

  return {
    rows: parsedRows,
    totalRawRows: dataRows.length,
    headersFound: rawHeaders
  };
}
