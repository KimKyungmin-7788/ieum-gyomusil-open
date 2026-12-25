// 학교 코드: 숫자 6자리. 화면에는 000-000처럼 세 자리씩 나눠 보여 준다(저장은 숫자만).
export const CODE_ALPHABET = '0123456789';
export const CODE_LENGTH = 6;

export function generateCode(): string {
  const out: string[] = [];
  const buf = new Uint8Array(1);
  // 256을 10으로 나눈 나머지 쏠림을 피하려고 250 이상은 버린다.
  while (out.length < CODE_LENGTH) {
    crypto.getRandomValues(buf);
    if (buf[0] < 250) out.push(CODE_ALPHABET[buf[0] % CODE_ALPHABET.length]);
  }
  return out.join('');
}

export function normalizeCodeChar(ch: string): string {
  return CODE_ALPHABET.includes(ch) ? ch : '';
}

// 입력·붙여넣기 글자에서 숫자만 남긴다(482-917 → 482917).
export function normalizeCodeText(text: string): string {
  return Array.from(text).map(normalizeCodeChar).join('');
}

// 화면에 보일 모양: 482917 → 482-917
export function formatCode(code: string): string {
  return code.length === CODE_LENGTH ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}
