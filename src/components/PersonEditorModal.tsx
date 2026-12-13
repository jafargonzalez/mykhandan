import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Camera, Sparkles, X } from 'lucide-react';
import { Gender, TreePerson } from '../types';
import { compressImageToDataUrl } from '../utils/media';
import { createPersonByRelation, RelationKey, upsertTreePerson } from '../services/familyService';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export interface PersonPreset {
  mode: 'create' | 'edit';
  person?: TreePerson;
  defaultGeneration?: number;
  defaultParentIds?: string[];
  defaultSpouseId?: string;
  defaultRelationLabel?: string;
  childToAttachId?: string;
  useRelationWizard?: boolean;
}

interface PersonEditorModalProps {
  familyId: string;
  user: User;
  people: TreePerson[];
  preset: PersonPreset;
  onClose: () => void;
  onSaved: (personId: string) => void;
}

interface RelationOption {
  key: RelationKey;
  label: string;
  gender: Gender;
  group: 'close' | 'grand' | 'extended';
  bridgeNote?: string;
}

const RELATION_OPTIONS: RelationOption[] = [
  { key: 'mother', label: 'مادر', gender: 'female', group: 'close' },
  { key: 'father', label: 'پدر', gender: 'male', group: 'close' },
  { key: 'spouse', label: 'همسر', gender: 'female', group: 'close' },
  { key: 'child', label: 'فرزند', gender: 'female', group: 'close' },
  { key: 'sister', label: 'خواهر', gender: 'female', group: 'close' },
  { key: 'brother', label: 'برادر', gender: 'male', group: 'close' },

  {
    key: 'mother_in_law',
    label: 'مادر همسر',
    gender: 'female',
    group: 'close',
    bridgeNote:
      'این نفر به همسرِ فرد انتخابی وصل می‌شود، نه مستقیم به او. اگر همسر هنوز ثبت نشده باشد، جایگاه خالی همسر در میانه ایجاد می‌شود.',
  },
  {
    key: 'father_in_law',
    label: 'پدر همسر',
    gender: 'male',
    group: 'close',
    bridgeNote:
      'این نفر به همسرِ فرد انتخابی وصل می‌شود، نه مستقیم به او. اگر همسر هنوز ثبت نشده باشد، جایگاه خالی همسر در میانه ایجاد می‌شود.',
  },

  {
    key: 'maternal_grandmother',
    label: 'مادربزرگ مادری',
    gender: 'female',
    group: 'grand',
    bridgeNote: 'اگر «مادر» هنوز ثبت نشده باشد، جایگاه خالی آن در میانه ایجاد می‌شود.',
  },
  {
    key: 'maternal_grandfather',
    label: 'پدربزرگ مادری',
    gender: 'male',
    group: 'grand',
    bridgeNote: 'اگر «مادر» هنوز ثبت نشده باشد، جایگاه خالی آن در میانه ایجاد می‌شود.',
  },
  {
    key: 'paternal_grandmother',
    label: 'مادربزرگ پدری',
    gender: 'female',
    group: 'grand',
    bridgeNote: 'اگر «پدر» هنوز ثبت نشده باشد، جایگاه خالی آن در میانه ایجاد می‌شود.',
  },
  {
    key: 'paternal_grandfather',
    label: 'پدربزرگ پدری',
    gender: 'male',
    group: 'grand',
    bridgeNote: 'اگر «پدر» هنوز ثبت نشده باشد، جایگاه خالی آن در میانه ایجاد می‌شود.',
  },

  {
    key: 'maternal_aunt',
    label: 'خاله',
    gender: 'female',
    group: 'extended',
    bridgeNote: 'جایگاه‌های میانی (مادر و مادربزرگ/پدربزرگ مادری) در صورت نبودن خالی گذاشته می‌شوند.',
  },
  {
    key: 'maternal_uncle',
    label: 'دایی',
    gender: 'male',
    group: 'extended',
    bridgeNote: 'جایگاه‌های میانی (مادر و مادربزرگ/پدربزرگ مادری) در صورت نبودن خالی گذاشته می‌شوند.',
  },
  {
    key: 'paternal_aunt',
    label: 'عمه',
    gender: 'female',
    group: 'extended',
    bridgeNote: 'جایگاه‌های میانی (پدر و پدربزرگ/مادربزرگ پدری) در صورت نبودن خالی گذاشته می‌شوند.',
  },
  {
    key: 'paternal_uncle',
    label: 'عمو',
    gender: 'male',
    group: 'extended',
    bridgeNote: 'جایگاه‌های میانی (پدر و پدربزرگ/مادربزرگ پدری) در صورت نبودن خالی گذاشته می‌شوند.',
  },
  {
    key: 'cousin_maternal',
    label: 'فرزند خاله / دایی',
    gender: 'female',
    group: 'extended',
    bridgeNote: 'شاخه مادر، پدربزرگ/مادربزرگ مادری و خاله/دایی به‌صورت جایگاه خالی متصل می‌شوند.',
  },
  {
    key: 'cousin_paternal',
    label: 'فرزند عمه / عمو',
    gender: 'male',
    group: 'extended',
    bridgeNote: 'شاخه پدر، پدربزرگ/مادربزرگ پدری و عمه/عمو به‌صورت جایگاه خالی متصل می‌شوند.',
  },
  {
    key: 'grandchild',
    label: 'نوه',
    gender: 'female',
    group: 'extended',
    bridgeNote: 'در صورت نبودن فرزند، یک جایگاه خالی فرزند در میان شما و نوه قرار می‌گیرد.',
  },
];

export function PersonEditorModal({
  familyId,
  user,
  people,
  preset,
  onClose,
  onSaved,
}: PersonEditorModalProps) {
  const existing = preset.person;
  const isFillingPlaceholder = Boolean(existing?.isPlaceholder);
  const canUseRelationWizard =
    !existing && (preset.useRelationWizard ?? (!preset.defaultParentIds && !preset.defaultSpouseId && !preset.childToAttachId)) && people.length > 0;

  const defaultAnchor = useMemo(() => {
    return (
      people.find((p) => p.linkedUserId === user.uid) ||
      people.find((p) => !p.isPlaceholder) ||
      people[0]
    );
  }, [people, user.uid]);

  const [entryMode, setEntryMode] = useState<'relation' | 'manual'>(
    canUseRelationWizard ? 'relation' : 'manual'
  );
  const [anchorId, setAnchorId] = useState<string>(defaultAnchor?.id || '');
  const [relationKey, setRelationKey] = useState<RelationKey>('mother');

  const [fullName, setFullName] = useState(
    existing && !existing.isPlaceholder ? existing.fullName : ''
  );
  const [relationLabel, setRelationLabel] = useState(
    existing?.relationLabel || preset.defaultRelationLabel || (canUseRelationWizard ? 'مادر' : '')
  );
  const [gender, setGender] = useState<Gender>(
    existing?.gender || (canUseRelationWizard ? 'female' : 'female')
  );
  const [birthYear, setBirthYear] = useState(existing?.birthYear || '');
  const [isLiving, setIsLiving] = useState(existing ? existing.isLiving : true);
  const [deathYear, setDeathYear] = useState(existing?.deathYear || '');
  const [birthPlace, setBirthPlace] = useState(existing?.birthPlace || '');
  const [bio, setBio] = useState(existing?.bio || '');
  const [generation, setGeneration] = useState<number>(
    existing ? existing.generation : preset.defaultGeneration ?? 0
  );
  const [parent1, setParent1] = useState<string>(
    existing?.parentIds?.[0] || preset.defaultParentIds?.[0] || ''
  );
  const [parent2, setParent2] = useState<string>(
    existing?.parentIds?.[1] || preset.defaultParentIds?.[1] || ''
  );
  const [spouseId, setSpouseId] = useState<string>(
    existing?.spouseId || preset.defaultSpouseId || ''
  );
  const [avatarData, setAvatarData] = useState<string>(existing?.avatarData || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedRelationOption = RELATION_OPTIONS.find((r) => r.key === relationKey);
  const anchorPerson = people.find((p) => p.id === anchorId) || defaultAnchor;

  const handleSelectRelation = (opt: RelationOption) => {
    setRelationKey(opt.key);
    setGender(opt.gender);
    setRelationLabel(opt.label);
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 160, 0.72, 36000);
      setAvatarData(compressed.dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در آماده‌سازی تصویر پروفایل');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('نام کامل عضو را وارد کنید.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (entryMode === 'relation' && anchorPerson && !existing) {
        const savedId = await createPersonByRelation({
          familyId,
          user,
          people,
          anchor: anchorPerson,
          relation: relationKey,
          personData: {
            fullName: fullName.trim(),
            relationLabel: relationLabel.trim() || selectedRelationOption?.label || '',
            gender,
            birthYear: birthYear.trim(),
            deathYear: isLiving ? '' : deathYear.trim(),
            isLiving,
            birthPlace: birthPlace.trim(),
            bio: bio.trim(),
            avatarData,
          },
        });
        onSaved(savedId);
        return;
      }

      const parentIds = [parent1, parent2].filter(
        (id, idx, arr) => id && arr.indexOf(id) === idx && id !== existing?.id
      );
      const savedId = await upsertTreePerson({
        familyId,
        user,
        personId: existing?.id,
        data: {
          fullName: fullName.trim(),
          relationLabel: relationLabel.trim(),
          gender,
          birthYear: birthYear.trim(),
          deathYear: isLiving ? '' : deathYear.trim(),
          isLiving,
          isPlaceholder: false,
          birthPlace: birthPlace.trim(),
          bio: bio.trim(),
          generation,
          parentIds,
          spouseId: spouseId === existing?.id ? '' : spouseId,
          avatarData,
        },
      });

      if (!existing && preset.childToAttachId) {
        const child = people.find((p) => p.id === preset.childToAttachId);
        if (child && child.parentIds.length < 2 && !child.parentIds.includes(savedId)) {
          const nextParents = [...child.parentIds, savedId].slice(0, 2);
          try {
            await updateDoc(doc(db, 'families', familyId, 'people', child.id), {
              parentIds: nextParents,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/people/${child.id}`);
          }
        }
      }

      onSaved(savedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات');
    } finally {
      setSaving(false);
    }
  };

  const candidateOthers = people.filter((p) => p.id !== existing?.id);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white border border-[#E6E1D6] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-7">
        <div className="flex items-center justify-between pb-4 border-b border-[#F0ECE1]">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
              {isFillingPlaceholder
                ? `تکمیل جایگاه خالی «${existing?.relationLabel || existing?.fullName}»`
                : existing
                ? `ویرایش مشخصات ${existing.fullName}`
                : 'افزودن عضو به شجره‌نامه'}
            </h2>
            {isFillingPlaceholder && (
              <p className="text-xs text-[#78716C] mt-1">
                نام و اطلاعات این عضو را وارد کنید تا جایگاه خالی در شجره‌نامه تکمیل شود.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {canUseRelationWizard && (
          <div className="flex items-center gap-1 p-1 bg-[#F4F0E6] rounded-xl mt-4 w-fit">
            <button
              type="button"
              onClick={() => setEntryMode('relation')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                entryMode === 'relation'
                  ? 'bg-white text-[#1C1917] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              انتخاب بر اساس نسبت خویشاوندی
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('manual')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                entryMode === 'manual'
                  ? 'bg-white text-[#1C1917] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              انتخاب دستی والدین و نسل
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Smart Relation Picker */}
          {entryMode === 'relation' && canUseRelationWizard && (
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#E6E1D6] p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#1C1917]">
                  این فرد چه نسبتی دارد؟
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#78716C] shrink-0">نسبت با:</span>
                  <select
                    value={anchorId}
                    onChange={(e) => setAnchorId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#D6CEBE] bg-white text-xs text-[#1C1917] focus:outline-none focus:border-[#1F4E43]"
                  >
                    {people
                      .filter((p) => !p.isPlaceholder)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} {p.linkedUserId === user.uid ? '(شما)' : ''}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {RELATION_OPTIONS.filter((r) => r.group === 'close').map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectRelation(opt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        relationKey === opt.key
                          ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                          : 'bg-white text-[#292524] border-[#E6E1D6] hover:border-[#1F4E43]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {RELATION_OPTIONS.filter((r) => r.group === 'grand').map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectRelation(opt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        relationKey === opt.key
                          ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                          : 'bg-white text-[#292524] border-[#E6E1D6] hover:border-[#1F4E43]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {RELATION_OPTIONS.filter((r) => r.group === 'extended').map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectRelation(opt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        relationKey === opt.key
                          ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                          : 'bg-white text-[#292524] border-[#E6E1D6] hover:border-[#1F4E43]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedRelationOption?.bridgeNote && (
                <p className="text-xs text-[#1F4E43] bg-[#EFEAE0] rounded-xl px-3.5 py-2.5 flex items-start gap-2 leading-relaxed">
                  <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedRelationOption.bridgeNote}</span>
                </p>
              )}
            </div>
          )}

          {/* Avatar + Name */}
          <div className="flex items-center gap-4">
            <label className="relative w-16 h-16 rounded-2xl bg-[#EFEAE0] border border-[#D6CEBE] flex items-center justify-center overflow-hidden cursor-pointer shrink-0 hover:border-[#1F4E43] transition-colors">
              {avatarData ? (
                <img
                  src={avatarData}
                  alt={fullName || 'تصویر عضو'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-5 h-5 text-[#78716C]" />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </label>
            <div className="flex-1 space-y-1">
              <p className="text-xs font-medium text-[#292524]">تصویر پروفایل (اختیاری)</p>
              <p className="text-xs text-[#78716C]">
                برای انتخاب عکس پرتره روی کادر کلیک کنید.
              </p>
              {avatarData && (
                <button
                  type="button"
                  onClick={() => setAvatarData('')}
                  className="text-xs text-red-700 hover:underline cursor-pointer"
                >
                  حذف عکس
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                نام و نام خانوادگی
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثلاً: بی‌بی فاطمه کریمی"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                عنوان نسبت در شجره‌نامه
              </label>
              <input
                type="text"
                maxLength={60}
                value={relationLabel}
                onChange={(e) => setRelationLabel(e.target.value)}
                placeholder="مثلاً: مادربزرگ مادری، دایی، همسر"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">جنسیت</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGender('female')}
                  className={`py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                    gender === 'female'
                      ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                      : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                  }`}
                >
                  زن
                </button>
                <button
                  type="button"
                  onClick={() => setGender('male')}
                  className={`py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                    gender === 'male'
                      ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                      : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                  }`}
                >
                  مرد
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                وضعیت حیات
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsLiving(true)}
                  className={`py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                    isLiving
                      ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                      : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                  }`}
                >
                  در قید حیات
                </button>
                <button
                  type="button"
                  onClick={() => setIsLiving(false)}
                  className={`py-2 rounded-xl text-xs font-medium border cursor-pointer ${
                    !isLiving
                      ? 'bg-[#292524] text-white border-[#292524]'
                      : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                  }`}
                >
                  درگذشته
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                سال تولد
              </label>
              <input
                type="text"
                maxLength={16}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="مثلاً: ۱۳۲۲"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>

            {!isLiving && (
              <div>
                <label className="block text-xs font-medium text-[#292524] mb-1.5">
                  سال درگذشت
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={deathYear}
                  onChange={(e) => setDeathYear(e.target.value)}
                  placeholder="مثلاً: ۱۳۹۹"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
                />
              </div>
            )}

            <div className={isLiving ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                محل تولد یا زندگی
              </label>
              <input
                type="text"
                maxLength={80}
                value={birthPlace}
                onChange={(e) => setBirthPlace(e.target.value)}
                placeholder="مثلاً: اصفهان"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>
          </div>

          {/* Manual Lineage Links (in edit or manual mode) */}
          {entryMode === 'manual' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#F0ECE1]">
              <div>
                <label className="block text-xs font-medium text-[#292524] mb-1.5">نسل</label>
                <select
                  value={generation}
                  onChange={(e) => setGeneration(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
                >
                  <option value={-3}>نیاکان (۳-)</option>
                  <option value={-2}>پدربزرگ و مادربزرگ (۲-)</option>
                  <option value={-1}>پدر و مادر (۱-)</option>
                  <option value={0}>نسل ما (۰)</option>
                  <option value={1}>فرزندان (۱+)</option>
                  <option value={2}>نوه‌ها (۲+)</option>
                  <option value={3}>نتیجه‌ها (۳+)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#292524] mb-1.5">
                  والد اول
                </label>
                <select
                  value={parent1}
                  onChange={(e) => setParent1(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
                >
                  <option value="">انتخاب نشده</option>
                  {candidateOthers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#292524] mb-1.5">
                  والد دوم
                </label>
                <select
                  value={parent2}
                  onChange={(e) => setParent2(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
                >
                  <option value="">انتخاب نشده</option>
                  {candidateOthers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#292524] mb-1.5">همسر</label>
                <select
                  value={spouseId}
                  onChange={(e) => setSpouseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
                >
                  <option value="">انتخاب نشده</option>
                  {candidateOthers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#292524] mb-1.5">
              زندگی‌نامه کوتاه یا یادداشت (اختیاری)
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="شغل، خاطره‌های معروف یا هر نکته‌ای که دوست دارید برای نسل‌های بعد بماند..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
            />
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving
                ? 'در حال ذخیره...'
                : isFillingPlaceholder
                ? 'تکمیل و ثبت اطلاعات'
                : existing
                ? 'ذخیره تغییرات'
                : 'افزودن به شجره‌نامه'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
