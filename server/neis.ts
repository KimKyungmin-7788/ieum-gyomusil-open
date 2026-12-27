import { json } from './env';

type Reply = Record<string, unknown> & { RESULT?: { CODE?: string } };

/** NEIS에 물어 표의 줄을 돌려준다. 자료가 없으면 빈 목록, 연결이 안 되거나 인증키·호출 한도 오류면 null. */
export async function neisRows<T>(url: URL, table: string): Promise<T[] | null> {
  try {
    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const data = (await res.json()) as Reply;
    const found = data[table] as [unknown, { row?: T[] }] | undefined;
    if (found) return found[1]?.row ?? [];
    // 자료가 없다는 답(INFO-200)이 아니면 오류다.
    return data.RESULT?.CODE === 'INFO-200' ? [] : null;
  } catch {
    return null;
  }
}

export const neisFail = () => json({ error: '나이스 자료를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요. 계속되면 나이스 인증키를 확인해 주세요.' }, 502);
