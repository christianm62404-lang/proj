// ======================================================================
// Life RNG — app logic
// localStorage persistence, dice roll, XP, levels, streaks, skill trees,
// feed with verify/remix, level-up modal, confetti.
// ======================================================================

(() => {
  const $  = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // ---------- state ----------
  const LS_KEY = "life_rng_state_v1";
  const todayKey = () => new Date().toISOString().slice(0, 10);

  const defaultState = () => ({
    xp: 0,
    level: 1,
    streak: 0,
    bestStreak: 0,
    completed: 0,
    lastRollDay: null,
    lastFinishedDay: null,
    tokens: 1,
    rolled: null, // { date, quests: [{id,kind,t,xp,tree,tag,done}] }
    trees: { social: 0, fitness: 0, creative: 0, mind: 0, chaos: 0 },
    posts: [], // user-generated
  });

  const load = () => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return defaultState();
      return { ...defaultState(), ...JSON.parse(raw) };
    } catch { return defaultState(); }
  };
  const save = () => localStorage.setItem(LS_KEY, JSON.stringify(state));

  let state = load();

  // ---------- math ----------
  const xpForLevel = (lvl) => 100 + (lvl - 1) * 80; // 100, 180, 260, 340…
  const totalXpTo = (lvl) => {
    let s = 0;
    for (let i = 1; i < lvl; i++) s += xpForLevel(i);
    return s;
  };
  const levelFromXp = (xp) => {
    let lvl = 1;
    while (xp >= totalXpTo(lvl + 1)) lvl++;
    return lvl;
  };
  const streakMult = (s) => 1 + Math.min(s, 30) * 0.05; // cap at 2.5x
  const titleForLevel = (lvl) => {
    if (lvl >= 25) return "Mythic Roller";
    if (lvl >= 15) return "Boss Slayer";
    if (lvl >= 10) return "Quest Hunter";
    if (lvl >= 7)  return "Streak Addict";
    if (lvl >= 5)  return "Dice Dropper";
    if (lvl >= 3)  return "Warm Body";
    return "Rookie Roller";
  };

  // ---------- RNG ----------
  const pick = (arr, n) => {
    const copy = arr.slice();
    const out = [];
    for (let i = 0; i < n && copy.length; i++) {
      const idx = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  };
  const rollQuests = () => {
    const P = window.LIFE_RNG_CHALLENGES;
    const [main]   = pick(P.main, 1);
    const sides    = pick(P.side, 2);
    const [wild]   = pick(P.wildcard, 1);
    const tag = (q, kind) => ({
      id: Math.random().toString(36).slice(2, 9),
      kind, t: q.t, xp: q.xp, tree: q.tree, tag: q.tag, done: false,
    });
    return [tag(main, "main"), ...sides.map(q => tag(q, "side")), tag(wild, "wild")];
  };

  // ---------- render: top stats + progress ----------
  const render = () => {
    const lvl = state.level;
    const xpIntoLevel = state.xp - totalXpTo(lvl);
    const need = xpForLevel(lvl);

    $("#nav-level").textContent = lvl;
    $("#nav-streak").textContent = state.streak;
    $("#level-num").textContent = lvl;
    $("#player-title").textContent = titleForLevel(lvl);
    $("#xp-current").textContent = xpIntoLevel;
    $("#xp-needed").textContent = need;
    $("#stat-completed").textContent = state.completed;
    $("#stat-streak").textContent = state.streak;
    $("#stat-best").textContent = state.bestStreak;
    $("#stat-mult").textContent = streakMult(state.streak).toFixed(1) + "×";

    const pct = Math.min(1, xpIntoLevel / need);
    $("#xpbar-fill").style.width = (pct * 100).toFixed(1) + "%";

    const C = 2 * Math.PI * 60; // 377
    $("#level-ring-fill").style.strokeDashoffset = (C * (1 - pct)).toFixed(1);

    // unlocks
    $$("#unlocks li").forEach(li => {
      const req = parseInt(li.dataset.lvl, 10);
      li.classList.toggle("unlocked", lvl >= req);
    });

    // trees
    Object.entries(state.trees).forEach(([k, v]) => {
      const treeLvl = 1 + Math.floor(v / 200);
      const into = v % 200;
      const fillEl = document.querySelector(`[data-tree-fill="${k}"]`);
      const lvlEl  = document.querySelector(`[data-tree-lvl="${k}"]`);
      if (fillEl) fillEl.style.width = (into / 200 * 100).toFixed(1) + "%";
      if (lvlEl) lvlEl.textContent = treeLvl;
    });
  };

  // ---------- quests UI ----------
  const KIND_LABEL = { main: "MAIN QUEST", side: "SIDE QUEST", wild: "WILDCARD" };
  const KIND_CLASS = { main: "qc--main", side: "qc--side", wild: "qc--wild" };

  const renderQuests = () => {
    const wrap = $("#quests");
    if (!state.rolled || !state.rolled.quests?.length) {
      wrap.hidden = true;
      $("#roll-empty").hidden = false;
      $("#roll-actions").hidden = true;
      return;
    }
    $("#roll-empty").hidden = true;
    wrap.hidden = false;
    $("#roll-actions").hidden = false;

    wrap.innerHTML = state.rolled.quests.map((q) => `
      <article class="qc ${KIND_CLASS[q.kind]} ${q.done ? "done" : ""}" data-id="${q.id}">
        <div class="qc__head">
          <span class="qc__kind">${KIND_LABEL[q.kind]}</span>
          <span class="qc__xp">+${q.xp} XP</span>
        </div>
        <div class="qc__text"><span class="tag">${q.tag}</span><span>${escapeHtml(q.t)}</span></div>
        <div class="qc__foot">
          <span class="qc__tree">${q.tree}</span>
          <div class="qc__actions">
            <button class="chip chip--verify" data-act="verify">${q.done ? "✓ Verified" : "Verify ✓"}</button>
            <button class="chip chip--remix" data-act="remix">Remix 🔁</button>
            <button class="chip chip--skip" data-act="skip">Skip</button>
          </div>
        </div>
      </article>
    `).join("");

    wrap.onclick = (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const card = btn.closest(".qc");
      const id = card.dataset.id;
      const q = state.rolled.quests.find(x => x.id === id);
      if (!q) return;
      if (btn.dataset.act === "verify") verifyQuest(q);
      if (btn.dataset.act === "remix")  remixQuest(q);
      if (btn.dataset.act === "skip")   skipQuest(q);
    };
  };

  // ---------- actions ----------
  const verifyQuest = (q) => {
    if (q.done) return;
    q.done = true;

    const mult = streakMult(state.streak);
    const gained = Math.round(q.xp * mult);
    state.xp += gained;
    state.completed += 1;
    state.trees[q.tree] = (state.trees[q.tree] || 0) + Math.round(q.xp * 0.6);

    const newLevel = levelFromXp(state.xp);
    const leveled = newLevel > state.level;
    state.level = newLevel;

    save();
    renderQuests();
    render();

    toast(`Verified! <b>+${gained} XP</b> · ${q.tree} +${Math.round(q.xp*0.6)}`);
    burst(120);
    if (leveled) showLevelUp(newLevel);

    // inject a fake proof post
    pushProofPost(q, gained);
    renderFeed();
  };

  const remixQuest = (q) => {
    const twist = prompt(`Remix "${q.t}"\n\nAdd your twist:`, "");
    if (!twist) return;
    const cleaned = twist.trim();
    if (!cleaned) return;
    q.t = q.t + " — " + cleaned;
    q.xp += 15;
    save();
    renderQuests();
    toast(`Remixed! +15 XP if you verify it.`);
    burst(40);
  };

  const skipQuest = (q) => {
    if (q.done) return;
    q.done = true;
    q.skipped = true;
    save();
    renderQuests();
    toast(`Skipped "${q.t.slice(0, 40)}…"`);
  };

  const doRoll = () => {
    const btn = $("#roll-btn");
    btn.classList.add("rolling");
    btn.disabled = true;
    // quick cinematic delay
    setTimeout(() => {
      state.rolled = { date: todayKey(), quests: rollQuests() };
      state.lastRollDay = todayKey();
      save();
      btn.classList.remove("rolling");
      btn.disabled = false;
      renderQuests();
      render();
      burst(60);
      $("#roll-panel").scrollIntoView({ behavior: "smooth", block: "center" });
    }, 650);
  };

  const doReroll = () => {
    if (state.tokens < 1) { toast("No tokens. Level up to earn more."); return; }
    state.tokens -= 1;
    state.rolled = { date: todayKey(), quests: rollQuests() };
    save();
    renderQuests();
    toast(`Re-rolled. Tokens left: ${state.tokens}`);
    burst(40);
  };

  const finishDay = () => {
    if (!state.rolled?.quests?.length) { toast("Roll first!"); return; }
    const anyVerified = state.rolled.quests.some(q => q.done && !q.skipped);
    if (!anyVerified) { toast("Verify at least one quest to finish the day."); return; }

    const today = todayKey();
    if (state.lastFinishedDay === today) { toast("Already finished today."); return; }

    // streak: consecutive days
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    state.streak = state.lastFinishedDay === yesterday ? state.streak + 1 : 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.lastFinishedDay = today;
    state.tokens += 1;

    save();
    render();
    toast(`Day locked in. Streak <b>${state.streak}🔥</b> · +1 token`);
    burst(180);
  };

  // ---------- feed ----------
  const renderFeed = () => {
    const grid = $("#feed-grid");
    const mine = state.posts.map(p => ({ ...p, mine: true }));
    const all = [...mine, ...window.LIFE_RNG_SEED_POSTS];
    grid.innerHTML = all.map((p, i) => `
      <article class="post ${p.hot ? "hot" : ""} ${p.mine ? "new" : ""}" data-idx="${i}">
        <div class="post__head">
          <div class="post__av">${p.avatar}</div>
          <div>
            <div class="post__user">${escapeHtml(p.user)}</div>
            <div class="post__time">${p.mine ? "just now" : p.time} · ${p.tree}</div>
          </div>
        </div>
        <div class="post__quest">🎯 ${escapeHtml(p.quest)}</div>
        <div class="post__text">${escapeHtml(p.text)}</div>
        <div class="post__foot">
          <button class="post__btn" data-act="verify">✓ Verify · ${p.verifies}</button>
          <button class="post__btn" data-act="remix">🔁 Remix · ${p.remixes}</button>
          <button class="post__btn" data-act="respect">🫡 Respect</button>
        </div>
      </article>
    `).join("");

    grid.onclick = (e) => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const card = b.closest(".post");
      const act = b.dataset.act;
      if (act === "verify") {
        if (b.classList.contains("on")) return;
        b.classList.add("on");
        const num = b.textContent.match(/\d+/);
        if (num) b.innerHTML = `✓ Verified · ${parseInt(num[0],10)+1}`;
        burst(30);
      } else if (act === "remix") {
        const t = prompt("Your remix of this quest:");
        if (!t) return;
        toast(`Remix submitted: "${t.slice(0,30)}…"`);
        burst(20);
      } else if (act === "respect") {
        b.textContent = "🫡 Respected";
        b.classList.add("on");
      }
    };
  };

  const pushProofPost = (q, gained) => {
    const avatars = ["🐼","🦊","🦉","🐙","🐺","🐱","🦦","🐸","🐵","🐯"];
    state.posts.unshift({
      user: "you",
      avatar: avatars[Math.floor(Math.random()*avatars.length)],
      quest: q.t,
      tree: q.tree,
      time: "now",
      text: `Just verified. +${gained} XP. Streak ${state.streak}🔥`,
      verifies: 0,
      remixes: 0,
    });
    state.posts = state.posts.slice(0, 6);
    save();
  };

  // ---------- level up ----------
  const UNLOCKS = {
    3: "Re-roll Tokens",
    5: "Spicy Mode",
    7: "Boss Quests",
    10: "Profile Cosmetics",
    15: "Party Missions",
  };
  const showLevelUp = (lvl) => {
    $("#levelup-num").textContent = lvl;
    $("#levelup-title").textContent = titleForLevel(lvl);
    const unlock = UNLOCKS[lvl];
    $("#levelup-unlock").textContent = unlock ? `Unlocked: ${unlock}` : "Keep rolling for new unlocks.";
    $("#levelup").classList.add("on");
    burst(320);
  };
  $("#levelup-close")?.addEventListener("click", () => {
    $("#levelup").classList.remove("on");
  });

  // ---------- confetti / burst ----------
  const canvas = $("#fx");
  const ctx = canvas.getContext("2d");
  let particles = [];
  const resize = () => {
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
  };
  resize(); addEventListener("resize", resize);

  const COLORS = ["#ff3fa4","#2be3ff","#ffd54a","#9b5bff","#4bff9f","#ff7bc9"];
  const burst = (n = 80, x, y) => {
    const cx = (x ?? innerWidth / 2) * devicePixelRatio;
    const cy = (y ?? innerHeight * 0.38) * devicePixelRatio;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (4 + Math.random() * 10) * devicePixelRatio;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2 * devicePixelRatio,
        g: 0.3 * devicePixelRatio,
        life: 60 + Math.random() * 40,
        age: 0,
        size: (3 + Math.random() * 4) * devicePixelRatio,
        col: COLORS[(Math.random() * COLORS.length) | 0],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - .5) * .3,
      });
    }
  };
  const tick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles = particles.filter(p => {
      p.age++; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.col;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .6);
      ctx.restore();
      return p.age < p.life;
    });
    requestAnimationFrame(tick);
  };
  tick();

  // ---------- toast ----------
  let toastT;
  const toast = (html) => {
    const el = $("#toast");
    el.innerHTML = html;
    el.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove("on"), 2600);
  };

  // ---------- escape ----------
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  // ---------- keyboard ----------
  addEventListener("keydown", (e) => {
    if (e.target.matches("input,textarea")) return;
    if (e.key === "r" || e.key === "R") { doRoll(); }
    if (e.code === "Space") {
      const firstUndone = state.rolled?.quests?.find(q => !q.done);
      if (firstUndone) { e.preventDefault(); verifyQuest(firstUndone); }
    }
    if (e.key === "x" || e.key === "X") {
      const firstUndone = state.rolled?.quests?.find(q => !q.done);
      if (firstUndone) remixQuest(firstUndone);
    }
    if (e.key === "Escape") $("#levelup").classList.remove("on");
  });

  // ---------- wire ----------
  $("#roll-btn").addEventListener("click", doRoll);
  $("#reroll-btn").addEventListener("click", doReroll);
  $("#finish-day").addEventListener("click", finishDay);

  // ---------- ambient sparkle on scroll ----------
  let lastScroll = 0;
  addEventListener("scroll", () => {
    const now = performance.now();
    if (now - lastScroll < 700) return;
    lastScroll = now;
    if (Math.random() < .2) burst(6);
  }, { passive: true });

  // ---------- initial render ----------
  // If roll is from a previous day, wipe it so user rolls fresh
  if (state.rolled && state.rolled.date !== todayKey()) {
    state.rolled = null;
    save();
  }
  renderQuests();
  renderFeed();
  render();

  // little welcome
  setTimeout(() => {
    if (state.completed === 0) toast("Welcome. Hit <b>Roll My Day</b> or press <b>R</b>.");
  }, 800);
})();
