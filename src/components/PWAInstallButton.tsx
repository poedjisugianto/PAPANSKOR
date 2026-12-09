import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = ''
}) => {
  const { isInstallable, isInstalled, platform, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || !isInstallable) {
    return null;
  }

  if (platform === 'ios') {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-800 shadow-sm hover:border-arcus-red hover:text-arcus-red transition-all ${className}`}
        >
          <Smartphone className="w-3.5 h-3.5 text-arcus-red shrink-0" />
          <span>{compact ? 'Install' : 'Install App'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-black font-oswald uppercase text-slate-900">
                    Install Arcus di iPhone / iPad
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Akses cepat dan skoring tetap siap saat sinyal lemah di lapangan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <li>
                  1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah/atas Safari.
                </li>
                <li>
                  2. Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                </li>
                <li>
                  3. Ketuk <strong>Tambah (Add)</strong> di pojok kanan atas.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-black uppercase tracking-wider text-white hover:bg-slate-800 transition-all"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className={`inline-flex items-center gap-1.5 rounded-lg bg-arcus-red px-3.5 py-2 text-[10px] font-black uppercase tracking-wider text-white shadow-sm hover:bg-rose-600 active:scale-95 transition-all ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{compact ? 'Install' : 'Install App'}</span>
    </button>
  );
};

export default PWAInstallButton;
