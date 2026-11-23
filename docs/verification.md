# 실행 검증 기록 — 2026-11-23

Windows의 실제 배포용 Next 서버(4310)와 FastAPI 서버(4311)에서 검증했다. 원본 `ahfzk`의 추적 대상 파일 해시 차이는 0개다. 원본 포트·설정·장치·계정과 연결하지 않았다.

| 검증 | 결과 |
|---|---|
| 기본 Python 검증 | **56 통과, 1 제외** |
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

기본 검증은 `pytest.ini`에 지정했다. 복사본에 보관된 원본의 실제 카메라·YOLO·OpenAI 전용 테스트는 이 독립 시연의 기본 대상에 포함하지 않는다. 제외 1건은 Windows 심볼릭 링크 생성 권한에 관한 검사이며, Starlette TestClient의 httpx 사용에 관한 비차단 deprecation 경고 1건이 있다.

## 성능 측정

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
