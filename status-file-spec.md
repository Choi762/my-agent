# 제작 쪽 Claude Code에 보낼 요청

아래 전체를 복사해서 제작 폴더를 관리하는 Claude Code에 붙여 넣으면 돼요.

---

영상 제작 파이프라인이 단계가 바뀔 때마다 아래 규격대로 홈 폴더의 companion-status/<채널>.json 파일을 갱신하게 만들어 줘. 기존 제작 폴더 구조와 GitHub는 건드리지 말고, 상태 파일 쓰기만 추가해 줘. 채널 4개 모두 각각 파일 하나씩.

# companion-status 규격 (클로드 비서 앱이 읽는 제작 진행 상태)

위치: 홈 폴더 아래 companion-status 폴더 (예: C:\Users\<사용자>\companion-status\)
파일: 채널마다 JSON 파일 하나 (UTF-8). 파일 이름은 자유, 예: 채널이름.json

{
  "channel": "유튜브에 보이는 채널 이름",
  "channelId": "UC로 시작하는 채널 ID (알면 넣기, 없어도 됨)",
  "updated": "2026-12-07T10:30:00+09:00",
  "dailyGoal": 1,
  "videos": [
    {
      "id": "제작 쪽 고유 ID",
      "title": "영상 제목 (가제도 됨)",
      "targetDate": "2026-12-07",
      "stage": "edit",
      "note": "자막 수정 중",
      "youtubeId": "업로드 후 유튜브 영상 ID (있으면)"
    }
  ]
}

stage 값 (순서대로):
idea(기획) → script(대본) → voice(음성) → assets(소스) → edit(편집) → render(렌더) → uploaded(업로드) → scheduled(예약) → published(공개)
- 한글 이름(기획, 대본, 편집 …)을 써도 돼요.
- targetDate는 그 영상이 공개될 날짜 (PC 기준 날짜, YYYY-MM-DD).
- 단계가 바뀔 때마다 그 항목의 stage와 파일 맨 위 updated를 고쳐 써 주세요.
- 공개되고 며칠 지난 항목은 지워도 돼요. 앱은 오늘 이후 항목과 밀린 항목만 봐요.
- 파일은 통째로 다시 쓰는 방식이 안전해요 (임시 파일에 쓰고 이름 바꾸기 권장).
