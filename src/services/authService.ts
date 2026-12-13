/**
 * Username / password sign-in helpers.
 *
 * Firebase Auth only accepts an e-mail address as the sign-in identifier, but
 * the families using this app mostly do not have (or want) an e-mail account.
 * A plain username is therefore mapped onto an internal, non-deliverable
 * address so members can simply type "mahmoud" + a password.
 */

/** Internal domain used for accounts created with a bare username. */
const USERNAME_DOMAIN = '@mykhandan.family';

/** Usernames are ASCII so Firebase accepts them as an e-mail local part. */
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function looksLikeEmail(value: string): boolean {
  return value.includes('@');
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Turns the value typed in the "username or e-mail" box into the identifier
 * Firebase Auth expects. E-mails are kept as-is, bare usernames get the
 * internal domain appended.
 */
export function toAuthIdentifier(value: string): string {
  const raw = value.trim();
  return looksLikeEmail(raw) ? raw.toLowerCase() : `${normalizeUsername(raw)}${USERNAME_DOMAIN}`;
}

/**
 * Persian validation message for the sign-in / sign-up field, or null when the
 * value is acceptable.
 */
export function getUsernameError(value: string): string | null {
  const username = normalizeUsername(value);
  if (!username) return 'نام کاربری را وارد کنید.';
  if (looksLikeEmail(username)) {
    return EMAIL_PATTERN.test(username)
      ? null
      : 'ایمیل را کامل وارد کنید، مثلاً name@mail.com';
  }
  if (!USERNAME_PATTERN.test(username)) {
    return 'نام کاربری باید ۳ تا ۳۲ نویسه باشد و فقط حرف انگلیسی، رقم، نقطه، خط تیره یا زیرخط داشته باشد.';
  }
  return null;
}

/** Short label shown in the header once signed in. */
export function getAccountLabel(user: { email?: string | null; displayName?: string | null }): string {
  const email = user.email || '';
  if (email.toLowerCase().endsWith(USERNAME_DOMAIN)) {
    return email.slice(0, -USERNAME_DOMAIN.length);
  }
  return email || user.displayName || 'عضو خانواده';
}
