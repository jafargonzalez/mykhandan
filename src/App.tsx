import { useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { LogOut, Plus, UserPlus } from 'lucide-react';
import {
  auth,
  db,
  getAuthErrorMessage,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  Family,
  FamilyMember,
  Invite,
  Memory,
  MemoryKind,
  TreePerson,
  UserMembership,
} from './types';
import { ensureUserProfile, joinFamilyViaInvite, lookupInvite } from './services/familyService';
import { toAuthIdentifier } from './services/authService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding, OnboardingHub } from './components/AuthOnboarding';
import { FamilyTreeCanvas } from './components/FamilyTreeCanvas';
import { PersonEditorModal, PersonPreset } from './components/PersonEditorModal';
import { MemoryComposerModal } from './components/MemoryComposerModal';
import { MemoryJournal } from './components/MemoryJournal';
import { InviteAndMembersPanel } from './components/InviteAndMembersModal';

type WorkspaceTab = 'tree' | 'journal' | 'invites';

function readInviteFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite')?.trim() || '';
  } catch {
    return '';
  }
}

function FamilyWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingInviteCode, setPendingInviteCode] = useState<string>(() => readInviteFromUrl());
  const [pendingInviteBanner, setPendingInviteBanner] = useState<Invite | null>(null);

  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [activeFamilyId, setActiveFamilyId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('khanevadeh_active_family');
    } catch {
      return null;
    }
  });
  const [showOnboardingMode, setShowOnboardingMode] = useState(false);

  // Active family data
  const [family, setFamily] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [people, setPeople] = useState<TreePerson[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);

  // UI state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tree');
  const [personModalPreset, setPersonModalPreset] = useState<PersonPreset | null>(null);
  const [memoryModalConfig, setMemoryModalConfig] = useState<{
    kind: MemoryKind;
    person?: TreePerson | null;
  } | null>(null);
  const [inviteModalPerson, setInviteModalPerson] = useState<TreePerson | null | undefined>(
    undefined
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        void ensureUserProfile(u);
      } else {
        setMemberships([]);
        setMembershipsLoaded(false);
        setFamily(null);
        setMembers([]);
        setPeople([]);
        setMemories([]);
      }
    });
    return unsub;
  }, []);

  // Load user's family memberships (only server-confirmed writes to prevent batch latency races)
  useEffect(() => {
    if (!authReady || !user) return;
    const path = `users/${user.uid}/memberships`;
    const q = query(collection(db, path), orderBy('joinedAt', 'desc'), limit(20));
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs
          .filter((d) => !d.metadata.hasPendingWrites)
          .map((d) => d.data() as UserMembership);
        setMemberships(list);
        setMembershipsLoaded(true);

        if (list.length > 0) {
          setActiveFamilyId((prev) => {
            if (prev && list.some((m) => m.familyId === prev)) return prev;
            return list[0].familyId;
          });
        } else if (!snap.metadata.hasPendingWrites) {
          setActiveFamilyId(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, user]);

  // Check URL invite code when signed in
  useEffect(() => {
    if (!authReady || !user || !pendingInviteCode) {
      setPendingInviteBanner(null);
      return;
    }
    let cancelled = false;
    lookupInvite(pendingInviteCode)
      .then((inv) => {
        if (cancelled) return;
        if (inv && inv.active) {
          const alreadyMember = memberships.some((m) => m.familyId === inv.familyId);
          if (alreadyMember) {
            setActiveFamilyId(inv.familyId);
            setPendingInviteCode('');
            window.history.replaceState({}, '', window.location.pathname);
          } else {
            setPendingInviteBanner(inv);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [authReady, user, pendingInviteCode, memberships]);

  // Persist active family selection locally
  useEffect(() => {
    try {
      if (activeFamilyId) {
        localStorage.setItem('khanevadeh_active_family', activeFamilyId);
      }
    } catch {
      // ignore storage failure
    }
  }, [activeFamilyId]);

  const userId = user?.uid ?? null;
  const isMemberOfActive = Boolean(
    activeFamilyId && memberships.some((m) => m.familyId === activeFamilyId)
  );

  // Subscribe to active family workspace data
  useEffect(() => {
    if (!authReady || !userId || !activeFamilyId || !isMemberOfActive) return;

    const famPath = `families/${activeFamilyId}`;
    const unsubFam = onSnapshot(
      doc(db, 'families', activeFamilyId),
      (snap) => {
        if (snap.exists()) setFamily(snap.data() as Family);
      },
      (err) => handleFirestoreError(err, OperationType.GET, famPath)
    );

    const membersPath = `families/${activeFamilyId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(100)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as FamilyMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, membersPath)
    );

    const peoplePath = `families/${activeFamilyId}/people`;
    const unsubPeople = onSnapshot(
      query(collection(db, peoplePath), orderBy('createdAt', 'asc'), limit(150)),
      (snap) => {
        setPeople(snap.docs.map((d) => d.data() as TreePerson));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, peoplePath)
    );

    const memPath = `families/${activeFamilyId}/memories`;
    const unsubMemories = onSnapshot(
      query(collection(db, memPath), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => {
        setMemories(snap.docs.map((d) => d.data() as Memory));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, memPath)
    );

    return () => {
      unsubFam();
      unsubMembers();
      unsubPeople();
      unsubMemories();
      setFamily(null);
      setMembers([]);
      setPeople([]);
      setMemories([]);
    };
  }, [authReady, userId, activeFamilyId, isMemberOfActive]);

  const handleSignIn = async (identifier: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, toAuthIdentifier(identifier), password);
    } catch (err) {
      setAuthError(getAuthErrorMessage(err, 'ورود ناموفق بود. دوباره تلاش کنید.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignUp = async (displayName: string, identifier: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        toAuthIdentifier(identifier),
        password
      );
      const name = displayName.trim().slice(0, 80);
      if (name) {
        // The tree and journal read displayName for the creator's own node.
        await updateProfile(cred.user, { displayName: name });
      }
    } catch (err) {
      setAuthError(getAuthErrorMessage(err, 'ساخت حساب ناموفق بود. دوباره تلاش کنید.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveFamilyId(null);
    setShowOnboardingMode(false);
  };

  const handleAcceptPendingInvite = async () => {
    if (!user || !pendingInviteBanner) return;
    await joinFamilyViaInvite(user, pendingInviteBanner);
    setActiveFamilyId(pendingInviteBanner.familyId);
    setPendingInviteBanner(null);
    setPendingInviteCode('');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const isCreator = useMemo(() => {
    if (!user || !family) return false;
    return family.creatorId === user.uid;
  }, [user, family]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] flex items-center justify-center" dir="rtl">
        <p className="text-sm text-[#57534E]">در حال آماده‌سازی دفترچه خانواده...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthLanding
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        signingIn={signingIn}
        authError={authError}
        pendingInviteCode={pendingInviteCode}
      />
    );
  }

  if (!membershipsLoaded) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] flex items-center justify-center" dir="rtl">
        <p className="text-sm text-[#57534E]">در حال بارگذاری خانواده‌های شما...</p>
      </div>
    );
  }

  if (memberships.length === 0 || showOnboardingMode || !activeFamilyId) {
    return (
      <OnboardingHub
        user={user}
        initialInviteCode={pendingInviteCode}
        hasExistingFamilies={memberships.length > 0}
        onCancel={() => setShowOnboardingMode(false)}
        onFamilyEntered={(famId) => {
          setActiveFamilyId(famId);
          setShowOnboardingMode(false);
          setPendingInviteCode('');
          setPendingInviteBanner(null);
          if (window.location.search.includes('invite=')) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1C1917]" dir="rtl">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-[#E6E1D6] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('tree');
            }}
            className="font-editorial text-xl font-bold text-[#1C1917] whitespace-nowrap shrink-0"
          >
            خاندان من
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('tree')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'tree'
                  ? 'border-[#1F4E43] text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              شجره‌نامه
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('journal')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'journal'
                  ? 'border-[#1F4E43] text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              خاطرات و ویس‌ها
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invites')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'invites'
                  ? 'border-[#1F4E43] text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              دعوت و اعضا
            </button>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setMemoryModalConfig({ kind: 'voice', person: null })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F4E43] text-white text-xs sm:text-sm font-medium hover:bg-[#173B33] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ثبت ویس و خاطره</span>
            </button>
          </div>
        </div>
      </header>

      <main id="workspace" className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* Pending Invite Banner if user followed an invite link while logged in */}
        {pendingInviteBanner && (
          <div className="bg-[#EFEAE0] border border-[#D6CEBE] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#1C1917]">
                دعوت‌نامه برای پیوستن به «{pendingInviteBanner.familyName}»
              </p>
              <p className="text-xs text-[#57534E] mt-1">
                دعوت از طرف {pendingInviteBanner.createdByName}
                {pendingInviteBanner.targetNodeName
                  ? ` · جایگاه: ${pendingInviteBanner.targetNodeName}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleAcceptPendingInvite}
                className="px-4 py-2 rounded-xl bg-[#1F4E43] text-white text-xs font-semibold hover:bg-[#173B33] cursor-pointer"
              >
                پیوستن به این خانواده
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingInviteBanner(null);
                  setPendingInviteCode('');
                  window.history.replaceState({}, '', window.location.pathname);
                }}
                className="px-3 py-2 text-xs text-[#57534E] hover:text-[#1C1917] cursor-pointer"
              >
                نادیده گرفتن
              </button>
            </div>
          </div>
        )}

        {/* Family Identity & Switcher Ribbon */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E6E1D6]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-editorial text-3xl font-bold text-[#1C1917]">
                {family?.name || 'خاندان من'}
              </h1>
              {family?.originCity && (
                <span className="text-xs text-[#78716C]">· ریشه از {family.originCity}</span>
              )}
            </div>
            {family?.motto && (
              <p className="text-sm text-[#57534E]">{family.motto}</p>
            )}
            <p className="text-xs text-[#78716C] tabular-nums">
              {people.length.toLocaleString('fa-IR')} عضو در شجره ·{' '}
              {memories.length.toLocaleString('fa-IR')} ویس و خاطره ثبت‌شده ·{' '}
              {members.length.toLocaleString('fa-IR')} همراه فعال
            </p>
            {members.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {members.map((m) => (
                  <span
                    key={m.uid}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                      m.uid === user?.uid
                        ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                        : 'bg-white text-[#44403C] border-[#D6CEBE]'
                    }`}
                  >
                    {m.displayName}
                    {m.uid === user?.uid ? ' (شما)' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {memberships.length > 1 && (
              <select
                value={activeFamilyId}
                onChange={(e) => setActiveFamilyId(e.target.value)}
                aria-label="انتخاب خانواده"
                className="px-3 py-2 rounded-xl border border-[#D6CEBE] bg-white text-xs font-medium text-[#1C1917] focus:outline-none focus:border-[#1F4E43]"
              >
                {memberships.map((m) => (
                  <option key={m.familyId} value={m.familyId}>
                    {m.familyName}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setInviteModalPerson(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-white text-xs font-medium text-[#1C1917] hover:bg-[#EFEAE0] transition-colors whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#1F4E43]" />
              <span>دعوت از فامیل</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOnboardingMode(true)}
              className="px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-white text-xs font-medium text-[#57534E] hover:text-[#1C1917] hover:bg-[#EFEAE0] transition-colors whitespace-nowrap cursor-pointer"
            >
              ساخت / پیوستن به خانواده دیگر
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="خروج از حساب"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#78716C] hover:text-[#1C1917] transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </section>

        {/* Active Workspace View */}
        {activeTab === 'tree' && (
          <FamilyTreeCanvas
            familyId={activeFamilyId}
            user={user}
            people={people}
            memories={memories}
            members={members}
            isCreator={isCreator}
            onOpenPersonModal={(preset) => setPersonModalPreset(preset)}
            onOpenMemoryModal={(kind, person) =>
              setMemoryModalConfig({ kind, person: person || null })
            }
            onInviteForPerson={(person) => setInviteModalPerson(person)}
          />
        )}

        {activeTab === 'journal' && (
          <MemoryJournal
            familyId={activeFamilyId}
            user={user}
            memories={memories}
            people={people}
            isCreator={isCreator}
            onOpenComposer={(kind, person) =>
              setMemoryModalConfig({ kind, person: person || null })
            }
          />
        )}

        {activeTab === 'invites' && family && (
          <InviteAndMembersPanel
            family={family}
            user={user}
            people={people}
            members={members}
          />
        )}
      </main>

      {/* Modals */}
      {personModalPreset && (
        <PersonEditorModal
          familyId={activeFamilyId}
          user={user}
          people={people}
          preset={personModalPreset}
          onClose={() => setPersonModalPreset(null)}
          onSaved={() => setPersonModalPreset(null)}
        />
      )}

      {memoryModalConfig && (
        <MemoryComposerModal
          familyId={activeFamilyId}
          user={user}
          people={people}
          initialKind={memoryModalConfig.kind}
          initialPerson={memoryModalConfig.person}
          onClose={() => setMemoryModalConfig(null)}
          onSaved={() => {
            setMemoryModalConfig(null);
            setActiveTab('journal');
          }}
        />
      )}

      {inviteModalPerson !== undefined && family && (
        <InviteAndMembersPanel
          family={family}
          user={user}
          people={people}
          members={members}
          initialTargetPerson={inviteModalPerson}
          isModal
          onClose={() => setInviteModalPerson(undefined)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FamilyWorkspace />
    </ErrorBoundary>
  );
}
