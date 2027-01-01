// 2차 인증(인증 앱 6자리 숫자). 로그인 서버가 숫자를 확인하고, 보안 규칙은 로그인 증표의 2차 인증 표시를 본다.
import { multiFactor, TotpMultiFactorGenerator, type MultiFactorResolver, type TotpSecret, type User } from 'firebase/auth';

export const isEnrolled = (user: User) => multiFactor(user).enrolledFactors.some((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);

export async function newSecret(user: User): Promise<TotpSecret> {
  return TotpMultiFactorGenerator.generateSecret(await multiFactor(user).getSession());
}
export const enroll = (user: User, secret: TotpSecret, code: string) =>
  multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), '인증 앱');

export function finishSignIn(resolver: MultiFactorResolver, code: string) {
  const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw new Error('등록한 인증 앱이 없습니다.');
  return resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
}

/** 사람이 읽을 수 있는 까닭 */
export function factorError(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (code === 'auth/invalid-verification-code' || code === 'auth/missing-code') return '숫자가 맞지 않습니다. 인증 앱에 지금 보이는 숫자를 넣어 주세요.';
  if (/timeout|expired|recent-login|invalid-multi-factor-session|user-token/.test(code)) return '시간이 지났습니다. 다시 로그인해 주세요.';
  if (code === 'auth/too-many-requests') return '여러 번 틀렸습니다. 잠시 뒤 다시 시도해 주세요.';
  return '확인하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
}
