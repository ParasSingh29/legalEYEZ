import React from 'react';
import { Lock, ShieldAlert, Cpu, CheckCircle2, ArrowDown } from 'lucide-react';

const STAGES = [
  {
    block: 'Block 1 · Data Acquisition',
    details: 'Service 1 captures real-time voice in FLAC/WAV format or typed regional/code-switched text. Service 2 accepts PNG/JPEG camera scans (with local deskewing and histogram equalization), PDFs, and email text.',
  },
  {
    block: 'Block 2 · Encryption & Privacy',
    details: 'Client-side PII scrubber strips names, phone numbers, addresses, and card numbers before transmission. Explicit consent is requested prior to hosted LLM use, and all files run strictly in volatile RAM with zero retention.',
  },
  {
    block: 'Block 3 · Data Processing',
    details: 'Service 1 runs Whisper ASR + cosine-similarity statutory RAG before Gemini composes an action plan. Service 2 runs deterministic pre-checks (is_hard_block), layout-aware OCR, and multiplicative scoring (Eq. 1–12).',
  },
  {
    block: 'Block 4 · Output & Action Gates',
    details: 'Service 1 outputs prioritized action roadmaps and GIS routes to nearby police, legal aid, and courts. Service 2 outputs Safe (S ≥ 75), Suspicious (50 ≤ S < 75 or OCR < 0.50), or Unsafe (S < 50 or is_hard_block = 1).',
  },
];

const PrivacyMethod = () => {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-2xl font-semibold text-primary">Privacy &amp; Methodology</h1>
        <p className="text-xs text-muted-foreground">
          Four-stage no-retention pipeline, multiplicative scoring (Eq. 1–12), and ethical boundaries.
        </p>
      </div>

      {/* 4-Stage Architecture */}
      <section className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-accent shrink-0" />
          <h2 className="font-serif text-lg font-semibold text-primary">Four-Stage Pipeline</h2>
        </div>
        <div className="flex flex-col gap-2">
          {STAGES.map((stage, idx) => (
            <React.Fragment key={stage.block}>
              <div className="p-3.5 rounded-2xl bg-muted/30 border border-muted flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-widest text-accent">{stage.block}</span>
                <p className="text-xs text-primary/85 leading-relaxed">{stage.details}</p>
              </div>
              {idx < STAGES.length - 1 && (
                <div className="flex justify-center">
                  <ArrowDown className="w-3.5 h-3.5 text-muted-foreground" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* Scoring Formula */}
      <section className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
        <h2 className="font-serif text-lg font-semibold text-primary">Safety Score Formula</h2>
        <div className="p-4 rounded-2xl bg-muted/40 border border-muted font-mono text-sm text-primary leading-relaxed text-center">
          <div className="text-xs text-muted-foreground mb-2">Equation (1)</div>
          <div className="font-bold text-base">
            S = 100 · (C<sub>auth</sub><sup>0.75</sup> · C<sub>layout</sub><sup>0.25</sup>) · P<sub>ling</sub> · P<sub>int</sub>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 mt-2">
          <div className="text-xs text-muted-foreground leading-relaxed">
            <div className="font-bold text-primary mb-1">C<sub>auth</sub> (Authority)</div>
            Eq (2-3): DKIM/S-MIME, Domain, and Brand-Matched Seals.
          </div>
          <div className="text-xs text-muted-foreground leading-relaxed">
            <div className="font-bold text-primary mb-1">C<sub>layout</sub> (Consistency)</div>
            Eq (4): Multi-margin alignment and font-block discrepancy check.
          </div>
          <div className="text-xs text-muted-foreground leading-relaxed">
            <div className="font-bold text-primary mb-1">P<sub>ling</sub> & P<sub>int</sub> (Penalties)</div>
            Eq (9-12): Exponential linguistic coercion and action-hazard attenuations.
          </div>
        </div>
      </section>

      {/* Three-Tier Alert Gates */}
      <section className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-risk-caution shrink-0" />
          <h2 className="font-serif text-lg font-semibold text-primary">Three-Tier Alert Gates</h2>
        </div>
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="p-3.5 rounded-2xl bg-risk-safe/10 border border-risk-safe/30">
            <strong className="text-risk-safe">Safe (S ≥ 75, no block, OCR ≥ 0.50)</strong>
            <p className="text-primary/80 mt-0.5">Low heuristic risk; not legal proof of authenticity.</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-risk-caution/10 border border-risk-caution/30">
            <strong className="text-risk-caution">Suspicious (50 ≤ S &lt; 75 or OCR &lt; 0.50)</strong>
            <p className="text-primary/80 mt-0.5">Caution warranted; anomalies are highlighted for manual review.</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-risk-fraud/10 border border-risk-fraud/30">
            <strong className="text-risk-fraud">Unsafe (S &lt; 50 or is_hard_block = 1)</strong>
            <p className="text-primary/80 mt-0.5">Do not share money or PII. Verify independently via official contacts.</p>
          </div>
        </div>
      </section>

      {/* Ethical & Privacy Boundaries */}
      <section className="bg-primary text-primary-foreground rounded-3xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-risk-safe shrink-0" />
          <h2 className="font-serif text-lg font-semibold">Privacy &amp; Ethical Boundaries</h2>
        </div>
        <div className="flex flex-col gap-2.5 text-xs text-primary-foreground/80 leading-relaxed">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-risk-safe shrink-0 mt-0.5" />
            <span>Processed strictly in volatile memory and deleted after scoring—never stored in databases or used for model training.</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-risk-safe shrink-0 mt-0.5" />
            <span>Provides information and emergency triage rather than formal legal advice; high-risk situations route to 112, 1930, or NALSA (15100).</span>
          </div>
        </div>
      </section>
    </div>
  );
};

export default PrivacyMethod;
