# 26하 내정발령 (베트남어 수업 복습 앱)

비즈니스 베트남어(Tiếng Việt văn phòng) 수업을 복습하는 앱입니다. 월·수 수업을 듣는 주재원 7명이 함께 씁니다.

- 앱 주소: https://woojaekim83-png.github.io/viet-class/
- 휴대폰에서는 브라우저 메뉴의 "홈 화면에 추가"를 누르면 앱처럼 설치됩니다.

## 기능

- **학습**: 단어·표현 카드. 🔊 발음, 🐢 천천히, 예문 읽어 주기, G(구글 번역), ⭐ 학습 외 중요표현, 외웠어요 표시, 카드 넘기기
- **게임 › 상황극**: 택시·식당·마사지·백화점·공항·은행·골프 장면에서 현지인의 말에 알맞게 답하며 대화를 이어 감 (보기는 베트남어만 보이고, 고르면 초록/빨강과 함께 한글 뜻이 나옴. **모든 대화를 실수 없이 연속으로 성공해야** XP: 마디당 +10, 완료 보너스)
- **게임 › 오늘의 미션**: 날짜마다 정해지는 장면 하나를 완료하면 보너스 +30 XP, 7일 도장과 연속 일수
- **퀴즈**: 뜻→베트남어, 베트남어→뜻, 예문 해석 (객관식 10문제). 틀린 단어는 오답노트와 복습 일정(다음날→3일→7일→14일)에 들어감
- **게임**: 60초 스피드 퀴즈, 짝맞추기, 성조 듣기, 오늘의 복습
- **순위**: 직접 정한 닉네임으로 참가. 매시 정각 게시, 매주 1~3등은 명예의 전당

발음은 지역(북부/남부)을 고른 대로 나옵니다. 북부는 Microsoft 신경망 음성(edge-tts), 남부는 오프라인 모델 v-tts의 남부 여성 목소리(SF)로 만든 mp3입니다.

> 남부 음성 출처: [v-tts](https://github.com/tronghieuit/v-tts) 모델 (CC BY-NC 4.0, 비영리 사용·출처 표기). 이 앱은 수업 복습용 비영리 앱입니다.

## 남부 음성 만들기 (새 단어를 추가했을 때만)

`python scripts/build.py`는 북부 음성만 만듭니다. 새 단어의 남부 음성이 필요하면(없으면 북부 음성으로 나옴):

1. Python 3.11~3.12 설치 후 `python -m venv vtts-env`, 그 안에 `pip install torch --index-url https://download.pytorch.org/whl/cpu`, `pip install git+https://github.com/tronghieuit/v-tts.git lameenc soundfile numpy`
2. `git clone --depth 1 -b dev https://github.com/tronghieuit/v-tts.git` (이 소스 폴더에서 실행해야 함)
3. Windows 패치: `vtts-env/Lib/site-packages/vinorm/__init__.py` 를 `TTSnorm(text, ...)` 가 `text.lower()` 만 돌려주는 함수로 교체 (원본은 리눅스 실행 파일을 호출해서 Windows에서 안 됨)
4. `python scripts/build_south.py --vtts <v-tts 소스 폴더>` — 없는 것만 `audio/s-*.mp3` 로 만들고 `words.json` 에 연결
5. 모델 주소가 바뀌었으면(`HF_REPO`) v-tts README 를 확인해 `scripts/build_south.py` 의 `HF_REPO` 를 고침


## 수업 후 단어 추가하는 법

1. 엑셀(`베트남어 공부_완성6.xlsx`)에 새 단어를 같은 형식으로 추가합니다.
2. 그 파일을 `data/vocab.xlsx`로 덮어씁니다.
3. 학습 외 중요표현은 `data/extras.json`에 추가합니다.
- 반대말은 `data/antonyms.json`에 `"베트남어": ["반대말", "뜻"]` 형식으로 추가합니다. 새 형용사를 넣으면 여기에도 같이 적습니다.
4. `python scripts/build.py` 를 실행합니다 (`words.json`과 새 발음 파일 `audio/*.mp3`이 만들어짐. 처음 들어온 날짜가 `data/added.json`에 기록되어 "최근 추가"에 표시됨).
5. GitHub에 올리면 1~2분 뒤 앱에 반영됩니다.

필요한 것: Python 3, `pip install openpyxl edge-tts`

## 구조

| 위치 | 내용 |
|---|---|
| `index.html`, `css/`, `js/` | 앱 화면 (빌드 도구 없음) |
| `words.json`, `audio/` | `scripts/build.py`가 만드는 단어 데이터와 발음 |
| `worker/` | 순위표 서버 (Cloudflare Worker + D1). 배포: `worker` 폴더에서 `npx wrangler deploy` |
| `tests/`, `worker/test/` | `npm test`, `python -m pytest tests` |

로컬 미리보기: `powershell -ExecutionPolicy Bypass -File serve.ps1` → http://localhost:8144/

## 상황극 장면 추가하는 법

`scenes.json` 의 `places`(장소) 안에 `scenes`(장면)를 추가하면 됩니다. 화면 코드는 건드리지 않아요.

```json
{ "id": "taxi3", "title": "장면 이름", "intro": "상황 설명(한국어)",
  "who": { "icon": "🧑‍✈️", "name": "상대 역할" }, "stage": ["🏙️", "🚕", "✈️"],
  "steps": [
    { "n": { "vi": "현지인 대사", "ko": "뜻" },
      "o": [ { "vi": "알맞은 답", "ko": "뜻", "ok": true },
             { "vi": "엉뚱한 답", "ko": "뜻", "why": "왜 틀렸는지(한국어)" },
             { "vi": "엉뚱한 답2", "ko": "뜻", "why": "…" } ] } ],
  "end": { "vi": "마무리 대사", "ko": "뜻" } }
```

- 각 마디에는 보기 3개, 정답(`"ok": true`)은 1개. 새 장소는 `places` 에 `{ "id", "name", "icon", "scenes": [] }` 로 추가.
- 대사 음성(북부·남부)은 `python scripts/build_voices.py --vtts <v-tts 폴더>` 가 `scenes.json` 의 모든 대사를 읽어 만들고, 대사마다 `h`(파일 해시)를 적어 줍니다.
- 오늘의 미션은 전체 장면 중 날짜로 하나를 고르므로 장면을 늘리면 자동으로 미션 후보도 늘어납니다.
