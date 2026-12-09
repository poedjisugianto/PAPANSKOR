import React from 'react';
import { CloudOff, RefreshCw, UploadCloud } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  pendingCount?: number;
  isSyncing?: boolean;
  onSyncNow?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingCount = 0,
  isSyncing = false,
  onSyncNow
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0 && !isSyncing) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 z-[90] flex items-center gap-2 print:hidden">
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-lg border border-amber-600">
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span>Mode Offline · Tersimpan Lokal (Dexie)</span>
        </div>
      )}

      {pendingCount > 0 && (
        <button
          type="button"
          disabled={!isOnline || isSyncing}
          onClick={onSyncNow}
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-black uppercase tracking-wider shadow-lg border transition-all ${
            isOnline
              ? 'bg-slate-900 text-white border-slate-700 hover:bg-arcus-red cursor-pointer'
              : 'bg-slate-800/95 text-slate-200 border-slate-700 cursor-default'
          }`}
          title={isOnline ? 'Klik untuk sinkronkan antrean skor ke cloud' : 'Menunggu sinyal internet untuk sinkronisasi'}
        >
          {isSyncing ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
          ) : (
            <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
          )}
          <span>{pendingCount} Antrean Sync</span>
        </button>
      )}
    </div>
  );
};

export default OfflineIndicator;
