# 발표용 CCTV — SafeLink 가상 도시 시연

시민이 3D 가상 도시를 걸어 다니며 문제 상황을 발견해 신고하면, 관제 시스템이 주변 가상 CCTV를 찾아 확인하고 출동까지 처리하는 흐름을 체험하는 **Windows용 로컬 시연 프로그램**입니다.

> 모든 CCTV는 가상 도시 안의 카메라이고, 영상 분석은 정해진 규칙으로 계산하는 **시뮬레이션**입니다. 실제 웹캠이나 공공 CCTV에는 접속하지 않습니다.

- 3D 도시: Next.js 16 + React Three Fiber (포트 **4310**)
- 서버: FastAPI + SQLite (포트 **4311**, 이 PC에서만 접속 가능)
- 증거 영상: 헤드리스 Chromium으로 도시를 다시 그려 FFmpeg로 MP4(H.264) 생성

## 1. 준비물

| 항목 | 버전 | 비고 |
| --- | --- | --- |
| Windows | 10 / 11 | 실행 스크립트가 PowerShell 기반 |
| Python | 3.11 이상 | 설치할 때 **"Add python.exe to PATH"** 체크 |
| Node.js | 20.9 이상 (LTS 권장) | `npm` 포함 |
| 브라우저 | Chrome 또는 Edge 최신 | 하드웨어 가속(WebGL)이 켜져 있어야 함 |
| 인터넷 | 첫 실행 때만 | 패키지·브라우저·FFmpeg 다운로드 |

설치 확인:

```powershell
python --version
node -v
npm -v
```

## 2. 받기

```powershell
git clone https://github.com/junminha/presentation-cctv.git
cd presentation-cctv
```

또는 GitHub에서 **Code → Download ZIP**으로 받아 압축을 풉니다.

## 3. 실행

폴더의 **`시작.cmd`를 더블클릭**하면 됩니다.

첫 실행은 아래 항목을 자동으로 설치하므로 **5~15분** 걸립니다. 다음부터는 몇 초면 켜집니다.

브라우저가 자동으로 열립니다.

- 3D 도시 (신고자 화면): http://127.0.0.1:4310
- 관리자 관제 화면: http://127.0.0.1:4310/admin

끌 때는 **`종료.cmd`** 를 실행합니다. 저장된 신고와 영상 기록은 남습니다.

조작법과 시연 순서는 [`사용안내.md`](사용안내.md)에 있습니다.

## 4. 이 저장소에 없는 것 (첫 실행 때 자동 생성)

용량이 크거나 PC마다 달라야 하는 파일은 올리지 않았습니다. `시작.cmd`(내부적으로 `tools/launch.ps1` → `tools/setup.py`)가 처음 실행될 때 직접 만듭니다.

| 빠진 것 | 자동으로 하는 일 |
| --- | --- |
| `.venv/` (파이썬 가상환경) | `python -m venv .venv` 후 `server/requirements-demo.lock` 설치 |
| `web/node_modules/` | `web` 폴더에서 `npm ci` |
| `web/.next/` (웹 빌드) | `npm run build` |
| `runtime/tools/browsers/` | 영상 생성용 Playwright Chromium 설치 |
| `runtime/tools/ffmpeg/` | PATH에 ffmpeg가 있으면 복사, 없으면 gyan.dev에서 FFmpeg essentials 다운로드 |
| `runtime/local-secrets.json` | 이 PC 전용 관리자 토큰을 무작위로 새로 발급 |
| `runtime/demo.sqlite3`, `runtime/sessions/` | 새 도시·사건 데이터와 영상 저장 폴더 |

자동 설치가 막히는 환경이라면 같은 작업을 직접 할 수 있습니다.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r server\requirements-demo.lock
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\runtime\tools\browsers"
.venv\Scripts\python -m playwright install chromium --only-shell
cd web; npm ci; npm run build; cd ..
# ffmpeg.exe, ffprobe.exe를 runtime\tools\ffmpeg\ 에 넣은 뒤
.\시작.cmd
```

## 5. 코드를 고친 뒤

웹 빌드는 `web/.next/BUILD_ID`가 없을 때만 다시 만듭니다. 웹 코드를 수정했다면:

```powershell
.\종료.cmd
cd web; npm run build; cd ..
.\시작.cmd
```

## 6. 테스트

```powershell
.venv\Scripts\python -m pip install -r server\requirements-dev.txt
.venv\Scripts\python -m pytest
cd web; npx tsc --noEmit; npx eslint .
```

`tests/*_check.py`는 앱이 켜져 있는 상태에서 돌리는 브라우저 점검 스크립트입니다. 실제 데이터를 바꿀 수 있으니 시연 데이터가 중요하면 `runtime/` 폴더를 먼저 백업하세요.

## 7. 문제 해결

- **`Port 4310 is in use` / `4311`**: 이미 켜져 있거나 다른 프로그램이 포트를 쓰고 있습니다. `종료.cmd` 실행 후 다시 시도하세요.
- **3D 화면이 안 나오고 WebGL 오류가 뜸**: 브라우저 설정에서 "가능한 경우 그래픽 가속 사용"을 켜고 그래픽 드라이버를 업데이트하세요.
- **`Python 3.11+ is required`**: Python을 PATH에 추가해 설치했는지 확인하세요.
- **실행이 실패한 이유가 궁금할 때**: `runtime/server-error.log`, `runtime/web-error.log`를 확인하세요.
- **처음 상태로 되돌리기**: 관리자 화면의 초기화 기능을 쓰거나, 앱을 끈 뒤 `runtime/demo.sqlite3`와 `runtime/sessions/`를 지우면 새로 만들어집니다.

## 8. 폴더 구성

```
시작.cmd / 종료.cmd   실행·종료
사용안내.md           시연 조작법
server/              FastAPI 서버, 사건·신고·영상 처리
web/                 Next.js 3D 도시와 관리자 화면
shared/              도시 지도·시나리오 데이터
tools/               설치·실행 스크립트
tests/               통합·브라우저 점검
docs/                설계, 기능 대응표, 검증 기록, 폰트·FFmpeg 라이선스
```

## 라이선스 고지

포함된 글꼴(IBM Plex Sans KR, IBM Plex Mono, Black Han Sans 등)은 SIL Open Font License를 따르며, 전문은 `docs/licenses/`에 있습니다. FFmpeg은 저장소에 포함하지 않고 첫 실행 때 내려받습니다.
