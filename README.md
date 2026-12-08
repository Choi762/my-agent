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

## 시험

가짜 데스크톱 런타임(`test/mock.js`)으로 Playwright + Chrome에서 돌린다.

```
node test/run.js
node test/race.js
node test/minsize.js
node test/multich.js
```

## 되돌리기

1차 게시 버전: `1796637260-3b30` (이 저장소의 첫 커밋 `index.html`과 같은 내용).
