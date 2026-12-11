import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Check, Copy, Link2, Share2, UserPlus, Users, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Family, FamilyMember, Invite, TreePerson } from '../types';
import { createFamilyInvite, toggleInviteActive } from '../services/familyService';
import { formatPersianRelative } from '../utils/media';

interface InvitePanelProps {
  family: Family;
  user: User;
  people: TreePerson[];
  members: FamilyMember[];
  initialTargetPerson?: TreePerson | null;
  onClose?: () => void;
  isModal?: boolean;
}

export function InviteAndMembersPanel({
  family,
  user,
  people,
  members,
  initialTargetPerson,
  onClose,
  isModal = false,
}: InvitePanelProps) {
  const [targetNodeId, setTargetNodeId] = useState(initialTargetPerson?.id || '');
  const [creating, setCreating] = useState(false);
  const [myInvites, setMyInvites] = useState<Invite[]>([]);
  const [latestInvite, setLatestInvite] = useState<Invite | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'invites'),
      where('createdBy', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Invite)
          .filter((inv) => inv.familyId === family.id)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setMyInvites(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
    );
    return unsub;
  }, [family.id, user.uid]);

  const handleGenerateInvite = async () => {
    setCreating(true);
    try {
      const targetNode = people.find((p) => p.id === targetNodeId) || null;
      const created = await createFamilyInvite({
        familyId: family.id,
        familyName: family.name,
        user,
        targetNode,
      });
      setLatestInvite(created);
    } finally {
      setCreating(false);
    }
  };

  const buildInviteUrl = (code: string) => `${window.location.origin}/?invite=${code}`;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const unlinkedPeople = people.filter((p) => p.isLiving && !p.linkedUserId);

  const content = (
    <div className="space-y-8">
      {/* Create New Invite */}
      <div className="bg-white border border-[#E6E1D6] rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#F0ECE1] pb-4">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              دعوت از اعضای خانواده
            </h2>
            <p className="text-xs text-[#78716C] mt-1">
              لینک دعوت را در پیام‌رسان یا پیامک برای بستگان بفرستید تا وارد شجره‌نامه شوند و بخش خودشان را تکمیل کنند.
            </p>
          </div>
          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-8">
            <label className="block text-xs font-medium text-[#292524] mb-1.5">
              این دعوت‌نامه برای چه کسی است؟ (اختیاری)
            </label>
            <select
              value={targetNodeId}
              onChange={(e) => setTargetNodeId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
            >
              <option value="">دعوت عمومی برای همه اعضای فامیل</option>
              {unlinkedPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  متصل به جایگاه «{p.fullName}»
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <button
              type="button"
              onClick={handleGenerateInvite}
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{creating ? 'در حال ساخت...' : 'ساخت لینک دعوت'}</span>
            </button>
          </div>
        </div>

        {latestInvite && (
          <div className="rounded-2xl bg-[#EFEAE0] border border-[#D6CEBE] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#1C1917]">
                لینک دعوت آماده ارسال است
                {latestInvite.targetNodeName ? ` (برای ${latestInvite.targetNodeName})` : ''}
              </p>
              <span className="text-xs font-mono text-[#57534E]">{latestInvite.code}</span>
            </div>

            <div className="bg-white rounded-xl border border-[#D6CEBE] px-3.5 py-2.5 text-xs font-mono text-[#44403C] break-all" dir="ltr">
              {buildInviteUrl(latestInvite.code)}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => copyText(buildInviteUrl(latestInvite.code), 'url')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1F4E43] text-white text-xs font-medium hover:bg-[#173B33] cursor-pointer"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'url' ? 'لینک کپی شد' : 'کپی لینک دعوت'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  copyText(
                    `سلام! من شجره‌نامه و دفترچه خاطرات «${family.name}» رو توی برنامه «خانواده من» ساختم.\nبا این لینک وارد شو تا شاخه خودت رو تکمیل کنی و ویس‌ها و عکس‌های خانواده رو ببینی:\n${buildInviteUrl(
                      latestInvite.code
                    )}`,
                    'msg'
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#D6CEBE] text-[#1C1917] text-xs font-medium hover:bg-[#FAF8F4] cursor-pointer"
              >
                {copiedKey === 'msg' ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'msg' ? 'متن دعوت کپی شد' : 'کپی پیام آماده برای ایتا / واتساپ'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active Members & Sent Invites */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Joined Members */}
        <div className="bg-white border border-[#E6E1D6] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#F0ECE1] pb-3">
            <h3 className="font-editorial text-lg font-bold text-[#1C1917] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1F4E43]" />
              <span>اعضای حاضر در برنامه</span>
            </h3>
            <span className="text-xs text-[#78716C] tabular-nums">
              {members.length.toLocaleString('fa-IR')} نفر
            </span>
          </div>

          <div className="divide-y divide-[#F4F0E6]">
            {members.map((m) => {
              const linked = m.linkedNodeId
                ? people.find((p) => p.id === m.linkedNodeId)
                : null;
              return (
                <div key={m.uid} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1917]">{m.displayName}</p>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      {m.role === 'creator' ? 'بنیان‌گذار خانواده' : 'همکار شجره‌نامه'}
                      {linked ? ` · جایگاه: ${linked.fullName}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-[#78716C] shrink-0">
                    {formatPersianRelative(m.joinedAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Invite History */}
        <div className="bg-white border border-[#E6E1D6] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#F0ECE1] pb-3">
            <h3 className="font-editorial text-lg font-bold text-[#1C1917] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#1F4E43]" />
              <span>دعوت‌نامه‌های ساخته‌شده توسط شما</span>
            </h3>
          </div>

          {myInvites.length === 0 ? (
            <p className="text-xs text-[#78716C]">
              هنوز لینک دعوتی نساخته‌اید. از بخش بالا یک لینک بسازید و برای اقوام بفرستید.
            </p>
          ) : (
            <div className="divide-y divide-[#F4F0E6]">
              {myInvites.map((inv) => (
                <div key={inv.code} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-[#1C1917] truncate" dir="ltr">
                      {inv.code}
                    </p>
                    <p className="text-xs text-[#78716C] mt-0.5">
                      {inv.targetNodeName ? `برای ${inv.targetNodeName}` : 'دعوت عمومی'}
                      {' · '}
                      {inv.active ? 'فعال' : 'غیرفعال'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {inv.active && (
                      <button
                        type="button"
                        onClick={() => copyText(buildInviteUrl(inv.code), inv.code)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D6CEBE] text-xs text-[#1C1917] hover:bg-[#FAF8F4] cursor-pointer"
                      >
                        {copiedKey === inv.code ? 'کپی شد' : 'کپی لینک'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleInviteActive(inv.code, !inv.active)}
                      className="text-xs text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                    >
                      {inv.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!isModal) return content;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">{content}</div>
    </div>
  );
}
