/**
 * لایه اتصال به کیت توسعه برنامک‌های ایتا (Eitaa Web App SDK).
 *
 * اسکریپت رسمی در index.html بارگذاری می‌شود:
 *   <script src="https://developer.eitaa.com/eitaa-web-app.js"></script>
 *
 * نکته امنیتی (مطابق مستندات): به initDataUnsafe اعتماد نکنید؛
 * اعتبارسنجی واقعی initData فقط باید سمت سرور انجام شود.
 */

export interface EitaaThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  [key: string]: string | undefined;
}

export interface EitaaWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  allows_write_to_pm?: boolean;
}

/** داده‌های اولیه — فقط برای نمایش؛ برای هویت کاربر به سرور اعتماد کنید. */
export interface EitaaWebAppInitDataUnsafe {
  user?: EitaaWebAppUser;
  start_param?: string;
  auth_date?: number;
  hash?: string;
}

export interface EitaaBottomButton {
  text: string;
  color: string;
  text_color: string;
  isVisible: boolean;
  isActive: boolean;
  isProgressVisible: boolean;
  setText(text: string): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  show(): void;
  hide(): void;
  enable(): void;
  disable(): void;
  showProgress(behavior?: string): void;
  hideProgress(): void;
}

export interface EitaaBackButton {
  isVisible: boolean;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  show(): void;
  hide(): void;
}

export interface EitaaHapticFeedback {
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  notificationOccurred(type: 'error' | 'success' | 'warning'): void;
  selectionChanged(): void;
}

export interface EitaaSafeAreaInset {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export type EitaaEventType =
  | 'pageInit'
  | 'popupClosed'
  | 'qrTextReceived'
  | 'clipboardRequested'
  | 'settingsButtonClicked'
  | 'themeChanged'
  | 'viewportChanged'
  | 'backButtonClicked'
  | 'mainButtonClicked'
  | 'rightButtonClicked'
  | 'injectTextChanged'
  | 'contactRequested';

export interface EitaaWebApp {
  initData: string;
  initDataUnsafe: EitaaWebAppInitDataUnsafe;
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  themeParams: EitaaThemeParams;
  isExpanded: boolean;
  isActive: boolean;
  isFullscreen: boolean;
  viewportHeight: number;
  viewportStableHeight: number;
  headerColor: string;
  backgroundColor: string;
  safeAreaInset?: EitaaSafeAreaInset;
  BackButton: EitaaBackButton;
  MainButton: EitaaBottomButton;
  HapticFeedback?: EitaaHapticFeedback;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  onEvent(event: EitaaEventType, handler: (arg?: unknown) => void): void;
  offEvent(event: EitaaEventType, handler: (arg?: unknown) => void): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  openEitaaLink(url: string): void;
  showAlert(message: string, callback?: () => void): void;
  showConfirm(message: string, callback?: (confirmed: boolean) => void): void;
  requestWriteAccess(callback?: (granted: boolean) => void): void;
  requestContact(callback?: (shared: boolean, contactData?: string) => void): void;
  ready(): void;
  expand(): void;
  close(): void;
}

declare global {
  interface Window {
    Eitaa?: { WebApp?: EitaaWebApp };
  }
}

/** فقط وقتی واقعاً داخل محیط ایتا هستیم True می‌شود (نه مرورگر معمولی). */
export function isEitaaEnv(): boolean {
  return typeof window !== 'undefined' && !!window.Eitaa?.WebApp;
}

/** دسترسی امن به WebApp — در مرورگر معمولی undefined برمی‌گرداند. */
export function getWebApp(): EitaaWebApp | undefined {
  return typeof window === 'undefined' ? undefined : window.Eitaa?.WebApp;
}

/**
 * آماده‌سازی اولیه برنامک:
 * - expand برای تمام‌صفحه شدن
 * - هماهنگ‌سازی رنگ هدر/پس‌زمینه با تم اپ (سبز تیره خاندان من)
 * - ready برای پنهان شدن مکان‌نمای بارگذاری ایتا
 * خارج از محیط ایتا بی‌عمل است تا توسعه محلی نشکند.
 */
export function initEitaaApp(): void {
  const app = getWebApp();
  if (!app) return;
  try {
    app.expand();
    app.setHeaderColor('#1F4E43');
    app.setBackgroundColor('#FAF8F4');
    app.ready();
  } catch {
    // اگر متدی در نسخه کلاینت کاربر نبود، برنامک نباید از کار بایستد
  }
}

/** رنگ‌های تم ایتا را به متغیرهای CSS map می‌کند تا UI با تم کاربر هم‌خوان شود. */
export function applyEitaaThemeToCss(): void {
  const app = getWebApp();
  if (!app) return;
  const root = document.documentElement;
  const tp = app.themeParams || {};
  if (tp.bg_color) root.style.setProperty('--eitaa-bg', tp.bg_color);
  if (tp.text_color) root.style.setProperty('--eitaa-text', tp.text_color);
  if (tp.link_color) root.style.setProperty('--eitaa-link', tp.link_color);
  if (tp.button_color) root.style.setProperty('--eitaa-button', tp.button_color);
  root.dataset.eitaaScheme = app.colorScheme || 'light';
}
