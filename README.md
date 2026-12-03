# POV, Jesus Christ — 버지니아 청년 연합 수련회 사이트

GitHub Pages로 올리는 정적 사이트입니다.

- `index.html` — 주제 소개, 일정, 규칙, POV 미션 안내
- `pov.html` — POV 사진 미션 (주제 공개 → 조별 사진 제출 → 투표 → 결과)

## 1. 먼저 데모로 보기

`js/config.js`의 `supabaseUrl`이 비어 있으면 **데모 모드**로 돌아갑니다.
데이터는 그 브라우저에만 저장되고, 코드 `DEMO01` ~ `DEMO10`으로 1조 ~ 10조에 들어갈 수 있어요.

```bash
python3 -m http.server 8000
# http://localhost:8000 접속
```

## 2. 내용 바꾸기

거의 모든 내용은 `js/config.js` 한 파일에 있습니다.

- 수련회 이름, 주제 소개 문단
- 일정 (`schedule`) — **지금 날짜는 받은 스케줄 이미지 그대로(2025-02-14~16)이니 실제 날짜로 바꿔주세요**
- 생활 규칙 (`rules`)
- 신청서 링크 (`applyUrl`) — 넣으면 상단에 "신청하기" 버튼이 생겨요

## 3. Supabase 연결 (실제 운영)

1. [supabase.com](https://supabase.com)에서 무료 프로젝트 생성
2. **SQL Editor**에 `supabase/schema.sql` 전체를 붙여넣고 Run
   - 붙여넣기 전에 파일 아래쪽 **주제(topics)의 날짜**를 실제 날짜로 바꿔주세요 (`-05` = 동부 표준시)
   - 조당 코드 개수(기본 12개)도 조 인원에 맞게 조정
3. **Project Settings → API**에서 `Project URL`과 `anon public` 키를 복사해 `js/config.js`에 넣기
4. 이름표 인쇄용 코드 목록 뽑기 (SQL Editor):
   ```sql
   select t.name as 조, p.code as 코드
   from participants p join teams t on t.id = p.team_id
   order by t.id, p.code;
   ```

`anon` 키는 공개돼도 괜찮습니다. 모든 테이블에 RLS가 걸려 있어 직접 접근이 막혀 있고,
업로드·투표는 코드 검사를 하는 함수(RPC)를 통해서만 가능합니다.

## 4. GitHub Pages에 올리기

1. 이 폴더를 **공개(public)** 저장소에 push
2. 저장소 **Settings → Pages → Source: Deploy from a branch → main / (root)**
3. 몇 분 뒤 `https://<아이디>.github.io/<저장소이름>/` 에서 열림

교회 홈페이지(WordPress)에 붙이려면, 페이지에 "사용자 정의 HTML" 블록을 넣고:

```html
<iframe src="https://<아이디>.github.io/<저장소이름>/pov.html"
        style="width:100%;height:1400px;border:0"></iframe>
```

## 5. 미션 규칙 (현재 구현)

| 단계 | 시간 | 할 수 있는 것 |
|---|---|---|
| 공개 예정 | `opens_at` 전 | 주제 제목도 숨김 |
| 사진 제출 | `opens_at` ~ `closes_at` | 조당 1장 업로드, 마감 전 교체 가능. 다른 조 사진은 안 보임 |
| 투표 | `closes_at` ~ `results_at` | 모든 사진 공개(어느 조인지는 숨김), 1인 1표, 우리 조 투표 불가, 변경 가능 |
| 결과 | `results_at` 이후 | 조 이름과 득표수 공개 |

- 사진은 올리기 전에 브라우저에서 긴 변 1600px JPEG로 줄여서 용량을 아낍니다.
- 결과를 일찍 공개하려면: `update topics set results_at = now() where id = <주제번호>;`

## 6. 수련회 후 보관

Supabase 무료 프로젝트는 1주일 동안 쓰지 않으면 일시 정지됩니다(데이터는 남음).
영구 보관하려면 Storage의 `pov` 버킷에서 사진을 내려받아 이 저장소에 갤러리로 올려두세요.
