"""남부(호치민) 발음 mp3 만들기 — 오프라인 음성 모델 v-tts의 남부 여성 목소리(SF) 사용.

words.json의 단어·예문마다 audio/s-<북부 파일명> 을 만들고, words.json에 audioS·exAudioS 를 기록한다.
앱은 지역을 '남부'로 고른 사람에게 이 파일을 들려 준다. 이미 있는 파일은 건너뛴다.

실행 방법 (README 의 '남부 음성' 항목 참고):
    python scripts/build_south.py --vtts <v-tts 소스 폴더>
모델 라이선스: CC BY-NC 4.0 (출처 표기 필요, 비영리만) — https://github.com/tronghieuit/v-tts
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEAKER = "SF"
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

    jobs = {}
    for it in data["items"]:
        for key, skey, text in (("audio", "audioS", it.get("say")), ("exAudio", "exAudioS", it.get("ex"))):
            if it.get(key) and text:
                jobs[it[key]] = text

    todo = [(n, t) for n, t in jobs.items() if not (adir / ("s-" + n)).exists()]
    if args.limit:
        todo = todo[: args.limit]
    print(f"남부 음성: 전체 {len(jobs)}개, 새로 만들 것 {len(todo)}개", flush=True)

    for i, (name, text) in enumerate(todo, 1):
        audio, sr = tts.synthesize(spell_numbers(text), speaker=SPEAKER)
        a = np.asarray(audio, dtype=np.float32).reshape(-1)
        pcm = (np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()
        enc = lameenc.Encoder()
        enc.set_bit_rate(48)
        enc.set_in_sample_rate(int(sr))
        enc.set_channels(1)
        enc.set_quality(2)
        (adir / ("s-" + name)).write_bytes(bytes(enc.encode(pcm)) + bytes(enc.flush()))
        if i % 25 == 0 or i == len(todo):
            print(f"  {i}/{len(todo)}", flush=True)

    for it in data["items"]:
        if it.get("audio") and (adir / ("s-" + it["audio"])).exists():
            it["audioS"] = "s-" + it["audio"]
        if it.get("exAudio") and (adir / ("s-" + it["exAudio"])).exists():
            it["exAudioS"] = "s-" + it["exAudio"]
    wpath.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("words.json 갱신 완료")


if __name__ == "__main__":
    main()
