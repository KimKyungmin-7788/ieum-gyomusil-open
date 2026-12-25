export interface Env {
  NEIS_API_KEY?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  FIRESTORE_EMULATOR_HOST?: string;
  APP_URL?: string;
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
