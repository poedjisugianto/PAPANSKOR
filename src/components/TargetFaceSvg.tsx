import React from 'react';
import { HbaRuleEngineConfig, JemparingRuleConfig, TargetType } from '../types';
import { getHbaTargetPointValues } from '../lib/traditionalRuleEngine';

export interface TargetFaceSvgProps {
  targetType: TargetType;
  onSelectScore?: (val: number | 'X') => void;
  className?: string;
  compact?: boolean;
  hbaConfig?: Partial<HbaRuleEngineConfig> | null;
  jemparingConfig?: Partial<JemparingRuleConfig> | null;
}

const NAVY = '#17427A';
const SKY = '#62A8DD';
const INK = '#0f172a';

export const TargetFaceSvg: React.FC<TargetFaceSvgProps> = ({
  targetType,
  onSelectScore,
  className = '',
  compact = false,
  hbaConfig,
  jemparingConfig
}) => {
  const interactive = Boolean(onSelectScore);
  const zoneClass = interactive
    ? 'cursor-pointer transition-opacity hover:opacity-90 active:opacity-75'
    : '';

  const handleTap = (score: number | 'X', e: React.MouseEvent) => {
    if (!onSelectScore) return;
    e.stopPropagation();
    onSelectScore(score);
  };

  // 1. HBA Panca Abilasa (7.5m: 5-4-3-1, 10m: 7-5-3-1)
  if (targetType === TargetType.HBA_ABILASA_7_5M || targetType === TargetType.HBA_ABILASA_10M) {
    const is10m = targetType === TargetType.HBA_ABILASA_10M;
    const centerVal = is10m ? 7 : 5;
    const midVal = is10m ? 5 : 4;
    const outerVal = 3;
    const cornerVal = 1;

    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label={is10m ? 'Target Face Panca Abilasa 10m (7-5-3-1)' : 'Target Face Panca Abilasa 7.5m (5-4-3-1)'}
        className={`select-none ${className}`}
      >
        <rect
          x="8"
          y="8"
          width="224"
          height="224"
          rx="10"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(cornerVal, e)}
        />
        {!compact &&
          [
            { x: 30, y: 40 },
            { x: 210, y: 40 },
            { x: 30, y: 212 },
            { x: 210, y: 212 }
          ].map((pos, idx) => (
            <text
              key={idx}
              x={pos.x}
              y={pos.y}
              textAnchor="middle"
              fill={INK}
              fontSize="20"
              fontWeight="900"
              className="pointer-events-none"
            >
              {cornerVal}
            </text>
          ))}
        <rect
          x={120 - 68}
          y={120 - 68}
          width="136"
          height="136"
          rx="28"
          ry="28"
          transform="rotate(45 120 120)"
          fill={NAVY}
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(outerVal, e)}
        />
        {!compact && (
          <>
            <text x="120" y="46" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" className="pointer-events-none">
              {outerVal}
            </text>
            <text x="120" y="204" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" className="pointer-events-none">
              {outerVal}
            </text>
          </>
        )}
        <rect
          x={120 - 48}
          y={120 - 48}
          width="96"
          height="96"
          rx="20"
          ry="20"
          transform="rotate(45 120 120)"
          fill={SKY}
          stroke="#ffffff"
          strokeWidth="2.5"
          className={zoneClass}
          onClick={e => handleTap(midVal, e)}
        />
        {!compact && (
          <>
            <text x="120" y="74" textAnchor="middle" fill={INK} fontSize="14" fontWeight="900" className="pointer-events-none">
              {midVal}
            </text>
            <text x="120" y="176" textAnchor="middle" fill={INK} fontSize="14" fontWeight="900" className="pointer-events-none">
              {midVal}
            </text>
          </>
        )}
        <rect
          x={120 - 27}
          y={120 - 27}
          width="54"
          height="54"
          rx="12"
          ry="12"
          transform="rotate(45 120 120)"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="3"
          className={zoneClass}
          onClick={e => handleTap(centerVal, e)}
        />
        <line x1="114" y1="114" x2="126" y2="126" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        <line x1="126" y1="114" x2="114" y2="126" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        {!compact && (
          <text x="120" y="128" textAnchor="middle" fill={INK} fontSize="24" fontWeight="900" className="pointer-events-none">
            {centerVal}
          </text>
        )}
      </svg>
    );
  }

  // 2. HBA Super Semar 3-Panel
  if (targetType === TargetType.HBA_SUPER_SEMAR) {
    return (
      <svg
        viewBox="0 0 680 240"
        role="img"
        aria-label="Target Face Super Semar Style 3-Panel (Kiri 5-4-3-1, Tengah 3-3-3-1, Kanan 5-4-3-1)"
        className={`select-none ${className}`}
      >
        <rect
          x="8"
          y="8"
          width="664"
          height="224"
          rx="12"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(1, e)}
        />
        <line x1="231" y1="12" x2="231" y2="228" stroke="#e2e8f0" strokeWidth="1.5" strokeDasharray="4 4" className="pointer-events-none" />
        <line x1="449" y1="12" x2="449" y2="228" stroke="#e2e8f0" strokeWidth="1.5" strokeDasharray="4 4" className="pointer-events-none" />
        {!compact &&
          [
            { x: 30, y: 36 }, { x: 210, y: 36 }, { x: 30, y: 214 }, { x: 210, y: 214 },
            { x: 252, y: 36 }, { x: 428, y: 36 }, { x: 252, y: 214 }, { x: 428, y: 214 },
            { x: 470, y: 36 }, { x: 650, y: 36 }, { x: 470, y: 214 }, { x: 650, y: 214 }
          ].map((pos, idx) => (
            <text key={idx} x={pos.x} y={pos.y} textAnchor="middle" fill={INK} fontSize="16" fontWeight="900" className="pointer-events-none">
              1
            </text>
          ))}
        <path
          d="M 168 58 Q 231 92 292 60 L 292 180 Q 231 148 168 182 Z"
          fill={NAVY}
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(3, e)}
        />
        <path
          d="M 388 60 Q 449 92 512 58 L 512 182 Q 449 148 388 180 Z"
          fill={NAVY}
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(3, e)}
        />
        {/* Left Circle */}
        <circle cx="120" cy="120" r="86" fill={NAVY} stroke={INK} strokeWidth="3.5" className={zoneClass} onClick={e => handleTap(3, e)} />
        <rect x="160" y="64" width="120" height="112" fill={NAVY} className="pointer-events-none" />
        <circle cx="120" cy="120" r="60" fill={SKY} stroke="#ffffff" strokeWidth="2.5" className={zoneClass} onClick={e => handleTap(4, e)} />
        <circle cx="120" cy="120" r="33" fill="#ffffff" stroke={INK} strokeWidth="3" className={zoneClass} onClick={e => handleTap(5, e)} />
        <line x1="115" y1="115" x2="125" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        <line x1="125" y1="115" x2="115" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        {!compact && (
          <>
            <text x="120" y="51" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="120" y="198" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="120" y="77" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">4</text>
            <text x="120" y="172" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">4</text>
            <text x="120" y="128" textAnchor="middle" fill={INK} fontSize="22" fontWeight="900" className="pointer-events-none">5</text>
          </>
        )}
        {/* Right Circle */}
        <circle cx="560" cy="120" r="86" fill={NAVY} stroke={INK} strokeWidth="3.5" className={zoneClass} onClick={e => handleTap(3, e)} />
        <rect x="400" y="64" width="120" height="112" fill={NAVY} className="pointer-events-none" />
        <circle cx="560" cy="120" r="60" fill={SKY} stroke="#ffffff" strokeWidth="2.5" className={zoneClass} onClick={e => handleTap(4, e)} />
        <circle cx="560" cy="120" r="33" fill="#ffffff" stroke={INK} strokeWidth="3" className={zoneClass} onClick={e => handleTap(5, e)} />
        <line x1="555" y1="115" x2="565" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        <line x1="565" y1="115" x2="555" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        {!compact && (
          <>
            <text x="560" y="51" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="560" y="198" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="560" y="77" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">4</text>
            <text x="560" y="172" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">4</text>
            <text x="560" y="128" textAnchor="middle" fill={INK} fontSize="22" fontWeight="900" className="pointer-events-none">5</text>
          </>
        )}
        {/* Center Diamond */}
        <rect x={340 - 65} y={120 - 65} width="130" height="130" rx="26" ry="26" transform="rotate(45 340 120)" fill={NAVY} stroke={INK} strokeWidth="3.5" className={zoneClass} onClick={e => handleTap(3, e)} />
        <rect x="260" y="82" width="160" height="76" fill={NAVY} className="pointer-events-none" />
        <rect x={340 - 46} y={120 - 46} width="92" height="92" rx="18" ry="18" transform="rotate(45 340 120)" fill={SKY} stroke="#ffffff" strokeWidth="2.5" className={zoneClass} onClick={e => handleTap(3, e)} />
        <rect x={340 - 26} y={120 - 26} width="52" height="52" rx="11" ry="11" transform="rotate(45 340 120)" fill="#ffffff" stroke={INK} strokeWidth="3" className={zoneClass} onClick={e => handleTap(3, e)} />
        <line x1="335" y1="115" x2="345" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        <line x1="345" y1="115" x2="335" y2="125" stroke="#cbd5e1" strokeWidth="1.5" className="pointer-events-none" />
        {!compact && (
          <>
            <text x="340" y="48" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="340" y="201" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="340" y="74" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="340" y="175" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">3</text>
            <text x="340" y="128" textAnchor="middle" fill={INK} fontSize="22" fontWeight="900" className="pointer-events-none">3</text>
          </>
        )}
      </svg>
    );
  }

  // 3. HBA Standar Circular (dinamis mengikuti hbaConfig.targetPointValues jika disetel)
  if (targetType === TargetType.HBA_TARGET) {
    const ptsDesc = getHbaTargetPointValues(targetType, hbaConfig); // e.g. [5, 4, 3, 2, 1]
    const ptsAsc = [...ptsDesc].sort((a, b) => a - b); // outer -> inner
    const paletteMap = [
      { fill: '#ffffff', text: INK, stroke: INK },
      { fill: '#0f172a', text: '#ffffff', stroke: '#ffffff' },
      { fill: '#2563eb', text: '#ffffff', stroke: '#ffffff' },
      { fill: '#dc2626', text: '#ffffff', stroke: '#ffffff' },
      { fill: '#facc15', text: INK, stroke: INK }
    ];
    const count = Math.max(1, ptsAsc.length);
    const maxR = 98;
    const minR = 20;

    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label={`Target Face HBA Standar (${ptsDesc.join('-')})`}
        className={`select-none ${className}`}
      >
        <rect x="8" y="8" width="224" height="224" rx="10" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2.5" />
        {ptsAsc.map((pt, idx) => {
          const r = count === 1 ? maxR : Math.round(maxR - ((maxR - minR) * idx) / (count - 1));
          const styleIdx = count <= 3
            ? [0, 2, 4][idx] ?? 4
            : count === 4
              ? [0, 2, 3, 4][idx] ?? 4
              : Math.min(4, idx);
          const color = paletteMap[styleIdx];
          const isInnermost = idx === count - 1;
          const nextR =
            idx === count - 1
              ? 0
              : Math.round(maxR - ((maxR - minR) * (idx + 1)) / (count - 1));
          const labelY = isInnermost ? 125 : 120 - Math.round((r + nextR) / 2) + 4;

          return (
            <React.Fragment key={`${pt}-${idx}`}>
              <circle
                cx="120"
                cy="120"
                r={r}
                fill={color.fill}
                stroke={color.stroke}
                strokeWidth={idx === 0 || isInnermost ? 2.5 : 1.5}
                className={zoneClass}
                onClick={e => handleTap(pt, e)}
              />
              {!compact && (
                <text
                  x="120"
                  y={labelY}
                  textAnchor="middle"
                  fill={color.text}
                  fontSize={isInnermost ? '16' : '12'}
                  fontWeight="900"
                  className="pointer-events-none"
                >
                  {pt}
                </text>
              )}
            </React.Fragment>
          );
        })}
      </svg>
    );
  }

  // 4. Bandul Jemparing (Molo Merah, Jangga Kuning, Awak Putih, Bandul Bawah/Pocong)
  if (targetType === TargetType.BANDUL_JEMPARING) {
    const moloPts = Number(jemparingConfig?.moloPoints) || 3;
    const awakPts = Number(jemparingConfig?.awakPoints) || 1;

    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label={`Bandul Jemparing (Molo Merah ${moloPts}, Awak Putih ${awakPts})`}
        className={`select-none ${className}`}
      >
        <rect x="8" y="8" width="224" height="224" rx="12" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
        {/* Crossbar & Hanging Rope */}
        <line x1="78" y1="18" x2="162" y2="18" stroke="#78350f" strokeWidth="5" strokeLinecap="round" className="pointer-events-none" />
        <line x1="120" y1="18" x2="120" y2="34" stroke="#92400e" strokeWidth="3" className="pointer-events-none" />
        {/* Top Brass Bell */}
        <circle cx="120" cy="36" r="5" fill="#eab308" stroke="#78350f" strokeWidth="1.8" className="pointer-events-none" />

        {/* Molo / Sirah (Kepala - Merah) */}
        <circle
          cx="120"
          cy="68"
          r="27"
          fill="#dc2626"
          stroke="#7f1d1d"
          strokeWidth="3"
          className={zoneClass}
          onClick={e => handleTap(moloPts, e)}
        />
        {!compact && (
          <>
            <text x="120" y="71" textAnchor="middle" fill="#ffffff" fontSize="18" fontWeight="900" className="pointer-events-none">
              {moloPts}
            </text>
            <text x="120" y="84" textAnchor="middle" fill="#fee2e2" fontSize="8" fontWeight="900" className="pointer-events-none">
              MOLO
            </text>
          </>
        )}

        {/* Jangga (Leher - Kuning) */}
        <rect x="95" y="94" width="50" height="8" rx="2" fill="#facc15" stroke={INK} strokeWidth="2" className="pointer-events-none" />

        {/* Awak (Badan - Silinder Putih) */}
        <rect
          x="94"
          y="102"
          width="52"
          height="92"
          rx="10"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="3"
          className={zoneClass}
          onClick={e => handleTap(awakPts, e)}
        />
        <rect x="96" y="148" width="48" height="4" fill="#e2e8f0" className="pointer-events-none" />
        {!compact && (
          <>
            <text x="120" y="136" textAnchor="middle" fill={INK} fontSize="20" fontWeight="900" className="pointer-events-none">
              {awakPts}
            </text>
            <text x="120" y="172" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="900" className="pointer-events-none">
              AWAK
            </text>
          </>
        )}

        {/* Bottom Cord & Weight (Pocong/Bocong) */}
        <line x1="120" y1="194" x2="120" y2="210" stroke="#92400e" strokeWidth="2.8" className="pointer-events-none" />
        <circle cx="120" cy="217" r="7.5" fill="#1e293b" stroke={INK} strokeWidth="2" className="pointer-events-none" />
      </svg>
    );
  }

  // 5. Face Mega Mendung (100x100cm: Spot Atas 10 Kuning, 9 Merah, 8 Putih, 7 Biru Muda; Spot Bawah 6 Kuning, 5 Merah, 4 Putih, 3 Biru Muda; Kontur 2 Navy; Luar 1 Putih)
  if (targetType === TargetType.FACE_MEGA_MENDUNG) {
    const CYAN = '#00b4e6';
    const NAVY_MEGA = '#1e3461';
    const RED = '#e11d24';
    const GOLD = '#facc15';

    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face Mega Mendung (Spot Atas 10-7, Spot Bawah 6-3, Navy 2, Luar 1)"
        className={`select-none ${className}`}
      >
        <rect x="6" y="6" width="228" height="228" rx="10" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
        {/* Ring 1: White Outer Circle */}
        <circle
          cx="120"
          cy="120"
          r="108"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="2.5"
          className={zoneClass}
          onClick={e => handleTap(1, e)}
        />
        {/* Four Subtle Outer Cloud-Curl Ornaments */}
        {[
          'M 42 74 Q 53 63 63 72 Q 54 81 42 74 Z',
          'M 198 74 Q 187 63 177 72 Q 186 81 198 74 Z',
          'M 42 184 Q 53 173 63 182 Q 54 191 42 184 Z',
          'M 198 184 Q 187 173 177 182 Q 186 191 198 184 Z'
        ].map((d, i) => (
          <path key={i} d={d} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" className="pointer-events-none" />
        ))}
        {!compact && (
          <text x="212" y="124" textAnchor="middle" fill={INK} fontSize="10" fontWeight="900" className="pointer-events-none">
            1
          </text>
        )}

        {/* Lower Diamond Outer Bands (cy = 146): Ring 2 Navy, Ring 3 Cyan, Ring 4 White */}
        <rect
          x={120 - 52}
          y={146 - 52}
          width="104"
          height="104"
          rx="8"
          transform="rotate(45 120 146)"
          fill={NAVY_MEGA}
          stroke={INK}
          strokeWidth="2"
          className={zoneClass}
          onClick={e => handleTap(2, e)}
        />
        <rect
          x={120 - 44}
          y={146 - 44}
          width="88"
          height="88"
          rx="7"
          transform="rotate(45 120 146)"
          fill={CYAN}
          stroke={INK}
          strokeWidth="1.8"
          className={zoneClass}
          onClick={e => handleTap(3, e)}
        />
        <rect
          x={120 - 36}
          y={146 - 36}
          width="72"
          height="72"
          rx="6"
          transform="rotate(45 120 146)"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="1.8"
          className={zoneClass}
          onClick={e => handleTap(4, e)}
        />

        {/* Upper Spot Diamond (cy = 67): 7 Cyan, 8 White, 9 Red, 10 Yellow */}
        <rect
          x={120 - 32}
          y={67 - 32}
          width="64"
          height="64"
          rx="7"
          transform="rotate(45 120 67)"
          fill={CYAN}
          stroke={INK}
          strokeWidth="1.8"
          className={zoneClass}
          onClick={e => handleTap(7, e)}
        />
        <rect
          x={120 - 24.5}
          y={67 - 24.5}
          width="49"
          height="49"
          rx="5"
          transform="rotate(45 120 67)"
          fill="#ffffff"
          stroke={INK}
          strokeWidth="1.8"
          className={zoneClass}
          onClick={e => handleTap(8, e)}
        />
        <rect
          x={120 - 17}
          y={67 - 17}
          width="34"
          height="34"
          rx="4"
          transform="rotate(45 120 67)"
          fill={RED}
          stroke={INK}
          strokeWidth="1.6"
          className={zoneClass}
          onClick={e => handleTap(9, e)}
        />
        <circle cx="120" cy="67" r="10.5" fill={GOLD} stroke={INK} strokeWidth="1.6" className={zoneClass} onClick={e => handleTap(10, e)} />

        {/* Lower Spot Inner Zones (cy = 146): 5 Red, 6 Yellow Circle */}
        <rect
          x={120 - 27.5}
          y={146 - 27.5}
          width="55"
          height="55"
          rx="5"
          transform="rotate(45 120 146)"
          fill={RED}
          stroke={INK}
          strokeWidth="1.8"
          className={zoneClass}
          onClick={e => handleTap(5, e)}
        />
        <circle cx="120" cy="146" r="21.5" fill={GOLD} stroke={INK} strokeWidth="1.8" className={zoneClass} onClick={e => handleTap(6, e)} />
        <line x1="116" y1="146" x2="124" y2="146" stroke={INK} strokeWidth="1.4" className="pointer-events-none" />
        <line x1="120" y1="142" x2="120" y2="150" stroke={INK} strokeWidth="1.4" className="pointer-events-none" />

        {!compact && (
          <>
            {/* Upper Spot Numbers */}
            <text x="155" y="70" textAnchor="middle" fill={INK} fontSize="7.5" fontWeight="900" className="pointer-events-none">7</text>
            <text x="145" y="70" textAnchor="middle" fill={INK} fontSize="7.5" fontWeight="900" className="pointer-events-none">8</text>
            <text x="135" y="70" textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="900" className="pointer-events-none">9</text>
            <text x="120" y="70.5" textAnchor="middle" fill={INK} fontSize="8.5" fontWeight="900" className="pointer-events-none">10</text>
            {/* Lower Spot Numbers */}
            <text x="135" y="149.5" textAnchor="middle" fill={INK} fontSize="9.5" fontWeight="900" className="pointer-events-none">6</text>
            <text x="149" y="149.5" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="900" className="pointer-events-none">5</text>
            <text x="163" y="149.5" textAnchor="middle" fill={INK} fontSize="8" fontWeight="900" className="pointer-events-none">4</text>
            <text x="174" y="149.5" textAnchor="middle" fill={INK} fontSize="8" fontWeight="900" className="pointer-events-none">3</text>
            <text x="187" y="149.5" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="900" className="pointer-events-none">2</text>
          </>
        )}
      </svg>
    );
  }

  // 6A. Ring Puta (60cm Circular: Outer 1 Maroon, Center 2 White with Gold 6-Petal Rosette)
  if (targetType === TargetType.TRADITIONAL_PUTA) {
    const MAROON = '#6d222d';
    const GOLD = '#facc15';
    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face Ring Puta (Pusat 2 Putih-Emas, Luar 1 Maroon)"
        className={`select-none ${className}`}
      >
        <rect x="8" y="8" width="224" height="224" rx="12" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
        {/* Outer Ring 1: Maroon */}
        <circle
          cx="120"
          cy="120"
          r="102"
          fill={MAROON}
          stroke="#4a151c"
          strokeWidth="2.5"
          className={zoneClass}
          onClick={e => handleTap(1, e)}
        />
        {/* Inner Ring 2: White */}
        <circle
          cx="120"
          cy="120"
          r="46"
          fill="#ffffff"
          stroke="#4a151c"
          strokeWidth="2.5"
          className={zoneClass}
          onClick={e => handleTap(2, e)}
        />
        {/* Decorative 6-Petal Gold Rosette inside Center Ring 2 */}
        <g transform="translate(120, 120)" className="pointer-events-none">
          {[0, 60, 120, 180, 240, 300].map(deg => (
            <path
              key={deg}
              d="M 0 -9 C 4.5 -14, 4.5 -23, 0 -29 C -4.5 -23, -4.5 -14, 0 -9 Z"
              fill={GOLD}
              transform={`rotate(${deg})`}
            />
          ))}
          {[30, 90, 150, 210, 270, 330].map(deg => (
            <path
              key={`outer-${deg}`}
              d="M -14 -25 Q 0 -33 14 -25 Q 0 -22 -14 -25 Z"
              fill={GOLD}
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="8" fill={GOLD} />
          <line x1="-3.5" y1="0" x2="3.5" y2="0" stroke={INK} strokeWidth="1.3" />
          <line x1="0" y1="-3.5" x2="0" y2="3.5" stroke={INK} strokeWidth="1.3" />
        </g>
        {!compact && (
          <>
            <text x="42" y="125" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" className="pointer-events-none">1</text>
            <text x="198" y="125" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" className="pointer-events-none">1</text>
            <text x="82" y="125" textAnchor="middle" fill={MAROON} fontSize="13" fontWeight="900" className="pointer-events-none">2</text>
            <text x="158" y="125" textAnchor="middle" fill={MAROON} fontSize="13" fontWeight="900" className="pointer-events-none">2</text>
          </>
        )}
      </svg>
    );
  }

  // 6B. Puta Ottoman / Turkey (110x77cm Pear Shield: Leather Tan Body 1, Black/Ivory Center Rosette 2)
  if (targetType === TargetType.PUTA) {
    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face Puta Ottoman (Pusat 2, Perisai 1)"
        className={`select-none ${className}`}
      >
        <defs>
          <linearGradient id="putaParchment" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#c98b42" />
            <stop offset="50%" stopColor="#edd1a3" />
            <stop offset="100%" stopColor="#c98b42" />
          </linearGradient>
        </defs>
        <rect x="8" y="8" width="224" height="224" rx="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
        {/* Pear / Gourd Shield Body (1 poin) */}
        <path
          d="M 120 15 C 148 15, 156 58, 166 86 C 178 114, 196 138, 194 174 C 192 206, 162 223, 120 223 C 78 223, 48 206, 46 174 C 44 138, 62 114, 74 86 C 84 58, 92 15, 120 15 Z"
          fill="url(#putaParchment)"
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(1, e)}
        />
        {/* Decorative Upper Rosette & Ornament Dots */}
        <g transform="translate(120, 56)" className="pointer-events-none">
          <circle cx="0" cy="0" r="14" fill="none" stroke={INK} strokeWidth="2.5" />
          {[0, 60, 120, 180, 240, 300].map(deg => (
            <polygon key={deg} points="0,-2 -3,-12 3,-12" fill={INK} transform={`rotate(${deg})`} />
          ))}
          <circle cx="0" cy="0" r="3" fill="#ffffff" stroke={INK} strokeWidth="1.5" />
          <path d="M -3 16 L 3 16 L 1.5 34 Q 0 38 -1.5 34 Z" fill="none" stroke={INK} strokeWidth="2" />
        </g>
        {[
          { cx: 100, cy: 79, dark: false }, { cx: 140, cy: 79, dark: false },
          { cx: 105, cy: 104, dark: true }, { cx: 135, cy: 104, dark: true },
          { cx: 90, cy: 120, dark: false }, { cx: 150, cy: 120, dark: false },
          { cx: 83, cy: 142, dark: true }, { cx: 157, cy: 142, dark: true },
          { cx: 88, cy: 164, dark: true }, { cx: 152, cy: 164, dark: true },
          { cx: 120, cy: 182, dark: true },
          { cx: 90, cy: 204, dark: true }, { cx: 150, cy: 204, dark: true }, { cx: 120, cy: 206, dark: false }
        ].map((dot, idx) => (
          <circle
            key={idx}
            cx={dot.cx}
            cy={dot.cy}
            r="4.2"
            fill={dot.dark ? INK : '#e2e8f0'}
            stroke={INK}
            strokeWidth="1.2"
            className="pointer-events-none"
          />
        ))}
        {/* Center Rosette Target (2 poin) */}
        <circle
          cx="120"
          cy="142"
          r="24"
          fill="#f8fafc"
          stroke={INK}
          strokeWidth="3.5"
          className={zoneClass}
          onClick={e => handleTap(2, e)}
        />
        <g transform="translate(120, 142)" className="pointer-events-none">
          {[0, 60, 120, 180, 240, 300].map(deg => (
            <polygon key={deg} points="0,-5 -5.5,-20 5.5,-20" fill={INK} transform={`rotate(${deg})`} />
          ))}
          <circle cx="0" cy="0" r="4.5" fill="#ffffff" stroke={INK} strokeWidth="1.5" />
        </g>
        {!compact && (
          <>
            <text x="120" y="34" textAnchor="middle" fill={INK} fontSize="13" fontWeight="900" className="pointer-events-none">1</text>
            <text x="150" y="146" textAnchor="middle" fill={INK} fontSize="11" fontWeight="900" className="pointer-events-none">2</text>
          </>
        )}
      </svg>
    );
  }

  // 7. Traditional 6-Ring (6-5-4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)
  if (targetType === TargetType.TRADITIONAL_6_RING) {
    const rings = [
      { val: 1, r: 106, fill: '#00b4e6', stroke: INK, text: INK, y: 124, x: 215 },
      { val: 2, r: 89, fill: '#ffffff', stroke: INK, text: INK, y: 124, x: 199 },
      { val: 3, r: 72, fill: '#e11d24', stroke: INK, text: '#ffffff', y: 124, x: 182 },
      { val: 4, r: 55, fill: '#facc15', stroke: INK, text: INK, y: 124, x: 165 },
      { val: 5, r: 38, fill: '#facc15', stroke: INK, text: INK, y: 124, x: 148 },
      { val: 6, r: 20, fill: '#facc15', stroke: INK, text: INK, y: 124, x: 131 }
    ];
    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face Ring 6 Tradisional (6-4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)"
        className={`select-none ${className}`}
      >
        <rect x="6" y="6" width="228" height="228" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
        {rings.map((ring, idx) => (
          <React.Fragment key={ring.val}>
            <circle
              cx="120"
              cy="120"
              r={ring.r}
              fill={ring.fill}
              stroke={ring.stroke}
              strokeWidth={idx === 0 || idx === 5 ? 2.2 : 1.6}
              className={zoneClass}
              onClick={e => handleTap(ring.val, e)}
            />
            {!compact && (
              <text
                x={ring.x}
                y={ring.y}
                textAnchor="middle"
                fill={ring.text}
                fontSize="11"
                fontWeight="900"
                className="pointer-events-none"
              >
                {ring.val}
              </text>
            )}
          </React.Fragment>
        ))}
        {/* Center + Crosshair */}
        <circle cx="120" cy="120" r="6.5" fill="none" stroke={INK} strokeWidth="1.2" className="pointer-events-none" />
        <line x1="116" y1="120" x2="124" y2="120" stroke={INK} strokeWidth="1.3" className="pointer-events-none" />
        <line x1="120" y1="116" x2="120" y2="124" stroke={INK} strokeWidth="1.3" className="pointer-events-none" />
      </svg>
    );
  }

  // 8. Face 5-Ring Tradisional (U9/U12: 5 & 4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)
  if (targetType === TargetType.FACE_5_RING) {
    const rings = [
      { val: 1, r: 106, fill: '#00b4e6', stroke: INK, text: INK, x: 215, y: 124 },
      { val: 2, r: 85, fill: '#ffffff', stroke: INK, text: INK, x: 194, y: 124 },
      { val: 3, r: 64, fill: '#e11d24', stroke: INK, text: '#ffffff', x: 173, y: 124 },
      { val: 4, r: 44, fill: '#facc15', stroke: INK, text: INK, x: 153, y: 124 },
      { val: 5, r: 23, fill: '#facc15', stroke: INK, text: INK, x: 133, y: 124 }
    ];
    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face 5-Ring Tradisional (5-4 Kuning, 3 Merah, 2 Putih, 1 Biru Muda)"
        className={`select-none ${className}`}
      >
        <rect x="6" y="6" width="228" height="228" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
        {rings.map((ring, idx) => (
          <React.Fragment key={ring.val}>
            <circle
              cx="120"
              cy="120"
              r={ring.r}
              fill={ring.fill}
              stroke={ring.stroke}
              strokeWidth={idx === 0 || idx === 4 ? 2.2 : 1.6}
              className={zoneClass}
              onClick={e => handleTap(ring.val, e)}
            />
            {!compact && (
              <text
                x={ring.x}
                y={ring.y}
                textAnchor="middle"
                fill={ring.text}
                fontSize="11.5"
                fontWeight="900"
                className="pointer-events-none"
              >
                {ring.val}
              </text>
            )}
          </React.Fragment>
        ))}
        {/* Center + Crosshair */}
        <circle cx="120" cy="120" r="6.5" fill="none" stroke={INK} strokeWidth="1.2" className="pointer-events-none" />
        <line x1="116" y1="120" x2="124" y2="120" stroke={INK} strokeWidth="1.3" className="pointer-events-none" />
        <line x1="120" y1="116" x2="120" y2="124" stroke={INK} strokeWidth="1.3" className="pointer-events-none" />
      </svg>
    );
  }

  // 9. Face 3x20cm Vertical Triple Spot (X, 10, 9, 8, 7, 6)
  if (targetType === TargetType.FACE_3X20) {
    const spotsY = [48, 120, 192];
    const spotRings: { val: number | 'X'; r: number; fill: string; stroke: string; text: string }[] = [
      { val: 6, r: 32, fill: '#2563eb', stroke: INK, text: '#ffffff' },
      { val: 7, r: 26, fill: '#dc2626', stroke: '#ffffff', text: '#ffffff' },
      { val: 8, r: 20, fill: '#dc2626', stroke: '#fca5a5', text: '#ffffff' },
      { val: 9, r: 14, fill: '#facc15', stroke: INK, text: INK },
      { val: 10, r: 9, fill: '#facc15', stroke: INK, text: INK },
      { val: 'X', r: 4.5, fill: '#facc15', stroke: INK, text: INK }
    ];

    return (
      <svg
        viewBox="0 0 240 240"
        role="img"
        aria-label="Target Face 3x20cm Vertical (6-10 & X)"
        className={`select-none ${className}`}
      >
        <rect x="64" y="6" width="112" height="228" rx="10" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
        {spotsY.map((cy, spotIdx) => (
          <g key={cy}>
            {spotRings.map((ring) => (
              <circle
                key={`${cy}-${ring.val}`}
                cx="120"
                cy={cy}
                r={ring.r}
                fill={ring.fill}
                stroke={ring.stroke}
                strokeWidth={ring.val === 'X' ? 0.9 : 1.2}
                className={zoneClass}
                onClick={e => handleTap(ring.val, e)}
              />
            ))}
            {!compact && spotIdx === 1 && (
              <>
                <text x="120" y={cy - 27} textAnchor="middle" fill="#ffffff" fontSize="6" fontWeight="900" className="pointer-events-none">6</text>
                <text x="120" y={cy - 21} textAnchor="middle" fill="#ffffff" fontSize="6" fontWeight="900" className="pointer-events-none">7</text>
                <text x="120" y={cy - 15} textAnchor="middle" fill="#ffffff" fontSize="6" fontWeight="900" className="pointer-events-none">8</text>
                <text x="120" y={cy - 9.5} textAnchor="middle" fill={INK} fontSize="5.5" fontWeight="900" className="pointer-events-none">9</text>
                <text x="120" y={cy + 2.5} textAnchor="middle" fill={INK} fontSize="6.5" fontWeight="900" className="pointer-events-none">X</text>
              </>
            )}
          </g>
        ))}
        {!compact && (
          <text x="166" y="226" textAnchor="end" fill="#64748b" fontSize="9" fontWeight="800" className="pointer-events-none">
            3×20
          </text>
        )}
      </svg>
    );
  }

  // 10. World Archery / Standard 10-Ring Full Face (FACE_122, FACE_80, FACE_60, FACE_40, STANDARD)
  const sizeTag =
    targetType === TargetType.FACE_122
      ? '122cm'
      : targetType === TargetType.FACE_80
        ? '80cm'
        : targetType === TargetType.FACE_60
          ? '60cm'
          : targetType === TargetType.FACE_40
            ? '40cm'
            : '10-Zone';

  const waRings: { val: number | 'X'; r: number; fill: string; stroke: string; text: string; textY: number }[] = [
    { val: 1, r: 108, fill: '#ffffff', stroke: INK, text: INK, textY: 20 },
    { val: 2, r: 98, fill: '#ffffff', stroke: '#475569', text: INK, textY: 30 },
    { val: 3, r: 88, fill: '#0f172a', stroke: '#ffffff', text: '#ffffff', textY: 40 },
    { val: 4, r: 78, fill: '#0f172a', stroke: '#94a3b8', text: '#ffffff', textY: 50 },
    { val: 5, r: 68, fill: '#2563eb', stroke: '#ffffff', text: '#ffffff', textY: 60 },
    { val: 6, r: 58, fill: '#2563eb', stroke: '#93c5fd', text: '#ffffff', textY: 70 },
    { val: 7, r: 48, fill: '#dc2626', stroke: '#ffffff', text: '#ffffff', textY: 80 },
    { val: 8, r: 38, fill: '#dc2626', stroke: '#fca5a5', text: '#ffffff', textY: 90 },
    { val: 9, r: 28, fill: '#facc15', stroke: INK, text: INK, textY: 99 },
    { val: 10, r: 19, fill: '#facc15', stroke: INK, text: INK, textY: 135 },
    { val: 'X', r: 10, fill: '#facc15', stroke: INK, text: INK, textY: 123 }
  ];

  return (
    <svg
      viewBox="0 0 240 240"
      role="img"
      aria-label={`Target Face Standard 10-Ring (${sizeTag})`}
      className={`select-none ${className}`}
    >
      <rect x="6" y="6" width="228" height="228" rx="10" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
      {waRings.map((ring) => (
        <React.Fragment key={String(ring.val)}>
          <circle
            cx="120"
            cy="120"
            r={ring.r}
            fill={ring.fill}
            stroke={ring.stroke}
            strokeWidth={ring.val === 1 ? 2 : ring.val === 'X' ? 1 : 1.2}
            strokeDasharray={ring.val === 'X' ? '2 1.5' : undefined}
            className={zoneClass}
            onClick={e => handleTap(ring.val, e)}
          />
          {!compact && (
            <text
              x="120"
              y={ring.textY}
              textAnchor="middle"
              fill={ring.text}
              fontSize={ring.val === 'X' ? '9' : ring.val === 10 ? '7.5' : '8'}
              fontWeight="900"
              className="pointer-events-none"
            >
              {ring.val}
            </text>
          )}
        </React.Fragment>
      ))}
      {!compact && (
        <text x="224" y="226" textAnchor="end" fill="#64748b" fontSize="9.5" fontWeight="800" className="pointer-events-none">
          {sizeTag}
        </text>
      )}
    </svg>
  );
};

export default TargetFaceSvg;
