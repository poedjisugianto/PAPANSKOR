import React from 'react';
import { Clock, ExternalLink, Monitor } from 'lucide-react';
import { useTranslation } from '../lib/i18n';

const OFFICIAL_TIMER_URL = 'https://ais-pre-ihwvpfbazwbyenzfsn3unw-238734823836.asia-southeast1.run.app/';

interface Props {
  tournamentName?: string;
}

export default function ArcheryTimerPanel({ tournamentName }: Props) {
  const { t } = useTranslation();

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-6">
      {/* Main Archery Timer Card */}
      <div className="bg-slate-950 text-white rounded-3xl p-8 md:p-12 border border-slate-800 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-slate-800 pb-8">
          <div className="flex items-start gap-4 max-w-2xl">
            <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold text-teal-400 tracking-wide">
                {tournamentName ? `Tournament · ${tournamentName}` : t('nav.timer')}
              </p>
              <h2 className="text-2xl md:text-3xl font-black font-oswald uppercase italic tracking-tight text-white">
                {t('timer.title')}
              </h2>
              <p className="text-slate-300 text-xs md:text-sm leading-relaxed">
                {t('timer.desc')}
              </p>
            </div>
          </div>

          <a
            href={OFFICIAL_TIMER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-7 py-4 bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 shrink-0 whitespace-nowrap shadow-sm"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{t('timer.openBtn')}</span>
          </a>
        </div>

        {/* Setup Guide */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-2">
            <div className="flex items-center gap-2 text-teal-400 text-xs font-black uppercase tracking-wider font-mono">
              <Monitor className="w-4 h-4" />
              <span>{t('timer.step1')}</span>
            </div>
            <p className="text-slate-300 text-xs leading-relaxed">
              {t('timer.step1Desc')}
            </p>
          </div>
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-2">
            <div className="flex items-center gap-2 text-teal-400 text-xs font-black uppercase tracking-wider font-mono">
              <Clock className="w-4 h-4" />
              <span>{t('timer.step2')}</span>
            </div>
            <p className="text-slate-300 text-xs leading-relaxed">
              {t('timer.step2Desc')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
