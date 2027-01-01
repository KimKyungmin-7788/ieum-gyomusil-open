// 학교마다 다른 값. 배포본은 index.html의 school-config 칸에서 읽는다(scripts/fill-school.mjs가 채운다).
type SchoolConfig = {
  operatorEmail: string;
  // 코드 요청 메일과 매일 방문자 삭제를 서버 열쇠로 하는 학교면 true. 설치 도구로 만든 학교에는 없다.
  serverJobs?: boolean;
  // 2차 인증을 마친 계정만 들어오게 하는 학교면 true. 보안 규칙도 함께 바뀐다(scripts/fill-school.mjs).
  secondFactor?: boolean;
  // 체험 사이트에서만 쓰는 예시 접속 링크
  exampleLink?: string;
  firebase: { apiKey: string; authDomain: string; projectId: string; appId: string };
};

const filled = JSON.parse(document.getElementById('school-config')?.textContent ?? 'null') as SchoolConfig | null;

// 개발 서버에서는 칸이 비어 있어 .env 값을 쓴다. 배포 빌드에는 이 값이 들어가지 않는다.
export const school: SchoolConfig = import.meta.env.DEV
  ? {
      operatorEmail: import.meta.env.VITE_OPERATOR_EMAIL ?? 'operator@school.invalid',
      serverJobs: import.meta.env.VITE_SERVER_JOBS !== 'false',
      secondFactor: import.meta.env.VITE_SECOND_FACTOR === 'true',
      firebase: {
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      },
    }
  : filled!;
