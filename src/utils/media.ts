import { Timestamp } from 'firebase/firestore';

export function generateSafeId(prefix = 'id'): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const array = new Uint8Array(12);
  crypto.getRandomValues(array);
  let token = '';
  for (let i = 0; i < array.length; i++) {
    token += chars[array[i] % chars.length];
  }
  return `${prefix}_${token}`;
}

export function clampString(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.76,
  maxBytes = 700000
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تصویر قابل خواندن نیست'));
      el.src = bitmapUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('مرورگر امکان پردازش تصویر را ندارد');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let q = quality;
    let dataUrl = canvas.toDataURL('image/jpeg', q);
    while (dataUrl.length > maxBytes && q > 0.35) {
      q -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', q);
    }

    if (dataUrl.length > maxBytes) {
      throw new Error('حجم تصویر پس از فشرده‌سازی همچنان زیاد است. لطفاً عکس کوچک‌تری انتخاب کنید.');
    }

    return { dataUrl, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('خطا در آماده‌سازی فایل صوتی'));
      }
    };
    reader.onerror = () => reject(new Error('خطا در خواندن فایل صوتی'));
    reader.readAsDataURL(blob);
  });
}

export function formatDuration(seconds?: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPersianDate(timestamp?: Timestamp | null): string {
  if (!timestamp) return 'هم‌اکنون';
  try {
    const date = timestamp.toDate();
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return 'هم‌اکنون';
  }
}

export function formatPersianRelative(timestamp?: Timestamp | null): string {
  if (!timestamp) return 'لحظاتی پیش';
  try {
    const date = timestamp.toDate();
    const diffMs = Date.now() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'لحظاتی پیش';
    if (diffMin < 60) return `${diffMin.toLocaleString('fa-IR')} دقیقه پیش`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour.toLocaleString('fa-IR')} ساعت پیش`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay < 7) return `${diffDay.toLocaleString('fa-IR')} روز پیش`;
    return formatPersianDate(timestamp);
  } catch {
    return 'هم‌اکنون';
  }
}

export function getGenerationLabel(gen: number): string {
  switch (gen) {
    case -3:
      return 'نسل نیاکان';
    case -2:
      return 'نسل پدربزرگ و مادربزرگ';
    case -1:
      return 'نسل پدر و مادر';
    case 0:
      return 'نسل ما و خواهر و برادرها';
    case 1:
      return 'نسل فرزندان';
    case 2:
      return 'نسل نوه‌ها';
    case 3:
      return 'نسل نتیجه‌ها';
    default:
      return gen < 0 ? `نسل ${Math.abs(gen)} پیشین` : `نسل ${gen} بعدی`;
  }
}
