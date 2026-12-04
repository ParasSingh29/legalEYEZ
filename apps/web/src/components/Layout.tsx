import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield, Zap, History, Settings, Scale } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const location = useLocation();

  const navItems = [
    { name: 'Instant Help', href: '/instant-help', icon: Zap },
    { name: 'Document Check', href: '/document-check', icon: Shield },
    { name: 'History', href: '/history', icon: History },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans">
      <header className="border-b border-muted bg-white/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="bg-primary p-1.5 rounded-md">
              <Scale className="w-5 h-5 text-white" />
            </div>
            <span className="font-serif text-xl font-semibold tracking-tight text-primary">LegalEYZE</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className={cn(
                  "px-4 py-2 text-sm font-medium transition-colors rounded-lg",
                  location.pathname === item.href
                    ? "bg-primary text-white"
                    : "text-muted-foreground hover:text-primary hover:bg-muted"
                )}
              >
                {item.name}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-4">
            <button className="p-2 text-muted-foreground hover:text-primary transition-colors">
              <Settings className="w-5 h-5" />
            </button>
            <div className="w-8 h-8 rounded-full bg-muted border border-muted-foreground/20 flex items-center justify-center text-xs font-semibold">
              PS
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-8">
        {children}
      </main>

      <footer className="border-t border-muted py-8">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-muted-foreground">
          <p>© 2026 LegalEYZE. Informational guidance, not legal advice.</p>
          <div className="flex items-center gap-6">
            <Link to="/about" className="hover:text-primary">About</Link>
            <Link to="/privacy" className="hover:text-primary">Privacy</Link>
            <Link to="/terms" className="hover:text-primary">Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Layout;
