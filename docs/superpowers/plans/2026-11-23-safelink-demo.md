# SafeLink 도시 탐험 시연 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task in the current session. Steps use checkbox (`- [ ]`) syntax for tracking. Subagent-driven execution is available only if the user chooses it; the default proposal is native execution with an independent final review.

**Goal:** 기존 관리자 기능을 유지하면서 20개 도시 문제를 탐험·신고·분석·증거 보존·종결할 수 있는 독립 PC 시연 프로그램을 만든다.

**Architecture:** 원본 `cctv-app`의 관리자와 FastAPI 서버를 새 `web/`, `server/`로 복사한다. 공통 도시 JSON·서버의 영속 상태를 게임과 별도 관리자 웹이 공유하고, 단일 Playwright 렌더 작업자가 같은 R3F 도시로 실제 CCTV 사진·MP4를 만든다. 원본 영상·DB·설정·토큰·실행 프로세스는 사용하지 않는다.

**Tech Stack:** 원본 Next.js 16.4.2 / React 19.3.0 / TypeScript, React Three Fiber 9 계열·Three.js·Drei, 기존 FastAPI·SQLite·WebSocket, Python Playwright Chromium, FFmpeg/ffprobe. 새 버전은 기존 lockfile과 peer dependency 검증 후 고정한다.

**Spec:** [2026-11-23-safelink-demo-design.md](../specs/2026-11-23-safelink-demo-design.md)

**상태:** 사용자 개발 승인 후 구현했다. 실제 파일 구성과 기능 대응은 `docs/feature-parity.md`, 검증 결과는 `docs/verification.md`를 따른다. 아래 항목은 승인 당시의 실행 계획이며, 중간 파일을 과도하게 나누지 않고 일부 책임을 기존 모듈에 합쳤다.

## Global Constraints

- 작업 루트는 `C:\Users\user\Desktop\발표용cctv`. `ahfzk` 파일·설정·Git·프로세스는 변경하지 않는다.
- 복사 원본은 `ahfzk/cctv-app`의 **현재 작업 파일**이며 미커밋 변경을 포함한다. 실제 설정·DB·미디어·모델은 제외한다.
- HTML·JavaScript 브라우저 방식 유지. 실제 웹캠·공공 CCTV 스트림·유료 API·실제 YOLO/MediaPipe/OpenAI 추론 없음.
- 도시 사건은 활성 20개, 원본 10유형 지원. 모든 배치 사건에 대해 현장 40m 이내 신고·기본 100m 반경·100m씩 2회 확대의 CCTV 확인 가능성을 보장한다.
- 기본 1인칭, WASD/마우스/V/M, 전체 도시 보기, 항상 보이는 오른쪽 아래 휴대폰. 달리기·점프·탑승 없음.
- 관리자는 별도 웹이며 도시 안의 관리자 패널을 만들지 않는다. 다른 PC와의 세션 연결 없음.
- 사용자 로그인·회원가입과 별도 모바일 웹앱은 제외. 모바일 아이디어는 `추후.md`에만 둔다.
- 상태는 SQLite와 새 runtime 파일에 유지한다. 전체 초기화만 기록 삭제와 사건 재배치를 수행한다.
- 일시정지 중에도 관리자 조작·저장·증거 생성이 가능하다. 연출 건너뛰기는 분석·영상 생성 취소가 아니다.
- 증거 MP4는 실제 도시 카메라 프레임에서 생성해 재생·다운로드한다. 엔진·지표는 시연 규칙으로 표시한다.
- Web/API는 `127.0.0.1:4310` / `127.0.0.1:4311`, cookie는 `safelink_demo_session`. 원본 3000/8000 사용 금지.
- reset은 검증된 `runtime/sessions/<old generation>/`만 정리한다. `runtime/tools/`·인증·설정은 유지한다.
- 모든 구현 Task는 승인 후 진행한다. frontend-design·ui-ux-pro-max·react-three-fiber·threejs-webgl을 적용한다.

## Review Focus

1. 사진·신고문·위치가 충돌해도 근처 사건을 무조건 정답으로 선택하거나 종결로 해결하지 않는가 — Task 5의 판정 표 검증, Task 7의 종결 검증.
2. 렌더링·분석·다운로드 중 reset과 늦은 응답이 겹쳐 과거 신고나 파일이 부활하지 않는가 — Task 2의 generation 검증, Task 8의 실제 동시성 검증.
3. 게임 탭이 숨겨지거나 닫혀도 별도 관리자에서 영상·기록을 처리하며 F5/재실행이 자료를 지우지 않는가 — Task 4의 독립 렌더 검증, Task 8의 재실행 검증.
4. 실제 MP4가 요청한 과거 장면을 보여주는가, pause·종결·앱 종료 공백을 무시한 미래/현재 장면이 들어가지 않는가 — Task 4의 시각별 프레임 및 미디어 검증.
5. 포인터 잠금·입력 포커스·지도·설정·창 전환 중 WASD가 남아 이동하거나 휴대폰이 가려지지 않는가 — Task 3의 입력 검증, Task 9의 화면 확인.

## 파일 구조와 책임

```text
발표용cctv/
  시작.cmd, 종료.cmd, 사용안내.md, 추후.md, AGENTS.md
  shared/city.json                  # 도로·건물·카메라·배치 후보·미터 좌표
  shared/scenarios.json             # 10유형·동의어·분기별 사전 결과
  server/                          # 원본 central-server 복사본
    app.py, config.py, models.py, store.py
    attachments.py, evidence.py, exports.py, guidance.py, dispatch.py
    world.py                       # seed·시계·이력·generation·초기화·해결
    demo_models.py                 # 새 도시/촬영/제어 API 모델
    simulation.py                  # 신고 대조·표본 관찰·분석 진행
    renderer.py                    # 단일 Playwright 작업자·프레임·FFmpeg
    demo_catalog.py                 # 고정 도시 CCTV·위치 변환·가시성
    tests/                         # 복사 테스트 + 새 행동 검증
  web/                             # 원본 admin-web 복사본
    app/page.tsx                   # 도시 진입
    app/admin/                     # 기존 console/cameras/metrics/live 이동
    app/render/page.tsx            # 사용자 UI 없는 결정적 프레임 렌더
    app/api/b/[...path]/route.ts    # 기존 서버 측 프록시 유지
    app/api/demo-session/route.ts  # 로컬 자동 세션
    components/city/               # 공통 도시·사건·카메라·이동·연출
    components/phone/              # 내장 신고·촬영·처리 상태
    components/map/city-map.tsx    # 공통 도시 JSON의 SVG 지도
    lib/city-types.ts, lib/demo-api.ts
    lib/controls.ts, lib/capture.ts, lib/storyboard.ts
    styles/city.css                 # 도시 HUD·휴대폰·지도·설정
  tools/prepare-source.py          # 원본 해시·제외목록·실제 복사
  tools/launch.ps1, tools/stop.ps1 # 새 프로그램 소유 프로세스 관리
  tools/setup.py                  # 새 환경·도구·로컬 설정 준비
  tools/verify_source.py          # 원본 해시 비교
  tests/e2e/                      # 실제 도시→관리자 흐름
  runtime/                        # Git 제외, 이 프로그램의 자료만
  docs/feature-parity.md, docs/source-baseline.json
  docs/verification.md, docs/superpowers/
```

기존 파일의 책임을 불필요하게 재설계하지 않는다. 복사한 `worker.py`, `adapter.py`, `vision.py`, `intelligence.py`는 실제 장치/추론 실행 경로에서 제거하고 시연용 모듈을 명시적으로 연결한다. 재사용할 데이터 검증·안전 파일 처리·기존 테스트를 확인한 뒤 불필요한 모듈·무거운 AI 의존성만 제외한다.

## 공통 인터페이스 결정

아래 이름은 Task 사이의 계약이며 Task 단계에서 임의로 바꾸지 않는다. 변경이 필요하면 호출부·문서·검증을 함께 갱신한다.

- `Generation`: 서버가 발급하는 UUID 문자열. `Revision`: 증가하는 정수. `tick`: 초 단위 실수. UTC 시각은 RFC3339 문자열.
- `WorldSnapshot`: `{session_id,generation,revision,seed,city_version,tick,paused,settings,player,incidents,cameras}`.
- `PlayerPose`: `{x,y,z,yaw,pitch,view:'first'|'third'}`. y는 지면/눈높이에서 서버가 검증한다.
- `Incident`: `{id,type,anchor_id,status:'active'|'resolved',position,variant,created_revision,resolved_revision?}`.
- `CaptureView`: `{generation,captured_at,tick,revision,pose,fov,width,height}`. 사진 hash와 실제 보임 결과는 서버가 계산한다.
- `RenderRequest`: `{generation,revision,camera_id,start_utc,duration,fps,width,height}`. `RenderedClip`: `{path,bytes,sha256,measured_duration,first_frame,start_utc,camera_id}`.
- `Decision`: `{case,claimed_type,observed_types,linked_incident_id|null,capture_findings,warnings}`. 미리 작성한 문장과 근거의 선택 결과다.
- 기존 `ReportSummary`, `ReportDetail`, `Analysis`, `Nearby`, `Clip`, `EvidenceItem`의 관리자 계약은 유지하고 simulation/source/generation 정보를 확장한다.

신규 API는 아래로 고정한다. 기존 업무 API는 설계서 기능 대응표대로 유지한다.

| 메서드·경로 | 입력 | 출력·동작 |
|---|---|---|
| GET `/api/v1/demo/world` | 없음 | WorldSnapshot, 서버의 현재 도시 |
| PATCH `/api/v1/demo/player` | generation, pose | 저장된 pose·현재 revision |
| PUT `/api/v1/demo/controls` | generation, paused 또는 settings patch | WorldSnapshot |
| POST `/api/v1/demo/reset` | generation, confirm=true | 새 generation의 WorldSnapshot |
| POST `/api/v1/demo/captures` | multipart image/video/audio, CaptureView | attachment용 capture_id·메타데이터 |
| POST `/api/v1/demo/reports` | 기존 신고 필드 + generation, request_id, capture_ids | 기존 접수 응답; request_id 중복이면 같은 신고 반환 |
| POST `/api/v1/demo/reports/{id}/presentation/skip` | generation | 저장된 연출 완료 상태; 분석 취소 없음 |
| WS `/ws/v1/demo` | 기존 WebSocket ticket 절차와 동일 | world_changed / reset / report_changed 알림 |

기존 `/ws/v1/admin`은 유지한다. 게임 알림에는 `/ws/v1/demo`를 사용하며 event payload의 generation/revision으로 오래된 응답을 구분한다.

### Task 1: 원본 보존·복사와 독립 실행 기반

**Files:** Create `AGENTS.md`, `.gitignore`, `pytest.ini`, `tools/prepare-source.py`, `tools/verify_source.py`, `docs/source-baseline.json`, `docs/feature-parity.md`, `server/`, `web/`; modify copied `server/config.py`, `server/requirements.txt`, `web/lib/server.ts`, `web/proxy.ts`; test `server/tests/test_demo_bootstrap.py`.

**Interfaces:** Consumes source working files only. Produces `server.config.load_settings()` with new runtime paths, `prepare_source(source_root:Path,destination_root:Path)->dict`, `verify_source(manifest_path:Path)->list[str]`, loopback API `/health`, same-origin proxy and automatic demo cookie.

- [ ] 원본 `git status`·HEAD를 기록하고 복사 대상의 SHA256 manifest를 만든다. 제품 파일은 이 단계부터 작성한다. 새로운 독립 로컬 Git 저장소를 사용하며 원본 Git 명령은 읽기 전용으로 제한한다.
- [ ] bootstrap 검증을 먼저 작성한다: 새 runtime 경로만 사용, 원본 토큰 미사용, 로그인 화면 없이 cookie 설정, 원본 3000/8000 접속 없음, 원본 파일 해시 불변.
- [ ] 개발용 새 `.venv`를 만들고 Python 검증 의존성을 설치한다. `pytest.ini`의 pythonpath를 `server`로 설정하고 `./.venv/Scripts/python.exe -m pytest server/tests/test_demo_bootstrap.py -q`를 실행해 새 경로 기능이 없어 실패함을 확인한다. 의존성이 없어서 실행조차 못 하는 상태를 요구사항 검증의 실패로 세지 않는다.
- [ ] 제외목록을 적용해 실제 작업 파일을 복사한다. 루트의 새 `AGENTS.md`에는 가상 카메라 범위·원본 보존·계획 경로를 기록한다. 원본의 하드웨어 전용 AGENTS를 새 프로젝트 규칙으로 복사하지 않는다.
- [ ] 기존 API 인증을 유지하며 새 로컬 토큰과 `safelink_demo_session` bootstrap을 연결한다. 새 `.env.local`에는 이 프로젝트에서 생성한 값만 기록하며 토큰 값을 로그로 출력하지 않는다.
- [ ] config의 경로·환경변수·허용 origin을 새 프로젝트용으로 분리한다. 새 namespace는 `SAFELINK_DEMO_*`이며 원본의 `CCTV_A_*`, `CCTV_B_*`, OpenAI 키가 현재 프로세스 환경에 있어도 자동 상속해 접속하지 않는다. origin은 새 4310 주소만 허용한다.
- [ ] 위 검증과 `python tools/verify_source.py`를 실행한다. 준비된 환경의 health/proxy 실제 요청이 성공하고 원본 해시 차이가 0이어야 한다. 원본 기능 대응표의 각 행에 예정 경로를 기록한다.
- [ ] 이 Task 결과를 새 로컬 저장소에 커밋한다. 원본에 pull·push·checkout을 수행하지 않는다.

### Task 2: 도시 데이터·20개 사건·시계·영속 상태

**Files:** Create `shared/city.json`, `shared/scenarios.json`, `server/world.py`, `server/demo_models.py`, `server/demo_catalog.py`; modify `server/store.py`, `server/models.py`, `server/app.py`; test `server/tests/test_world.py`, `server/tests/test_demo_catalog.py`.

**Interfaces:** Consumes existing `Store.connect()`. Produces `WorldStore.load()->WorldSnapshot`, `WorldStore.reset(generation:str)->WorldSnapshot`, `WorldStore.patch_controls(generation:str,patch:dict)->WorldSnapshot`, `WorldStore.save_player(generation:str,pose:dict)->dict`, `WorldStore.snapshot_at(at_utc:str,revision:int|None=None)->dict`, `WorldStore.resolve(report_id:str,incident_id:str,generation:str)->dict`; catalog `candidates(report:dict,world:dict)->list[dict]`, `visible_incidents(view:dict,world:dict)->list[dict]`, `validate_layout(seed:int)->list[str]`.

- [ ] 데이터와 검증을 먼저 작성한다. `test_world.py`는 같은 seed 재현, 정확히 20개·10유형·구역별 4개, F5에 해당하는 재조회에서 seed 불변, 새 generation 생성, 잘못된 generation 거부, pause/restart의 시계 매핑을 검증한다. catalog 검증은 seed 100개의 보행 100m·현장 40m·카메라 커버리지와 건물 가림을 확인한다.
- [ ] `.venv\Scripts\python.exe -m pytest server/tests/test_world.py server/tests/test_demo_catalog.py -q`에서 미구현 실패를 확인한다.
- [ ] 도시 JSON에 미터 좌표·길 그래프·건물 AABB·카메라 방향/FOV·최소 40개 배치 후보를 작성한다. 샘플 입력을 재추첨해도 모든 제약을 만족하도록 제한된 무작위 선택을 구현한다. 실패한 seed를 조용히 사용하지 않는다.
- [ ] 복사본의 하드웨어 전용 `DEMO_CAMERA_IDS` 참조를 공통 도시 manifest의 고정 카메라 allowlist로 교체한다. 임의 카메라 ID나 실제 RTSP 입력을 허용하지 않는다. 기존 cam-01/02/03의 장치 제한을 새 도시에 그대로 적용해 나머지 CCTV를 누락시키지 않는다.
- [ ] 설계서의 새 테이블, UTC↔tick 가동 구간, event revision을 추가한다. SQLite 트랜잭션으로 초기화·사건 해결을 처리하고 새 runtime 세션 디렉터리 경계를 검증한다.
- [ ] world/player/controls/reset 및 `/ws/v1/demo` 알림을 등록한다. 최초 일회 생성 외에는 로드만 한다. 값 범위·도시 경계·NaN·거짓 camera ID를 거부한다.
- [ ] world/catalog 검증 통과 후 fresh 서버의 world GET, controls pause, 서버 재시작 후 재조회까지 실제 HTTP로 확인한다. 도시 배치 미결 오류가 0인 seed만 배포 데이터로 사용한다.
- [ ] 기능 대응표·API 확장을 기록하고 커밋한다.

### Task 3: 모형 도시·탐험 조작·공통 지도·기본 HUD

**Files:** Move copied `web/app/(console)` pages to `web/app/admin` and `/live` to `/admin/live`; create `web/app/page.tsx`, `web/components/city/{city-scene,city-world,incident-models,player,game-hud,settings-panel}.tsx`, `web/components/map/city-map.tsx`, `web/lib/city-types.ts`, `web/lib/demo-api.ts`, `web/lib/controls.ts`, `web/styles/city.css`, `web/playwright.config.ts`; modify `web/app/layout.tsx`, `web/app/globals.css`, `web/components/console-nav.tsx`, `web/tsconfig.json`, `web/package.json`; test `tests/e2e/navigation.spec.ts`.

**Interfaces:** Consumes WorldSnapshot and shared JSON. Produces `CityWorld({snapshot,atTick,cameraId?,showPlayer?})`, `CityScene({snapshot,mode,onPose})`, `CityMap({world,reports,cameras,selectedPoint?,onPick?})`, `capture-visible` renderer readiness marker, `InputController.release():void`. Renderer and game must use the same `CityWorld`.

- [ ] 복사 후 설치된 `web/node_modules/next/dist/docs/`의 관련 버전 지침을 먼저 읽는다. React 19와 호환되는 R3F 9·Three·Drei·타입 패키지와 검증용 `@playwright/test`를 추가하고 lockfile을 고정한다. 기존 발표자료의 R3F 8/React 18 조합을 섞지 않는다.
- [ ] 원본 console의 루트 페이지를 `/admin`으로 먼저 이동하고 링크를 수정한 뒤 도시 루트 페이지를 추가한다. `(console)/page.tsx`와 `app/page.tsx`가 동시에 `/`을 차지하게 두지 않는다.
- [ ] `web/playwright.config.ts`에서 testDir을 `../tests/e2e`로 지정하고 새 API/web만 테스트용으로 실행한다. 모든 `npx playwright test` 명령의 작업 디렉터리는 `web`이다.
- [ ] 이동·포커스 검증을 먼저 작성한다: WASD 이동, 입력칸/설정/지도에서 이동 중단, Esc/blur 후 키 해제, V 전환 후 위치 보존, M 지도 사건 숨김, 벽 충돌. `web`에서 `npx playwright test navigation.spec.ts`를 실행해 동작 부재를 확인한다.
- [ ] 설계서 6색 토큰·3종 타이포를 적용하고 폰트·라이선스를 로컬로 제공한다. 상공에서 도로와 모든 구역을 알아볼 수 있게 구획·표지·높이 차를 디자인한다. 도시의 사건은 가까이서 알아볼 수 있는 실제 모형으로 만든다.
- [ ] 캐릭터 이동은 delta 기반으로 처리하고 frame마다 React setState를 하지 않는다. 지면·건물·도시 경계 충돌을 적용한다. 주기적으로 pose를 서버에 저장하며 재진입 시 복원한다.
- [ ] 같은 JSON에서 SVG 지도를 생성해 방향·좌표 변환을 3D와 맞춘다. 숨은 사건 좌표를 지도 마커로 그리지 않는다. 설정·지도·상공 시점 복귀와 항상 보이는 휴대폰 외곽을 구현한다.
- [ ] navigation 검증과 `web`에서 `npx tsc --noEmit`·`npm run build`를 실행한다. 1920×1080과 1366×768 캡처를 확인하고 게임·지도 사이의 동일 위치를 대조한다.
- [ ] 사용한 UI 토큰을 `docs/design-system.md`에 기록하고 커밋한다.

### Task 4: 독립 가상 CCTV 렌더와 실제 영상·녹화 검색

**Files:** Create `web/app/render/page.tsx`, `web/components/city/render-camera.tsx`, `server/renderer.py`; modify `server/media.py`, `server/clips.py`, `server/app.py`, `server/requirements.txt`, `server/tests/conftest.py`; test `server/tests/test_renderer.py`, `server/tests/test_recording_replay.py`.

**Interfaces:** Consumes CityWorld and `WorldStore.snapshot_at`. Produces `Renderer.snapshot(generation:str,camera_id:str,at_utc:str,revision:int|None=None)->bytes`, `Renderer.render_clip(request:RenderRequest)->RenderedClip`, `Renderer.close()->None`. Rendering calls share one worker and separate Chromium instance; no UI tab dependency.

- [ ] 실제 렌더 검증을 먼저 작성한다: 서로 다른 카메라 화면 차이, 건물 차폐, 종결 이전/이후 사건 화면 차이, paused UTC 구간의 같은 tick, 종료 공백 거부, reset 후 늦은 render 거부, 게임 탭 없이 렌더 성공.
- [ ] renderer 미구현 실패를 확인한 뒤 `.venv\Scripts\python.exe -m playwright install chromium`으로 새 경로의 전용 브라우저를 준비한다. FFmpeg·ffprobe는 새 tools 경로에 설치하고 버전·출처·라이선스를 기록한다.
- [ ] `/render`를 UI 없는 공통 도시로 구현한다. 입력 snapshot·카메라·시각에 따라 한 프레임을 확정해 캡처하며, 준비되지 않은 텍스처/글꼴·검은 프레임을 준비 완료로 처리하지 않는다.
- [ ] `Renderer` 단일 작업자에서 browser를 재사용하고 클립 프레임을 FFmpeg에 전달한다. 렌더 대기 중 DB lock과 API 이벤트 루프를 점유하지 않는다. 스냅샷 캐시에는 generation/revision/시각을 포함하고 영상 작업을 스냅샷 반복이 밀어내지 않게 요청을 제한한다.
- [ ] 기본 640×360·10fps·10초 MP4를 생성하고 ffprobe·첫 프레임·SHA256으로 검사한다. 초기 가동 10초 미만은 이미 지난 실제 구간만 쓰고 실측 길이를 표시한다. 영상의 가상 CCTV 표기·카메라 ID·시각을 넣는다.
- [ ] 기존 recordings/preserve/clips/view/download API를 새 기록 이력과 연결한다. Range/HEAD·썸네일·ZIP 흐름을 유지한다. 무한 녹화나 미래 구간을 생성하지 않는다.
- [ ] `.venv\Scripts\python.exe -m pytest server/tests/test_renderer.py server/tests/test_recording_replay.py -q`와 실제 MP4 재생·다운로드를 확인한다. 파일이 존재한다는 것만으로 영상 검증을 끝내지 않는다. 커밋한다.

### Task 5: 사전 결과·신고 해석·분석 큐·증거 연결

**Files:** Create `server/simulation.py`; modify `server/{app,models,store,guidance,dispatch,evidence,attachments}.py`, `shared/scenarios.json`; test `server/tests/test_simulation.py`, `server/tests/test_demo_pipeline.py`.

**Interfaces:** Consumes WorldStore, catalog visibility, Renderer. Produces `decide(report:dict,captures:list[dict],world:dict)->Decision`, `SimulationPipeline.run(job:dict)->dict` compatible with existing Analysis, `SimulationPipeline.capture(body:bytes,view:CaptureView,kind:str)->dict`. Existing `Worker` queue protocol and Analysis output remain compatible.

- [ ] 판정 검증을 먼저 작성한다: 10유형, 올바른 신고, 사진의 실제 가시 사건, 유형 충돌, 잘못된 위치, 무관한 사진, 빈 신고, 복수 후보, 해결 전후, 같은 request_id 재접수. 가장 가까운 사건을 항상 선택하는 구현은 반드시 실패해야 한다.
- [ ] `.venv\Scripts\python.exe -m pytest server/tests/test_simulation.py server/tests/test_demo_pipeline.py -q`에서 새 엔진 부재를 확인한다.
- [ ] 같은 유형별 동의어·상세 설명을 분류하고 촬영 view의 서버 가시성·시각·revision으로 사진을 대조한다. CaptureView에 없는 임의 visible ID를 신뢰하지 않는다. 업로드 JPEG/영상/음성은 실제 바이트와 해시를 보존한다.
- [ ] 사건 연결 정책을 구현한다: 단일 기하학적 확인+유형 일치, 또는 빈 주장+단일 사진 근거만 자동 연결한다. 불일치/복수 후보는 사람 확인을 요구하며 연결하지 않는다. claim과 observation을 분리한다.
- [ ] 기존 단계·원자적 job claim·재분석 큐·선택/전체/비교 흐름을 연결한다. 관찰 프레임 수·근접/시간/관련성 순위는 실제 월드 표본에서 계산하고 사전 문장은 Decision에서 선택한다. source는 simulation_rules다.
- [ ] RenderedClip과 실제 프레임으로 분석 근거를 등록하고 기존 EvidenceItem·첨부·manifest 계약을 유지한다. API 실패·렌더 실패를 완료 분석으로 저장하지 않는다. 원본의 실제 AI 라이브러리 import/호출 경로를 실행 경로에서 제외한다.
- [ ] 새 검증과 재사용 가능한 기존 evidence/export/guidance 검증을 실행한다. 인터넷/OpenAI/RTSP 호출을 차단한 테스트에서도 정상 현장 신고가 완료되어야 한다. 대응표를 갱신하고 커밋한다.

### Task 6: 내장 휴대폰·직접 촬영·자동 상공 연출

**Files:** Create `web/components/phone/{report-phone,report-form,camera-view,my-reports}.tsx`, `web/components/city/analysis-presentation.tsx`, `web/lib/{capture,storyboard}.ts`; modify game HUD·demo API·styles; test `tests/e2e/report-flow.spec.ts`, `tests/e2e/photo-mismatch.spec.ts`.

**Interfaces:** Consumes captures/reports/world/event API and CityScene. Produces `capturePhoto(view:CaptureView)->Promise<Blob>`, `recordCityClip(view:CaptureView,seconds:number)->Promise<Blob>`, `buildStoryboard(analysis:Analysis)->PresentationStep[]`, presentation `play/pause/skip` controls using stored report ID and generation.

- [ ] 실제 사용자 흐름 검증을 먼저 작성한다: 도시 위치 자동 선택→사진→문구→접수→상공→결과, 다른 곳을 본 사진의 불일치, 텍스트 입력 중 이동 없음, 중복 클릭의 신고 1건, 건너뛰어도 MP4 생성 완료.
- [ ] 미구현 실패 후 휴대폰의 위치 수정·상세 설명·발생 시각·사진 미리보기/제거·내 신고를 연결한다. 원본 앱의 용어·흐름을 참고하고 별도 모바일 웹 라우트는 만들지 않는다.
- [ ] 촬영은 실제 1인칭 도시 카메라의 canvas를 사용하며 휴대폰/HUD를 제외한다. 3인칭·상공 보기 중에도 촬영 결과는 캐릭터의 시야로 고정한다. 캡처 시점 메타데이터와 함께 서버에 등록한다.
- [ ] 짧은 가상 영상은 captureStream/MediaRecorder의 지원 형식을 검사해 기록한다. 실제 마이크 녹음·브라우저 음성 입력은 사용자 클릭과 권한 허용 후에만 시작하고 미지원 상태를 직접 입력 안내로 처리한다. 정지된 JPEG를 영상으로 업로드하지 않는다.
- [ ] 서버 단계와 증거에 맞춰 상공 이동·신고 핀·반경·후보·시야·집중 프레임·요약을 연출한다. 네트워크가 늦어도 없는 결과를 선행 연출하지 않는다. 건너뛰기는 연출만 끝내고 결과 준비 상태를 분리한다.
- [ ] 자동 연출 off·reduced-motion·pause/resume·재분석·한 신고의 늦은 응답을 검증한다. 결과와 영상은 연출 옵션과 독립적으로 생성되어야 한다.
- [ ] 두 e2e와 타입 검사·build 후 실제 촬영물을 열어 동일 장면인지 확인한다. 전시 화면 캡처를 남기고 커밋한다.

### Task 7: 별도 관리자 웹의 전체 기능 연결

**Files:** Modify the relocated `web/app/admin/` pages, copied `web/components/{console,console-nav,chart-map,camera-registry,report-panel,report-guidance,live-wall,live-evidence,evidence-viewer,metrics-board,dispatch-panel}.tsx`, `web/lib/{api,live,live-log,labels}.ts`, `server/app.py`, `docs/feature-parity.md`; test `tests/e2e/admin-parity.spec.ts`, `server/tests/test_demo_resolution.py`.

**Interfaces:** Consumes existing Analysis/ReportDetail/Evidence API and CityMap. Produces `/admin`, `/admin/cameras`, `/admin/metrics`, `/admin/live`, original report/log/confirm/close/dispatch/export user actions, atomic close→WorldStore.resolve behavior.

- [ ] 먼저 기능 대응표의 각 행에 실제 UI 경로·API·검증 항목을 배정한다. 숨긴 버튼·하드코딩된 통계를 완성 기능으로 세지 않는다. 로그인·실제 장비 편집 등 사용자 제외 항목만 제외한다.
- [ ] 관리자 검증을 먼저 작성한다: 도시 신고 수신, 필터·선택·반경, 재분석/전체/비교, 카메라 화면, 녹화 검색·보존, 첨부/근거/영상 뷰어, Range·다운로드·CSV·ZIP, 대응 기록·기관 모의 전송, 통계·전시 로그.
- [ ] route 이동과 링크·프록시·cookie를 수정하고 원본 화면 구조를 유지한다. `chart-map.tsx`는 CityMap을 사용하며 실제 부산 카탈로그·타일 호출을 제거한다. 카메라 페이지는 고정 장비 조회로 바꾼다.
- [ ] 도시 CCTV source·시연 규칙·실제 영상 생성 상태를 UI에 명확히 표시한다. 일반 화면에 엔진 내부 구현 설명을 늘어놓지 않고 필요한 시연 구분과 실패 원인만 표시한다.
- [ ] 종결 트랜잭션에 사건 해결을 연결한다. 같은 사건의 중복 종결은 안전하게 처리하고, 연결되지 않은/충돌 신고는 도시 물체를 바꾸지 않는다. 과거 증거는 종결 후에도 당시 상태를 유지한다.
- [ ] WebSocket snapshot과 reset 이벤트를 양쪽 화면에 연결한다. `/admin/live`의 원본 타임라인·태그·근거·자동 따라가기·긴급 알림을 유지한다.
- [ ] 관리자 e2e, resolution 검증, 기존 재사용 가능한 evidence/proxy/guidance/log 검증과 build를 실행한다. 원본 검증 수를 그대로 완료 수로 인용하지 말고 실제 실행 결과만 대응표에 적는다. 커밋한다.

### Task 8: 일시정지·초기화·재실행의 전체 흐름 검증

**Files:** Modify `server/{world,renderer,simulation,app,store}.py`, `web/lib/demo-api.ts`, `web/components/city/{game-hud,settings-panel,analysis-presentation}.tsx`; test `server/tests/test_demo_reset_races.py`, `tests/e2e/persistence.spec.ts`, `tests/e2e/pause-reset.spec.ts`.

**Interfaces:** Consumes all prior generation/revision contracts. Produces restart-safe persisted world, presentation state, generation-aware cancellation, project-bounded file cleanup, reconnect snapshot refresh.

- [ ] 실제 동시성 검증을 먼저 작성한다: render 중 reset, 업로드 중 reset, 종결 중 reset, 늦은 WebSocket/HTTP 응답, 같은 reset 두 번, 게임 F5, 서버 재시작, 게임 탭 닫기, 관리자 단독 재분석, paused 중 관리자 종결.
- [ ] 취소·늦은 결과 거부·클라이언트 초안/캐시 폐기를 공통 generation 검사로 구현한다. 초기화가 DB만 비우고 이미 생성 중인 파일을 다시 등록하는 오류를 방지한다.
- [ ] 파일 삭제는 해석된 절대경로가 정확한 과거 세션 디렉터리 안인지 확인한 후 같은 PowerShell/Python 경로 처리로 수행한다. 삭제 실패는 정리 대기로 남기고 새 세션 참조에는 노출하지 않는다.
- [ ] 새로고침과 정상/비정상 종료 후 seed·사건·신고·증거·설정이 유지되는지 확인한다. 진행 중 작업은 재개 또는 명시적 재시도로 복구하며 완료 기록을 지우지 않는다.
- [ ] pause 시 도시와 연출만 멈추고 별도 관리자의 조회·메모·종결·영상 준비가 계속되는지 확인한다. 재개 시 종결된 사건이 즉시 해결 모습으로 나타나야 한다.
- [ ] 위 검증을 실행하고 파일 누락·고아 참조·과거 generation 자료 노출 0을 확인한다. 대응표와 검증 기록을 갱신하고 커밋한다.

### Task 9: Windows 실행·이동 가능한 배포·실제 화면 마감

**Files:** Create `시작.cmd`, `종료.cmd`, `tools/{setup.py,launch.ps1,stop.ps1}`, `사용안내.md`, `docs/verification.md`; modify requirements lockfiles·README·UI styles as needed; test `server/tests/test_launcher_paths.py`, `tests/e2e/acceptance.spec.ts`.

**Interfaces:** Consumes completed web/server. Produces one-click start/stop, newly provisioned local tools, owned-PID process control, portable relative paths, user instructions and verification evidence.

- [ ] 실행 검증을 먼저 작성한다: 공백·한글 경로, 다른 빈 폴더로의 복사, 포트 점유 시 원본 프로세스 보호, 반복 시작으로 중복 서버 생성 방지, 도구 설치 실패 안내, 종료 후 자료 유지.
- [ ] setup은 새 `.venv`·원본 lockfile의 웹 패키지·Chromium·FFmpeg를 준비하고 설치 완료 상태를 확인한다. 다른 PC에서 Python/Node가 없으면 필요한 설치 경로를 분명하게 안내하며 기존 앱이나 전역 환경을 임의 변경하지 않는다.
- [ ] start/stop은 소유 PID의 실행 경로까지 확인하고 `Start-Process -WindowStyle Hidden`을 사용한다. health·렌더 준비 이후 도시를 열고 별도 관리자 주소를 제공한다. 3000/8000이나 임의 사용자 브라우저를 종료하지 않는다.
- [ ] 실제 브라우저에서 20개 사건을 순회해 발견·사진·신고·분석·영상·종결을 확인한다. 대응표 모든 기능의 실행 결과를 작성한다. 시험용 직접 이동 도구는 사용자 화면에 넣지 않는다.
- [ ] 1920×1080/1366×768에서 HUD·폰·지도·설정·관리자·전시 로그를 캡처해 잘림과 포커스를 확인한다. 브라우저 음성 입력의 지원/거절, 오디오 재생, 다운로드도 직접 검증한다.
- [ ] 개발 PC의 1인칭·상공·영상 생성 동시 사용 성능을 측정한다. 평균 45fps 목표를 확인하고 낮은 화질에서도 필수 사건·CCTV·증거 기능이 유지되는지 기록한다.
- [ ] 마지막 변경 이후 전체 Python 검증, 관련 Playwright e2e, `npx tsc --noEmit`, `npm run build`, `python tools/verify_source.py`를 실행한다. `superpowers:verification-before-completion`과 `requesting-code-review`를 적용해 독립 최종 검토 후 필요한 수정만 재검증한다.
- [ ] 시작 방법·주소·조작·초기화·자료 저장 위치·필수 실행 환경·알려진 제한을 사용안내에 적는다. 사용자 승인 없는 원격 배포·GitHub push·모바일 웹앱 제작은 하지 않는다. 최종 로컬 커밋과 실제 검증 결과를 보고한다.

## 검증 범위와 진행 보고 규칙

원본 테스트, 새 시연 규칙 검증, 실제 WebGL/MP4/사용자 흐름을 구분해 보고한다. 합성 사건을 실제 YOLO 정확도·현장 CCTV 성능으로 소개하지 않는다. 모든 Task 완료에는 해당 명령의 실제 결과가 필요하며 이 계획서 작성 단계에서는 어떤 제품 검증도 통과했다고 주장하지 않는다.

계획 검토 이후 기본 제안은 **이 세션에서 순서대로 직접 구현**하고 마지막에 독립 검토를 받는 방식이다. 공유 도시 상태·시계·영상·기존 관리자 계약의 의존성이 높아 병렬 구현으로 인터페이스가 어긋나는 비용을 줄일 수 있다. 사용자가 작업별 구현·리뷰 에이전트 방식을 선택하면 그 방식을 따른다.
