"""북부·남부 발음 mp3 만들기 — 오프라인 음성 모델 v-tts (북부 여성 NF, 남부 여성 SF).

words.json의 단어·예문마다 audio/n-<해시>.mp3(북부), audio/s-<해시>.mp3(남부)를 만들고
words.json에 audio·audioS(예문은 exAudio·exAudioS)를 기록한다. 이미 있는 파일은 건너뛴다.

※ 예전에는 북부 음성을 Microsoft(edge-tts) 목소리로 만들었으나, d·gi·r 을 남부식(야이·윱)으로 읽는
   것이 확인되어 v-tts 북부 목소리로 교체했다 (하노이: dài 자이, giúp 쥽).

실행 방법 (README 의 '음성 만들기' 항목 참고):
    python scripts/build_voices.py --vtts <v-tts 소스 폴더>
모델 라이선스: CC BY-NC 4.0 (출처 표기 필요, 비영리만) — https://github.com/tronghieuit/v-tts
"""
import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOICES = (("n-", "NF"), ("s-", "SF"))  # (파일 접두어, 화자)
HF_REPO = "letrggghieu/v-tts-pretrained"  # 모델 주소가 옮겨질 수 있음: 안 되면 v-tts README 확인

DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]


def read_int(n):
    """0~9999 정도의 숫자를 베트남어 글자로 (v-tts의 숫자 읽기가 Windows에서 안 돼서 직접 바꿈)"""
    if n < 10:
        return DIGITS[n]
    if n < 20:
        return "mười" + ("" if n == 10 else " " + ("lăm" if n == 15 else DIGITS[n - 10]))
    if n < 100:
        t, u = divmod(n, 10)
        s = DIGITS[t] + " mươi"
        if u == 0:
            return s
        if u == 1:
            return s + " mốt"
        if u == 5:
            return s + " lăm"
        return s + " " + DIGITS[u]
    if n < 1000:
        h, r = divmod(n, 100)
        s = DIGITS[h] + " trăm"
        if r == 0:
            return s
        if r < 10:
            return s + " lẻ " + DIGITS[r]
        return s + " " + read_int(r)
    th, r = divmod(n, 1000)
    s = read_int(th) + " nghìn"
    if r == 0:
        return s
    if r < 100:
        return s + " không trăm " + (("lẻ " + DIGITS[r]) if r < 10 else read_int(r))
    return s + " " + read_int(r)


def spell_numbers(text):
    return re.sub(r"\d+", lambda m: read_int(int(m.group())), text)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vtts", required=True, help="v-tts 소스 폴더 (infer.py 가 있는 곳)")
    ap.add_argument("--limit", type=int, default=0, help="시험용: 앞의 N개만")
    args = ap.parse_args()

    os.chdir(args.vtts)
    sys.path.insert(0, args.vtts)
    import lameenc
    import numpy as np
    from v_tts import TTS

    tts = TTS(hf_repo=HF_REPO)
    adir = ROOT / "audio"
    wpath = ROOT / "words.json"
    data = json.loads(wpath.read_text(encoding="utf-8"))

    base = lambda n: n[2:] if n[:2] in ("n-", "s-") else n
    jobs = {}
    for it in data["items"]:
        for key, text in (("audio", it.get("say")), ("exAudio", it.get("ex"))):
            if it.get(key) and text:
                jobs[base(it[key])] = text

    # 상황극(scenes.json)의 모든 대사도 같은 방식으로: 대사마다 해시 h 를 기록
    spath = ROOT / "scenes.json"
    scenes = json.loads(spath.read_text(encoding="utf-8")) if spath.exists() else None

    def scene_lines(sc):
        for place in sc["places"]:
            for scene in place["scenes"]:
                for st in scene["steps"]:
                    yield st["n"]
                    yield from st["o"]
                yield scene["end"]

    if scenes:
        for line in scene_lines(scenes):
            line["h"] = hashlib.sha1(line["vi"].encode("utf-8")).hexdigest()[:12] + ".mp3"
            jobs[line["h"]] = line["vi"]

    todo = [(pre, spk, n, t) for n, t in jobs.items() for pre, spk in VOICES if not (adir / (pre + n)).exists()]
    if args.limit:
        todo = todo[: args.limit]
    print(f"음성: 단어·예문 {len(jobs)}개 x 2지역, 새로 만들 것 {len(todo)}개", flush=True)

    for i, (pre, spk, name, text) in enumerate(todo, 1):
        audio, sr = tts.synthesize(spell_numbers(text), speaker=spk)
        a = np.asarray(audio, dtype=np.float32).reshape(-1)
        pcm = (np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()
        enc = lameenc.Encoder()
        enc.set_bit_rate(48)
        enc.set_in_sample_rate(int(sr))
        enc.set_channels(1)
        enc.set_quality(2)
        (adir / (pre + name)).write_bytes(bytes(enc.encode(pcm)) + bytes(enc.flush()))
        if i % 25 == 0 or i == len(todo):
            print(f"  {i}/{len(todo)}", flush=True)

    for it in data["items"]:
        for key, skey in (("audio", "audioS"), ("exAudio", "exAudioS")):
            if it.get(key):
                n = base(it[key])
                if (adir / ("n-" + n)).exists():
                    it[key] = "n-" + n
                if (adir / ("s-" + n)).exists():
                    it[skey] = "s-" + n
    if scenes:
        spath.write_text(json.dumps(scenes, ensure_ascii=False, indent=1), encoding="utf-8")
    wpath.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("words.json 갱신 완료")


if __name__ == "__main__":
    main()
