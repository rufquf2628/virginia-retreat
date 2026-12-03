// =========================================================
//  수련회 설정 파일 — 대부분의 내용은 여기만 고치면 됩니다.
// =========================================================
window.RETREAT = {
  name: "버지니아 청년 연합 수련회",
  theme: "POV, Jesus Christ",
  themeSub: "Point of View, Jesus Christ",
  timezone: "America/New_York",

  // Supabase를 연결하면 실제 모드로 동작합니다.
  // 비워두면 브라우저 안에서만 도는 데모 모드로 동작합니다.
  supabaseUrl: "",
  supabaseAnonKey: "",

  // 신청서 링크 (구글 폼 등)
  applyUrl: "",

  intro: [
    "진로에 대한 불안, 학업과 스펙에 대한 압박, 인간관계 속 상처와 외로움, 그리고 SNS 속 다른 사람의 삶과 비교하며 흔들리는 자존감까지, 우리는 수많은 POV(Point of View; 시선)과 기준 속에서 살아가고 있습니다.",
    "이번 수련회를 통해 잠시 멈춰 서서 복음의 근본으로 돌아가길 원합니다. 다시 성경을 펼쳐 예수 그리스도가 누구신지, 그리고 지금 우리에게 그분이 어떤 의미인지를 새롭게 발견하고자 합니다.",
    "우리에게 필요한 것은 예수님을 바라보는 것이며, 더 나아가서 예수님의 눈으로 나 자신과 세상을 바라보는 것입니다. 그리스도를 닮은 POV로 나의 진로와 관계, 그리고 내 곁의 이웃과 세상을 바라볼 때, 우리의 삶도 점점 그리스도의 삶을 닮아갈 것입니다."
  ],

  // ※ 아래 날짜는 받은 스케줄 이미지 그대로입니다. 실제 날짜로 바꿔주세요.
  schedule: [
    {
      label: "Day 1", date: "2025-02-14", weekday: "금",
      items: [
        { time: "19:00", title: "Check in", kind: "info" },
        { time: "20:00", end: "22:00", title: "개회예배", kind: "worship" },
        { time: "22:00", title: "OT", kind: "info" },
        { time: "23:00", title: "소그룹 모임", kind: "group" }
      ]
    },
    {
      label: "Day 2", date: "2025-02-15", weekday: "토",
      items: [
        { time: "08:00", title: "아침식사", kind: "meal" },
        { time: "09:00", end: "11:00", title: "아침예배", kind: "worship" },
        { time: "11:00", title: "소그룹 모임", kind: "group" },
        { time: "12:00", title: "점심식사", kind: "meal" },
        { time: "13:00", title: "쉬는 시간", kind: "rest" },
        { time: "14:00", end: "16:00", title: "액티비티 + 단체사진", note: "단체사진 약 30분", kind: "info" },
        { time: "16:00", title: "세미나", kind: "group" },
        { time: "17:00", title: "저녁식사", kind: "meal" },
        { time: "18:00", title: "쉬는 시간", kind: "rest" },
        { time: "19:00", end: "23:00", title: "저녁집회 + 기도회", kind: "worship" },
        { time: "23:00", title: "소그룹 모임", kind: "group" },
        { time: "24:00", title: "야식", note: "POV 사진 결과 발표", kind: "meal" }
      ]
    },
    {
      label: "Day 3", date: "2025-02-16", weekday: "일",
      items: [
        { time: "09:00", title: "아침식사", kind: "meal" },
        { time: "10:00", title: "폐회예배", kind: "worship" },
        { time: "11:00", title: "마무리", kind: "info" }
      ]
    }
  ],

  // 수련회 생활 규칙 — 준비팀에서 정한 내용으로 바꿔주세요.
  rules: [
    "모든 집회와 소그룹 모임 시간에는 늦지 않게 자리에 앉아 주세요.",
    "취침 시간 이후에는 숙소에서 조용히 해 주세요.",
    "외출이 필요하면 소그룹 리더와 진행팀에게 꼭 알려 주세요.",
    "공용 공간은 사용한 뒤 바로 정리해 주세요."
  ]
};
