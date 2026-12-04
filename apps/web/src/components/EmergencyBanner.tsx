import React from 'react';
import { AlertTriangle, Phone } from 'lucide-react';

interface EmergencyBannerProps {
  message: string;
}

const EmergencyBanner = ({ message }: EmergencyBannerProps) => {
  return (
    <div className="bg-risk-fraud p-4 md:p-6 rounded-3xl text-white shadow-lg shadow-risk-fraud/20 flex flex-col md:flex-row items-center justify-between gap-6 animate-pulse">
      <div className="flex items-center gap-4 text-center md:text-left">
        <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-bold uppercase tracking-widest text-xs opacity-70">Emergency Detected</span>
          <p className="font-semibold text-lg leading-tight">{message}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <a href="tel:112" className="flex items-center gap-2 px-6 py-3 bg-white text-risk-fraud rounded-2xl font-bold hover:bg-white/90 transition-all shadow-md">
          <Phone className="w-4 h-4" />
          Call 112
        </a>
        <a href="tel:1930" className="flex items-center gap-2 px-6 py-3 bg-white/20 text-white rounded-2xl font-bold hover:bg-white/30 transition-all border border-white/20">
          <Phone className="w-4 h-4" />
          Call 1930
        </a>
      </div>
    </div>
  );
};

export default EmergencyBanner;
