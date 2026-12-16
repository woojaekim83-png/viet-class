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
    ap.add_argument("--tries", type=int, default=6, help="단어 음성을 최대 몇 번 만들어 성조가 가장 잘 맞는 것을 고를지")
    ap.add_argument("--recheck", action="store_true",
                    help="이미 있는 단어 음성도 성조를 점검해, 틀린 것은 다시 만들어 더 나을 때만 바꾼다")
    ap.add_argument("--asr", action="store_true",
                    help="예문도 받아쓰기(Whisper)로 성조를 점검 (transformers 필요). --recheck 와 함께 쓰면 기존 예문도 점검")
    args = ap.parse_args()

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import tonecheck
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
    words = set()  # 단어 음성 파일 이름 (성조 점검 대상: 짧아서 v-tts 가 성조를 자주 틀림)
    for it in data["items"]:
        for key, text in (("audio", it.get("say")), ("exAudio", it.get("ex"))):
            if it.get(key) and text:
                jobs[base(it[key])] = text
                if key == "audio":
                    words.add(base(it[key]))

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
    if args.recheck:  # 이미 있는 단어 음성 중 성조가 틀린 것
        import librosa
        for n in sorted(words):
            for pre, spk in VOICES:
                f = adir / (pre + n)
                if f.exists():
                    y, sr0 = librosa.load(str(f), sr=16000)
                    r = tonecheck.check(y, sr0, jobs[n])
                    if r["ok"] < r["checked"]:
                        todo.append((pre, spk, n, jobs[n], r))
        if args.asr:  # 기존 예문: 성조가 다르게 들린 음절이 있는 것
            for n, t in jobs.items():
                if n in words:
                    continue
                for pre, spk in VOICES:
                    f = adir / (pre + n)
                    if f.exists():
                        y, sr0 = librosa.load(str(f), sr=16000)
                        r = tonecheck.asr_check(y, sr0, t)
                        if r["bad"]:
                            todo.append((pre, spk, n, t, r))
    if args.limit:
        todo = todo[: args.limit]
    print(f"음성: 단어·예문 {len(jobs)}개 x 2지역, 만들 것 {len(todo)}개", flush=True)

    def synth(text, spk):
        audio, sr = tts.synthesize(spell_numbers(text), speaker=spk)
        return np.asarray(audio, dtype=np.float32).reshape(-1), int(sr)

    def save(path, a, sr):
        pcm = (np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()
        enc = lameenc.Encoder()
        enc.set_bit_rate(48)
        enc.set_in_sample_rate(sr)
        enc.set_channels(1)
        enc.set_quality(2)
        path.write_bytes(bytes(enc.encode(pcm)) + bytes(enc.flush()))

    fixed, still = 0, []
    for i, job in enumerate(todo, 1):
        pre, spk, name, text = job[:4]
        old = job[4] if len(job) > 4 else None  # --recheck 로 들어온 기존 파일의 점검 결과
        check = tonecheck.check if name in words else (tonecheck.asr_check if args.asr else None)
        if check is None:
            save(adir / (pre + name), *synth(text, spk))
        else:
            best = None
            for _ in range(max(1, args.tries)):
                a, sr = synth(text, spk)
                r = check(a, sr, text)
                if best is None or tonecheck.better(r, best[2]):
                    best = (a, sr, r)
                if r["ok"] == r["checked"] and not r["bad"]:
                    break
            if old is None or tonecheck.better(best[2], old):
                save(adir / (pre + name), best[0], best[1])
                fixed += old is not None
            r = best[2] if old is None or tonecheck.better(best[2], old) else old
            if r["bad"]:
                still.append(f"{pre}{name} {text} ({', '.join(r['bad'])})")
        if i % 25 == 0 or i == len(todo):
            print(f"  {i}/{len(todo)}", flush=True)
    if args.recheck:
        print(f"성조 점검: 다시 만들어 바꾼 음성 {fixed}개")
    if still:
        print(f"※ {args.tries}번 만들어도 성조 점검을 다 통과하지 못한 음성 {len(still)}개 (가장 나은 것을 남김):")
        for x in still:
            print("   ", x)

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
