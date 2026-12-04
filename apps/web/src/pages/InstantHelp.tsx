import React, { useState } from 'react';
import axios from 'axios';
import { Mic, Send, MapPin, Scale, ChevronRight, Phone, Navigation } from 'lucide-react';
import EmergencyBanner from '@/components/EmergencyBanner';
import VerticalTimeline from '@/components/VerticalTimeline';

interface Result {
  summary: string;
  applicable_laws: any[];
  assessment: any;
  roadmap: any[];
  authorities: any[];
  emergency_flags: {
    is_emergency: boolean;
    banner: string | null;
  };
}

const InstantHelp = () => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const handleAnalyze = async () => {
    if (!query.trim()) return;
    setLoading(true);
    try {
      const response = await axios.post('/api/v1/instant-help/analyze', {
        query_text: query,
        language: 'en'
      });
      setResult(response.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 max-w-5xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-4xl font-semibold text-primary">Instant Help</h1>
        <p className="text-muted-foreground">Describe your situation to understand your legal position and next steps.</p>
      </div>

      {!result ? (
        <div className="flex flex-col gap-6">
          <div className="relative">
            <textarea
              className="w-full h-64 p-8 rounded-[2rem] border border-muted-foreground/20 bg-white focus:ring-4 focus:ring-primary/5 focus:border-primary outline-none transition-all resize-none text-lg leading-relaxed shadow-sm"
              placeholder="What happened? Type or speak in any language..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="absolute bottom-6 left-8 flex items-center gap-4">
              <button className="w-12 h-12 rounded-full bg-muted flex items-center justify-center text-primary hover:bg-primary hover:text-white transition-all shadow-sm">
                <Mic className="w-5 h-5" />
              </button>
              <select className="bg-transparent text-sm font-semibold text-muted-foreground outline-none cursor-pointer">
                <option>English</option>
                <option>Hindi</option>
                <option>Bengali</option>
                <option>Tamil</option>
              </select>
            </div>
            <div className="absolute bottom-6 right-8">
              <button
                onClick={handleAnalyze}
                disabled={loading || !query.trim()}
                className="flex items-center gap-2 px-8 py-3 bg-primary text-white rounded-2xl font-bold disabled:opacity-50 hover:bg-primary/90 transition-all shadow-lg shadow-primary/20"
              >
                {loading ? 'Analyzing...' : 'Get Analysis'}
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              { title: 'Emergency', desc: 'Active fraud or physical threat', icon: Phone },
              { title: 'Cyber Crime', desc: 'Hacking, phishing, or harassment', icon: ShieldCheck },
              { title: 'Civil Disputes', desc: 'Consumer or workplace issues', icon: Scale },
            ].map((feature, i) => (
              <div key={i} className="p-6 bg-white border border-muted rounded-2xl flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary">
                  <feature.icon className="w-5 h-5" />
                </div>
                <div className="flex flex-col">
                  <span className="font-semibold text-primary">{feature.title}</span>
                  <span className="text-xs text-muted-foreground">{feature.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {result.emergency_flags.is_emergency && result.emergency_flags.banner && (
            <EmergencyBanner message={result.emergency_flags.banner} />
          )}

          <div className="grid md:grid-cols-3 gap-8">
            <div className="md:col-span-2 flex flex-col gap-8">
              {/* Summary & Assessment */}
              <div className="bg-white p-8 border border-muted rounded-[2rem] shadow-sm flex flex-col gap-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-2xl font-semibold text-primary">Assessment</h3>
                  <div className="px-3 py-1 bg-risk-safe/10 text-risk-safe rounded-full text-xs font-bold uppercase tracking-widest">
                    Confidence: {result.assessment.confidence}
                  </div>
                </div>
                <div className="flex flex-col gap-4">
                  <p className="text-lg text-primary/80 leading-relaxed italic border-l-4 border-muted pl-6">
                    "{result.summary}"
                  </p>
                  <p className="text-muted-foreground leading-relaxed">
                    {result.assessment.lawful_status}
                  </p>
                </div>
              </div>

              {/* Legal Citations */}
              <div className="bg-white p-8 border border-muted rounded-[2rem] shadow-sm flex flex-col gap-6">
                <h3 className="font-serif text-2xl font-semibold text-primary">Relevant Laws</h3>
                <div className="flex flex-col gap-6">
                  {result.applicable_laws.map((law, idx) => (
                    <div key={idx} className="p-6 bg-muted/20 border border-muted rounded-2xl flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-primary">{law.act}</span>
                        <span className="text-xs bg-primary text-white px-2 py-0.5 rounded uppercase tracking-wider">{law.section}</span>
                      </div>
                      <span className="text-sm font-semibold text-primary/70 italic">{law.title}</span>
                      <p className="text-sm text-muted-foreground leading-relaxed bg-white/50 p-3 rounded-lg border border-muted/50">
                        {law.excerpt}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-8">
              {/* Roadmap */}
              <div className="bg-white p-8 border border-muted rounded-[2rem] shadow-sm flex flex-col gap-6">
                <h3 className="font-serif text-2xl font-semibold text-primary">Your Roadmap</h3>
                <VerticalTimeline items={result.roadmap} />
              </div>

              {/* Authorities */}
              <div className="bg-primary text-primary-foreground p-8 rounded-[2rem] flex flex-col gap-6">
                <h3 className="font-serif text-2xl font-semibold">Nearest Help</h3>
                {result.authorities.map((auth, idx) => (
                  <div key={idx} className="flex flex-col gap-4 p-5 bg-white/10 rounded-2xl border border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{auth.name}</span>
                      <span className="text-xs text-white/40">{auth.distance}</span>
                    </div>
                    <div className="flex items-start gap-2 text-sm text-white/70">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{auth.address}</span>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <a href={`tel:${auth.phone}`} className="flex-1 flex items-center justify-center gap-2 py-2 bg-white text-primary rounded-xl text-sm font-bold">
                        <Phone className="w-4 h-4" />
                        Call
                      </a>
                      <a href={auth.directions_url} className="flex-1 flex items-center justify-center gap-2 py-2 bg-white/10 text-white rounded-xl text-sm font-bold">
                        <Navigation className="w-4 h-4" />
                        Navigate
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <button
            onClick={() => setResult(null)}
            className="self-center px-8 py-3 text-muted-foreground hover:text-primary font-medium transition-colors"
          >
            Start New Analysis
          </button>
        </div>
      )}
    </div>
  );
};

// Add missing icon for the features list
const ShieldCheck = ({ className }: { className?: string }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>
);

export default InstantHelp;
