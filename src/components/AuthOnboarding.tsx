import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowLeft, Check, Link2, LogOut, Mic, TreePine, Users } from 'lucide-react';
import { Gender, Invite } from '../types';
import { createFamilySpace, joinFamilyViaInvite, lookupInvite } from '../services/familyService';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  pendingInviteCode: string;
}

export function AuthLanding({
  onSignIn,
  signingIn,
  authError,
  pendingInviteCode,
}: AuthLandingProps) {
  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1C1917]" dir="rtl">
      {/* Top Bar Contract: 3 zones */}
      <header className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-[#E6E1D6]">
        <a
          href="#top"
          className="font-editorial text-xl font-bold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0"
        >
          خانواده من
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57534E]">
          <a href="#tree-feature" className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0">
            شجره‌نامه
          </a>
          <a href="#voice-feature" className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0">
            ضبط ویس بزرگان
          </a>
          <a href="#journal-feature" className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0">
            شرح حال و خاطرات
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1F4E43] rounded-xl hover:bg-[#173B33] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'در حال ورود...' : 'ورود با گوگل'}
          </button>
        </div>
      </header>

      <main id="top" className="max-w-6xl mx-auto px-6 py-12 lg:py-16 space-y-20">
        {pendingInviteCode && (
          <div className="bg-[#EFEAE0] border border-[#D6CEBE] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#1C1917]">
                دعوت‌نامه پیوستن به یک شجره‌نامه خانوادگی برای شما باز شده است
              </p>
              <p className="text-xs text-[#57534E] mt-1">
                برای مشاهده دعوت‌نامه و پیوستن به خانواده، ابتدا با حساب گوگل خود وارد شوید.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-5 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-medium hover:bg-[#173B33] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              ورود و پذیرش دعوت
            </button>
          </div>
        )}

        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-[#57534E]">
              دفترچه یادگار و شجره‌نامه تعاملی
            </p>
            <h1 className="font-editorial text-4xl lg:text-5xl font-bold text-[#1C1917] leading-[1.35] text-balance">
              ریشه‌های خانواده را با هم بسازید، صدای بزرگان را ماندگار کنید
            </h1>
            <p className="text-base text-[#44403C] leading-relaxed max-w-2xl">
              در «خانواده من» یک نفر شجره‌نامه را آغاز می‌کند و برای بقیه دعوت‌نامه می‌فرستد تا هرکس شاخه خودش را کامل کند. کنار مادربزرگ و پدربزرگ بنشینید، حتی اگر در هیچ پیام‌رسانی نیستند، صدایشان را ضبط کنید، عکس‌های قدیمی را بگذارید و از حال‌وهوای روزهایتان بنویسید.
            </p>

            {authError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{signingIn ? 'در حال اتصال...' : 'شروع و ساخت خانواده من'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
              <a
                href="#voice-feature"
                className="px-4 py-3 text-sm font-medium text-[#44403C] hover:text-[#1C1917] transition-colors whitespace-nowrap"
              >
                آشنایی با بخش‌های برنامه
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <figure className="h-full bg-white border border-[#E6E1D6] rounded-2xl p-4 flex flex-col">
              <div className="relative overflow-hidden rounded-xl bg-[#F3EFE6] aspect-[4/3] lg:flex-1">
                <img
                  src="/src/assets/images/heritage_cypress_emblem_1796712786984.jpg"
                  alt="نگاره درخت سرو و شاخه‌های انار نماد شجره‌نامه خانوادگی"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="text-xs text-[#78716C] mt-3 pt-2 border-t border-[#F0ECE1]">
                سروِ خانواده · یادگار مشترک نسل‌های گذشته، امروز و فردا
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Three Core Capabilities */}
        <section id="tree-feature" className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-[#E6E1D6]">
          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EFEAE0] text-[#1F4E43] flex items-center justify-center">
              <TreePine className="w-5 h-5" />
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              شجره‌نامه مشارکتی
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              پدربزرگ‌ها، مادربزرگ‌ها، عموها و خاله‌ها را روی درخت نسل‌ها ثبت کنید. هر دعوت‌شده می‌تواند شاخه خودش و فرزندانش را اضافه و تکمیل کند.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EFEAE0] text-[#1F4E43] flex items-center justify-center">
              <Mic className="w-5 h-5" />
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              صدای مادربزرگ، همیشه زنده
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              لازم نیست همه گوشی هوشمند یا پیام‌رسان داشته باشند. کنارشان بنشینید، دکمه ضبط صدا را بزنید و قصه‌ها و دعاهایشان را به نام خودشان در شجره ثبت کنید.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EFEAE0] text-[#1F4E43] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              شرح حال و دورهمی روزانه
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              عکس‌های آلبوم قدیمی یا اتفاقات امروز خانه را بگذارید، از حال دلتان بنویسید و در فضایی کاملاً خصوصی و امن کنار اعضای خانواده بمانید.
            </p>
          </div>
        </section>

        {/* Editorial Elders Section */}
        <section
          id="voice-feature"
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center pt-10 border-t border-[#E6E1D6]"
        >
          <div className="lg:col-span-6">
            <figure className="bg-white border border-[#E6E1D6] rounded-2xl p-4">
              <div className="overflow-hidden rounded-xl bg-[#F3EFE6] aspect-[4/3]">
                <img
                  src="/src/assets/images/elders_memory_table_1796712787863.jpg"
                  alt="میز چای، آلبوم عکس خانوادگی و دفترچه خاطرات زیر نور عصر"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="text-xs text-[#78716C] mt-3 pt-2 border-t border-[#F0ECE1]">
                ثبت روایت‌های شفاهی و آلبوم‌های قدیمی پیش از آنکه فراموش شوند
              </figcaption>
            </figure>
          </div>

          <div id="journal-feature" className="lg:col-span-6 space-y-5">
            <p className="text-xs font-medium text-[#1F4E43]">چرا خانواده من؟</p>
            <h2 className="font-editorial text-3xl font-bold text-[#1C1917] leading-snug text-balance">
              آرشیوی اختصاصی، دور از شلوغی شبکه‌های عمومی
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed">
              در پیام‌رسان‌ها خاطرات زیر صدها پیام روزمره گم می‌شوند. اینجا هر صدا، عکس و داستان به فردِ خودش در شجره‌نامه وصل می‌ماند تا نوه‌ها و نتیجه‌ها سال‌ها بعد بتوانند صدای مادربزرگ را بشنوند و ریشه‌هایشان را بشناسند.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="px-5 py-2.5 rounded-xl border border-[#1C1917] text-sm font-medium text-[#1C1917] hover:bg-[#1C1917] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                ورود و ایجاد فضای خانواده
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

interface OnboardingHubProps {
  user: User;
  initialInviteCode: string;
  onFamilyEntered: (familyId: string) => void;
  onSignOut: () => Promise<void>;
  hasExistingFamilies?: boolean;
  onCancel?: () => void;
}

export function OnboardingHub({
  user,
  initialInviteCode,
  onFamilyEntered,
  onSignOut,
  hasExistingFamilies = false,
  onCancel,
}: OnboardingHubProps) {
  const [familyName, setFamilyName] = useState('');
  const [originCity, setOriginCity] = useState('');
  const [motto, setMotto] = useState('');
  const [creatorGender, setCreatorGender] = useState<Gender>('female');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [invitePreview, setInvitePreview] = useState<Invite | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  useEffect(() => {
    const code = inviteCode.trim();
    if (code.length < 8) {
      setInvitePreview(null);
      return;
    }
    let cancelled = false;
    setCheckingInvite(true);
    setJoinError('');
    lookupInvite(code)
      .then((inv) => {
        if (cancelled) return;
        if (!inv) {
          setInvitePreview(null);
          setJoinError('کد دعوت معتبری با این شناسه پیدا نشد.');
        } else if (!inv.active) {
          setInvitePreview(null);
          setJoinError('این دعوت‌نامه غیرفعال شده است.');
        } else {
          setInvitePreview(inv);
        }
      })
      .catch(() => {
        if (!cancelled) setJoinError('خطا در بررسی کد دعوت.');
      })
      .finally(() => {
        if (!cancelled) setCheckingInvite(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!familyName.trim()) {
      setCreateError('لطفاً نام خانواده را وارد کنید.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const famId = await createFamilySpace({
        user,
        familyName: familyName.trim(),
        originCity: originCity.trim(),
        motto: motto.trim(),
        creatorGender,
      });
      onFamilyEntered(famId);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'خطا در ساخت خانواده');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    if (!invitePreview) return;
    setJoining(true);
    setJoinError('');
    try {
      await joinFamilyViaInvite(user, invitePreview);
      onFamilyEntered(invitePreview.familyId);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'خطا در پیوستن به خانواده');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1C1917]" dir="rtl">
      <header className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-[#E6E1D6]">
        <span className="font-editorial text-xl font-bold text-[#1C1917] whitespace-nowrap shrink-0">
          خانواده من
        </span>
        <div className="flex items-center gap-4">
          <span className="text-sm text-[#57534E] hidden sm:inline">
            {user.displayName || user.email}
          </span>
          {hasExistingFamilies && onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-[#1C1917] border border-[#D6CEBE] rounded-xl hover:bg-[#EFEAE0] transition-colors whitespace-nowrap cursor-pointer"
            >
              بازگشت به خانواده
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-[#57534E] hover:text-[#1C1917] transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12">
        <div className="mb-10 max-w-2xl">
          <h1 className="font-editorial text-3xl font-bold text-[#1C1917] mb-2">
            شروع دفترچه خانوادگی شما
          </h1>
          <p className="text-sm text-[#57534E] leading-relaxed">
            می‌توانید یک «خانواده من» تازه بسازید و شجره‌نامه را بنیان‌گذاری کنید، یا با کد دعوتی که از بستگان گرفته‌اید به خانواده آن‌ها بپیوندید.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Create Family */}
          <form
            onSubmit={handleCreate}
            className="lg:col-span-7 bg-white border border-[#E6E1D6] rounded-2xl p-6 sm:p-8 space-y-5"
          >
            <div className="border-b border-[#F0ECE1] pb-4">
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                ساخت خانواده جدید
              </h2>
              <p className="text-xs text-[#78716C] mt-1">
                نام خاندان یا فامیل را بنویسید؛ بعداً می‌توانید همه اعضا را دعوت کنید.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#292524] mb-1.5">
                نام خانواده یا خاندان
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="مثلاً: خاندان کریمی یا خانواده بزرگ حسینی"
                className="w-full px-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#292524] mb-1.5">
                  زادگاه یا شهر ریشه (اختیاری)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="مثلاً: شیراز، یزد، تبریز"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#292524] mb-1.5">
                  جنسیت شما در شجره‌نامه
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatorGender('female')}
                    className={`py-2.5 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
                      creatorGender === 'female'
                        ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                        : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                    }`}
                  >
                    زن
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatorGender('male')}
                    className={`py-2.5 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
                      creatorGender === 'male'
                        ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                        : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                    }`}
                  >
                    مرد
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#292524] mb-1.5">
                جمله یادگاری یا شعار خانواده (اختیاری)
              </label>
              <input
                type="text"
                maxLength={160}
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                placeholder="مثلاً: ریشه‌ها زنده بمانند، قصه‌ها فراموش نشوند"
                className="w-full px-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>

            <p className="text-xs text-[#78716C] bg-[#FAF8F4] border border-[#E6E1D6] rounded-xl px-4 py-3 leading-relaxed">
              در آغاز فقط نام خودتان در شجره‌نامه ثبت می‌شود؛ سپس می‌توانید اعضای خانواده را با نسبتشان به خودتان اضافه کنید تا درخت شجره و جایگاه‌های میانی به‌صورت خودکار ساخته شوند.
            </p>

            {createError && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
                {createError}
              </p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 px-6 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {creating ? 'در حال ساخت شجره‌نامه...' : 'ساخت خانواده و ورود به شجره‌نامه'}
            </button>
          </form>

          {/* Join with Invite Code */}
          <div className="lg:col-span-5 bg-white border border-[#E6E1D6] rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="border-b border-[#F0ECE1] pb-4">
              <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                پیوستن با دعوت‌نامه
              </h2>
              <p className="text-xs text-[#78716C] mt-1">
                اگر یکی از بستگان لینک یا کد دعوت برایتان فرستاده، اینجا وارد کنید.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#292524] mb-1.5">
                کد دعوت
              </label>
              <div className="relative">
                <input
                  type="text"
                  dir="ltr"
                  value={inviteCode}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    const match = val.match(/[?&]invite=([a-zA-Z0-9_-]+)/);
                    setInviteCode(match ? match[1] : val);
                  }}
                  placeholder="inv_xxxxxxxxxxxx"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm font-mono focus:outline-none focus:border-[#1F4E43]"
                />
                <Link2 className="w-4 h-4 text-[#78716C] absolute left-3.5 top-3" />
              </div>
            </div>

            {checkingInvite && (
              <p className="text-xs text-[#78716C]">در حال بررسی اعتبار دعوت‌نامه...</p>
            )}

            {joinError && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
                {joinError}
              </p>
            )}

            {invitePreview && (
              <div className="p-4 rounded-xl bg-[#EFEAE0] border border-[#D6CEBE] space-y-3">
                <div className="flex items-start gap-2.5">
                  <Check className="w-5 h-5 text-[#1F4E43] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#1C1917]">
                      {invitePreview.familyName}
                    </p>
                    <p className="text-xs text-[#57534E]">
                      دعوت از طرف: {invitePreview.createdByName}
                    </p>
                    {invitePreview.targetNodeName && (
                      <p className="text-xs text-[#1F4E43] font-medium">
                        متصل به جایگاه «{invitePreview.targetNodeName}» در شجره‌نامه
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleJoin}
                  disabled={joining}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {joining ? 'در حال پیوستن...' : 'پیوستن به این خانواده'}
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
