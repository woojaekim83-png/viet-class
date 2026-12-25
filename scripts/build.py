"""엑셀 단어장(data/vocab.xlsx) + 수업외 중요표현(data/extras.json, 꾸러미는 data/packs.json) → words.json + 음성 파일(audio/*.mp3)

사용법 (viet-class 폴더에서):
    python scripts/build.py            # words.json + 새 음성 파일 생성
    python scripts/build.py --no-audio # 음성 생성 건너뛰기
"""
import asyncio, datetime, hashlib, json, pathlib, re, sys

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parents[1]
VOICE = "vi-VN-HoaiMyNeural"
FIX_COLOR = "FFF2CC"


def _s(v):
    return str(v).strip() if v is not None else ""


# 엑셀은 개인 작업 파일이라, 엑셀 자체를 가리키는 메모는 함께 쓰는 앱에 보이지 않게 뺀다.
#  - '[철자] laut → luật' : 엑셀 오타를 고친 기록
#  - '위 29행과 같은 단어' : 엑셀 행 번호
#  - '[수정] ' : 엑셀 내용을 고쳤다는 표시 (뒤의 설명은 학습 내용이라 남김)
_NOTE_DROP = [
    re.compile(r"\[철자\][^.·]*[.·]?\s*"),
    re.compile(r"(?:위|아래)?\s*\d+\s*(?:행|번)[과와이에의]?\s*같은[^.·]*[.·]?\s*"),
    re.compile(r"\[수정\]\s*"),
]


def clean_note(note):
    for p in _NOTE_DROP:
        note = p.sub("", note)
    return note.strip(" ·")


def read_vocab(path):
    ws = openpyxl.load_workbook(path)["Sheet1"] if "Sheet1" in openpyxl.load_workbook(path).sheetnames \
        else openpyxl.load_workbook(path).active
    out = []
    for r in range(3, ws.max_row + 1):
        vi = _s(ws.cell(r, 2).value)
        if not vi:
            continue
        cells = [ws.cell(r, c) for c in range(2, 11)]
        fixed = any((c.fill and c.fill.fgColor and str(c.fill.fgColor.rgb).upper().endswith(FIX_COLOR))
                    for c in cells)
        out.append({
            "vi": vi,
            "hn": _s(ws.cell(r, 3).value),
            "hcm": _s(ws.cell(r, 4).value),
            # '성조 평평함' 같은 성조 설명은 뜻이 아니므로 뜻에서 빼고 메모로 옮김
            "means": [m for m in (_s(ws.cell(r, c).value) for c in (5, 6, 7)) if m and not m.startswith("성조")],
            "ex": _s(ws.cell(r, 8).value),
            "exKo": _s(ws.cell(r, 9).value),
            "note": " · ".join(x for x in [clean_note(_s(ws.cell(r, 10).value))] + [t for t in (_s(ws.cell(r, c).value) for c in (5, 6, 7)) if t.startswith("성조")] if x),
            "fixed": fixed,
        })
    return out


def classify(vi):
    if "+" in vi or "~" in vi or "동사" in vi:
        return "grammar"
    return "phrase" if len(vi.split()) >= 4 else "word"


def audio_name(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:12] + ".mp3"


def _speakable(vi):
    """'phải + 동사' → 'phải', 'từ ~ đến ~' → 'từ đến' (한글·기호 빼고 읽기)"""
    words = [w for w in vi.replace("+", " ").replace("~", " ").replace("/", " ").split()
             if not any("가" <= ch <= "힣" for ch in w)]
    return " ".join(words)


def merge(vocab, extras, added_map, today):
    items, seen = [], {}
    for src, is_extra in ((vocab, False), (extras, True)):
        for row in src:
            base = " ".join(row["vi"].lower().split())
            seen[base] = seen.get(base, 0) + 1
            iid = base if seen[base] == 1 else f"{base}#{seen[base]}"
            if iid not in added_map:
                added_map[iid] = today
            vi = row["vi"]
            say = _speakable(vi)
            ex = row.get("ex", "")
            items.append({
                "id": iid, "vi": vi, "hn": row.get("hn", ""), "hcm": row.get("hcm", ""),
                "means": row.get("means", []), "ex": ex, "exKo": row.get("exKo", ""),
                "note": row.get("note", ""), "extra": is_extra, "fixed": bool(row.get("fixed")),
                "kind": classify(vi), "added": added_map[iid],
                "pack": row.get("pack", ""), "lv": row.get("lv", 0),
                "say": say,
                "audio": "n-" + audio_name(say) if say else None,
                "exAudio": "n-" + audio_name(ex) if ex else None,
            })
            # 남부 음성(scripts/build_voices.py 가 만든 s-*.mp3)이 있으면 연결
            for k, sk in (("audio", "audioS"), ("exAudio", "exAudioS")):
                if items[-1][k] and (ROOT / "audio" / ("s-" + items[-1][k][2:])).exists():
                    items[-1][sk] = "s-" + items[-1][k][2:]
    return items


async def _tts(text, path):
    import edge_tts
    await edge_tts.Communicate(text, VOICE).save(str(path))


def make_audio(items):
    adir = ROOT / "audio"
    adir.mkdir(exist_ok=True)
    jobs = {}
    for it in items:
        if it["audio"]:
            jobs[it["audio"]] = it["say"]
        if it["exAudio"]:
            jobs[it["exAudio"]] = it["ex"]
    todo = [(n, t) for n, t in jobs.items() if not (adir / n).exists()]
    print(f"음성 파일: 전체 {len(jobs)}개, 새로 만들 것 {len(todo)}개", flush=True)
    asyncio.run(_make_all(todo, adir))


async def _make_all(todo, adir, workers=2):
    sem, done, failed = asyncio.Semaphore(workers), [0], []

    async def one(name, text):
        async with sem:
            tmp = adir / (name + ".part")
            for attempt in range(3):
                try:
                    await asyncio.wait_for(_tts(text, tmp), 60)
                    tmp.replace(adir / name)  # 다 받은 파일만 이름 확정
                    break
                except Exception as e:  # 네트워크 일시 오류 재시도
                    if attempt == 2:
                        failed.append(text)
                        print("  실패:", text, e, flush=True)
            done[0] += 1
            if done[0] % 50 == 0:
                print(f"  {done[0]}/{len(todo)}", flush=True)

    await asyncio.gather(*(one(n, t) for n, t in todo))
    print(f"음성 완료 (실패 {len(failed)}개)", flush=True)


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    today = datetime.date.today().isoformat()
    added_path = ROOT / "data" / "added.json"
    added = json.loads(added_path.read_text("utf-8")) if added_path.exists() else {}
    first_run = not added
    vocab = read_vocab(ROOT / "data" / "vocab.xlsx")
    extras = json.loads((ROOT / "data" / "extras.json").read_text("utf-8"))
    packs = json.loads((ROOT / "data" / "packs.json").read_text("utf-8"))
    items = merge(vocab, extras, added, today)
    if first_run:  # 처음 만들 때는 기존 단어 전체를 '최근 추가'로 보이지 않게 기준일 하나로
        for k in added:
            added[k] = "2026-12-01"
        for it in items:
            it["added"] = "2026-12-01"
    # 반대말(data/antonyms.json: 베트남어 → [반대말, 뜻]) — 엑셀을 다시 읽어도 유지되게 따로 둔다
    antonyms = json.loads((ROOT / "data" / "antonyms.json").read_text("utf-8"))
    for it in items:
        ant = antonyms.get(" ".join(it["vi"].lower().split()))
        if ant:
            it["ant"] = {"vi": ant[0], "ko": ant[1]}
            # 엑셀 메모의 '반대말 …' 은 반대말 줄과 겹치므로 메모에서 뺀다
            it["note"] = re.sub(r"(반대말 [^.·]*|mua\(사다\) ↔ bán\(팔다\))[.·]?\s*", "", it["note"]).strip(" ·")
    added_path.write_text(json.dumps(added, ensure_ascii=False, indent=1), "utf-8")
    version = hashlib.sha1(json.dumps(items, ensure_ascii=False).encode()).hexdigest()[:10]
    (ROOT / "words.json").write_text(
        json.dumps({"version": version, "packs": packs, "items": items}, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"words.json: 엑셀 {len(vocab)}개 + 중요표현 {len(extras)}개 (버전 {version})")
    # 음성(북부 n-*.mp3·남부 s-*.mp3)은 v-tts로 만든다: python scripts/build_voices.py --vtts <v-tts 폴더>
    missing = sum(1 for it in items for k in ("audio", "exAudio") if it[k] and not (ROOT / "audio" / it[k]).exists())
    if missing:
        print(f"※ 새 음성 파일 {missing}개가 필요합니다 → scripts/build_voices.py 를 실행하세요")


if __name__ == "__main__":
    main(sys.argv[1:])
