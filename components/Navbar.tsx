'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  Building2,
  Globe,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  Phone,
  Layers,
  Sparkles,
  MapPin,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import WhatsAppIcon from '@/components/WhatsAppIcon';

interface NavbarProps {
  user?: {
    username: string;
    role: string;
    flatCode?: string | null;
  } | null;
}

export default function Navbar({ user }: NavbarProps) {
  const { lang, toggleLang, t } = useLanguage();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      try {
        localStorage.removeItem('sayedi_admin_cache');
      } catch {}
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } catch (e) {
      console.error(e);
    }
  };

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 bg-[#0B1528] text-white shadow-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-18 gap-2">
          {/* Brand Logo & Name */}
          <Link
            href="/"
            onClick={closeMenu}
            className="flex items-center gap-2.5 sm:gap-3 group min-w-0"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 group-hover:bg-white/20 transition shrink-0">
              <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-base sm:text-lg lg:text-xl font-black tracking-tight text-white truncate">
                  {t.appName}
                </h1>
                <span className="text-[10px] sm:text-xs font-semibold px-1.5 sm:px-2 py-0.5 rounded bg-blue-950/60 text-blue-200 border border-blue-400/30 hidden xs:inline-block font-mono">
                  Sayedi Tower
                </span>
              </div>
              <p className="text-[11px] text-blue-200 hidden md:block truncate mt-0.5">
                {t.address}
              </p>
            </div>
          </Link>

          {/* Center Navigation Links for Desktop (>= 1024px or md for tablets) */}
          <nav className="hidden lg:flex items-center gap-1 text-xs font-semibold text-blue-100">
            <Link
              href="/#flats"
              className="px-3 py-1.5 rounded-lg hover:bg-white/10 hover:text-white transition flex items-center gap-1"
            >
              <Layers className="w-3.5 h-3.5 text-amber-300" />
              <span>ফ্ল্যাটসমূহ (Flats)</span>
            </Link>
            <Link
              href="/#features"
              className="px-3 py-1.5 rounded-lg hover:bg-white/10 hover:text-white transition flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
              <span>সুযোগ-সুবিধা (Amenities)</span>
            </Link>
            <Link
              href="/#location"
              className="px-3 py-1.5 rounded-lg hover:bg-white/10 hover:text-white transition flex items-center gap-1"
            >
              <MapPin className="w-3.5 h-3.5 text-red-300" />
              <span>যোগাযোগ (Contact)</span>
            </Link>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Language Switcher */}
            <button
              onClick={toggleLang}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs sm:text-sm font-semibold transition cursor-pointer text-white min-h-[38px]"
              title="ভাষা পরিবর্তন / Switch Language"
            >
              <Globe className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden xs:inline">{lang === 'bn' ? 'English' : 'বাংলা'}</span>
              <span className="xs:hidden">{lang === 'bn' ? 'EN' : 'বাং'}</span>
            </button>

            {/* User Session status or Login button on Desktop/Tablet */}
            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  href="/admin"
                  className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg border border-white/20 text-xs font-bold text-white transition min-h-[38px]"
                  title="Go to Admin Dashboard"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                  <span>অ্যাডমিন</span>
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex items-center justify-center px-2.5 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-700 text-xs font-semibold text-white transition cursor-pointer min-h-[38px]"
                  title="লগআউট"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden md:inline md:ml-1">{t.logout}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-xs sm:text-sm shadow transition min-h-[38px]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>অ্যাডমিন লগইন</span>
              </Link>
            )}

            {/* Mobile Hamburger Toggle Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer flex items-center justify-center min-w-[38px] min-h-[38px]"
              aria-label={mobileMenuOpen ? 'মেনু বন্ধ করুন' : 'মেনু খুলুন'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 text-amber-300" />
              ) : (
                <Menu className="w-5 h-5 text-amber-300" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer / Navigation Menu (< lg) */}
      {mobileMenuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 top-16 bg-slate-950/50 backdrop-blur-[1px] z-40"
            onClick={closeMenu}
            aria-hidden="true"
          />
          <div className="lg:hidden relative z-50 border-t border-slate-800 bg-[#0B1528] px-4 pt-3 pb-5 space-y-3.5 shadow-2xl max-h-[calc(100dvh-4rem)] overflow-y-auto safe-pb">
            <div className="space-y-1">
              <Link
                href="/#flats"
                onClick={closeMenu}
                className="flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl hover:bg-white/10 active:bg-white/15 text-slate-100 hover:text-white font-bold text-sm transition"
              >
                <div className="w-8 h-8 rounded-lg bg-blue-900/60 flex items-center justify-center text-amber-300 shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <span>ফ্ল্যাট ও দোকানসমূহ (২১ ইউনিট)</span>
              </Link>

              <Link
                href="/#features"
                onClick={closeMenu}
                className="flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl hover:bg-white/10 active:bg-white/15 text-slate-100 hover:text-white font-bold text-sm transition"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-950/60 flex items-center justify-center text-emerald-300 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span>সুযোগ-সুবিধা (Amenities & Features)</span>
              </Link>

              <Link
                href="/#location"
                onClick={closeMenu}
                className="flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl hover:bg-white/10 active:bg-white/15 text-slate-100 hover:text-white font-bold text-sm transition"
              >
                <div className="w-8 h-8 rounded-lg bg-red-950/60 flex items-center justify-center text-red-300 shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <span>অবস্থান ও যোগাযোগ (Location & Contact)</span>
              </Link>
            </div>

            {/* Quick Contact Numbers on Mobile */}
            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-2">
              <a
                href="tel:01632443446"
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition"
              >
                <Phone className="w-3.5 h-3.5 text-amber-300" />
                <span>01632-443446</span>
              </a>
              <a
                href="https://wa.me/8801815826053"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white transition"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>

            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              {user ? (
                <div className="flex items-center gap-2">
                  <Link
                    href="/admin"
                    onClick={closeMenu}
                    className="flex-1 flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-600 py-2.5 px-4 min-h-[44px] rounded-xl text-xs font-bold text-white transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-300" />
                    <span>অ্যাডমিন ড্যাশবোর্ড</span>
                  </Link>
                  <button
                    onClick={() => {
                      closeMenu();
                      handleLogout();
                    }}
                    className="py-2.5 px-4 min-h-[44px] min-w-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition cursor-pointer flex items-center justify-center"
                    aria-label="লগআউট"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <Link
                  href="/login"
                  onClick={closeMenu}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-sm shadow transition"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>অ্যাডমিন পোর্টাল লগইন</span>
                </Link>
              )}
              <button
                type="button"
                onClick={closeMenu}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 min-h-[42px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition cursor-pointer"
              >
                <X className="w-4 h-4 text-amber-300" />
                <span>পেছনে / মেনু বন্ধ করুন</span>
              </button>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
