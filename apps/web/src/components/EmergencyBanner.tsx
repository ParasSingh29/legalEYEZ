import React from 'react';
import { AlertTriangle, Phone } from 'lucide-react';

interface EmergencyBannerProps {
  message: string;
}

const EmergencyBanner = ({ message }: EmergencyBannerProps) => {
  return (
    <div className="bg-risk-fraud p-4 rounded-3xl text-white shadow-lg shadow-risk-fraud/20 flex flex-col gap-3.5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="font-bold uppercase tracking-widest text-[10px] opacity-85">Emergency Detected</span>
          <p className="font-semibold text-sm leading-snug">{message}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <a
          href="tel:112"
          className="flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-white text-risk-fraud rounded-2xl text-xs font-bold hover:bg-white/90 transition-all shadow-sm"
        >
          <Phone className="w-3.5 h-3.5" />
          Call 112
        </a>
        <a
          href="tel:1930"
          className="flex items-center justify-center gap-1.5 py-2.5 min-h-[44px] bg-white/20 text-white rounded-2xl text-xs font-bold hover:bg-white/30 transition-all border border-white/20"
        >
          <Phone className="w-3.5 h-3.5" />
          Call 1930
        </a>
      </div>
    </div>
  );
};

export default EmergencyBanner;
