# 실행 검증 기록 — 2026-11-23

Windows의 실제 배포용 Next 서버(4310)와 FastAPI 서버(4311)에서 검증했다. 원본 `ahfzk`의 추적 대상 파일 해시 차이는 0개다. 원본 포트·설정·장치·계정과 연결하지 않았다.

| 검증 | 결과 |
|---|---|
| 기본 Python 검증 | **61 통과, 1 제외** |
| 도시 배치 | seed 100개, 각각 사건 20개·10유형·모든 사건 CCTV 시야 확인 |
| 신고 판단 | 일치·틀린 유형·알 수 없는 문장·빈 내용·사진·방향·차폐·이미 해결됨·과거 상태 검사 |
| 실제 사진만 신고 | 설명 없이 실제 도시 사진을 첨부해 `PHOTO_MATCH`와 사건 연결 확인 |
| 독립 영상 생성 | 사용자 도시 탭을 닫은 뒤 서버가 실제 MP4 생성 |
| 영상 파일 | 6초 MP4와 가동 직후 3.9초 구간의 ffprobe 길이·SHA256·Range 206 확인 |
| 브라우저 영상 재생 | 관리자 미디어 뷰어의 실제 videoWidth·currentTime 증가 확인 |
| 과거 영상 보존 | 종결 후 같은 과거 시각·길이를 다시 보존하고 해시·재생 확인 |
| 관리자 업무 | 근거 프레임·첨부·대응·기관 추천·모의 전송·ZIP manifest·CSV 검증 |
| 종결 | 신고와 연결 사건을 같은 트랜잭션으로 저장, 실패 시 양쪽 롤백 검사 |
| 휴대폰 상태 | 관리자 종결 상태가 신고 목록에 포함되는지 검사 |
| 연속 신고 | 현재 연출을 유지하고 다음 신고를 대기열에서 재생 |
| 일시정지 | 연출 단계·도시 시계 고정, 별도 관리자 확인 가능 |
| 이동·포커스 | 실제 WASD·포인터 잠금·M 지도·Esc·입력 중 이동 중단 |
| F5 | 같은 배치·해결 상태·위치 유지 |
| 실제 종료·재실행 | 제공된 스크립트로 신고 9건·사건·설정·위치 유지 확인 |
| 초기화 충돌 | 같은 generation의 동시 초기화 2건 중 1건만 성공, 늦은 업로드·감사 기록 거부 |
| 실제 설정 초기화 | 진행 중 신고가 있어도 이전 자료 삭제, 늦은 결과 미등록, 관리자 0건·활성 사건 20개·작업자 정상 확인 |
| CCTV 화면 | 고정 20개 카메라의 실제 스냅샷 확인 |
| 화면 크기 | 1366×768 / 1920×1080 캡처 확인, 휴대폰 신고 버튼 고정 |
| 웹 빌드 | Next production build와 TypeScript 검사 통과 |
| 신규 도시 코드 lint | ESLint 오류·경고 0 |
| 독립 최종 코드 검토 | 별도 검토자의 지적을 수정하고 회귀 검증 추가 |

기본 검증은 `pytest.ini`에 지정했다. 원본의 실제 카메라·YOLO·OpenAI 전용 모듈과 그 테스트는 2026-11-28 정리에서 삭제했다. `server/tests`에 남은 `test_server.py` 등 일부 원본 테스트는 공용 fixture를 제공하며 기본 대상이 아니다. 제외 1건은 Windows 심볼릭 링크 생성 권한에 관한 검사이며, Starlette TestClient의 httpx 사용에 관한 비차단 deprecation 경고 1건이 있다.

## 최초 버전 성능 측정

1920×1080 창의 1인칭 정지 화면에서 각 6.0165초간 requestAnimationFrame 간격을 측정했다. Chromium의 렌더러는 **Microsoft Basic Render Driver / Direct3D11**이었다. 이 값은 RTX GPU의 실제 가속 성능을 측정한 결과가 아니다.

| 설정 | 내부 렌더 해상도 | 프레임 수 | 평균 |
|---|---|---|---|
| 자동 | 1152×648 | 288 | 47.87fps |
| 낮음 | 960×540 | 357 | 59.34fps |

자동 화질의 픽셀 비율이 서버 상태 갱신 때 원래대로 돌아가던 문제를 수정했다. 고정 상자 모형은 인스턴싱하고 간단한 Lambert 재질을 사용한다. 높은 화질에서만 그림자를 켠다. 측정 환경·화면 크기·영상 생성 작업에 따라 속도는 달라진다.

## 다시 검증하기

루트에서 다음 명령을 실행한다. 브라우저 검증은 실행 중인 도시를 조작하며, 마지막 초기화 검증은 시연 자료를 삭제하므로 개발 검증 시에만 사용한다.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd web
npx tsc --noEmit
npm run build
npx eslint components/city components/map lib/demo-api.ts lib/city-types.ts app/render/page.tsx
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File tools/launch.ps1 -NoBrowser
New-Item -ItemType Directory -Force output
.\.venv\Scripts\python.exe tests/acceptance_flow.py --photo-only
.\.venv\Scripts\python.exe tests/navigation_check.py
.\.venv\Scripts\python.exe tests/presentation_check.py
.\.venv\Scripts\python.exe tests/media_playback_check.py
.\.venv\Scripts\python.exe tests/camera_contact.py
.\.venv\Scripts\python.exe tests/lifecycle_check.py
.\.venv\Scripts\python.exe tests/performance_check.py --hardware
.\.venv\Scripts\python.exe tests/reset_browser_check.py
.\.venv\Scripts\python.exe tools/verify_source.py
```

`output/`에는 화면 캡처·재생 검증 MP4·성능 JSON을 보관했다. 이 자료는 Git과 다른 PC용 소스 ZIP에 포함하지 않는다. ZIP에는 runtime·인증 토큰·신고 기록·개발 의존성을 넣지 않으며, 다른 PC의 첫 실행에서 필요한 도구를 준비한다. 다른 물리 노트북에서의 실행과 실제 마이크 권한·브라우저 음성 서비스는 해당 환경에서 확인해야 한다.

## 원본 UI·도시 2.0 수정 검증

- 관리자 `console`, `camera-registry`, `report-panel`, 메뉴·버튼을 원본 파일에서 재복사했다. 마크업과 스타일을 유지하며 시연 문자열·최소 반경·편집 허용 여부·동작을 `demo-ui-bindings.ts`에 모았다. globals.css는 원본과 바이트 단위로 동일하다.
- 앱은 원본 글꼴·팔레트·지도 헤더·위치 카드·입력 시트·첨부 타일·전송 버튼·접수 완료·내 신고·위치 수정 화면을 사용한다. 첨부 동의 철회 후 기존 촬영물이 신고에 포함되지 않는 것을 실제 브라우저에서 검사했다.
- 설정 이동 속도 6.25m/s. 실제 키보드 이동 검사에서 6.19m/s와 초기 프레임 부하가 있는 실행의 5.33m/s를 측정했다.
- 21개 불규칙 도로, 시장·주택·업무·아파트·카페 98개 건물, 3개 공원·광장. 회전 건물의 충돌·차폐와 100개 seed의 CCTV 시야가 통과했다.
- 관리자 지도에서 미리 배치된 CCTV 마커 0개를 확인했다. 신고 마커는 실제 접수 건수와 일치한다.
- 이전 도시 1.0의 렌더와 데이터는 별도 보존한다. 새 건물이 과거 플레이어 위치를 덮을 경우 가까운 길로 이동시키는 회귀 검증을 추가했다.
- 원본 관리자 컴포넌트로 실제 사진만 신고→6초 MP4→자료/ZIP/다운로드→관리자 종결을 통과했고, 과거 영상 재보존과 브라우저 재생도 통과했다.
- 현재 도시 2.0, 1920×1080, 같은 D3D11 기본 렌더러에서 자동 58.51fps(352프레임/6.0163초), 낮음 58.01fps(349프레임/6.0164초)를 기록했다.
- 테스트용 신고·미디어를 제거하고 작업 전 사용자의 신고 1건, 원래 사건 상태·위치·seed·설정·미디어 3개를 복원해 동일성을 확인했다. 원본 ahfzk 파일 해시 차이는 0개다.

추가 브라우저 검사: `tests/city_revision_browser_check.py`, `tests/reporter_consent_check.py`. 실제 실행 데이터를 수정하므로 기존 자료를 먼저 보존하고 개발 검증용 환경에서 실행한다.

## 2026-11-28 정리

- 실행 경로에 없던 원본 하드웨어·AI 코드(`worker.py`, `vision.py`, `doctor.py`, `configure.py`, `setup_models.py`, `setup_tools.py`, `verify_connection.py`, `requirements-ai.txt`, `requirements-dev.lock`)와 그 테스트를 삭제했다. `config.py`의 가려진 원본 `load_settings`(원본 Tailscale 주소 포함)도 삭제했다.
- `/ws/v1/demo`는 `/ws/v1/admin`과 같이 4310 이외 Origin을 거부한다. 다른 웹페이지가 숨은 사건 위치를 읽지 못한다.
- 초기화는 정확히 이전 generation 폴더 하나만 삭제한다. 잘못된 촬영 정보는 500 대신 422로 거부한다.
- WebGL을 만들 수 없을 때 한국어 오류 화면(`web/app/error.tsx`)을 표시한다. 휴대폰 위치는 가장 가까운 구역 이름과 좌표로 표시하고, 시작 안내문은 도시 위에서도 읽히도록 바탕을 둔다.
- 기본 Python 검증: **66 통과, 1 제외**. TypeScript·ESLint 통과.

## 2026-11-28 연출·모델·모션

- 상공 연출: 신고 말풍선이 한 글자씩 세로로 꺾이던 문제를 고쳤다. 반경 단계는 원 전체가 안내 패널과 휴대폰 사이에 들어오도록 높이를 올렸고, 연출 중에는 안개 거리를 늘린다. 후보·순위·집중·관찰 단계는 신고 지점이 CCTV 영상 창 위쪽에 오도록 시선을 옮겼다. 집중 단계는 선정 CCTV와 신고 지점을 함께 잡는다.
- 사람 모델: 팔·다리를 어깨·엉덩이 관절에서 회전하게 바꾸고 머리카락을 더했다. 기존에는 팔이 발 위치를 축으로 돌았다. 3인칭 캐릭터는 걸은 거리에 맞춰 팔다리를 흔든다.
- 사건 모션: 다툼(서로 마주 보고 팔을 드는 비폭력 동작), 흡연(손을 입으로 가져감), 화재(여러 불꽃의 흔들림과 사라지는 연기)를 매 프레임 움직인다. 기존에는 서버 상태가 갱신될 때(약 1초)마다 한 번씩 움직였다. `/render`는 스냅샷 tick만 사용하므로 증거 영상은 그대로 결정적이다.
- 사용자 DB 복사본에서 실행해 단계별 화면과 근접 화면을 확인했다. 새 MP4는 H.264 640×360, 6초 60프레임이며 프레임마다 연기가 변한다. 사용자 DB는 앱 정지 상태에서 해시가 변하지 않았음을 확인했다. 가시성 판정은 사건 좌표만 사용하므로 모델 변경의 영향을 받지 않는다.
- 사건 이름표: 걷기 화면에서 35m 이내의 미해결 사건 위에 유형 이름을 띄운다. DOM 오버레이라 휴대폰 사진·짧은 영상·`/render` 증거 영상에는 들어가지 않는다. 실제 도시에서 화재 사건 16m 앞 표시를 확인했고, 확인용으로 옮긴 플레이어 위치는 원래대로 되돌렸다.
- 이름표 가림: 플레이어와 사건 사이의 지면 직선이 건물을 지나면 이름표를 숨긴다(이동 충돌과 같은 회전 건물 판정, 1m 간격). 실제 도시에서 18m 시야 확보 시 표시, 24m 건물 너머 미표시를 확인했다.
- 이동 속도 15.625m/s(6.25m/s의 2.5배). 가장 얇은 건물 7m보다 한 프레임 최대 이동(1.56m)이 작아 벽을 통과하지 않는다. 헤드리스 SwiftShader(5.2fps)에서는 프레임당 0.1초 상한 때문에 8.85m/s로 측정되며, 실제 GPU 화면에서는 상한에 걸리지 않는다.
