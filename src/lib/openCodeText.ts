// 개설 코드의 글자 모양. 헷갈리는 0, O, 1, I, L은 쓰지 않는다. 소개 사이트도 함께 쓴다.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const OPEN_CODE_LENGTH = 8;

export function generateOpenCode(): string {
  let out = '';
  const buf = new Uint8Array(1);
  // 256을 31로 나눈 나머지 쏠림을 피하려고 248 이상은 버린다.
  while (out.length < OPEN_CODE_LENGTH) {
    crypto.getRandomValues(buf);
    if (buf[0] < 248) out += ALPHABET[buf[0] % ALPHABET.length];
  }
  return out;
}

// 적거나 붙여 넣은 글에서 코드 글자만 남긴다(abcd-2345 → ABCD2345).
export const normalizeOpenCode = (text: string) =>
  Array.from(text.toUpperCase()).filter((c) => ALPHABET.includes(c)).join('').slice(0, OPEN_CODE_LENGTH);

// 화면에 보일 모양: ABCD2345 → ABCD-2345
export const formatOpenCode = (code: string) => (code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
