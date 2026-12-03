// =========================================================
//  POV 사진 미션 API
//  - config.js에 Supabase 정보가 있으면 실제 모드
//  - 없으면 브라우저 localStorage만 쓰는 데모 모드
// =========================================================
window.POV_API = (function () {
  const C = window.RETREAT;
  const LIVE = !!(C.supabaseUrl && C.supabaseAnonKey);

  // ---------------- 실제 모드 (Supabase) ----------------
  function makeLive() {
    const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
      auth: { persistSession: false }
    });
    async function rpc(fn, args) {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw new Error(error.message);
      return data;
    }
    return {
      live: true,
      login: (code) => rpc("pov_login", { p_code: code }),
      topics: (code) => rpc("pov_topics", { p_code: code }),
      async upload(code, topicId, blob) {
        const path = await rpc("pov_request_upload", { p_code: code, p_topic: topicId });
        const { error } = await sb.storage.from("pov").upload(path, blob, {
          contentType: "image/jpeg", upsert: false
        });
        if (error) throw new Error(error.message);
        return rpc("pov_submit_photo", { p_code: code, p_topic: topicId, p_path: path });
      },
      vote: (code, topicId, photoId) =>
        rpc("pov_vote", { p_code: code, p_topic: topicId, p_photo: photoId }),
      photoUrl: (path) => `${C.supabaseUrl}/storage/v1/object/public/pov/${path}`
    };
  }

  // ---------------- 데모 모드 ----------------
  function makeDemo() {
    const KEY = "pov-demo-v1";
    const TEAMS = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `${i + 1}조` }));
    const CODES = {}; // DEMO01 ~ DEMO10 → 1조 ~ 10조
    TEAMS.forEach((t) => (CODES[`DEMO${String(t.id).padStart(2, "0")}`] = t.id));
    const H = 3600 * 1000;

    function samplePhoto(seed, label) {
      const hues = [12, 38, 160, 205, 260, 330, 90, 25, 190, 280];
      const h = hues[seed % hues.length];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="hsl(${h},45%,72%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360},40%,42%)"/>
        </linearGradient></defs><rect width="600" height="600" fill="url(#g)"/>
        <circle cx="${150 + (seed * 47) % 300}" cy="${170 + (seed * 31) % 220}" r="${60 + (seed * 13) % 70}" fill="rgba(255,255,255,.28)"/>
        <text x="300" y="560" font-family="sans-serif" font-size="30" font-weight="700" fill="rgba(255,255,255,.85)" text-anchor="middle">${label}</text></svg>`;
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    }

    function seed() {
      const now = Date.now();
      const topics = [
        { id: 1, title: "우리 조의 첫 시선", description: "조원 모두가 함께 나온, 우리 조다운 첫 장면.",
          opens_at: now - 30 * H, closes_at: now - 26 * H, results_at: now - 20 * H },
        { id: 2, title: "예수님이 오늘 가장 기뻐하셨을 장면", description: "예수님의 시선으로 볼 때 가장 기뻐하셨을 순간을 찾아보세요.",
          opens_at: now - 6 * H, closes_at: now - 1 * H, results_at: now + 5 * H },
        { id: 3, title: "SNS에는 안 올라가지만 진짜 아름다운 순간", description: "보정도 필터도 없이, 그냥 그대로 아름다운 장면.",
          opens_at: now - 2 * H, closes_at: now + 3 * H, results_at: now + 8 * H },
        { id: 4, title: "누군가의 곁을 지켜주는 순간", description: "",
          opens_at: now + 2 * H, closes_at: now + 6 * H, results_at: now + 10 * H }
      ];
      const photos = {}; const votes = {};
      // 1번(결과 공개)과 2번(투표 중) 주제에 다른 조 샘플 사진을 채워둠
      [1, 2].forEach((tid) => {
        photos[tid] = {};
        TEAMS.forEach((t) => {
          if (tid === 2 && t.id === 1) return; // 1조는 2번 주제 미제출 상태로 시작
          photos[tid][t.id] = { id: `p${tid}-${t.id}`, path: samplePhoto(t.id + tid * 3, "샘플 사진") };
        });
      });
      votes[1] = {};
      for (let i = 0; i < 90; i++) {
        const voterTeam = (i % 10) + 1;
        let target = ((i * 7 + 3) % 10) + 1;
        if (target === voterTeam) target = (target % 10) + 1;
        if (i % 3 === 0) target = voterTeam === 4 ? 6 : 4; // 4조가 1등이 되도록 살짝 몰아줌
        votes[1][`V${i}`] = { photo: `p1-${target}`, team: voterTeam };
      }
      return { topics, photos, votes };
    }

    function load() {
      try {
        const s = JSON.parse(localStorage.getItem(KEY));
        if (s && s.topics) return s;
      } catch (_) {}
      const s = seed(); save(s); return s;
    }
    function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} }
    let state = load();

    const phase = (t, now = Date.now()) =>
      now < t.opens_at ? "upcoming" : now < t.closes_at ? "open" : now < t.results_at ? "voting" : "results";
    const iso = (ms) => new Date(ms).toISOString();
    const delay = (v) => new Promise((r) => setTimeout(() => r(v), 250));
    function teamOf(code) {
      const id = CODES[String(code || "").trim().toUpperCase()];
      if (!id) throw new Error("등록되지 않은 코드예요");
      return id;
    }
    function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

    return {
      live: false,
      resetDemo() { localStorage.removeItem(KEY); state = load(); },
      async login(code) {
        const id = teamOf(code);
        return delay({ code: code.trim().toUpperCase(), team_id: id, team_name: `${id}조` });
      },
      async topics(code) {
        const team = teamOf(code); const me = code.trim().toUpperCase();
        return delay(state.topics.map((t) => {
          const ph = phase(t);
          const tp = state.photos[t.id] || {};
          const tv = state.votes[t.id] || {};
          const mine = tp[team];
          let photos = null;
          if (ph === "voting" || ph === "results") {
            photos = Object.entries(tp).map(([tid, p]) => ({
              id: p.id, path: p.path, is_mine: +tid === team,
              team_name: ph === "results" ? `${tid}조` : null,
              votes: ph === "results" ? Object.values(tv).filter((v) => v.photo === p.id).length : null
            })).sort((a, b) => hash(a.id + me) - hash(b.id + me));
          }
          return {
            id: t.id, opens_at: iso(t.opens_at), closes_at: iso(t.closes_at), results_at: iso(t.results_at),
            phase: ph,
            title: ph === "upcoming" ? null : t.title,
            description: ph === "upcoming" ? null : t.description,
            my_photo: mine ? { id: mine.id, path: mine.path } : null,
            my_vote: tv[me] ? tv[me].photo : null,
            photos
          };
        }));
      },
      async upload(code, topicId, blob) {
        const team = teamOf(code);
        const t = state.topics.find((x) => x.id === topicId);
        if (!t || phase(t) !== "open") throw new Error("지금은 사진을 올릴 수 없는 시간이에요");
        const dataUrl = await new Promise((res, rej) => {
          const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob);
        });
        state.photos[topicId] = state.photos[topicId] || {};
        const id = `p${topicId}-${team}`;
        state.photos[topicId][team] = { id, path: dataUrl };
        save(state);
        return delay({ id, path: dataUrl });
      },
      async vote(code, topicId, photoId) {
        const team = teamOf(code); const me = code.trim().toUpperCase();
        const t = state.topics.find((x) => x.id === topicId);
        if (!t || phase(t) !== "voting") throw new Error("지금은 투표 시간이 아니에요");
        const owner = Object.entries(state.photos[topicId] || {}).find(([, p]) => p.id === photoId);
        if (!owner) throw new Error("없는 사진이에요");
        if (+owner[0] === team) throw new Error("우리 조 사진에는 투표할 수 없어요");
        state.votes[topicId] = state.votes[topicId] || {};
        state.votes[topicId][me] = { photo: photoId, team };
        save(state);
        return delay({ ok: true });
      },
      photoUrl: (path) => path
    };
  }

  return LIVE ? makeLive() : makeDemo();
})();
