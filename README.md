# 코 사이트 모음 — Mangayomi 확장

| 소스 | 종류 | 사이트 |
| --- | --- | --- |
| 마나코 | 만화 | https://007.manakor.com |
| 툰코 | 만화(웹툰) | https://015.toonkor.net |
| 북코 | 소설 | https://022.bookkor.com |

## 설치

Mangayomi → 더보기 → 설정 → 탐색에서

- **만화 저장소**: `https://raw.githubusercontent.com/icevalleyzz/2/main/index.json` (마나코·툰코)
- **소설 저장소**: `https://raw.githubusercontent.com/icevalleyzz/2/main/novel_index.json` (북코)

- 만화 탭에는 마나코·툰코, 소설 탭에는 북코가 보입니다.
- 소설 탭에 위 주소가 추가되지 않으면 북코 전용 주소를 쓰세요:
  `https://raw.githubusercontent.com/icevalleyzz/2/main/bookkor/index.json`
- 세 사이트 모두 성인 작품이 섞여 있어 NSFW 소스로 표시됩니다.
- 사이트 주소(앞 숫자)가 바뀌면 소스 설정의 "사이트 주소"에 새 주소를 넣으세요.
- 툰코 목록은 사이트가 처음 보여 주는 분량(최대 240개)만 나옵니다. 분류·장르·초성 필터나 검색을 쓰세요.
- 북코 본문은 앱의 WebView로 화면을 열어 읽어 오므로 한 화당 몇 초 걸릴 수 있습니다.

## 점검 (개발용)

`node test/live-check.mjs manga/manakor.js`, `node test/check-toonkor.mjs`, `node test/check-bookkor.mjs`
(툰코·북코 점검은 linkedom, 북코 본문 점검은 Playwright + Chrome이 필요합니다.)
