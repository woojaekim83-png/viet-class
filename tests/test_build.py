import sys, pathlib
import openpyxl
from openpyxl.styles import PatternFill

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import build  # noqa: E402


def make_xlsx(tmp_path, rows, fixed_rows=()):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws["A1"] = "legend"
    for i, h in enumerate(["순서", "베트남어", "발음(하노이)", "발음(호치민)", "뜻1", "뜻2", "뜻3",
                           "예문", "예문 뜻", "문법·참고"], start=1):
        ws.cell(2, i, h)
    for r, row in enumerate(rows, start=3):
        for c, v in enumerate(row, start=1):
            ws.cell(r, c, v)
    for r in fixed_rows:
        ws.cell(r, 5).fill = PatternFill("solid", fgColor="FFF2CC")
    p = tmp_path / "v.xlsx"
    wb.save(p)
    return p


def test_read_vocab_skips_blank_and_reads_fields(tmp_path):
    p = make_xlsx(tmp_path, [
        [1, "bắt đầu", "밧 더우", "박 더우", "시작하다", None, None, "Tôi bắt đầu.", "시작해요.", "메모"],
        [2, None, None, None, "빈행", None, None, None, None, None],
        [3, "xong", "쏭", "쏭", "끝나다", "완료하다", None, None, None, None],
    ], fixed_rows=[5])
    rows = build.read_vocab(p)
    assert [r["vi"] for r in rows] == ["bắt đầu", "xong"]
    assert rows[0]["means"] == ["시작하다"]
    assert rows[1]["means"] == ["끝나다", "완료하다"]
    assert rows[1]["ex"] == "" and rows[1]["exKo"] == ""
    assert rows[0]["fixed"] is False and rows[1]["fixed"] is True


def test_classify():
    assert build.classify("phải + 동사") == "grammar"
    assert build.classify("từ ~ đến ~") == "grammar"
    assert build.classify("rất vui được gặp") == "phrase"
    assert build.classify("bắt đầu") == "word"
    assert build.classify("tập thể dục") == "word"


def test_audio_name_deterministic():
    a = build.audio_name("Xin chào")
    assert a == build.audio_name("Xin chào")
    assert a != build.audio_name("Xin chào!")
    assert a.endswith(".mp3") and len(a) == 16


def test_merge_ids_added_and_extras():
    vocab = [{"vi": "chú", "means": ["아저씨"]}, {"vi": "Chú", "means": ["작은아버지"]}]
    extras = [{"vi": "tài khoản", "means": ["계좌"]}]
    added = {"chú": "2026-12-01"}
    items = build.merge(vocab, extras, added, "2026-12-09")
    assert [i["id"] for i in items] == ["chú", "chú#2", "tài khoản"]
    assert items[0]["added"] == "2026-12-01"
    assert items[1]["added"] == "2026-12-09"
    assert items[2]["extra"] is True and items[0]["extra"] is False
    assert added["chú#2"] == "2026-12-09"


def test_clean_note_drops_excel_references():
    assert build.clean_note("[철자] laut → luật") == ""
    assert build.clean_note("[철자] ben → bệnh. gần đây = 이 근처") == "gần đây = 이 근처"
    assert build.clean_note("위 29행과 같은 단어. rộng = 넓다") == "rộng = 넓다"
    assert build.clean_note("[수정] 박사는 tiến sĩ. bị ốm = 아프다") == "박사는 tiến sĩ. bị ốm = 아프다"
    assert build.clean_note("thường + 동사 = 보통 ~하다") == "thường + 동사 = 보통 ~하다"
    assert build.clean_note("mất = (시간·돈이) 들다, 걸리다") == "mất = (시간·돈이) 들다, 걸리다"


def test_read_vocab_cleans_note(tmp_path):
    p = make_xlsx(tmp_path, [[1, "luật sư", "루엇 쓰", "룩 스", "변호사", None, None, None, None, "[철자] laut → luật"]])
    assert build.read_vocab(p)[0]["note"] == ""
