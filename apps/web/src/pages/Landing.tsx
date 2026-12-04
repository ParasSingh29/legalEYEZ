import React from 'react';
import { Link } from 'react-router-dom';
import { Zap, Shield, ChevronRight, Scale, AlertCircle } from 'lucide-react';

const Landing = () => {
  return (
    <div className="flex flex-col gap-24 py-12">
      {/* Hero Section */}
      <section className="max-w-4xl mx-auto text-center flex flex-col items-center gap-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-muted border border-muted-foreground/10 text-xs font-medium text-muted-foreground">
          <AlertCircle className="w-3 h-3 text-accent" />
          <span>India's AI Legal First-Responder</span>
        </div>
        <h1 className="font-serif text-5xl md:text-7xl font-semibold tracking-tight text-primary leading-[1.1]">
          Clarity when you need <br />
          <span className="italic text-primary/80">legal certainty.</span>
        </h1>
        <p className="text-xl text-muted-foreground max-w-2xl">
          Instant help for legal incidents and automated document safety checks.
          Grounded in Indian statutes, delivered in plain language.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 mt-4">
          <Link
            to="/instant-help"
            className="flex items-center gap-2 px-8 py-4 bg-primary text-white rounded-xl font-semibold hover:bg-primary/90 transition-all shadow-lg shadow-primary/10"
          >
            <Zap className="w-5 h-5" />
            Instant Help
          </Link>
          <Link
            to="/document-check"
            className="flex items-center gap-2 px-8 py-4 bg-white border border-muted-foreground/20 text-primary rounded-xl font-semibold hover:bg-muted transition-all"
          >
            <Shield className="w-5 h-5" />
            Check Document
          </Link>
        </div>
      </section>

      {/* Services Section */}
      <section className="grid md:grid-cols-2 gap-8">
        <div className="group p-8 bg-white border border-muted rounded-3xl hover:shadow-xl hover:shadow-muted/50 transition-all flex flex-col gap-6">
          <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
            <Zap className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-serif text-2xl font-semibold">Incident Mode</h3>
            <p className="text-muted-foreground leading-relaxed">
              Facing an emergency, fraud, or legal threat? Type or speak in any Indian language.
              Get a summary, relevant laws (BNS, IT Act), and a step-by-step roadmap.
            </p>
          </div>
          <Link to="/instant-help" className="mt-auto flex items-center gap-2 text-accent font-semibold group-hover:gap-3 transition-all">
            Get Help Now <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="group p-8 bg-white border border-muted rounded-3xl hover:shadow-xl hover:shadow-muted/50 transition-all flex flex-col gap-6">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <Shield className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-serif text-2xl font-semibold">Document Check</h3>
            <p className="text-muted-foreground leading-relaxed">
              Upload any notice, summons, or suspicious email. Our deterministic engine scores its
              safety based on 6 risk factors and highlights red flags inline.
            </p>
          </div>
          <Link to="/document-check" className="mt-auto flex items-center gap-2 text-primary font-semibold group-hover:gap-3 transition-all">
            Analyze Document <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* Trust Section */}
      <section className="bg-primary p-12 rounded-[2.5rem] text-primary-foreground flex flex-col md:flex-row items-center gap-12">
        <div className="flex-1 flex flex-col gap-6">
          <h2 className="font-serif text-3xl md:text-4xl font-semibold">Grounded in Law.</h2>
          <p className="text-primary-foreground/70 text-lg leading-relaxed">
            Every legal citation is retrieved from our verified corpus of Indian statutes.
            We don't invent laws; we map your situation to the text of the BNS, IT Act,
            and Consumer Protection Act using high-precision RAG.
          </p>
          <div className="flex items-center gap-4 py-4 border-t border-primary-foreground/10">
            <div className="flex -space-x-2">
              {[1, 2, 3].map(i => (
                <div key={i} className="w-10 h-10 rounded-full border-2 border-primary bg-muted-foreground/20" />
              ))}
            </div>
            <p className="text-sm">Trusted by 2,000+ citizens this month</p>
          </div>
        </div>
        <div className="flex-1 grid grid-cols-2 gap-4 w-full">
          {[
            { label: 'BNS 2023', status: 'Verified' },
            { label: 'IT Act 2000', status: 'Verified' },
            { label: 'BSA 2023', status: 'Verified' },
            { label: 'POSH Act', status: 'Verified' },
          ].map((item) => (
            <div key={item.label} className="p-4 bg-white/5 rounded-2xl border border-white/10 flex flex-col gap-1">
              <span className="text-xs uppercase tracking-wider text-primary-foreground/40 font-bold">{item.status}</span>
              <span className="font-serif text-lg font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Landing;
