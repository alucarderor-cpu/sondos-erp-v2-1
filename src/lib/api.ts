import { RoleCode } from '../shared/rbac.ts';

let tokenGetter: (() => Promise<string | null>) | null = null;
let previewRoleGetter: (() => RoleCode | null) | null = null;

export function registerApiAuthHandlers(
  getToken: () => Promise<string | null>,
  getPreviewRole: () => RoleCode | null
) {
  tokenGetter = getToken;
  previewRoleGetter = getPreviewRole;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = tokenGetter ? await tokenGetter() : null;
  const previewRole = previewRoleGetter ? previewRoleGetter() : null;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (previewRole) {
    headers.set('X-Preview-Role', previewRole);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message =
      res.status === 404
        ? 'خادم التطبيق الخلفي غير متاح على هذا النطاق (404). تأكد من نشر دوال الخادم (/api) وإعداد المتغيرات البيئية.'
        : `خطأ في الطلب (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}
