# SafeLink 시연 서버

원본 B 중앙 서버(FastAPI + SQLite)를 복사해 시연용으로 바꾼 것이다. 실제 카메라·YOLO·MediaPipe·OpenAI에 접속하지 않으며 분석은 `simulation_rules`다.

- 실행: 루트의 `시작.cmd`(`tools/launch.ps1`)가 `uvicorn server:application --factory`를 `127.0.0.1:4311`로 띄운다.
- 설정: `config.load_settings()`는 환경변수를 상속하지 않고 `runtime/local-secrets.json`의 로컬 토큰만 쓴다.
- 시연 모듈: `world.py`(도시 상태·generation·시계), `demo_catalog.py`(도시 CCTV·가시성), `simulation.py`(판정·분석 큐), `renderer.py`(Playwright `/render` → FFmpeg MP4), `demo_runtime.py`(API 연결).
- 원본에서 재사용: `store.py`, `evidence.py`, `exports.py`, `guidance.py`, `dispatch.py`, `attachments.py`, `clips.py`, `media.py`.
- 검증: 루트에서 `.venv\Scripts\python.exe -m pytest -q` (`pytest.ini`의 목록만 실행).
