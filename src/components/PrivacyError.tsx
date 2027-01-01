import { privateIn } from '../lib/privacy';

/** 입력 칸 아래에, 저장할 수 없는 이유와 고칠 방법을 보인다 */
export function PrivacyError({ text }: { text: string }) {
  const why = privateIn(text);
  return why ? (
    <span className="error" role="alert">
      {why}
    </span>
  ) : null;
}
