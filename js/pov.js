(function () {
  const C = window.RETREAT;
  const API = window.POV_API;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CODE_KEY = "pov-code";

  let me = null;          // { code, team_id, team_name }
  let topics = [];
  let uploadingTopic = null;
  let lbContext = null;   // 라이트박스에서 투표할 때 쓰는 { topicId, photoId }
  let busy = false;

  // ---------- 공통 ----------
  const fmt = new Intl.DateTimeFormat("ko-KR", {
    timeZone: C.timezone, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false
  });
  const when = (iso) => {
    const o = {}; fmt.formatToParts(new Date(iso)).forEach((x) => (o[x.type] = x.value));
    return `${o.month}월 ${o.day}일 ${o.hour === "24" ? "00" : o.hour}:${o.minute}`;
  };

  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), 2400);
  }

  if (!API.live) {
    $("demoBanner").hidden = false;
    $("resetDemo").addEventListener("click", (e) => { e.preventDefault(); API.resetDemo(); refresh(); toast("데모 데이터를 초기화했어요"); });
  }

  // 사진을 긴 변 1600px JPEG로 줄여서 업로드 (용량 절약)
  function resizeImage(file, max = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error("사진 변환에 실패했어요"))), "image/jpeg", quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("이 사진 형식은 열 수 없어요. 다른 사진으로 시도해 주세요.")); };
      img.src = url;
    });
  }

  // ---------- 로그인 ----------
  function showLogin() {
    $("appView").hidden = true; $("loginView").hidden = false;
    $("codeInput").value = ""; $("codeInput").focus();
  }

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("codeInput").value.trim().toUpperCase();
    if (!code) return;
    $("loginBtn").disabled = true; $("loginErr").textContent = "";
    try {
      me = await API.login(code);
      localStorage.setItem(CODE_KEY, me.code);
      enterApp();
    } catch (err) {
      $("loginErr").textContent = err.message;
    } finally {
      $("loginBtn").disabled = false;
    }
  });

  $("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem(CODE_KEY); me = null; showLogin();
  });

  function enterApp() {
    $("loginView").hidden = true; $("appView").hidden = false;
    $("teamName").textContent = me.team_name;
    $("myCode").textContent = me.code;
    refresh();
  }

  // ---------- 주제 목록 ----------
  async function refresh() {
    if (!me || busy) return;
    try {
      topics = await API.topics(me.code);
      render();
    } catch (err) {
      $("topics").innerHTML = `<div class="card topic"><p class="empty">${esc(err.message)}</p></div>`;
    }
  }

  const BADGE = {
    upcoming: ["b-upcoming", "공개 예정"],
    open: ["b-open", "사진 제출 중"],
    voting: ["b-voting", "투표 중"],
    results: ["b-results", "결과 발표"]
  };

  function render() {
    // 지금 할 수 있는 것(제출/투표)을 위로, 그다음 결과, 예정 순
    const order = { open: 0, voting: 1, results: 2, upcoming: 3 };
    const list = [...topics].sort((a, b) => order[a.phase] - order[b.phase] || new Date(a.opens_at) - new Date(b.opens_at));
    if (!list.length) { $("topics").innerHTML = `<div class="card topic"><p class="empty">아직 등록된 주제가 없어요.</p></div>`; return; }
    $("topics").innerHTML = list.map(renderTopic).join("");
  }

  function renderTopic(t) {
    const [cls, label] = BADGE[t.phase];
    const whenText = {
      upcoming: `${when(t.opens_at)} 공개`,
      open: `제출 마감 ${when(t.closes_at)}`,
      voting: `투표 마감 ${when(t.results_at)}`,
      results: `${when(t.results_at)} 발표`
    }[t.phase];

    let head = `
      <div class="topic-top"><span class="badge ${cls}">${label}</span><span class="when">${whenText}</span></div>
      ${t.title ? `<h3>${esc(t.title)}</h3>` : `<h3 class="locked">비공개 주제</h3>`}
      ${t.description ? `<p class="desc">${esc(t.description)}</p>` : ""}`;

    let body = "";
    if (t.phase === "upcoming") {
      body = `<p class="hint">공개 시간이 되면 주제가 열려요.</p>`;
    } else if (t.phase === "open") {
      body = t.my_photo
        ? `<div class="my-photo"><span class="tag">우리 조 제출 사진</span><img src="${esc(API.photoUrl(t.my_photo.path))}" alt=""></div>
           <button class="btn btn-ghost btn-block" data-upload="${t.id}">다른 사진으로 바꾸기</button>`
        : `<div class="upload-zone">아직 우리 조 사진이 없어요.<br>조원 중 한 명이 올리면 돼요.</div>
           <button class="btn btn-primary btn-block" data-upload="${t.id}">사진 올리기</button>`;
      body += `<div class="progress" id="prog-${t.id}" hidden><div></div></div>
               <p class="hint">다른 조 사진은 제출 마감 후 투표 시간에 공개돼요.</p>`;
    } else if (t.phase === "voting") {
      const photos = t.photos || [];
      body = photos.length
        ? `<div class="grid">${photos.map((p) => `
            <button class="shot ${p.is_mine ? "mine" : ""} ${t.my_vote === p.id ? "selected" : ""}"
              data-view="${t.id}|${p.id}">
              <img src="${esc(API.photoUrl(p.path))}" alt="" loading="lazy">
              ${p.is_mine ? `<span class="pill">우리 조</span>` : t.my_vote === p.id ? `<span class="pill">내 투표 ✓</span>` : ""}
            </button>`).join("")}</div>
           <p class="hint">${t.my_vote ? "투표했어요. 마감 전까지 바꿀 수 있어요." : "사진을 눌러 크게 보고 투표해 주세요. 어느 조 사진인지는 결과 때 공개돼요."}</p>`
        : `<p class="empty">제출된 사진이 없어요.</p>`;
    } else if (t.phase === "results") {
      const photos = [...(t.photos || [])].sort((a, b) => b.votes - a.votes);
      let rank = 0, prev = null;
      body = photos.length
        ? `<ol class="ranking">${photos.map((p, i) => {
            if (p.votes !== prev) { rank = i + 1; prev = p.votes; }
            return `<li class="${rank === 1 ? "first" : ""}">
              <span class="rank">${rank}</span>
              <img src="${esc(API.photoUrl(p.path))}" alt="" data-view="${t.id}|${p.id}">
              <span class="tn">${esc(p.team_name)}${p.is_mine ? "<small>우리 조</small>" : ""}</span>
              <span class="v">${p.votes}표</span></li>`;
          }).join("")}</ol>`
        : `<p class="empty">제출된 사진이 없어요.</p>`;
    }
    return `<article class="card topic">${head}${body}</article>`;
  }

  // ---------- 이벤트 ----------
  $("topics").addEventListener("click", (e) => {
    const up = e.target.closest("[data-upload]");
    if (up) { uploadingTopic = +up.dataset.upload; $("fileInput").value = ""; $("fileInput").click(); return; }
    const view = e.target.closest("[data-view]");
    if (view) {
      const [tid, pid] = view.dataset.view.split("|");
      openLightbox(+tid, pid);
    }
  });

  $("fileInput").addEventListener("change", async () => {
    const file = $("fileInput").files[0];
    if (!file || uploadingTopic == null) return;
    const tid = uploadingTopic;
    const prog = $(`prog-${tid}`);
    const bar = prog && prog.firstElementChild;
    busy = true;
    try {
      if (prog) { prog.hidden = false; bar.style.width = "25%"; }
      const blob = await resizeImage(file);
      if (bar) bar.style.width = "60%";
      await API.upload(me.code, tid, blob);
      if (bar) bar.style.width = "100%";
      toast("사진을 올렸어요");
    } catch (err) {
      toast(err.message);
    } finally {
      busy = false; uploadingTopic = null;
      refresh();
    }
  });

  function openLightbox(topicId, photoId) {
    const t = topics.find((x) => x.id === topicId);
    const p = t && (t.photos || []).find((x) => x.id === photoId);
    if (!p) return;
    $("lbImg").src = API.photoUrl(p.path);
    const canVote = t.phase === "voting" && !p.is_mine;
    const vb = $("lbVote");
    vb.hidden = !canVote;
    vb.textContent = t.my_vote === p.id ? "투표한 사진이에요 ✓" : "이 사진에 투표";
    vb.disabled = t.my_vote === p.id;
    lbContext = { topicId, photoId };
    $("lightbox").classList.add("on");
  }
  function closeLightbox() { $("lightbox").classList.remove("on"); lbContext = null; }
  $("lbClose").addEventListener("click", closeLightbox);
  $("lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox") closeLightbox(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLightbox(); });

  $("lbVote").addEventListener("click", async () => {
    if (!lbContext) return;
    $("lbVote").disabled = true;
    try {
      await API.vote(me.code, lbContext.topicId, lbContext.photoId);
      toast("투표했어요");
      closeLightbox();
      refresh();
    } catch (err) {
      toast(err.message);
      $("lbVote").disabled = false;
    }
  });

  // 30초마다, 그리고 화면으로 돌아올 때 새로고침 (주제 공개·마감 반영)
  setInterval(refresh, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });

  // ---------- 시작 ----------
  const saved = localStorage.getItem(CODE_KEY);
  if (saved) {
    API.login(saved).then((r) => { me = r; enterApp(); }).catch(() => { localStorage.removeItem(CODE_KEY); showLogin(); });
  } else {
    showLogin();
  }
})();
