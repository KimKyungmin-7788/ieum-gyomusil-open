import type { Timestamp } from 'firebase/firestore';

export function formatDateTime(t?: Timestamp): string {
  if (!t) return '';
  return t.toDate().toLocaleString('ko-KR', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function isPermissionDenied(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'permission-denied';
}
