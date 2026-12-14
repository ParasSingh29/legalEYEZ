import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield, Zap, Lock, Scale, Home } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const location = useLocation();

  const navTabs = [
    { name: 'Home', href: '/', icon: Home },
    { name: 'Help', href: '/instant-help', icon: Zap },
    { name: 'Verify', href: '/document-check', icon: Shield },
    { name: 'Privacy', href: '/privacy-method', icon: Lock },
  ];

  return (
    <div className="h-[100dvh] w-screen flex items-center justify-center sm:p-4 overflow-hidden">
      {/* Fixed mobile aspect-ratio shell with pinned header & pinned bottom tab bar */}
      <div className="w-full h-full sm:w-auto sm:h-[min(820px,calc(100dvh-2rem))] sm:aspect-[9/17] sm:min-w-[340px] sm:max-w-[440px] bg-background flex flex-col font-sans sm:rounded-[2.25rem] sm:border sm:border-muted-foreground/20 sm:shadow-2xl sm:shadow-primary/15 overflow-hidden">
        {/* Always-visible top header */}
        <header className="shrink-0 z-40 bg-white/95 backdrop-blur-md border-b border-muted px-4 h-14 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <div className="bg-primary p-1.5 rounded-lg">
              <Scale className="w-4 h-4 text-white" />
            </div>
            <span className="font-serif text-lg font-semibold tracking-tight text-primary">LegalEYEZ</span>
          </Link>

          <Link
            to="/privacy-method"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-risk-safe/10 border border-risk-safe/25 text-[11px] font-semibold text-risk-safe hover:bg-risk-safe/15 transition-colors whitespace-nowrap"
          >
            <Lock className="w-3 h-3 shrink-0" />
            <span>No-Retention · RAM</span>
          </Link>
        </header>

        {/* Scrollable mobile content area */}
        <div className="flex-1 overflow-y-auto overscroll-contain mobile-scroll flex flex-col">
          <main className="flex-1 w-full px-4 py-4">
            {children}
          </main>

          <footer className="border-t border-muted px-4 py-4 text-center text-[11px] text-muted-foreground flex flex-col gap-1.5">
            <p>
              © 2026 LegalEYEZ · Information &amp; triage only, not legal advice. Volatile RAM (no retention).
            </p>
            <div className="flex items-center justify-center gap-4 font-medium">
              <Link to="/privacy-method" className="hover:text-primary">Architecture</Link>
              <a href="tel:112" className="hover:text-primary">112 Emergency</a>
              <a href="tel:1930" className="hover:text-primary">1930 Cyber</a>
              <a href="https://nalsa.gov.in" target="_blank" rel="noreferrer" className="hover:text-primary">NALSA 15100</a>
            </div>
          </footer>
        </div>

        {/* Always-visible bottom tab navigation */}
        <nav
          aria-label="Mobile Navigation"
          className="shrink-0 z-40 bg-white/95 backdrop-blur-md border-t border-muted px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-4 gap-1">
            {navTabs.map((tab) => {
              const active = location.pathname === tab.href;
              return (
                <Link
                  key={tab.href}
                  to={tab.href}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-2xl text-[11px] font-semibold transition-colors min-h-[46px]',
                    active
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-muted-foreground hover:text-primary hover:bg-muted/60'
                  )}
                >
                  <tab.icon className="w-4 h-4 shrink-0" />
                  <span>{tab.name}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};

export default Layout;
