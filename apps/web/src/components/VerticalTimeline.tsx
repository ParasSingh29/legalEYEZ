import React from 'react';

interface RoadmapItem {
  timing: string;
  action: string;
  urgency: string;
}

interface VerticalTimelineProps {
  items: RoadmapItem[];
}

const VerticalTimeline = ({ items }: VerticalTimelineProps) => {
  return (
    <div className="flex flex-col gap-8 relative before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-muted before:content-['']">
      {items.map((item, idx) => (
        <div key={idx} className="flex gap-6 relative">
          <div className={`w-6 h-6 rounded-full border-4 border-background z-10 shrink-0 ${
            item.urgency === 'High' ? 'bg-risk-fraud shadow-[0_0_0_4px_rgba(239,68,68,0.1)]' : 'bg-primary shadow-[0_0_0_4px_rgba(30,41,59,0.1)]'
          }`} />
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="text-xs uppercase tracking-widest font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                {item.timing}
              </span>
              <span className={`text-[10px] uppercase font-bold tracking-widest ${
                item.urgency === 'High' ? 'text-risk-fraud' : 'text-primary/60'
              }`}>
                {item.urgency} Urgency
              </span>
            </div>
            <p className="text-primary font-medium leading-relaxed">{item.action}</p>
          </div>
        </div>
      ))}
    </div>
  );
};

export default VerticalTimeline;
