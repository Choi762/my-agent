# 클로드 비서 (데스크톱 캠패니언)

Windows PC용 개인 비서 앱. Claude 아티팩트로 만들고, Claude 데스크톱 앱에서 "앱으로 설치"해서 쓴다.

- 앱 아티팩트: https://claude.ai/artifact/Jdu34oWMC3G9bEcnuvwv3q
- 앱 코드는 `index.html` 한 파일이다. 이 파일 내용이 그대로 아티팩트로 게시된다.
- 새 버전을 게시한 뒤에는 트레이 아이콘 오른쪽 클릭 → Exit로 앱을 완전히 끄고 다시 켜야 확실히 적용된다.

## 1차 기능

- 작업 표시줄 위를 걸어다니는 주황 픽셀 캐릭터, 클릭하면 채팅 바
- Alt+Shift+S 채팅 바 열기/닫기, Alt+Shift+D 화면 캡처 후 묻기
- 기억 파일(문서\companion\memory.md), 대화 기록, 파일·명령 도구(위험한 작업은 확인 카드)
- 유튜브 채널 현황(YouTube Data/Analytics API, 채널별 구글 로그인)
- PC 켤 때 자동 실행

## 2차 기능

- **웹 검색·링크 읽기**: Claude 도구 `web_search`(최대 5개 결과, 질문당 3번)와 `read_page`(본문 약 2만 자, 질문당 4개). 설정에 Tavily 키가 있으면 Tavily, 없으면 DuckDuckGo HTML 결과 페이지. 요청은 1차처럼 `curl.exe -K -`, 페이지는 임시 파일로 받아 글자 인코딩(EUC-KR 등)을 맞춰 본문만 뽑는다. 웹 자료를 읽은 질문에서는 명령 실행·파일 쓰기·기억 저장이 항상 확인 카드를 거친다.
- **할 일·알림**: `add_reminder` / `list_reminders` / `done_reminder` / `remove_reminder`, 문서\companion\todos.json. 시각이 되면 캐릭터 말풍선(했어요 / 10분 뒤) + Windows 알림(`notifications` 권한). 반복은 매일만. 앱이 꺼져 있던 동안 지난 알림은 켤 때 모아서. 우클릭 메뉴 → 할 일 창.
- **클립보드 도우미**: Alt+Shift+C(또는 우클릭 메뉴) → 복사한 글 미리보기 + 번역·요약·다듬기·설명 버튼, 결과 복사 버튼. 그림이면 설명·글자 뽑기·번역.

## 시험

가짜 데스크톱 런타임(`test/mock.js`)으로 Playwright + Chrome에서 돌린다.

```
sh test/all.sh          # 전체
node test/web.js        # 웹 검색
node test/reminder.js   # 할 일·알림 (가짜 시계)
node test/clip.js       # 클립보드
```

## 버전

지금까지 게시한 버전(v5~v9)의 `index.html`이 [`versions/`](versions/) 폴더에 그대로 있어요.
버전 목록, 게시 버전 id, 구버전으로 되돌리거나 나란히 써 보는 방법은 [versions/README.md](versions/README.md)에 있어요.

- 1차 완성: v5, 게시 버전 `1796637260-3b30` (커밋 `ecc8a64`)
- 지금 게시된 버전: v9, 게시 버전 `1796698159-9996` (커밋 `4d72851`)
