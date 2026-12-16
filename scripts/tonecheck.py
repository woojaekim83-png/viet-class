"""성조 점검: 녹음의 음높이(피치) 모양이 철자의 성조와 맞는지 음절별로 본다.

v-tts 는 같은 글자를 읽어도 매번 조금씩 다르게 읽어서, 가끔 올라가야 할 sắc 가 내려갔다 올라가는(hỏi 처럼 들리는)
식으로 틀린다. build_voices.py 는 단어 음성을 몇 번 만들어 보고 이 점검 점수가 가장 좋은 것을 남긴다.

점검하는 성조 (음절 안 시작 1/4, 끝 1/4 의 음높이 비교):
  sắc   : 꾸준히 올라가야 함 (중간에 크게 꺼지면 hỏi 처럼 들림)
  huyền : 낮게 내려가야 함 (올라가면 안 됨)
  ngang : 평평해야 함
  nặng  : 떨어져야 함
  hỏi·ngã 와 -p·-t·-c·-ch 로 끝나는 짧은 음절의 sắc·nặng 은 모양이 일정하지 않아 점검하지 않는다.
"""
import re
import unicodedata

import numpy as np

_TONE = {"\u0301": "sắc", "\u0300": "huyền", "\u0309": "hỏi", "\u0303": "ngã", "\u0323": "nặng"}
_STOP = re.compile(r"(p|t|c|ch)$")


def tone_of(syl):
    for ch in unicodedata.normalize("NFD", syl):
        if ch in _TONE:
            return _TONE[ch]
    return "ngang"


def syllables(text):
    """베트남어 음절만 (한글·숫자·기호 빼고)"""
    return [w for w in re.findall(r"[^\W\d_]+", text.lower()) if not any("가" <= c <= "힣" for c in w)]


def pitch(audio, sr):
    """(음높이 f0, 소리 크기 rms) — 둘 다 16ms 간격"""
    import librosa
    y = np.asarray(audio, dtype=np.float32).reshape(-1)
    if sr != 16000:
        y = librosa.resample(y, orig_sr=sr, target_sr=16000)
    f0, _, _ = librosa.pyin(y, fmin=80, fmax=450, sr=16000, frame_length=1024, hop_length=256)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=256)[0][: len(f0)]
    return f0, rms


def _segments(f0, rms, n):
    """음절 나누기: 소리 크기가 꺼지는 곳(음절 사이)에서 자른다. v·l·m·n 처럼 울리는 자음은
    음높이가 끊기지 않으므로 음높이 끊김보다 크기의 골이 더 믿을 만하다."""
    idx = np.where(~np.isnan(f0))[0]
    if len(idx) < 4 * n:
        return None
    lo, hi = idx[0], idx[-1] + 1
    if n == 1:
        return [idx]
    e = np.convolve(rms[lo:hi], np.ones(5) / 5, mode="same")
    gap = max(3, (hi - lo) // (n * 2))  # 경계끼리 너무 붙지 않게
    valleys = [i for i in range(1, len(e) - 1) if e[i] <= e[i - 1] and e[i] <= e[i + 1]]
    valleys.sort(key=lambda i: e[i])
    cuts = []
    for v in valleys:
        if v < gap or v > len(e) - gap or any(abs(v - c) < gap for c in cuts):
            continue
        cuts.append(v)
        if len(cuts) == n - 1:
            break
    if len(cuts) != n - 1:
        return [seg for seg in np.array_split(idx, n)]
    bounds = [lo] + [lo + c for c in sorted(cuts)] + [hi]
    segs = [idx[(idx >= bounds[k]) & (idx < bounds[k + 1])] for k in range(n)]
    return segs if all(len(sg) >= 3 for sg in segs) else [seg for seg in np.array_split(idx, n)]


def judge(syl, p):
    """(점검했는지, 맞는지, 점수) — 점수는 클수록 성조 모양이 뚜렷함"""
    t = tone_of(syl)
    if t in ("hỏi", "ngã") or (t in ("sắc", "nặng") and _STOP.search(syl)) or len(p) < 4:
        return False, True, 0.0
    p = np.convolve(p, np.ones(3) / 3, mode="valid") if len(p) >= 6 else p
    q = max(1, len(p) // 4)
    a, z, m, mx = np.median(p[:q]), np.median(p[-q:]), p.min(), p.max()
    if t == "sắc":
        rise, dip = z / a - 1, 1 - m / a
        return True, rise >= 0.06 and dip <= 0.08 and z >= 0.85 * mx, rise - 2 * max(0.0, dip - 0.04)
    if t == "huyền":
        fall = 1 - z / a
        return True, fall >= 0.03 and mx / a <= 1.06, fall - max(0.0, mx / a - 1.04)
    if t == "ngang":
        d = abs(z / a - 1)
        return True, d <= 0.12 and mx / m <= 1.25, -d
    fall = 1 - z / a  # nặng
    return True, z / a <= 0.97, fall


def check(audio, sr, text):
    """녹음 전체 점검 → {'checked': 점검한 음절 수, 'ok': 맞은 수, 'score': 점수 합, 'bad': [틀린 음절]}"""
    out = {"checked": 0, "ok": 0, "score": 0.0, "bad": []}
    ss = syllables(text)
    if not ss:
        return out
    f0, rms = pitch(audio, sr)
    segs = _segments(f0, rms, len(ss))
    if segs is None:
        return out
    for s, seg in zip(ss, segs):
        checked, ok, score = judge(s, f0[seg])
        if checked:
            out["checked"] += 1
            out["ok"] += int(ok)
            out["score"] += float(score)
            if not ok:
                out["bad"].append(s)
    return out


def better(a, b):
    """a 가 b 보다 나은 녹음인가 (맞은 음절 수 → 점수 순)"""
    return (a["ok"], a["score"]) > (b["ok"], b["score"])


# ── 예문(긴 문장): 음높이로는 음절을 정확히 나누기 어려워, 베트남어 받아쓰기(Whisper)로 성조를 확인 ──
_asr = None


def _base(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if c not in _TONE)


def asr_check(audio, sr, text, model="openai/whisper-small"):
    """받아쓰기가 철자(성조 포함)와 같은 음절 수로 채점. 'bad' 는 글자는 같은데 성조만 다르게 들린 음절."""
    import difflib
    global _asr
    if _asr is None:
        from transformers import pipeline
        _asr = pipeline("automatic-speech-recognition", model=model, device="cpu",
                        generate_kwargs={"language": "vietnamese", "task": "transcribe"})
    y = np.asarray(audio, dtype=np.float32).reshape(-1)
    if sr != 16000:
        import librosa
        y = librosa.resample(y, orig_sr=sr, target_sr=16000)
    heard = syllables(_asr({"raw": y, "sampling_rate": 16000})["text"])
    want = syllables(text)
    out = {"checked": len(want), "ok": 0, "score": 0.0, "bad": [], "heard": " ".join(heard)}
    sm = difflib.SequenceMatcher(a=[_base(w) for w in want], b=[_base(h) for h in heard], autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag != "equal":
            continue
        for w, h in zip(want[i1:i2], heard[j1:j2]):
            if w == h:
                out["ok"] += 1
            else:
                out["bad"].append(f"{w}→{h}")
    out["score"] = out["ok"] - len(out["bad"])  # 성조가 틀리게 들린 것은 더 감점
    return out
