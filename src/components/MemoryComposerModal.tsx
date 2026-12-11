import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { BookOpen, Camera, Mic, RotateCcw, Square, Sun, X } from 'lucide-react';
import { MemoryKind, TreePerson } from '../types';
import { blobToDataUrl, compressImageToDataUrl, formatDuration } from '../utils/media';
import { createMemoryWithMedia } from '../services/familyService';

interface MemoryComposerModalProps {
  familyId: string;
  user: User;
  people: TreePerson[];
  initialKind: MemoryKind;
  initialPerson?: TreePerson | null;
  onClose: () => void;
  onSaved: () => void;
}

const DAILY_MOODS = ['شکرگزار', 'دلتنگ خانواده', 'خوشحال و پرانرژی', 'در حال دورهمی', 'آرام'];
const MAX_VOICE_SECONDS = 90;

export function MemoryComposerModal({
  familyId,
  user,
  people,
  initialKind,
  initialPerson,
  onClose,
  onSaved,
}: MemoryComposerModalProps) {
  const [kind, setKind] = useState<MemoryKind>(initialKind);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [eraLabel, setEraLabel] = useState('');
  const [mood, setMood] = useState('شکرگزار');
  const [aboutPersonId, setAboutPersonId] = useState(initialPerson?.id || '');

  // Photo state
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoMimeType, setPhotoMimeType] = useState<'image/jpeg' | 'image/webp'>('image/jpeg');

  // Voice recorder state
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioDataUrl, setAudioDataUrl] = useState('');
  const [audioMimeType, setAudioMimeType] = useState<'audio/webm' | 'audio/mp4' | 'audio/ogg'>('audio/webm');
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(18).fill(8));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);

  const stopRecordingHardware = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevels(new Array(18).fill(8));
  };

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopRecordingHardware();
    };
  }, []);

  const pickAudioMime = (): {
    recorderMime: string;
    storedMime: 'audio/webm' | 'audio/mp4' | 'audio/ogg';
  } => {
    if (typeof MediaRecorder === 'undefined') {
      return { recorderMime: '', storedMime: 'audio/webm' };
    }
    const candidates: Array<{ r: string; s: 'audio/webm' | 'audio/mp4' | 'audio/ogg' }> = [
      { r: 'audio/webm;codecs=opus', s: 'audio/webm' },
      { r: 'audio/webm', s: 'audio/webm' },
      { r: 'audio/ogg;codecs=opus', s: 'audio/ogg' },
      { r: 'audio/mp4', s: 'audio/mp4' },
    ];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.r)) {
        return { recorderMime: c.r, storedMime: c.s };
      }
    }
    return { recorderMime: '', storedMime: 'audio/webm' };
  };

  const startRecording = async () => {
    setError('');
    setAudioDataUrl('');
    setElapsedSec(0);
    elapsedRef.current = 0;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('مرورگر شما از ضبط صدا پشتیبانی نمی‌کند.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const { recorderMime, storedMime } = pickAudioMime();
      setAudioMimeType(storedMime);

      const recorder = recorderMime
        ? new MediaRecorder(stream, { mimeType: recorderMime, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        setIsRecording(false);
        stopRecordingHardware();
        const blob = new Blob(chunksRef.current, { type: storedMime });
        if (blob.size < 400) {
          setError('صدایی ضبط نشد. لطفاً دوباره امتحان کنید.');
          return;
        }
        try {
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl.length > 780000) {
            setError('حجم فایل صوتی بیش از حد مجاز شد. لطفاً ویس کوتاه‌تری ضبط کنید.');
            return;
          }
          setAudioDataUrl(dataUrl);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'خطا در آماده‌سازی صدا');
        }
      };

      // Live visualizer via AudioContext
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteFrequencyData(dataArray);
          const bars: number[] = [];
          for (let i = 0; i < 18; i++) {
            const val = dataArray[i % dataArray.length] || 0;
            bars.push(Math.max(8, Math.min(100, Math.round((val / 255) * 100))));
          }
          setAudioLevels(bars);
          rafRef.current = requestAnimationFrame(updateMeter);
        };
        rafRef.current = requestAnimationFrame(updateMeter);
      } catch {
        // Visualizer optional
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
        if (elapsedRef.current >= MAX_VOICE_SECONDS) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 1000);
    } catch {
      setError('دسترسی به میکروفون داده نشد. لطفاً مجوز میکروفون مرورگر را فعال کنید.');
      stopRecordingHardware();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 960, 0.76, 680000);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoMimeType(compressed.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در انتخاب تصویر');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('لطفاً یک عنوان کوتاه برای این یادگار بنویسید.');
      return;
    }
    if (kind === 'voice' && !audioDataUrl) {
      setError('ابتدا ویس را ضبط و ذخیره کنید.');
      return;
    }
    if (kind === 'photo' && !photoDataUrl) {
      setError('لطفاً یک عکس انتخاب کنید.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const aboutPerson = people.find((p) => p.id === aboutPersonId) || null;
      await createMemoryWithMedia({
        familyId,
        user,
        kind,
        title: title.trim(),
        body: body.trim(),
        mood: kind === 'daily' ? mood : undefined,
        eraLabel: eraLabel.trim() || undefined,
        aboutPerson,
        media:
          kind === 'voice' && audioDataUrl
            ? {
                mimeType: audioMimeType,
                dataUrl: audioDataUrl,
                mediaType: 'audio',
                audioDurationSec: elapsedSec,
              }
            : kind === 'photo' && photoDataUrl
            ? {
                mimeType: photoMimeType,
                dataUrl: photoDataUrl,
                mediaType: 'image',
              }
            : null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت یادگار');
    } finally {
      setSaving(false);
    }
  };

  const tabItems: Array<{ id: MemoryKind; label: string; icon: React.ReactNode }> = [
    { id: 'voice', label: 'ضبط ویس', icon: <Mic className="w-4 h-4" /> },
    { id: 'photo', label: 'عکس یادگاری', icon: <Camera className="w-4 h-4" /> },
    { id: 'daily', label: 'شرح حال روز', icon: <Sun className="w-4 h-4" /> },
    { id: 'story', label: 'خاطره مکتوب', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white border border-[#E6E1D6] rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 sm:p-7">
        <div className="flex items-center justify-between pb-4 border-b border-[#F0ECE1]">
          <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
            ثبت خاطره، ویس یا شرح حال
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#57534E] hover:bg-[#F5F2EB] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Kind Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#F4F0E6] rounded-xl mt-5">
          {tabItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (!isRecording) {
                  setKind(tab.id);
                  setError('');
                }
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                kind === tab.id
                  ? 'bg-white text-[#1C1917] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Voice Recorder Studio */}
          {kind === 'voice' && (
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#E6E1D6] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#1C1917]">
                    ضبط مستقیم صدا
                  </p>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    کنار مادربزرگ یا پدربزرگ بنشینید و صدای خاطره‌شان را تا ۹۰ ثانیه ضبط کنید.
                  </p>
                </div>
                <span className="text-sm font-mono tabular-nums text-[#1F4E43] font-semibold">
                  {formatDuration(elapsedSec)} / {formatDuration(MAX_VOICE_SECONDS)}
                </span>
              </div>

              {/* Waveform Bars */}
              <div className="h-14 flex items-center justify-center gap-1.5 px-3 bg-white rounded-xl border border-[#EFEAE0]">
                {audioLevels.map((lvl, idx) => (
                  <div
                    key={idx}
                    style={{ height: `${lvl}%` }}
                    className={`w-1.5 rounded-full transition-all duration-75 ${
                      isRecording ? 'bg-[#1F4E43]' : 'bg-[#D6CEBE]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {!isRecording && !audioDataUrl && (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>شروع ضبط صدا</span>
                  </button>
                )}

                {isRecording && (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>پایان ضبط</span>
                  </button>
                )}

                {!isRecording && audioDataUrl && (
                  <div className="w-full space-y-3">
                    <audio controls src={audioDataUrl} className="w-full h-10" />
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          setAudioDataUrl('');
                          setElapsedSec(0);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ضبط مجدد</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Photo Uploader */}
          {kind === 'photo' && (
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#E6E1D6] p-5">
              {photoDataUrl ? (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl bg-[#EFEAE0] max-h-64 flex items-center justify-center">
                    <img
                      src={photoDataUrl}
                      alt="پیش‌نمایش عکس یادگاری"
                      className="max-h-64 w-auto object-contain"
                    />
                  </div>
                  <label className="inline-block text-xs font-medium text-[#1F4E43] hover:underline cursor-pointer">
                    تغییر عکس
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center py-8 border border-dashed border-[#C8BFA8] rounded-xl cursor-pointer hover:bg-white transition-colors">
                  <Camera className="w-7 h-7 text-[#1F4E43] mb-2" />
                  <span className="text-sm font-medium text-[#1C1917]">
                    انتخاب عکس از آلبوم یا گالری
                  </span>
                  <span className="text-xs text-[#78716C] mt-1">
                    عکس به‌طور خودکار برای بارگذاری سریع بهینه‌سازی می‌شود
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          )}

          {/* Daily Mood Picker */}
          {kind === 'daily' && (
            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                حال‌وهوای امروز
              </label>
              <div className="flex flex-wrap gap-2">
                {DAILY_MOODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMood(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      mood === m
                        ? 'bg-[#1F4E43] text-white border-[#1F4E43]'
                        : 'bg-[#FAF8F4] text-[#44403C] border-[#D6CEBE]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Common Fields */}
          <div>
            <label className="block text-xs font-medium text-[#292524] mb-1.5">
              {kind === 'voice'
                ? 'موضوع این ویس چیست؟'
                : kind === 'daily'
                ? 'خلاصه اتفاق یا حال امروز'
                : 'عنوان خاطره'}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'voice'
                  ? 'مثلاً: قصه شب چله در خانه قدیمی از زبان مادربزرگ'
                  : kind === 'daily'
                  ? 'مثلاً: امروز کنار حیاط چای دم کردیم و یادتان بودیم'
                  : 'مثلاً: سفر دسته‌جمعی تابستان ۱۳۶۹ به شمال'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                مربوط به کدام عضو شجره‌نامه؟
              </label>
              <select
                value={aboutPersonId}
                onChange={(e) => setAboutPersonId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-xs focus:outline-none focus:border-[#1F4E43]"
              >
                <option value="">کل خانواده</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#292524] mb-1.5">
                زمان یا دوره (اختیاری)
              </label>
              <input
                type="text"
                maxLength={60}
                value={eraLabel}
                onChange={(e) => setEraLabel(e.target.value)}
                placeholder="مثلاً: دهه ۵۰، نوروز ۱۴۰۲، امروز"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D6CEBE] bg-[#FAF8F4] text-sm focus:outline-none focus:border-[#1F4E43]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#292524] mb-1.5">
              شرح حال، متن خاطره یا یادداشت تکمیلی
            </label>
            <textarea
              rows={4}
              maxLength={3000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="هرچه از دل برآید بنویسید تا برای همیشه در دفتر خانواده ثبت بماند..."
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
              disabled={saving || isRecording}
              className="px-6 py-2.5 rounded-xl bg-[#1F4E43] text-white text-sm font-semibold hover:bg-[#173B33] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'در حال ثبت...' : 'ثبت در دفتر خانواده'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
