import React from 'react';
import { Link } from 'react-router-dom';
import {
  Zap,
  Shield,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Lock,
  FunctionSquare,
  Phone,
} from 'lucide-react';

const MODEL_TERMS = [
  { label: 'Authority (C_auth)', badge: 'w1 = 0.75' },
  { label: 'Layout (C_layout)', badge: 'w2 = 0.25' },
  { label: 'Coercion (P_ling)', badge: 'Exp' },
  { label: 'Action (P_int)', badge: 'Exp' },
  { label: 'Pre-Check Gate', badge: 'Hash/DMARC' },
  { label: 'Alert Tiers', badge: '3 Gates' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Data Acquisition',
    desc: 'Speak in WAV/FLAC dialects, type crises, or upload PNG/JPEG scans, PDFs, and emails.',
  },
  {
    step: '02',
    title: 'Privacy & Processing',
    desc: 'On-device PII scrubbing & volatile RAM precede Whisper RAG and Eq. 1–12 scoring.',
  },
  {
    step: '03',
    title: 'Action & Alert Gates',
    desc: 'Get GIS authority routes & roadmaps, or Safe / Suspicious / Unsafe letter ratings.',
  },
];

const Landing = () => {
  return (
    <div className="flex flex-col gap-6">
      {/* Mobile Hero */}
      <section className="flex flex-col gap-3 pt-1">
        <div className="inline-flex self-start items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted border border-muted-foreground/10 text-[11px] font-medium text-muted-foreground">
          <AlertCircle className="w-3 h-3 text-accent shrink-0" />
          <span>Emergency Triage &amp; Correspondence Audit</span>
        </div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-primary leading-[1.15]">
          Clarity when you need <span className="italic text-primary/80">legal certainty.</span>
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Voice-enabled Indian legal triage and heuristic correspondence verification in a strict no-retention mobile app.
        </p>

        {/* Primary Touch Action Cards */}
        <div className="flex flex-col gap-2.5 mt-1">
          <Link
            to="/instant-help"
            className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-primary text-white shadow-md shadow-primary/10 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-sm">Instant Help (Service 1)</span>
                <span className="text-[11px] text-white/75">Speak or type · RAG roadmap &amp; GIS routes</span>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-white/70 shrink-0" />
          </Link>

          <Link
            to="/document-check"
            className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-muted-foreground/20 text-primary active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-sm">Check Document (Service 2)</span>
                <span className="text-[11px] text-muted-foreground">Scan photo, PDF, or email · Eq. 1–12 score</span>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
          </Link>
        </div>
      </section>

      {/* Quick-Dial Emergency Strip */}
      <section className="grid grid-cols-3 gap-2">
        {[
          { num: '112', label: 'Emergency' },
          { num: '1930', label: 'Cyber Fraud' },
          { num: '15100', label: 'Legal Aid' },
        ].map((item) => (
          <a
            key={item.num}
            href={`tel:${item.num}`}
            className="p-2.5 rounded-2xl bg-white border border-muted flex flex-col items-center justify-center text-center gap-0.5 active:bg-muted/60"
          >
            <div className="flex items-center gap-1 text-xs font-bold text-primary">
              <Phone className="w-3 h-3 text-accent" />
              <span>{item.num}</span>
            </div>
            <span className="text-[10px] text-muted-foreground font-medium">{item.label}</span>
          </a>
        ))}
      </section>

      {/* Compact Pipeline Stepper */}
      <section className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
        <span className="text-[11px] font-bold uppercase tracking-widest text-accent">Four-Stage Architecture</span>
        <div className="flex flex-col gap-3">
          {PIPELINE_STEPS.map((item) => (
            <div key={item.step} className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-lg bg-muted text-primary font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {item.step}
              </span>
              <div className="flex flex-col">
                <span className="font-serif text-sm font-semibold text-primary">{item.title}</span>
                <span className="text-xs text-muted-foreground leading-relaxed">{item.desc}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Safety Formula */}
      <section className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center text-accent shrink-0">
            <FunctionSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-base font-semibold text-primary">Safety Score Formula</h2>
            <div className="font-mono text-xs font-bold text-accent">
              S = 100 · (C<sub>auth</sub><sup>0.75</sup> · C<sub>layout</sub><sup>0.25</sup>) · P<sub>ling</sub> · P<sub>int</sub>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {MODEL_TERMS.map((term) => (
            <div key={term.label} className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-muted/40 border border-muted">
              <span className="text-[11px] font-medium text-primary truncate">{term.label}</span>
              <span className="text-[10px] font-bold text-accent bg-accent/10 px-1.5 py-0.5 rounded-full shrink-0">{term.badge}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & Grounding Card */}
      <section className="bg-primary p-5 rounded-3xl text-primary-foreground flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-risk-safe shrink-0" />
          <h2 className="font-serif text-lg font-semibold">Privacy &amp; Indian Statutes</h2>
        </div>
        <div className="flex flex-col gap-2 text-xs text-primary-foreground/80 leading-relaxed">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-risk-safe shrink-0 mt-0.5" />
            <span>Client-side PII scrubber strips names, phones, addresses &amp; card numbers locally before consent.</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-risk-safe shrink-0 mt-0.5" />
            <span>Volatile RAM only—recordings and documents are deleted after scoring (never stored).</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          {[
            { label: 'BNS & BNSS 2023', status: 'Indexed' },
            { label: 'IT Act 2000', status: 'Indexed' },
            { label: 'BSA 2023', status: 'Indexed' },
            { label: 'Wages / Rent / CPA', status: 'Indexed' },
          ].map((item) => (
            <div key={item.label} className="p-2.5 bg-white/10 rounded-xl border border-white/10 flex flex-col">
              <span className="text-[9px] uppercase tracking-wider text-white/50 font-bold">{item.status}</span>
              <span className="font-serif text-xs font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Landing;
