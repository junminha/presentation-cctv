import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
types = [
    (
        "FALL_SUSPECTED",
        "쓰러짐 의심",
        ["쓰러", "누워", "누운", "실신", "넘어"],
        "사람이 보도에 누워 있는 장면 후보입니다.",
        "119 종합상황실",
    ),
    (
        "VEHICLE_OBSTRUCTION",
        "차량 통행 불편",
        ["차량", "주차", "차가", "자동차", "통행", "막고"],
        "차량이 통행로에 정지해 있습니다.",
        "구청 주정차 담당",
    ),
    (
        "ABANDONED_OBJECT",
        "방치물",
        ["방치", "가방", "상자", "캐리어", "박스"],
        "주인 확인이 필요한 가방과 상자가 보입니다.",
        "CCTV 관제센터",
    ),
    (
        "ILLEGAL_DUMPING",
        "쓰레기 무단투기 의심",
        ["쓰레기", "투기", "봉투", "폐기물"],
        "보도에 쓰레기 봉투와 폐기물이 놓여 있습니다.",
        "구청 청소·환경 담당",
    ),
    (
        "SMOKING",
        "흡연 의심",
        ["흡연", "담배", "꽁초"],
        "사람 주변에 흡연을 의심할 수 있는 연기가 보입니다.",
        "보건소 금연 담당",
    ),
    (
        "POTHOLE",
        "도로 파손",
        ["포트홀", "균열", "도로", "구멍", "패인"],
        "도로 표면에 포트홀 또는 균열이 보입니다.",
        "구청 도로 관리 담당",
    ),
    (
        "VANDALISM",
        "시설물 파손 의심",
        ["시설", "벤치", "파손", "부서", "깨진", "훼손"],
        "공공 벤치의 파손이 보입니다.",
        "구청 시설 관리 담당",
    ),
    (
        "FIRE_SMOKE",
        "화재·연기 의심",
        ["화재", "불꽃", "불이", "불났", "연기"],
        "불꽃과 연기 장면 후보가 보입니다.",
        "119 종합상황실",
    ),
    (
        "SAFETY_THREAT",
        "다툼·위협 의심",
        ["다툼", "싸움", "싸우", "위협", "폭행"],
        "사람 사이의 다툼을 의심할 수 있는 동작이 보입니다.",
        "112 치안종합상황실",
    ),
    (
        "OTHER",
        "기타 불편 사항",
        ["물 고", "물웅덩이", "표지", "불편"],
        "보행로의 물 고임 또는 떨어진 표지판이 보입니다.",
        "구청 민원 담당",
    ),
]
zones = ["해안시장", "바다마을", "중앙정류장", "등대상가", "해안공원"]
from city_layout import build_layout

city = build_layout(zones)
(ROOT / "shared").mkdir(exist_ok=True)
(ROOT / "shared/city.json").write_text(
    json.dumps(city, ensure_ascii=False, indent=2), encoding="utf-8"
)
(ROOT / "shared/scenarios.json").write_text(
    json.dumps(
        [
            {"id": t, "label": n, "keywords": k, "finding": f, "contact": c}
            for t, n, k, f, c in types
        ],
        ensure_ascii=False,
        indent=2,
    ),
    encoding="utf-8",
)
print("City:", len(city["anchors"]), "anchors,", len(city["cameras"]), "fixed cameras")
