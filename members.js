/* ==========================================================================
   Kirari Art Club — 會員系統核心邏輯（members.js）
   --------------------------------------------------------------------------
   用法（瀏覽器）：
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>
     <script src="config.js"></script>
     <script src="members.js"></script>
     const members = KirariMembers.createMembers(KirariMembers.initSupabase());

   設計：所有資料存取都經注入嘅 Supabase client（createMembers 參數），
   推選／分組／導覽狀態等純邏輯抽成獨立 function，方便測試同重用。
   所有 async function 都回傳 { data, error }，唔會 throw（跟 supabase-js 風格）。
   ========================================================================== */
(function (global) {
  "use strict";

  /* ---------- 常數：興趣標籤（profile 多選 + workshop tags 共用同一套） ---------- */
  var INTERESTS = [
    { value: "collage",          en: "Collage",            ja: "コラージュ" },
    { value: "paper-craft",      en: "Paper craft",        ja: "ペーパークラフト" },
    { value: "wreath",           en: "Wreath making",      ja: "リース作り" },
    { value: "seasonal",         en: "Seasonal crafts",    ja: "季節のクラフト" },
    { value: "watercolour",      en: "Watercolour",        ja: "水彩" },
    { value: "drawing",          en: "Drawing",            ja: "ドローイング" },
    { value: "english-practice", en: "Practice English",   ja: "英語練習" },
    { value: "japanese-practice",en: "Practice Japanese",  ja: "日本語練習" },
    { value: "make-friends",     en: "Make friends",       ja: "友達作り" },
    { value: "relax",            en: "Relax & have fun",   ja: "気分転換" },
    { value: "handmade-experience", en: "Handmade experience", ja: "ものづくり体験" },
    { value: "cultural-exchange",   en: "Cultural exchange",   ja: "異文化交流" },
    { value: "language-practice",   en: "Language practice",   ja: "言語練習" }
  ];

  var ACTIVE_STATUSES = ["booked", "attended"];

  /* ======================================================================
     純邏輯（唔掂網絡／DOM，可獨立測試）
     ====================================================================== */

  /**
   * 推選邏輯（同 schema.sql 入面 recommended_workshops() 一致）：
   *  - 只推：已發布 + 未舉行 + 自己未報名嘅活動
   *  - 分數 = 活動 tags ∩ 會員 interests 嘅數量
   *  - 排序：分數高先，同分／冇興趣資料就快舉行先
   */
  function recommendWorkshops(profile, workshops, registrations, now, limit) {
    now = now ? new Date(now) : new Date();
    limit = typeof limit === "number" ? limit : 6;
    var interests = (profile && profile.interests) || [];
    var bookedIds = {};
    (registrations || []).forEach(function (r) {
      if (ACTIVE_STATUSES.indexOf(r.status) !== -1) bookedIds[r.workshop_id] = true;
    });
    var scored = (workshops || [])
      .filter(function (w) {
        return (w.status === undefined || w.status === "published") &&
               new Date(w.starts_at) > now &&
               !bookedIds[w.id];
      })
      .map(function (w) {
        var score = (w.tags || []).filter(function (t) {
          return interests.indexOf(t) !== -1;
        }).length;
        var copy = {};
        for (var k in w) copy[k] = w[k];
        copy.match_score = score;
        return copy;
      });
    scored.sort(function (a, b) {
      if (b.match_score !== a.match_score) return b.match_score - a.match_score;
      return new Date(a.starts_at) - new Date(b.starts_at);
    });
    return scored.slice(0, limit);
  }

  /**
   * 將報名記錄分「即將參加（upcoming）」同「過去記錄（past）」兩組，
   * 並 join 返活動資料。upcoming 按活動日期近→遠；past 按日期遠→近。
   */
  function splitRegistrations(registrations, workshopsById, now) {
    now = now ? new Date(now) : new Date();
    var upcoming = [], past = [];
    (registrations || []).forEach(function (r) {
      var w = workshopsById ? workshopsById[r.workshop_id] : null;
      var item = { registration: r, workshop: w || null };
      var start = w ? new Date(w.starts_at) : null;
      if (r.status === "booked" && start && start > now) upcoming.push(item);
      else past.push(item);
    });
    var byStart = function (dir) {
      return function (a, b) {
        var ta = a.workshop ? new Date(a.workshop.starts_at) : new Date(0);
        var tb = b.workshop ? new Date(b.workshop.starts_at) : new Date(0);
        return dir * (ta - tb);
      };
    };
    upcoming.sort(byStart(1));
    past.sort(byStart(-1));
    return { upcoming: upcoming, past: past };
  }

  /**
   * Header／menu 登入狀態模型（純 function，renderer 只係跟住畫）：
   * 未登入 → Log in / Sign up；登入後 → My Page / Log out。
   */
  function authNavModel(session, profile) {
    if (!session || !session.user) {
      return {
        loggedIn: false,
        hello: "",
        items: [
          { label: "Log in",  href: "auth.html",        primary: false },
          { label: "Sign up", href: "auth.html#signup", primary: true }
        ]
      };
    }
    var name = (profile && profile.full_name) || session.user.email || "";
    return {
      loggedIn: true,
      hello: name,
      items: [
        { label: "My Page", href: "mypage.html", primary: true },
        { label: "Log out", action: "logout",    primary: false }
      ]
    };
  }

  /** 簡單 profile 欄位驗證（回傳錯誤訊息陣列，空 = 合格） */
  function validateProfile(p) {
    var errs = [];
    if (!p) return ["profile is empty"];
    if (p.preferred_language &&
        ["english", "japanese", "both"].indexOf(p.preferred_language) === -1) {
      errs.push("preferred_language must be english / japanese / both");
    }
    if (p.photo_permission &&
        ["yes", "yes_no_face", "no"].indexOf(p.photo_permission) === -1) {
      errs.push("photo_permission must be yes / yes_no_face / no");
    }
    if (p.interests) {
      var valid = INTERESTS.map(function (i) { return i.value; });
      p.interests.forEach(function (t) {
        if (valid.indexOf(t) === -1) errs.push("unknown interest: " + t);
      });
    }
    return errs;
  }

  /* ======================================================================
     資料層（經注入嘅 Supabase client）
     ====================================================================== */
  function createMembers(client) {
    if (!client) throw new Error("createMembers: supabase client is required");

    function fail(error) { return { data: null, error: error }; }

    /* ---------- Auth ---------- */
    async function signUp(email, password) {
      var res = await client.auth.signUp({ email: email, password: password });
      if (res.error) return fail(res.error);
      // 若項目開咗「Confirm email」，session 會係 null —— 照樣回傳 user，
      // 由頁面提示去信箱確認；有 session 就即刻補開 profile。
      if (res.data && res.data.session) await ensureProfile();
      return res;
    }

    async function signIn(email, password) {
      var res = await client.auth.signInWithPassword({ email: email, password: password });
      if (res.error) return fail(res.error);
      await ensureProfile();
      return res;
    }

    async function signOut() {
      var res = await client.auth.signOut();
      return res.error ? fail(res.error) : { data: true, error: null };
    }

    async function getSession() {
      var res = await client.auth.getSession();
      return { data: (res.data && res.data.session) || null, error: res.error || null };
    }

    async function currentUser() {
      var s = await getSession();
      return s.data ? s.data.user : null;
    }

    /* ---------- Profile ---------- */
    // 註冊 trigger 會自動開 profile；呢度係雙保險（trigger 未行／舊帳號補開）
    async function ensureProfile() {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      var got = await getProfile();
      if (got.data) return got;
      var ins = await client.from("profiles").insert({ id: user.id });
      if (ins.error) {
        // 可能係 trigger 啱啱開咗（race）—— 再讀一次
        var again = await getProfile();
        if (again.data) return again;
        return fail(ins.error);
      }
      return getProfile();
    }

    async function getProfile() {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      var res = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (res.error) return fail(res.error);
      return { data: res.data || null, error: null };
    }

    async function updateProfile(patch) {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      var clean = {};
      ["full_name", "phone", "instagram", "from_place",
       "interests", "preferred_language", "photo_permission"].forEach(function (k) {
        if (patch[k] !== undefined) clean[k] = patch[k];
      });
      var errs = validateProfile(clean);
      if (errs.length) return fail(new Error(errs.join("; ")));
      var res = await client.from("profiles").update(clean).eq("id", user.id);
      if (res.error) return fail(res.error);
      return getProfile();
    }

    /* ---------- Workshops ---------- */
    async function listWorkshops() {
      var res = await client.from("workshops")
        .select("*").eq("status", "published")
        .order("starts_at", { ascending: true });
      return res.error ? fail(res.error) : { data: res.data || [], error: null };
    }

    async function getWorkshopBySlug(slug) {
      var res = await client.from("workshops")
        .select("*").eq("slug", slug).maybeSingle();
      if (res.error) return fail(res.error);
      return { data: res.data || null, error: null };
    }

    /* ---------- Registrations ---------- */
    async function listMyRegistrations() {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      var res = await client.from("registrations")
        .select("*").eq("user_id", user.id)
        .order("created_at", { ascending: false });
      return res.error ? fail(res.error) : { data: res.data || [], error: null };
    }

    async function createRegistration(workshopId, partySize) {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      // 先查有冇有效報名（前端提示用；DB 嘅 partial unique index 係最後防線）
      var existing = await client.from("registrations")
        .select("*").eq("user_id", user.id).eq("workshop_id", workshopId);
      if (!existing.error) {
        var dup = (existing.data || []).some(function (r) {
          return ACTIVE_STATUSES.indexOf(r.status) !== -1;
        });
        if (dup) return fail(new Error("already_booked"));
      }
      var res = await client.from("registrations").insert({
        user_id: user.id,
        workshop_id: workshopId,
        party_size: partySize || 1,
        status: "booked"
      });
      if (res.error) {
        if (res.error.code === "23505") return fail(new Error("already_booked"));
        return fail(res.error);
      }
      return { data: true, error: null };
    }

    async function cancelRegistration(registrationId) {
      var user = await currentUser();
      if (!user) return fail(new Error("not signed in"));
      var res = await client.from("registrations")
        .update({ status: "cancelled" }).eq("id", registrationId);
      return res.error ? fail(res.error) : { data: true, error: null };
    }

    /* ---------- My Page 一次過攞齊 ---------- */
    async function loadMyPage(now) {
      var prof = await getProfile();
      if (prof.error) return prof;
      var regs = await listMyRegistrations();
      if (regs.error) return regs;
      var workshops = await listWorkshops();
      if (workshops.error) return workshops;
      var byId = {};
      workshops.data.forEach(function (w) { byId[w.id] = w; });
      // 已取消／過去活動可能唔喺 published 清單入面，補撈返缺失嘅活動資料
      var missing = regs.data
        .map(function (r) { return r.workshop_id; })
        .filter(function (id) { return !byId[id]; });
      if (missing.length) {
        var extra = await client.from("workshops").select("*").in("id", missing);
        if (!extra.error) (extra.data || []).forEach(function (w) { byId[w.id] = w; });
      }
      var split = splitRegistrations(regs.data, byId, now);
      return {
        data: {
          profile: prof.data,
          upcoming: split.upcoming,
          past: split.past,
          recommended: recommendWorkshops(prof.data, workshops.data, regs.data, now, 6)
        },
        error: null
      };
    }

    return {
      signUp: signUp,
      signIn: signIn,
      signOut: signOut,
      getSession: getSession,
      currentUser: currentUser,
      ensureProfile: ensureProfile,
      getProfile: getProfile,
      updateProfile: updateProfile,
      listWorkshops: listWorkshops,
      getWorkshopBySlug: getWorkshopBySlug,
      listMyRegistrations: listMyRegistrations,
      createRegistration: createRegistration,
      cancelRegistration: cancelRegistration,
      loadMyPage: loadMyPage
    };
  }

  /* ======================================================================
     瀏覽器膠水（Node 測試環境會自動跳過）
     ====================================================================== */
  function initSupabase() {
    if (typeof window === "undefined") return null;
    var cfg = window.KIRARI_CONFIG || {};
    if (!window.supabase || !cfg.SUPABASE_URL || cfg.SUPABASE_URL.indexOf("YOUR_") === 0) {
      if (window.console) console.warn("[KirariMembers] config.js 未填 SUPABASE_URL／ANON_KEY，會員功能未啟用。");
      return null;
    }
    return window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  }

  /** 將登入狀態畫入指定元素（主站 header／menu 掛一個 <div id="km-authnav"> 就得） */
  async function mountAuthNav(el, members) {
    if (!el || !members) return;
    async function render() {
      var s = await members.getSession();
      var prof = s.data ? await members.getProfile() : { data: null };
      var model = authNavModel(s.data, prof.data);
      el.innerHTML = "";
      var box = document.createElement("div");
      box.className = "km-authnav";
      if (model.loggedIn && model.hello) {
        var hello = document.createElement("span");
        hello.className = "km-hello";
        hello.textContent = model.hello;
        box.appendChild(hello);
      }
      model.items.forEach(function (item) {
        var node;
        if (item.action === "logout") {
          node = document.createElement("button");
          node.type = "button";
          node.addEventListener("click", async function () {
            await members.signOut();
            window.location.href = "index.html";
          });
        } else {
          node = document.createElement("a");
          node.href = item.href;
        }
        node.textContent = item.label;
        if (item.primary) node.className = "primary";
        box.appendChild(node);
      });
      el.appendChild(box);
    }
    await render();
    var client = members && members.__client;
    if (client && client.auth && client.auth.onAuthStateChange) {
      client.auth.onAuthStateChange(function () { render(); });
    }
    return render;
  }

  var api = {
    INTERESTS: INTERESTS,
    ACTIVE_STATUSES: ACTIVE_STATUSES,
    recommendWorkshops: recommendWorkshops,
    splitRegistrations: splitRegistrations,
    authNavModel: authNavModel,
    validateProfile: validateProfile,
    createMembers: function (client) {
      var m = createMembers(client);
      m.__client = client; // 俾 mountAuthNav 訂閱 auth 變化用
      return m;
    },
    initSupabase: initSupabase,
    mountAuthNav: mountAuthNav
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.KirariMembers = api;
})(typeof window !== "undefined" ? window : globalThis);
