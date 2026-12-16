import sys, pathlib
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import tonecheck as T


def test_tone_and_syllables():
    assert [T.tone_of(s) for s in ["với", "bằng", "giỏi", "vẫn", "mặc", "bơi"]] == ["sắc", "huyền", "hỏi", "ngã", "nặng", "ngang"]
    assert T.syllables("phải + 동사") == ["phải"]
    assert T.syllables("Liên hệ với tôi lúc 8 giờ.") == ["liên", "hệ", "với", "tôi", "lúc", "giờ"]


def test_sac_must_rise_without_dip():
    assert T.judge("với", np.linspace(220, 270, 20))[1]                     # 꾸준히 올라감
    assert not T.judge("với", np.r_[np.linspace(245, 202, 10), np.linspace(202, 250, 10)])[1]  # 꺼졌다 올라감(hỏi 처럼)
    assert not T.judge("lắm", np.linspace(240, 230, 20))[1]                 # 안 올라감


def test_other_tones():
    assert T.judge("bằng", np.linspace(240, 190, 20))[1]
    assert not T.judge("bằng", np.linspace(200, 240, 20))[1]
    assert T.judge("bơi", np.full(20, 280.0))[1]
    assert T.judge("mặc", np.linspace(230, 200, 20))[1]
    assert not T.judge("giỏi", np.linspace(230, 200, 20))[0]   # hỏi 는 점검 안 함
    assert not T.judge("bắt", np.linspace(230, 200, 20))[0]    # -t 로 끝나는 sắc 도 점검 안 함
