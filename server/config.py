from dataclasses import dataclass, field
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Settings:
    database_path: Path
    tokens: dict = field(repr=False)
    adapter_url: str = ''
    adapter_token: str = field(default='', repr=False)
    rtsp_user: str = field(default='', repr=False)
    rtsp_password: str = field(default='', repr=False)
    clips_dir: Path = ROOT / 'runtime/clips'
    openai_api_key: str = field(default='', repr=False)
    openai_model: str = 'gpt-6-luna'
    openai_transcription_model: str = 'gpt-transcribe'
    worker_enabled: bool = False
    auto_analyze: bool = True
    ai_device: str = 'auto'
    yolo_model: str = str(ROOT / 'runtime/models/yolo26n.pt')
    pose_model: str = str(ROOT / 'runtime/models/pose_landmarker_lite.task')
    scene_model: str = str(ROOT / 'runtime/models/yolo-world-cctv.pt')
    trained_scene_model: str = str(ROOT / 'runtime/models/cctv-scene.pt')
    attachments_dir: Path = ROOT / 'runtime/attachments'
    analysis_dir: Path = ROOT / 'runtime/analysis'
    admin_origins: tuple = ('http://localhost:3000', 'http://127.0.0.1:3000')


# Standalone demo configuration: deliberately does not inherit CCTV/OpenAI settings.
def load_settings():
    import secrets
    root = ROOT.parent
    runtime = root / 'runtime'
    runtime.mkdir(exist_ok=True)
    path = runtime / 'local-secrets.json'
    if not path.exists():
        path.write_text(json.dumps({'token': secrets.token_urlsafe(40)}), encoding='utf-8')
    token = json.loads(path.read_text(encoding='utf-8'))['token']
    return Settings(database_path=runtime/'demo.sqlite3',
                    tokens={token: {'role': 'admin', 'subject': 'local-demo'}},
                    clips_dir=runtime/'clips', attachments_dir=runtime/'attachments',
                    analysis_dir=runtime/'analysis',
                    worker_enabled=True, auto_analyze=True, openai_model='simulation_rules', openai_transcription_model='browser',
                    admin_origins=('http://127.0.0.1:4310',))
