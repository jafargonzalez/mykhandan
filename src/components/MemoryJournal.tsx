import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  BookOpen,
  Camera,
  Loader2,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Send,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Memory, MemoryComment, MemoryKind, TreePerson } from '../types';
import { formatDuration, formatPersianRelative } from '../utils/media';
import {
  addMemoryComment,
  deleteMemory,
  deleteMemoryComment,
  fetchMemoryMedia,
} from '../services/familyService';

interface MemoryJournalProps {
  familyId: string;
  user: User;
  memories: Memory[];
  people: TreePerson[];
  isCreator: boolean;
  onOpenComposer: (kind: MemoryKind, person?: TreePerson) => void;
}

export function MemoryJournal({
  familyId,
  user,
  memories,
  people,
  isCreator,
  onOpenComposer,
}: MemoryJournalProps) {
  const [filterKind, setFilterKind] = useState<'all' | MemoryKind>('all');
  const [filterPersonId, setFilterPersonId] = useState<string>('all');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return memories.filter((m) => {
      if (filterKind !== 'all' && m.kind !== filterKind) return false;
      if (filterPersonId !== 'all' && m.aboutPersonId !== filterPersonId) return false;
      return true;
    });
  }, [memories, filterKind, filterPersonId]);

  const filterTabs: Array<{ id: 'all' | MemoryKind; label: string }> = [
    { id: 'all', label: 'همه یادگارها' },
    { id: 'voice', label: 'ویس‌ها' },
    { id: 'photo', label: 'عکس‌ها' },
    { id: 'daily', label: 'شرح حال روز' },
    { id: 'story', label: 'خاطرات مکتوب' },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#E6E1D6]">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenComposer('voice')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-medium hover:bg-[#173B33] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>ضبط ویس از بزرگان یا خودتان</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenComposer('photo')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-white text-[#1C1917] text-sm font-medium hover:bg-[#EFEAE0] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>افزودن عکس</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenComposer('daily')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#D6CEBE] bg-white text-[#1C1917] text-sm font-medium hover:bg-[#EFEAE0] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sun className="w-4 h-4" />
            <span>نوشتن شرح حال امروز</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#EFEAE0] rounded-xl overflow-x-auto">
            {filterTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterKind(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterKind === t.id
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            value={filterPersonId}
            onChange={(e) => setFilterPersonId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#D6CEBE] bg-white text-xs text-[#292524] focus:outline-none focus:border-[#1F4E43]"
          >
            <option value="all">همه اعضای شجره</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                درباره {p.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Feed Content */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E6E1D6] rounded-2xl p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 overflow-hidden rounded-xl bg-[#F3EFE6] aspect-[4/3]">
            <img
              src="/src/assets/images/elders_memory_table_1796712787863.jpg"
              alt="دفترچه خاطرات و آلبوم خانوادگی"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <h3 className="font-editorial text-2xl font-bold text-[#1C1917]">
              اولین برگ دفترچه خانواده را بنویسید
            </h3>
            <p className="text-sm text-[#57534E] leading-relaxed">
              هنوز در این بخش یادگاری ثبت نشده است. می‌توانید کنار مادربزرگ یا پدربزرگ بنشینید و یک ویس کوتاه از خاطرات جوانی‌شان ضبط کنید، عکسی از آلبوم بگذارید، یا از اتفاقات امروز خانه بگویید.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenComposer('voice')}
                className="px-5 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-medium hover:bg-[#173B33] cursor-pointer"
              >
                ضبط اولین ویس
              </button>
              <button
                type="button"
                onClick={() => onOpenComposer('story')}
                className="px-5 py-2.5 rounded-xl border border-[#D6CEBE] text-sm font-medium text-[#1C1917] hover:bg-[#FAF8F4] cursor-pointer"
              >
                نوشتن خاطره مکتوب
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {filtered.map((memory) => (
            <MemoryCard
              key={memory.id}
              familyId={familyId}
              user={user}
              memory={memory}
              isCreator={isCreator}
              onZoomImage={(src) => setLightboxSrc(src)}
            />
          ))}
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            aria-label="بستن تصویر"
            className="absolute top-5 left-5 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxSrc}
            alt="بزرگ‌نمایی عکس خانوادگی"
            className="max-w-full max-h-[88vh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

function MemoryCard({
  familyId,
  user,
  memory,
  isCreator,
  onZoomImage,
}: {
  familyId: string;
  user: User;
  memory: Memory;
  isCreator: boolean;
  onZoomImage: (src: string) => void;
}) {
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<MemoryComment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Lazy-load image thumbnails or audio when card mounts (cached in familyService)
  useEffect(() => {
    if (!memory.mediaId || memory.mediaType === 'none') return;
    let cancelled = false;
    setLoadingMedia(true);
    fetchMemoryMedia(familyId, memory.mediaId)
      .then((url) => {
        if (!cancelled && url) setMediaUrl(url);
      })
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });
    return () => {
      cancelled = true;
    };
  }, [familyId, memory.mediaId, memory.mediaType]);

  // Subscribe to comments only when opened to save read quota
  useEffect(() => {
    if (!showComments) return;
    const path = `families/${familyId}/memories/${memory.id}/comments`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as MemoryComment));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [showComments, familyId, memory.id]);

  const toggleAudioPlay = () => {
    if (!audioEl) return;
    if (isPlaying) {
      audioEl.pause();
    } else {
      void audioEl.play();
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    setSendingComment(true);
    try {
      await addMemoryComment(familyId, memory.id, commentInput.trim(), user);
      setCommentInput('');
    } finally {
      setSendingComment(false);
    }
  };

  const kindMeta = {
    voice: { label: 'یادگار صوتی', icon: <Mic className="w-3.5 h-3.5 text-[#1F4E43]" /> },
    photo: { label: 'عکس خانوادگی', icon: <Camera className="w-3.5 h-3.5 text-[#1F4E43]" /> },
    daily: { label: 'شرح حال روز', icon: <Sun className="w-3.5 h-3.5 text-amber-700" /> },
    story: { label: 'خاطره مکتوب', icon: <BookOpen className="w-3.5 h-3.5 text-[#1F4E43]" /> },
  }[memory.kind];

  return (
    <article className="bg-white border border-[#E6E1D6] rounded-2xl p-6 space-y-4">
      {/* Unboxed quiet metadata kicker */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#292524]">
            {kindMeta.icon}
            <span>{kindMeta.label}</span>
          </span>
          {memory.aboutPersonName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#1F4E43] font-medium">درباره {memory.aboutPersonName}</span>
            </>
          )}
          {memory.mood && (
            <>
              <span aria-hidden="true">·</span>
              <span>حال‌وهوا: {memory.mood}</span>
            </>
          )}
          {memory.eraLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{memory.eraLabel}</span>
            </>
          )}
        </div>

        {(memory.authorId === user.uid || isCreator) && (
          <button
            type="button"
            onClick={() => deleteMemory(familyId, memory.id, memory.mediaId)}
            aria-label="حذف یادگار"
            className="p-1.5 rounded-lg text-[#A8A29E] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <h3 className="font-editorial text-xl font-bold text-[#1C1917] leading-snug">
        {memory.title}
      </h3>

      {/* Audio Player */}
      {memory.mediaType === 'audio' && (
        <div className="rounded-xl bg-[#FAF8F4] border border-[#E6E1D6] p-4">
          {loadingMedia ? (
            <div className="flex items-center gap-2 text-xs text-[#78716C]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال بارگذاری ویس...</span>
            </div>
          ) : mediaUrl ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleAudioPlay}
                aria-label={isPlaying ? 'توقف پخش' : 'پخش ویس'}
                className="w-10 h-10 rounded-xl bg-[#1F4E43] text-white flex items-center justify-center shrink-0 hover:bg-[#173B33] cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 mr-0.5" />}
              </button>
              <div className="flex-1 min-w-0">
                <audio
                  ref={(el) => setAudioEl(el)}
                  src={mediaUrl}
                  controls
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  className="w-full h-9"
                />
              </div>
              {typeof memory.audioDurationSec === 'number' && (
                <span className="text-xs font-mono tabular-nums text-[#78716C] shrink-0">
                  {formatDuration(memory.audioDurationSec)}
                </span>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#78716C]">فایل صوتی در دسترس نیست.</p>
          )}
        </div>
      )}

      {/* Photo Frame */}
      {memory.mediaType === 'image' && (
        <div className="overflow-hidden rounded-xl bg-[#F3EFE6] border border-[#EFEAE0]">
          {loadingMedia ? (
            <div className="h-56 flex items-center justify-center gap-2 text-xs text-[#78716C]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال نمایش عکس...</span>
            </div>
          ) : mediaUrl ? (
            <button
              type="button"
              onClick={() => onZoomImage(mediaUrl)}
              className="block w-full cursor-zoom-in"
            >
              <img
                src={mediaUrl}
                alt={memory.title}
                className="w-full max-h-80 object-cover"
              />
            </button>
          ) : (
            <div className="h-40 flex items-center justify-center text-xs text-[#78716C]">
              تصویر در دسترس نیست
            </div>
          )}
        </div>
      )}

      {memory.body && (
        <p className="text-sm text-[#44403C] leading-relaxed whitespace-pre-line">
          {memory.body}
        </p>
      )}

      {/* Footer Attribution & Comment Toggle */}
      <div className="pt-3 border-t border-[#F0ECE1] flex items-center justify-between gap-4 text-xs text-[#78716C]">
        <span>
          ثبت‌شده توسط <strong className="font-medium text-[#292524]">{memory.authorName}</strong>
          {' · '}
          <span>{formatPersianRelative(memory.createdAt)}</span>
        </span>

        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F4E43] hover:underline cursor-pointer"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{showComments ? 'بستن یادداشت‌ها' : 'یادداشت و پاسخ'}</span>
        </button>
      </div>

      {/* Expandable Comments */}
      {showComments && (
        <div className="pt-3 border-t border-[#F0ECE1] space-y-3">
          {comments.length === 0 ? (
            <p className="text-xs text-[#78716C]">
              هنوز یادداشتی روی این خاطره گذاشته نشده است.
            </p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#FAF8F4] rounded-xl px-3.5 py-2.5 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#1C1917]">{c.authorName}</p>
                    <p className="text-xs text-[#44403C] mt-1 leading-relaxed">{c.text}</p>
                  </div>
                  {(c.authorId === user.uid || isCreator) && (
                    <button
                      type="button"
                      onClick={() => deleteMemoryComment(familyId, memory.id, c.id)}
                      aria-label="حذف یادداشت"
                      className="text-[#A8A29E] hover:text-red-700 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddComment} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={500}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="پیام یا یادداشت خود را بنویسید..."
              className="flex-1 px-3.5 py-2 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
            />
            <button
              type="submit"
              disabled={sendingComment || !commentInput.trim()}
              aria-label="ارسال یادداشت"
              className="p-2 rounded-xl bg-[#1F4E43] text-white hover:bg-[#173B33] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
