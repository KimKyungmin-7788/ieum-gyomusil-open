import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { IconArrowUpRight, IconDownload, LogoMark } from '../components/Icons';
import { OpenCodeForm } from '../components/OpenCodeForm';
import { useToast } from '../components/Toast';
import { isPermissionDenied } from '../lib/format';
import { checkOpenCode } from '../lib/openCode';
import { OPEN_CODE_LENGTH, normalizeOpenCode } from '../lib/openCodeText';

const ASK = 'https://ieum-intro.pages.dev/#ask';
const REPO = 'https://github.com/KimKyungmin-7788/ieum-gyomusil-open';

// 설치는 윈도우 PC에서 하므로 휴대폰에는 내려받기 대신 주소 복사 단추를 보여 준다
function InstallButton() {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('주소를 복사했습니다.');
    } catch {
      toast('복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
    }
  }
  return (
    <>
      <a className="btn btn-primary ld-btn ld-pc" href={`${REPO}/releases/latest/download/ieum-installer.zip`}>
        <IconDownload size={20} /> 설치 도구 내려받기
      </a>
      <button type="button" className="btn btn-primary ld-btn ld-phone" onClick={copy}>
        페이지 주소 복사
      </button>
    </>
  );
}

// 대표교사 페이지: 개설 코드가 맞으면 설치 도구와 순서를 보여 준다. 그림 속 학교, 이름, 코드는 지어낸 예시다.
// 코드는 주소의 # 뒤에 둔다. 서버 기록에 남지 않고, 복사한 주소를 PC에서 열면 바로 이어진다.
export function LeadPage() {
  const navigate = useNavigate();
  const code = normalizeOpenCode(useLocation().hash);
  const full = code.length === OPEN_CODE_LENGTH;
  const [checked, setChecked] = useState<{ code: string; school?: string; error?: string } | null>(null);
  const [tries, setTries] = useState(0);
  const result = checked?.code === code ? checked : null;

  useEffect(() => {
    if (!full) return;
    let on = true;
    setChecked(null);
    checkOpenCode(code)
      .then((school) => on && setChecked({ code, school }))
      .catch((e) => on && setChecked({ code, error: isPermissionDenied(e) ? '코드가 맞지 않거나 기간이 지났습니다.' : '확인하지 못했습니다. 인터넷 연결을 확인해 주세요.' }));
    return () => {
      on = false;
    };
  }, [code, full, tries]);

  const school = result?.school;
  return (
    <div className="ld">
      <div className="ld-top">
        <div className="ld-wrap">
          <header className="ld-head">
            <Link className="ld-logo" to="/enter">
              <LogoMark size={32} /> 이음 교무실
            </Link>
            <nav>
              <Link to="/enter">교직원 입장</Link>
              <Link to="/admin">대표교사 로그인</Link>
            </nav>
          </header>
          <div className="ld-hero">
            <div>
              <h1>
                온라인 교무실
                <br />
                개설
              </h1>
              <p className="ld-lead">학교에서 한 분만 설치합니다. 다른 교직원은 받은 접속 링크에서 구글 계정으로 신청하고 승인받습니다.</p>
              {school ? (
                <>
                  <p className="ld-school">{school} 개설 코드 확인</p>
                  <InstallButton />
                  <p className="ld-meta ld-pc">윈도우 PC용 · 약 40MB</p>
                  <p className="ld-meta ld-phone">설치는 윈도우 PC에서 합니다. 복사한 주소를 PC에서 열어 주세요.</p>
                </>
              ) : (
                <div className="card ld-code">
                  <OpenCodeForm
                    key={code}
                    initial={code}
                    busy={full && !result}
                    error={result?.error}
                    onSubmit={(next) => {
                      setTries((n) => n + 1);
                      navigate(`#${next}`, { replace: true });
                    }}
                  />
                  <p className="ld-meta">
                    코드가 없으면 <a href={ASK}>도입 문의</a>
                  </p>
                </div>
              )}
              <p className="ld-login">
                이미 개설했다면 <Link to="/admin">대표교사 로그인</Link>
              </p>
            </div>
            <img className="ld-shot" src="/guide/month.png" width={1440} height={900} alt="12월 월중행사 달력 화면" />
          </div>
        </div>
      </div>
      <main className="ld-wrap">
        {school && (
          <>
            <section>
              <h2>설치 순서</h2>
              <ol className="ld-steps">
                <li>
                  <div className="ld-pic ld-accounts">
                    <a href="https://accounts.google.com" target="_blank" rel="noreferrer">
                      구글 계정 <IconArrowUpRight size={18} />
                    </a>
                    <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noreferrer">
                      Cloudflare 계정 <IconArrowUpRight size={18} />
                    </a>
                  </div>
                  <h3>
                    <b>1</b>계정 준비
                  </h3>
                  <p>
                    학교에서 함께 쓸 무료 계정 두 개를 준비합니다. 구글 계정으로{' '}
                    <a href="https://console.firebase.google.com" target="_blank" rel="noreferrer">
                      Firebase
                    </a>
                    를 한 번 열어 약관에 동의합니다.
                  </p>
                </li>
                <li>
                  <div className="ld-pic">
                    <img src="/guide/install.png" loading="lazy" alt="학교 설치 단추가 있는 설치 화면" style={{ width: 640, left: -38, top: -46 }} />
                  </div>
                  <h3>
                    <b>2</b>학교 설치
                  </h3>
                  <p>
                    내려받은 파일의 압축을 풀고 <strong>start.cmd</strong>를 엽니다. <strong>학교 설치</strong>를 누르고 화면을 따라갑니다.
                  </p>
                </li>
                <li>
                  <div className="ld-pic">
                    <img src="/guide/open.png" loading="lazy" alt="학교 이름을 검색해 개설하는 화면" style={{ width: 480, left: -66, top: -106 }} />
                  </div>
                  <h3>
                    <b>3</b>학교 개설
                  </h3>
                  <p>
                    구글 계정으로 로그인해 학교 이름을 검색하고 <strong>개설하기</strong>를 누릅니다.
                  </p>
                </li>
                <li>
                  <div className="ld-pic">
                    <img src="/guide/code.png" loading="lazy" alt="접속 링크와 학교 코드가 있는 교직원 초대 칸" style={{ width: 690, left: -52, top: -86 }} />
                  </div>
                  <h3>
                    <b>4</b>교직원 초대
                  </h3>
                  <p>
                    관리 화면에서 <strong>안내문 복사하기</strong>를 눌러 교내 메신저로 보냅니다. 교직원은 설치하지 않고 신청하며, 관리 화면의 교직원 계정에서 승인합니다. 학교 주소는 개설 코드를 받은 메일에도 회신해 주세요.
                  </p>
                </li>
              </ol>
            </section>
            <section>
              <h2>알아 둘 점</h2>
              <dl className="ld-notes">
                <div>
                  <dt>비용</dt>
                  <dd>무료 요금제로 설치합니다. 무료 한도를 넘으면 요금이 나오지 않고 그날 사용이 멈춥니다.</dd>
                </div>
                <div>
                  <dt>자료 저장</dt>
                  <dd>학교 자료는 설치한 학교의 구글 Firebase에 저장됩니다. 만든 사람은 볼 수 없고, 학교 이름, 버전, 마지막으로 쓴 날짜, 처리방침에 공개된 관리자 이름과 메일만 확인합니다.</dd>
                </div>
                <div>
                  <dt>윈도우 경고 창</dt>
                  <dd>“PC를 보호했습니다”가 뜨면 이 페이지에서 받은 파일인지 확인하고 ‘추가 정보’, ‘실행’을 누릅니다.</dd>
                </div>
                <div>
                  <dt>교직원 입장</dt>
                  <dd>설치하면 학교 주소가 새로 생깁니다. 교직원은 그 주소에서 구글 계정으로 로그인하고, 처음 한 번만 학교 코드, 본인 이름, 교실명을 넣어 신청합니다.</dd>
                </div>
              </dl>
              <div className="ld-end">
                <h2>설치 도구</h2>
                <InstallButton />
              </div>
            </section>
          </>
        )}
        <footer className="ld-foot">
          <a href={`${REPO}#readme`}>설명서</a>
          <a href={`${REPO}/issues`}>문의</a>
          <a href={REPO}>공개 코드</a>
        </footer>
      </main>
    </div>
  );
}
