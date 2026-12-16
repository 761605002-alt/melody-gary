/* Travel Journal v6 · global search, quick capture, timeline, review, archive and data management */
(function () {
  "use strict";
  if (!window.TJ) return;
  var TJ = window.TJ;
  var H = TJ.helpers;
  var el = H.el, esc = H.esc;
  var $ = function (s) { return document.querySelector(s); };

  var SEARCH_GROUPS = [
    { key: "trips", label: "旅行", icon: "✈" },
    { key: "itinerary", label: "每日行程", icon: "◷" },
    { key: "places", label: "地点", icon: "⌖" },
    { key: "expenses", label: "账单", icon: "¥" },
    { key: "bookings", label: "预订", icon: "▤" },
    { key: "diary", label: "旅行日记", icon: "✎" },
    { key: "photos", label: "照片", icon: "▣" },
    { key: "timeline", label: "时间轴事件", icon: "❖" },
    { key: "notes", label: "旅行备注", icon: "✦" }
  ];
  var GROUP_BY_KEY = {};
  SEARCH_GROUPS.forEach(function (g) { GROUP_BY_KEY[g.key] = g; });
  var TIMELINE_KINDS = {
    arrival: { label: "抵达" }, departure: { label: "出发" }, transport: { label: "交通" }, hotel: { label: "住宿" },
    food: { label: "餐饮" }, attraction: { label: "景点" }, event: { label: "事件" }, note: { label: "备注" },
    itinerary: { label: "行程" }, expense: { label: "账单" }, photo: { label: "照片" }, diary: { label: "日记" },
    booking: { label: "预订" }, trip: { label: "旅行边界" }, other: { label: "其他" }
  };

  var searchState = { q: "", type: "all", tripUuid: "all", year: "all", from: "", to: "", limits: {} };
  var searchCache = { rev: null, items: [] };
  var timelineCache = { rev: null, map: {} };
  var archiveYear = null;
  var archiveCache = { rev: null, year: null, data: null };
  var quickDefaultTrip = null;

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function parseDateStr(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return null;
    var p = String(s).split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDays(dateStr, n) {
    var d = parseDateStr(dateStr);
    if (!d) return "";
    d.setDate(d.getDate() + n);
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function dateDiff(a, b) {
    var da = parseDateStr(a), db = parseDateStr(b);
    if (!da || !db) return null;
    return Math.round((Date.UTC(da.getFullYear(), da.getMonth(), da.getDate()) - Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())) / 86400000);
  }
  function yearOf(s) { return s && /^\d{4}/.test(String(s)) ? String(s).slice(0, 4) : ""; }
  function fmtDate(s) { return s ? String(s).slice(0, 4) + "." + String(s).slice(5, 7) + "." + String(s).slice(8, 10) : "日期未定"; }
  function fmtDateLong(s) { return s ? Number(String(s).slice(0, 4)) + "年" + Number(String(s).slice(5, 7)) + "月" + Number(String(s).slice(8, 10)) + "日" : "日期未定"; }
  function fmtTime(ms) {
    if (!ms) return "—";
    var d = new Date(ms);
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2) + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function money(v, cur) { return H.money(v, cur || "CNY"); }
  function byUuid(arr, uuid) { return (arr || []).find(function (x) { return x.uuid === uuid; }); }
  function tripBy(uuid) { return byUuid(TJ.state.trips, uuid); }
  function rows(store, tripUuid) { return (TJ.state[store] || []).filter(function (x) { return x.trip_uuid === tripUuid; }); }
  function userTripsSorted() {
    var active = window.TJPlan && TJPlan.activeTrip ? TJPlan.activeTrip() : null;
    var list = (TJ.state.trips || []).slice();
    list.sort(function (a, b) {
      if (active && a.uuid === active.uuid) return -1;
      if (active && b.uuid === active.uuid) return 1;
      return String(b.start_date || "").localeCompare(String(a.start_date || ""));
    });
    return list;
  }
  function hash32(str) {
    var s = String(str || ""), h1 = 0x811c9dc5, h2 = 0x9e3779b9;
    for (var i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i); h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= s.charCodeAt(i + 17); h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    function hex8(v) { return ("00000000" + (v >>> 0).toString(16)).slice(-8); }
    return hex8(h1) + hex8(h2) + hex8(h1 ^ h2) + hex8((h1 + h2) >>> 0);
  }
  function refreshAll() {
    if (window.TJ_V6_REFRESH) {
      try { window.TJ_V6_REFRESH(); } catch (e) {}
    }
  }
  function scheduleRefresh() { setTimeout(refreshAll, 0); }
  function toast(msg) { if (window.TJPlan && TJPlan.toast) TJPlan.toast(msg); }
  function makeField(label, control, hint) {
    var lab = document.createElement("label");
    lab.className = "tp-field v6-field";
    if (label) lab.appendChild(el("span", "", label));
    lab.appendChild(control);
    if (hint) lab.appendChild(el("small", "tp-help", hint));
    return lab;
  }
  function formInput(name, type, value, placeholder, extra) {
    var i = document.createElement("input");
    i.name = name; i.type = type || "text"; i.value = value == null ? "" : value;
    if (placeholder) i.placeholder = placeholder;
    Object.keys(extra || {}).forEach(function (k) { i.setAttribute(k, extra[k]); });
    return i;
  }
  function formTextarea(name, value, placeholder, rowsN) {
    var t = document.createElement("textarea");
    t.name = name; t.rows = rowsN || 3; t.value = value == null ? "" : value;
    if (placeholder) t.placeholder = placeholder;
    return t;
  }
  function formSelect(name, choices, value, blank) {
    var s = document.createElement("select"); s.name = name;
    if (blank != null) {
      var b = document.createElement("option"); b.value = ""; b.textContent = blank; s.appendChild(b);
    }
    (choices || []).forEach(function (c) {
      var o = document.createElement("option");
      o.value = Array.isArray(c) ? c[0] : c;
      o.textContent = Array.isArray(c) ? c[1] : c;
      s.appendChild(o);
    });
    if (value != null) s.value = value;
    return s;
  }
  function formValue(form, name) { var x = form.elements.namedItem(name); return x ? x.value : ""; }
  function trimText(v) { return String(v == null ? "" : v).trim(); }
  function weekdayOf(dateStr) {
    var d = parseDateStr(dateStr);
    return d ? ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()] : "";
  }
  function timeMinutes(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : 9999;
  }
  function excerpt(text, max) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) + "…" : s;
  }
  function badge(text, cls) { return el("span", "tp-badge" + (cls ? " " + cls : ""), text); }

  /* ---------- local metadata helpers ---------- */
  function saveNewRow(store, row, successMessage) {
    var now = H.now();
    if (!row.uuid) row.uuid = H.hex32();
    if (!row.created_at) row.created_at = now;
    row.updated_at = now; row.t = now;
    return TJ.put(store, row).then(function () {
      var list = TJ.state[store] || (TJ.state[store] = []);
      var idx = list.findIndex(function (x) { return x.uuid === row.uuid; });
      if (idx >= 0) list[idx] = row; else list.push(row);
      if (successMessage) toast(successMessage);
      return row;
    });
  }
  function removeNewRow(store, kind, row, successMessage) {
    var tb = { kind: kind, uuid: row.uuid, trip_uuid: row.trip_uuid || null, t: H.now() };
    return TJ.del(store, row.uuid).then(function () {
      TJ.state[store] = (TJ.state[store] || []).filter(function (x) { return x.uuid !== row.uuid; });
      return TJ.put("tombstones", tb);
    }).then(function () {
      TJ.state.tombstones = TJ.state.tombstones || [];
      TJ.state.tombstones.push(tb);
      if (successMessage) toast(successMessage);
    });
  }

  /* ---------- global search ---------- */
  function searchItem(type, data) {
    return Object.assign({ type: type, group: type, searchText: "", body: "", meta: "" }, data);
  }
  function buildSearchIndex() {
    if (searchCache.rev === TJ.rev) return searchCache.items;
    var items = [];
    var trips = TJ.state.trips || [];
    var placeMap = {}, itineraryMap = {}, expenseMap = {};
    (TJ.state.places || []).forEach(function (p) { placeMap[p.uuid] = p; });
    (TJ.state.itinerary_items || []).forEach(function (x) { itineraryMap[x.uuid] = x; });
    (TJ.state.expenses || []).forEach(function (e) { expenseMap[e.uuid] = e; });
    function add(type, trip, title, body, meta, date, tab, focus, extra) {
      var g = GROUP_BY_KEY[type] || { label: type };
      var item = searchItem(type, Object.assign({
        uuid: (extra && extra.uuid) || "", tripUuid: trip ? trip.uuid : "", tripTitle: trip ? (trip.title || "未命名旅行") : "",
        title: title || "未命名内容", body: body || "", meta: meta || "", date: date || "",
        year: yearOf(date || (trip && (trip.start_date || trip.end_date))), tab: tab || "overview",
        focus: focus || null, groupLabel: g.label
      }, extra || {}));
      item.searchText = [item.title, item.body, item.meta].filter(Boolean).join(" ").toLowerCase();
      items.push(item);
    }
    trips.forEach(function (t) {
      add("trips", t, t.title || "未命名旅行", [t.city, t.country, t.summary, t.notes, (window.TJPlan ? TJPlan.statusLabel(TJPlan.tripStage(t)) : "")].filter(Boolean).join(" · "),
        [t.country, t.city, fmtDate(t.start_date) + (t.end_date ? " — " + fmtDate(t.end_date) : "")].filter(Boolean).join(" · "),
        t.start_date || t.end_date || "", "overview", null, { uuid: t.uuid, tab: "overview" });
    });
    (TJ.state.itinerary_items || []).forEach(function (x) {
      var trip = tripBy(x.trip_uuid); if (!trip) return;
      var place = x.place_uuid ? placeMap[x.place_uuid] : null;
      var stateLabel = (TJPlan && TJPlan.ITIN_STATE[x.state]) || (x.kind === "extra" ? "临时实际" : "计划");
      add("itinerary", trip, x.title || "未命名行程",
        [x.location_name, x.address, x.description, x.notes, x.actual_location_name, x.actual_transport, x.actual_note, stateLabel].filter(Boolean).join(" · "),
        [fmtDate(x.date || x.actual_date), x.start_time, place ? place.name : ""].filter(Boolean).join(" · "),
        x.actual_date || x.date || trip.start_date || "", "itinerary", { uuid: x.uuid, date: x.actual_date || x.date || "" },
        { uuid: x.uuid, kind: x.kind || "plan" });
    });
    (TJ.state.places || []).forEach(function (p) {
      var trip = tripBy(p.trip_uuid); if (!trip) return;
      var planned = (window.TJPlan && TJPlan.placePlannedDate) ? TJPlan.placePlannedDate(p, trip.uuid) : "";
      add("places", trip, p.name || "未命名地点",
        [p.address, p.description, p.notes, p.opening_hours, (window.TJPlan && TJPlan.PLACE_TYPES[p.type]) || p.type].filter(Boolean).join(" · "),
        [p.address, planned ? "计划 " + fmtDate(planned) : ""].filter(Boolean).join(" · "),
        planned || (p.visited ? (trip.start_date || "") : (trip.start_date || "")), "places", { uuid: p.uuid });
    });
    (TJ.state.expenses || []).forEach(function (e) {
      var trip = tripBy(e.trip_uuid); if (!trip) return;
      var pl = e.place_uuid ? placeMap[e.place_uuid] : null;
      var it = e.itinerary_uuid ? itineraryMap[e.itinerary_uuid] : null;
      var cat = (window.TJPlan && TJPlan.BUDGET_CATS && H.CATS[e.category]) || H.CATS[e.category] || "其他";
      add("expenses", trip, e.title || cat,
        [e.note, e.subcategory, cat, pl ? pl.name : "", it ? it.title : "", e.payment_method ? (H.PAYMENTS[e.payment_method] || e.payment_method) : ""].filter(Boolean).join(" · "),
        [fmtDate(e.spent_on), e.spent_time, money(e.amount_minor, trip.currency || "CNY")].filter(Boolean).join(" · "),
        e.spent_on || "", "budget", { uuid: e.uuid });
    });
    (TJ.state.bookings || []).forEach(function (b) {
      var trip = tripBy(b.trip_uuid); if (!trip) return;
      var pl = b.place_uuid ? placeMap[b.place_uuid] : null;
      var it = b.itinerary_uuid ? itineraryMap[b.itinerary_uuid] : null;
      var typeLabel = (window.TJPlan && TJPlan.BOOKING_TYPES[b.type]) || b.type || "预订";
      var statusLabel = (window.TJPlan && TJPlan.BOOKING_STATUS[b.status]) || b.status || "";
      add("bookings", trip, b.name || "未命名预订",
        [b.location, b.address, b.notes, b.platform, b.order_no, typeLabel, statusLabel, pl ? pl.name : "", it ? it.title : ""].filter(Boolean).join(" · "),
        [fmtDate(b.use_date || b.booking_date || b.payment_due_date), statusLabel].filter(Boolean).join(" · "),
        b.use_date || b.booking_date || b.payment_due_date || "", "bookings", { uuid: b.uuid });
    });
    (TJ.state.diary_entries || []).forEach(function (d) {
      var trip = tripBy(d.trip_uuid); if (!trip) return;
      add("diary", trip, d.title || "旅行日记",
        [d.highlight, d.summary, d.text, d.mood].filter(Boolean).join(" · "),
        [fmtDate(d.date), d.mood || ""].filter(Boolean).join(" · "),
        d.date || "", "diary", { uuid: d.uuid });
    });
    (TJ.state.photos || []).forEach(function (p) {
      var trip = tripBy(p.trip_uuid); if (!trip) return;
      var pl = p.place_uuid ? placeMap[p.place_uuid] : null;
      var it = p.itinerary_uuid ? itineraryMap[p.itinerary_uuid] : null;
      var diary = p.diary_uuid ? byUuid(TJ.state.diary_entries, p.diary_uuid) : null;
      add("photos", trip, p.caption || "旅行照片",
        [p.caption, p.notes, p.filename, pl ? pl.name : "", it ? it.title : "", diary ? diary.title : ""].filter(Boolean).join(" · "),
        [fmtDate(p.day), pl ? pl.name : ""].filter(Boolean).join(" · "),
        p.day || trip.start_date || "", "photos", { uuid: p.uuid, date: p.day || "" }, { uuid: p.uuid });
    });
    (TJ.state.timeline_events || []).forEach(function (ev) {
      var trip = tripBy(ev.trip_uuid); if (!trip) return;
      var kindLabel = TIMELINE_KINDS[ev.event_kind] && TIMELINE_KINDS[ev.event_kind].label || "事件";
      add("timeline", trip, ev.title || "时间轴事件",
        [ev.description, ev.location_name, kindLabel, ev.mode === "plan" ? "计划" : "实际"].filter(Boolean).join(" · "),
        [fmtDate(ev.date), ev.time, kindLabel].filter(Boolean).join(" · "),
        ev.date || "", "timeline", { uuid: ev.uuid, date: ev.date || "" }, { uuid: ev.uuid });
    });
    (TJ.state.travel_notes || []).forEach(function (note) {
      var trip = tripBy(note.trip_uuid); if (!trip) return;
      var title = String(note.text || "").split(/\r?\n/)[0].slice(0, 50) || "旅行备注";
      add("notes", trip, title, note.text || "",
        [fmtDate(note.date), note.time].filter(Boolean).join(" · "),
        note.date || "", "timeline", { uuid: note.uuid, date: note.date || "" }, { uuid: note.uuid });
    });
    searchCache = { rev: TJ.rev, items: items };
    return items;
  }
  function hasSearchFilters() {
    return searchState.type !== "all" || searchState.tripUuid !== "all" || searchState.year !== "all" || !!searchState.from || !!searchState.to;
  }
  function filterSearchItems() {
    var items = buildSearchIndex();
    var terms = searchState.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length && !hasSearchFilters()) return { items: [], terms: terms, prompt: true };
    var out = items.filter(function (it) {
      if (searchState.type !== "all" && it.type !== searchState.type) return false;
      if (searchState.tripUuid !== "all" && it.tripUuid !== searchState.tripUuid) return false;
      if (searchState.year !== "all" && it.year !== searchState.year) return false;
      if (searchState.from && (!it.date || it.date < searchState.from)) return false;
      if (searchState.to && (!it.date || it.date > searchState.to)) return false;
      for (var i = 0; i < terms.length; i++) if (it.searchText.indexOf(terms[i]) < 0) return false;
      return true;
    });
    out.sort(function (a, b) {
      if (a.type === "trips" && b.type !== "trips") return -1;
      if (b.type === "trips" && a.type !== "trips") return 1;
      if (a.date !== b.date) return String(b.date || "").localeCompare(String(a.date || ""));
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
    return { items: out, terms: terms, prompt: false };
  }
  function snippet(text, terms, max) {
    var s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    var lower = s.toLowerCase();
    var at = -1;
    (terms || []).some(function (t) { at = lower.indexOf(t); return at >= 0; });
    if (at > max - 20) s = "…" + s.slice(Math.max(0, at - 24));
    return s.length > max ? s.slice(0, max) + "…" : s;
  }
  function resultCard(item, terms) {
    var b = el("button", "v6-result");
    b.type = "button";
    b.appendChild(el("span", "v6-result-icon", (GROUP_BY_KEY[item.type] && GROUP_BY_KEY[item.type].icon) || "•"));
    var main = el("span", "v6-result-main");
    var top = el("span", "v6-result-top");
    top.appendChild(el("strong", "", item.title));
    top.appendChild(el("span", "v6-result-trip", item.tripTitle || ""));
    main.appendChild(top);
    var body = snippet(item.body, terms, 150);
    if (body) main.appendChild(el("span", "v6-result-snippet", body));
    var meta = [];
    if (item.date) meta.push(fmtDate(item.date));
    if (item.meta) meta.push(item.meta);
    if (meta.length) main.appendChild(el("span", "v6-result-meta", meta.filter(Boolean).join(" · ")));
    b.appendChild(main);
    b.addEventListener("click", function () { openSearchResult(item); });
    return b;
  }
  function openSearchResult(item) {
    if (!item) return;
    if (item.type === "trips") { openTripAt(item.uuid, "overview", null); return; }
    openTripAt(item.tripUuid, item.tab, item.focus || null);
  }
  function openTripAt(tripUuid, tab, focus) {
    if (!tripUuid || !tripBy(tripUuid)) { toast("这段旅行已经不存在"); return; }
    tab = tab || "overview";
    if (TJ.isDesktop && window.TJ_DESKTOP_NAV) {
      window.TJ_DESKTOP_NAV.navigate("detail", { tripUuid: tripUuid, tab: tab, focus: focus });
    } else if (window.TJ_MOBILE_NAV) {
      window.TJ_MOBILE_NAV.openDetail(tripUuid, false, null, tab, focus || null);
    }
  }
  function setSearchQuery(q) {
    searchState.q = String(q == null ? "" : q);
    searchState.limits = {};
  }
  function yearOptions() {
    var set = {}, years = [];
    (TJ.state.trips || []).forEach(function (t) {
      [yearOf(t.start_date), yearOf(t.end_date)].forEach(function (y) { if (y) set[y] = true; });
    });
    (TJ.state.expenses || []).forEach(function (e) { var y = yearOf(e.spent_on); if (y) set[y] = true; });
    (TJ.state.diary_entries || []).forEach(function (d) { var y = yearOf(d.date); if (y) set[y] = true; });
    years = Object.keys(set).sort().reverse();
    return years;
  }
  function renderSearchPage(container, desktop) {
    container.innerHTML = "";
    var page = el("div", "v6-page v6-search-page");
    var hero = el("section", "v6-hero v6-hero-search");
    var hi = el("div", "v6-hero-inner");
    hi.appendChild(el("p", "v6-eyebrow", "SEARCH THE ARCHIVE"));
    hi.appendChild(el("h1", "", "搜索旅行档案"));
    hi.appendChild(el("p", "v6-hero-lead", "旅行、行程、地点、账单、预订、日记和照片说明，都在这里。"));
    hero.appendChild(hi); page.appendChild(hero);
    var body = el("div", "v6-body");
    var searchBar = el("div", "v6-search-bar");
    var input = document.createElement("input");
    input.type = "search"; input.className = "v6-search-input"; input.value = searchState.q;
    input.placeholder = "搜索旅行、城市、地点、账单、日记、照片说明…"; input.setAttribute("aria-label", "搜索旅行档案");
    searchBar.appendChild(input);
    body.appendChild(searchBar);
    var filters = el("div", "v6-search-filters");
    var typeSel = formSelect("search-type", [["all", "全部类型"]].concat(SEARCH_GROUPS.map(function (g) { return [g.key, g.label]; })), searchState.type);
    var tripSel = formSelect("search-trip", [["all", "全部旅行"]].concat((TJ.state.trips || []).map(function (t) { return [t.uuid, t.title || "未命名旅行"]; })), searchState.tripUuid);
    var years = yearOptions();
    var yearSel = formSelect("search-year", [["all", "全部年份"]].concat(years.map(function (y) { return [y, y + " 年"]; })), searchState.year);
    var fromInput = formInput("search-from", "date", searchState.from, "", { "aria-label": "开始日期" });
    var toInput = formInput("search-to", "date", searchState.to, "", { "aria-label": "结束日期" });
    filters.appendChild(makeField("类型", typeSel));
    filters.appendChild(makeField("旅行", tripSel));
    filters.appendChild(makeField("年份", yearSel));
    filters.appendChild(makeField("从", fromInput));
    filters.appendChild(makeField("到", toInput));
    var clearBtn = el("button", "v6-clear-filters", "清除筛选");
    clearBtn.type = "button";
    filters.appendChild(makeField(" ", clearBtn));
    body.appendChild(filters);
    var summary = el("div", "v6-search-summary");
    body.appendChild(summary);
    var results = el("div", "v6-search-results");
    body.appendChild(results);
    page.appendChild(body); container.appendChild(page);

    var timer = null;
    function update() {
      searchState.q = input.value;
      searchState.type = typeSel.value;
      searchState.tripUuid = tripSel.value;
      searchState.year = yearSel.value;
      searchState.from = fromInput.value;
      searchState.to = toInput.value;
      searchState.limits = {};
      renderResults();
    }
    function renderResults() {
      var found = filterSearchItems();
      summary.innerHTML = "";
      results.innerHTML = "";
      if (found.prompt) {
        summary.appendChild(el("p", "v6-small-note", "输入关键词，或选择一个旅行 / 年份 / 类型开始搜索。"));
        results.appendChild(emptySearch("让旧旅行重新被找到", "例如：京都、酒店、拉面、机场、2024。搜索结果只读取本地文字，不会读取照片原始文件。"));
        return;
      }
      if (!found.items.length) {
        summary.appendChild(el("p", "v6-small-note", "没有找到匹配的内容。"));
        results.appendChild(emptySearch("没有找到结果", "换一个关键词，或放宽类型、旅行、年份、日期筛选。"));
        return;
      }
      summary.appendChild(el("p", "v6-small-note", "找到 " + found.items.length + " 条结果" + (searchState.q ? " · 关键词「" + searchState.q + "」" : "")));
      var groups = {};
      found.items.forEach(function (it) { (groups[it.type] = groups[it.type] || []).push(it); });
      SEARCH_GROUPS.forEach(function (g) {
        var list = groups[g.key]; if (!list || !list.length) return;
        var box = el("section", "v6-result-group");
        var head = el("div", "v6-result-group-head");
        head.appendChild(el("h2", "", g.icon + " " + g.label));
        head.appendChild(el("span", "v6-result-count", list.length + " 条"));
        box.appendChild(head);
        var limit = Number(searchState.limits[g.key]) || 8;
        list.slice(0, limit).forEach(function (it) { box.appendChild(resultCard(it, found.terms)); });
        if (list.length > limit) {
          var more = el("button", "v6-loadmore", "显示更多" + g.label + "（" + (list.length - limit) + "）");
          more.type = "button";
          more.addEventListener("click", function () {
            searchState.limits[g.key] = limit + 8;
            renderResults();
          });
          box.appendChild(more);
        }
        results.appendChild(box);
      });
    }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(update, 220);
    });
    [typeSel, tripSel, yearSel, fromInput, toInput].forEach(function (n) { n.addEventListener("change", update); });
    clearBtn.addEventListener("click", function () {
      searchState = { q: "", type: "all", tripUuid: "all", year: "all", from: "", to: "", limits: {} };
      input.value = ""; typeSel.value = "all"; tripSel.value = "all"; yearSel.value = "all"; fromInput.value = ""; toInput.value = "";
      renderResults();
    });
    if (desktop) { var navInput = $("#navSearchInput"); if (navInput) navInput.value = searchState.q; }
    renderResults();
    if (searchState.q) setTimeout(function () { try { input.focus(); input.select(); } catch (e) {} }, 30);
  }
  function emptySearch(title, text) {
    var box = el("div", "v6-empty");
    box.appendChild(el("div", "v6-empty-icon", "⌕"));
    box.appendChild(el("h3", "", title));
    box.appendChild(el("p", "", text));
    return box;
  }

  /* ---------- quick capture ---------- */
  function openQuickRecordCenter() {
    if (!window.TJShare) { toast("共享组件尚未加载"); return; }
    var trips = userTripsSorted();
    var active = window.TJPlan && TJPlan.activeTrip ? TJPlan.activeTrip() : trips[0];
    var chosen = (quickDefaultTrip && byUuid(trips, quickDefaultTrip)) || active || trips[0] || null;
    var body = el("div", "v6-quick-center");
    if (!trips.length) {
      body.appendChild(el("p", "v6-quick-empty", "先创建一段旅行，快速记录会自动关联到它。"));
      var newBtn = el("button", "v6-quick-new", "＋ 创建第一段旅行");
      newBtn.type = "button";
      newBtn.addEventListener("click", function () {
        if (window.TJShare) TJShare.closeDialog(true);
        if (window.TJ_NEW_TRIP) window.TJ_NEW_TRIP();
      });
      body.appendChild(newBtn);
      TJShare.openDialog({ title: "快速记录", body: body, actions: [{ label: "取消", onClick: function () { TJShare.closeDialog(); } }], sheet: !TJ.isDesktop, wide: false });
      return;
    }
    var top = el("div", "v6-quick-top");
    top.appendChild(el("p", "v6-small-note", "自动关联当前旅行，也可以切换。"));
    var tripSel = formSelect("quick-trip", trips.map(function (t) {
      return [t.uuid, (t.title || "未命名旅行") + (t.country || t.city ? " · " + [t.country, t.city].filter(Boolean).join(" ") : "")];
    }), chosen ? chosen.uuid : "");
    top.appendChild(makeField("关联旅行", tripSel));
    body.appendChild(top);
    var tiles = el("div", "v6-quick-tiles");
    function currentTrip() { return byUuid(TJ.state.trips, tripSel.value) || chosen; }
    function closeAnd(fn) {
      quickDefaultTrip = tripSel.value;
      TJShare.closeDialog(true);
      setTimeout(fn, 10);
    }
    function afterSave() {
      scheduleRefresh();
    }
    function tile(label, desc, symbol, handler) {
      var b = el("button", "v6-quick-tile");
      b.type = "button";
      b.appendChild(el("span", "v6-quick-symbol", symbol));
      var txt = el("span", "v6-quick-text");
      txt.appendChild(el("strong", "", label));
      txt.appendChild(el("small", "", desc));
      b.appendChild(txt);
      b.addEventListener("click", handler);
      tiles.appendChild(b);
    }
    tile("记一笔消费", "金额、分类、地点、支付方式", "¥", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { TJPlan.openExpenseDialog(t, null, { onSaved: afterSave }); });
    });
    tile("添加地点", "景点、餐厅、酒店或想去的地方", "⌖", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () {
        TJPlan.openPlaceForm(t, null, { onSaved: function (place) {
          afterSave();
          setTimeout(function () {
            if (place && confirm("地点已保存。要把它加入某一天的行程吗？")) {
              TJPlan.openItineraryForm(t, null, { place: place, date: t.start_date || todayStr(), kind: "plan", onSaved: afterSave });
            }
          }, 60);
        } });
      });
    });
    tile("添加临时行程", "实际发生的临时活动，不覆盖原计划", "◷", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { TJPlan.openItineraryForm(t, null, { kind: "extra", date: todayStr(), onSaved: afterSave }); });
    });
    tile("添加照片", "可多选，补充说明和关联", "▣", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { TJPlan.openPhotoUploadDialog(t, { onSaved: afterSave }); });
    });
    tile("写旅行日记", "文字和照片一起记下", "✎", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { TJPlan.openDiaryForm(t, null, { date: todayStr(), onSaved: afterSave }); });
    });
    tile("添加旅行备注", "只写一两句话，稍后再整理", "✦", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { openTravelNoteForm(t, null, { onSaved: afterSave }); });
    });
    tile("添加预订信息", "酒店、机票、火车、门票", "▤", function () {
      var t = currentTrip(); if (!t) return;
      closeAnd(function () { TJPlan.openBookingForm(t, null, { onSaved: afterSave }); });
    });
    body.appendChild(tiles);
    TJShare.openDialog({ title: "快速记录", body: body, wide: !TJ.isDesktop, sheet: !TJ.isDesktop, actions: [{ label: "取消", onClick: function () { TJShare.closeDialog(); } }] });
  }

  /* ---------- quick travel note form ---------- */
  function openTravelNoteForm(trip, note, opts) {
    opts = opts || {};
    var existing = note || null;
    var form = el("form", "tp-form");
    form.appendChild(makeField("日期 *", formInput("date", "date", existing ? existing.date || todayStr() : todayStr(), "", { required: "required" })));
    form.appendChild(makeField("时间（可选）", formInput("time", "time", existing ? existing.time || "" : "")));
    form.appendChild(makeField("备注文字 *", formTextarea("text", existing ? existing.text || "" : "", "例如：酒店前台说可以寄存行李……", 4), "保持简单，之后可以在时间轴里继续查看。"));
    TJPlan.showFormDialog(existing ? "编辑旅行备注" : "添加旅行备注", form, existing ? "保存修改" : "保存备注", async function () {
      var day = formValue(form, "date");
      if (!parseDateStr(day)) throw new Error("请选择日期");
      var text = trimText(formValue(form, "text"));
      if (!text) throw new Error("请写下备注内容");
      var rec = Object.assign({}, existing || {}, {
        uuid: existing ? existing.uuid : H.hex32(), trip_uuid: trip.uuid,
        date: day, time: formValue(form, "time") || "", text: text
      });
      await saveNewRow("travel_notes", rec);
      if (opts.onSaved) opts.onSaved(rec);
    }, { success: existing ? "旅行备注已更新" : "旅行备注已保存" });
  }

  /* ---------- timeline ---------- */
  function uniqueByUuid(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (x) { if (x && x.uuid && !seen[x.uuid]) { seen[x.uuid] = true; out.push(x); } });
    return out;
  }
  function pushMap(map, key, value) { if (!key) return; (map[key] = map[key] || []).push(value); }
  function getTimelineEvents(trip) {
    if (timelineCache.rev !== TJ.rev) timelineCache = { rev: TJ.rev, map: {} };
    if (timelineCache.map[trip.uuid]) return timelineCache.map[trip.uuid];
    var photos = H.orderedPhotos(trip.uuid);
    var expenses = rows("expenses", trip.uuid);
    var itinerary = rows("itinerary_items", trip.uuid);
    var diaries = rows("diary_entries", trip.uuid);
    var bookings = rows("bookings", trip.uuid);
    var notes = rows("travel_notes", trip.uuid);
    var manual = rows("timeline_events", trip.uuid);
    var photosByItin = {}, photosByPlace = {}, photosByDay = {}, photosByDiary = {};
    var expensesByItin = {}, expensesByPlace = {}, expensesByDay = {};
    var itineraryByDay = {};
    photos.forEach(function (p) {
      pushMap(photosByItin, p.itinerary_uuid, p); pushMap(photosByPlace, p.place_uuid, p);
      pushMap(photosByDay, p.day, p); pushMap(photosByDiary, p.diary_uuid, p);
    });
    expenses.forEach(function (e) {
      pushMap(expensesByItin, e.itinerary_uuid, e); pushMap(expensesByPlace, e.place_uuid, e);
      pushMap(expensesByDay, e.spent_on, e);
    });
    itinerary.forEach(function (x) {
      if (x.kind === "extra") pushMap(itineraryByDay, x.actual_date || x.date, x);
      else pushMap(itineraryByDay, x.date, x);
    });
    var events = [];
    function add(ev) {
      ev.relatedPhotos = uniqueByUuid(ev.relatedPhotos || []);
      ev.relatedExpenses = uniqueByUuid(ev.relatedExpenses || []);
      ev.relatedItineraries = uniqueByUuid(ev.relatedItineraries || []);
      ev.relatedPlaces = uniqueByUuid(ev.relatedPlaces || []);
      events.push(ev);
    }
    function placeOf(uuid) { return uuid ? byUuid(TJ.state.places, uuid) : null; }
    if (trip.start_date) add({
      date: trip.start_date, time: "", title: "出发", kind: "departure", mode: "plan", source: "trip",
      description: "旅行开始" + (trip.title ? " · " + trip.title : ""), location: [trip.country, trip.city].filter(Boolean).join(" · ")
    });
    itinerary.forEach(function (x) {
      var plannedPhotos = photosByItin[x.uuid] || [];
      var plannedExpenses = expensesByItin[x.uuid] || [];
      var relatedPlaces = x.place_uuid ? [placeOf(x.place_uuid)].filter(Boolean) : [];
      if (x.kind === "extra") {
        add({
          date: x.actual_date || x.date || "", time: x.actual_start || x.start_time || "", title: x.title || "临时行程",
          kind: "itinerary", mode: "actual", source: "itinerary", sourceUuid: x.uuid,
          description: x.actual_note || x.description || "临时增加的实际行程",
          location: x.actual_location_name || x.location_name || x.address || "",
          relatedPhotos: plannedPhotos, relatedExpenses: plannedExpenses, relatedItineraries: [x],
          relatedPlaces: relatedPlaces, stateLabel: "临时实际"
        });
        return;
      }
      add({
        date: x.date || "", time: x.start_time || "", title: x.title || "未命名行程", kind: "itinerary", mode: "plan",
        source: "itinerary", sourceUuid: x.uuid, description: x.description || x.notes || "",
        location: x.location_name || x.address || "", relatedPhotos: plannedPhotos, relatedExpenses: plannedExpenses,
        relatedItineraries: [x], relatedPlaces: relatedPlaces
      });
      var hasActual = !!(x.actual_date || x.actual_start || x.actual_end || x.actual_location_name || x.actual_transport ||
        x.actual_cost_minor != null || x.actual_note || (x.state && x.state !== "planned"));
      if (hasActual) {
        var actualDesc = [x.actual_note, x.actual_location_name && x.actual_location_name !== x.location_name ? "实际地点：" + x.actual_location_name : "",
          x.actual_transport && x.actual_transport !== x.transport ? "实际交通：" + x.actual_transport : ""].filter(Boolean).join(" · ");
        add({
          date: x.actual_date || x.date || "", time: x.actual_start || "", title: "实际：" + (x.title || "未命名行程"),
          kind: "itinerary", mode: "actual", source: "itinerary", sourceUuid: x.uuid,
          description: actualDesc || "已记录实际完成状态", location: x.actual_location_name || x.location_name || x.address || "",
          relatedPhotos: plannedPhotos, relatedExpenses: plannedExpenses, relatedItineraries: [x],
          relatedPlaces: relatedPlaces, stateLabel: (window.TJPlan && TJPlan.ITIN_STATE[x.state]) || ""
        });
      }
    });
    expenses.forEach(function (e) {
      var place = placeOf(e.place_uuid);
      var linkedItin = e.itinerary_uuid ? byUuid(TJ.state.itinerary_items, e.itinerary_uuid) : null;
      var relatedPhotos = uniqueByUuid((photosByItin[e.itinerary_uuid] || []).concat(photosByPlace[e.place_uuid] || []));
      add({
        date: e.spent_on || "", time: e.spent_time || "", title: e.title || H.CATS[e.category] || "一笔消费",
        kind: "expense", mode: "actual", source: "expense", sourceUuid: e.uuid,
        description: e.note || e.subcategory || "", location: place ? place.name : "",
        meta: money(e.amount_minor, trip.currency || "CNY") + (e.payment_method && H.PAYMENTS[e.payment_method] ? " · " + H.PAYMENTS[e.payment_method] : ""),
        relatedPhotos: relatedPhotos, relatedItineraries: linkedItin ? [linkedItin] : [], relatedPlaces: place ? [place] : []
      });
    });
    bookings.forEach(function (b) {
      var place = placeOf(b.place_uuid);
      var linkedItin = b.itinerary_uuid ? byUuid(TJ.state.itinerary_items, b.itinerary_uuid) : null;
      var linkedExpense = b.linked_expense_uuid ? byUuid(TJ.state.expenses, b.linked_expense_uuid) : null;
      var kind = b.type === "hotel" ? "hotel" : (["flight", "train", "car", "other"].indexOf(b.type) >= 0 ? "transport" : "booking");
      var mode = b.status === "used" ? "actual" : "plan";
      var typeLabel = (window.TJPlan && TJPlan.BOOKING_TYPES[b.type]) || b.type || "预订";
      var statusLabel = (window.TJPlan && TJPlan.BOOKING_STATUS[b.status]) || b.status || "";
      add({
        date: b.use_date || b.booking_date || b.payment_due_date || "", time: b.start_time || "", title: b.name || "预订",
        kind: kind, mode: mode, source: "booking", sourceUuid: b.uuid,
        description: [typeLabel, statusLabel, b.payment_due_date ? "付款截止 " + fmtDate(b.payment_due_date) : ""].filter(Boolean).join(" · "),
        location: [b.location, b.address].filter(Boolean).join(" · "),
        relatedPhotos: uniqueByUuid((photosByPlace[b.place_uuid] || []).concat(photosByItin[b.itinerary_uuid] || [])),
        relatedExpenses: linkedExpense ? [linkedExpense] : [], relatedItineraries: linkedItin ? [linkedItin] : [],
        relatedPlaces: place ? [place] : []
      });
    });
    diaries.forEach(function (d) {
      add({
        date: d.date || "", time: "", title: d.title || "旅行日记", kind: "diary", mode: "actual", source: "diary", sourceUuid: d.uuid,
        description: d.summary || d.highlight || excerpt(d.text, 180) || "",
        location: "", relatedPhotos: uniqueByUuid((photosByDiary[d.uuid] || []).concat(photosByDay[d.date] || [])),
        relatedExpenses: expensesByDay[d.date] || [], relatedItineraries: itineraryByDay[d.date] || [],
        relatedPlaces: (d.place_uuids || []).map(placeOf).filter(Boolean)
      });
    });
    var photoGroups = {};
    photos.forEach(function (p) {
      var dayKey = p.day || "";
      (photoGroups[dayKey] = photoGroups[dayKey] || []).push(p);
    });
    Object.keys(photoGroups).forEach(function (day) {
      var list = photoGroups[day];
      var caps = list.map(function (p) { return p.caption || ""; }).filter(Boolean);
      add({
        date: day, time: "", title: "照片 · " + list.length + " 张", kind: "photo", mode: "actual", source: "photos",
        description: caps.length ? caps.slice(0, 3).join(" · ") : "这一天留下的画面", relatedPhotos: list,
        relatedExpenses: expensesByDay[day] || []
      });
    });
    notes.forEach(function (n) {
      add({
        date: n.date || "", time: n.time || "", title: "旅行备注", kind: "note", mode: "actual", source: "travel_note",
        sourceUuid: n.uuid, description: n.text || "", recordType: "travel_note", record: n
      });
    });
    manual.forEach(function (ev) {
      var place = placeOf(ev.place_uuid);
      var linkedItin = ev.itinerary_uuid ? byUuid(TJ.state.itinerary_items, ev.itinerary_uuid) : null;
      add({
        date: ev.date || "", time: ev.time || "", title: ev.title || "时间轴事件", kind: ev.event_kind || "other",
        mode: ev.mode === "plan" ? "plan" : "actual", source: "timeline_event", sourceUuid: ev.uuid,
        description: ev.description || "", location: ev.location_name || "",
        relatedPlaces: place ? [place] : [], relatedItineraries: linkedItin ? [linkedItin] : [],
        recordType: "timeline_event", record: ev
      });
    });
    if (trip.end_date) add({
      date: trip.end_date, time: "", title: "返回", kind: "arrival", mode: "plan", source: "trip",
      description: "旅行结束" + (trip.title ? " · " + trip.title : ""), location: [trip.country, trip.city].filter(Boolean).join(" · ")
    });
    events.sort(function (a, b) {
      if ((a.date || "") !== (b.date || "")) {
        if (!a.date) return 1;
        if (!b.date) return -1;
        return a.date < b.date ? -1 : 1;
      }
      var ta = timeMinutes(a.time), tb = timeMinutes(b.time);
      if (ta !== tb) return ta - tb;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
    timelineCache.map[trip.uuid] = events;
    return events;
  }
  function openTimelineEventForm(trip, ev, opts) {
    opts = opts || {};
    var existing = ev || null;
    var form = el("form", "tp-form");
    form.appendChild(makeField("事件名称 *", formInput("title", "text", existing ? existing.title || "" : "", "例如：抵达京都站", { required: "required", maxlength: "100" })));
    form.appendChild(makeField("日期 *", formInput("date", "date", existing ? existing.date || todayStr() : todayStr(), "", { required: "required" })));
    form.appendChild(makeField("时间（可选）", formInput("time", "time", existing ? existing.time || "" : "")));
    var kindChoices = [["arrival", "抵达"], ["departure", "出发"], ["transport", "交通"], ["hotel", "住宿"], ["food", "餐饮"], ["attraction", "景点"], ["event", "事件"], ["note", "备注"], ["other", "其他"]];
    form.appendChild(makeField("事件类型", formSelect("event_kind", kindChoices, existing ? existing.event_kind || "event" : "event")));
    form.appendChild(makeField("计划 / 实际", formSelect("mode", [["plan", "计划"], ["actual", "实际发生"]], existing ? (existing.mode === "plan" ? "plan" : "actual") : "actual")));
    form.appendChild(makeField("地点（可选）", formInput("location_name", "text", existing ? existing.location_name || "" : "", "例如：酒店大堂 / 车站")));
    form.appendChild(makeField("描述（可选）", formTextarea("description", existing ? existing.description || "" : "", "发生了什么，或者要注意什么……", 3)));
    var tripPlaces = rows("places", trip.uuid);
    var tripItems = rows("itinerary_items", trip.uuid);
    form.appendChild(makeField("关联地点（可选）", formSelect("place_uuid", tripPlaces.map(function (p) { return [p.uuid, p.name || "未命名地点"]; }), existing ? existing.place_uuid || "" : "", "不关联地点")));
    form.appendChild(makeField("关联行程（可选）", formSelect("itinerary_uuid", tripItems.map(function (x) { return [x.uuid, (x.title || "行程") + " · " + fmtDate(x.date)]; }), existing ? existing.itinerary_uuid || "" : "", "不关联行程")));
    form.appendChild(el("p", "tp-form-hint", "时间轴事件是独立的补充记录，不会重复创建账单、照片或日记。"));
    TJPlan.showFormDialog(existing ? "编辑时间轴事件" : "添加时间轴事件", form, existing ? "保存修改" : "保存事件", async function () {
      var title = trimText(formValue(form, "title"));
      if (!title) throw new Error("请填写事件名称");
      var day = formValue(form, "date");
      if (!parseDateStr(day)) throw new Error("请选择日期");
      var rec = Object.assign({}, existing || {}, {
        uuid: existing ? existing.uuid : H.hex32(), trip_uuid: trip.uuid,
        title: title, date: day, time: formValue(form, "time") || "", event_kind: formValue(form, "event_kind") || "other",
        mode: formValue(form, "mode") || "actual", location_name: trimText(formValue(form, "location_name")),
        description: trimText(formValue(form, "description")), place_uuid: formValue(form, "place_uuid") || "",
        itinerary_uuid: formValue(form, "itinerary_uuid") || ""
      });
      await saveNewRow("timeline_events", rec);
      if (opts.onSaved) opts.onSaved(rec);
    }, { success: existing ? "时间轴事件已更新" : "时间轴事件已保存" });
  }
  function timelinePhotoStrip(trip, photos) {
    if (!photos || !photos.length) return null;
    var strip = el("div", "v6-timeline-photos");
    photos.slice(0, 3).forEach(function (p) {
      var img = document.createElement("img");
      img.alt = p.caption || "旅行照片";
      TJ.setFileImage(img, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
      img.addEventListener("click", function () { if (TJPlan.openPhoto) TJPlan.openPhoto(trip.uuid, p.uuid); });
      strip.appendChild(img);
    });
    if (photos.length > 3) strip.appendChild(el("span", "v6-small-note", "+" + (photos.length - 3)));
    var all = el("button", "v6-pill", "查看照片 " + photos.length + " 张");
    all.type = "button";
    all.addEventListener("click", function () { openTripAt(trip.uuid, "photos", photos[0] ? { uuid: photos[0].uuid, date: photos[0].day || "" } : null); });
    strip.appendChild(all);
    return strip;
  }
  function timelineEventCard(trip, ev, ctrl) {
    var card = el("article", "v6-timeline-event");
    if (ev.sourceUuid) card.setAttribute("data-uuid", ev.sourceUuid);
    card.appendChild(el("div", "v6-timeline-time", ev.time || "—"));
    var body = el("div", "v6-timeline-body");
    var top = el("div", "v6-timeline-title-row");
    top.appendChild(el("strong", "", ev.title || "事件"));
    top.appendChild(badge(ev.mode === "plan" ? "计划" : "实际", ev.mode === "plan" ? "scheduled" : "extra"));
    top.appendChild(badge((TIMELINE_KINDS[ev.kind] && TIMELINE_KINDS[ev.kind].label) || "事件", "plain"));
    if (ev.stateLabel) top.appendChild(badge(ev.stateLabel, "plain"));
    body.appendChild(top);
    if (ev.description) body.appendChild(el("p", "v6-timeline-desc", ev.description));
    var meta = [];
    if (ev.location) meta.push(ev.location);
    if (ev.meta) meta.push(ev.meta);
    if (meta.length) body.appendChild(el("p", "v6-timeline-meta", meta.join(" · ")));
    var photoStrip = timelinePhotoStrip(trip, ev.relatedPhotos);
    if (photoStrip) body.appendChild(photoStrip);
    var links = el("div", "v6-timeline-links");
    (ev.relatedItineraries || []).slice(0, 2).forEach(function (it) {
      var b = el("button", "v6-pill", "行程 · " + (it.title || "未命名"));
      b.type = "button";
      b.addEventListener("click", function () { openTripAt(trip.uuid, "itinerary", { uuid: it.uuid, date: it.actual_date || it.date || "" }); });
      links.appendChild(b);
    });
    (ev.relatedExpenses || []).slice(0, 2).forEach(function (ex) {
      var b = el("button", "v6-pill", "账单 · " + money(ex.amount_minor, trip.currency || "CNY"));
      b.type = "button";
      b.addEventListener("click", function () { openTripAt(trip.uuid, "budget", { uuid: ex.uuid }); });
      links.appendChild(b);
    });
    (ev.relatedPlaces || []).slice(0, 2).forEach(function (p) {
      var b = el("button", "v6-pill", "地点 · " + (p.name || "未命名"));
      b.type = "button";
      b.addEventListener("click", function () { openTripAt(trip.uuid, "places", { uuid: p.uuid }); });
      links.appendChild(b);
    });
    if (ev.recordType === "timeline_event" || ev.recordType === "travel_note") {
      var edit = el("button", "v6-pill", "编辑");
      edit.type = "button";
      edit.addEventListener("click", function () {
        if (ev.recordType === "timeline_event") openTimelineEventForm(trip, ev.record, { onSaved: function () { ctrl.refresh(true); } });
        else openTravelNoteForm(trip, ev.record, { onSaved: function () { ctrl.refresh(true); } });
      });
      links.appendChild(edit);
      var del = el("button", "v6-pill", "删除");
      del.type = "button";
      del.addEventListener("click", async function () {
        if (!confirm(ev.recordType === "timeline_event" ? "删除这条时间轴事件？" : "删除这条旅行备注？")) return;
        try {
          await removeNewRow(ev.recordType === "timeline_event" ? "timeline_events" : "travel_notes", ev.recordType, ev.record, ev.recordType === "timeline_event" ? "时间轴事件已删除" : "旅行备注已删除");
          ctrl.refresh(true);
        } catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
      });
      links.appendChild(del);
    }
    if (links.children.length) body.appendChild(links);
    card.appendChild(body);
    return card;
  }
  function buildTimeline(trip, ctrl) {
    var wrap = el("div", "v6-timeline tp-timeline");
    var events = getTimelineEvents(trip);
    var head = el("div", "tp-section-head");
    var left = el("div");
    left.appendChild(el("p", "tp-eyebrow", "THE JOURNEY, IN ORDER"));
    left.appendChild(el("h3", "", "旅行时间轴"));
    left.appendChild(el("p", "tp-small", "计划与实际分开保留；照片、账单、行程、日记和日志按日期与时间汇合。"));
    head.appendChild(left);
    var actions = el("div", "tp-head-actions");
    actions.appendChild((function () {
      var b = el("button", "tp-btn tp-btn-small primary", "＋ 添加时间轴事件"); b.type = "button";
      b.addEventListener("click", function () { openTimelineEventForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); });
      return b;
    })());
    actions.appendChild((function () {
      var b = el("button", "tp-btn tp-btn-small", "＋ 添加旅行备注"); b.type = "button";
      b.addEventListener("click", function () { openTravelNoteForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); });
      return b;
    })());
    head.appendChild(actions);
    wrap.appendChild(head);
    if (!events.length) {
      wrap.appendChild(emptySearch("时间轴还是空的", "先安排每日行程，或手动记录抵达、入住、交通和临时事件。所有事件都会按日期排在这里。"));
      return wrap;
    }
    ctrl.view.timelineCollapsed = ctrl.view.timelineCollapsed || {};
    var groups = {};
    events.forEach(function (ev) { pushMap(groups, ev.date || "", ev); });
    var dates = Object.keys(groups).sort(function (a, b) {
      if (!a) return 1; if (!b) return -1;
      return a < b ? -1 : 1;
    });
    dates.forEach(function (day) {
      var list = groups[day].slice().sort(function (a, b) {
        var ta = timeMinutes(a.time), tb = timeMinutes(b.time);
        if (ta !== tb) return ta - tb;
        return String(a.title || "").localeCompare(String(b.title || ""));
      });
      var box = el("section", "v6-timeline-day");
      box.setAttribute("data-day", day || "");
      var collapsed = !!ctrl.view.timelineCollapsed[day || ""];
      var headRow = el("div", "v6-timeline-day-head");
      var dateBox = el("div");
      if (day) {
        var dayNo = trip.start_date ? dateDiff(day, trip.start_date) + 1 : null;
        dateBox.appendChild(el("h3", "", (dayNo && dayNo > 0 ? "Day " + dayNo + " · " : "") + fmtDateLong(day)));
        dateBox.appendChild(el("p", "", weekdayOf(day) + " · " + list.length + " 个事件"));
      } else {
        dateBox.appendChild(el("h3", "", "日期未定"));
        dateBox.appendChild(el("p", "", list.length + " 个事件"));
      }
      headRow.appendChild(dateBox);
      var toggle = el("button", "v6-timeline-toggle", collapsed ? "展开" : "收起"); toggle.type = "button";
      headRow.appendChild(toggle);
      box.appendChild(headRow);
      var listEl = el("div", "v6-timeline-list");
      listEl.hidden = collapsed;
      list.forEach(function (ev) { listEl.appendChild(timelineEventCard(trip, ev, ctrl)); });
      box.appendChild(listEl);
      toggle.addEventListener("click", function () {
        var next = !listEl.hidden;
        listEl.hidden = next; ctrl.view.timelineCollapsed[day || ""] = next;
        toggle.textContent = next ? "展开" : "收起";
      });
      wrap.appendChild(box);
    });
    return wrap;
  }

  /* ---------- trip review / scrapbook ---------- */
  var REVIEW_TILES = [
    { url: "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}", maxZoom: 18, subdomains: "1234", attribution: "&copy; 高德地图" },
    { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", maxZoom: 19, attribution: "&copy; OpenStreetMap" }
  ];
  function reviewStat(label, value, sub) {
    var n = el("div", "v6-review-stat");
    n.appendChild(el("span", "", label));
    n.appendChild(el("strong", "", value));
    if (sub) n.appendChild(el("small", "", sub));
    return n;
  }
  function reviewDates(trip) {
    var set = {};
    if (trip.start_date && trip.end_date) {
      var d = trip.start_date, guard = 0;
      while (d && guard < 370) {
        set[d] = true;
        if (d >= trip.end_date) break;
        d = addDays(d, 1); guard++;
      }
    }
    rows("itinerary_items", trip.uuid).forEach(function (x) { var d = x.actual_date || x.date; if (d) set[d] = true; });
    rows("diary_entries", trip.uuid).forEach(function (x) { if (x.date) set[x.date] = true; });
    rows("expenses", trip.uuid).forEach(function (x) { if (x.spent_on) set[x.spent_on] = true; });
    H.orderedPhotos(trip.uuid).forEach(function (x) { if (x.day) set[x.day] = true; });
    return Object.keys(set).sort();
  }
  function reviewMap(trip, ctrl, box) {
    var places = rows("places", trip.uuid).filter(function (p) { return p.latitude != null && p.longitude != null; });
    if (!places.length && (trip.latitude == null || trip.longitude == null)) {
      box.appendChild(el("p", "tp-small", "尚未保存带坐标的地点，暂无旅行路线地图。"));
      return;
    }
    var points = places.map(function (p) { return { p: p, lat: Number(p.latitude), lng: Number(p.longitude) }; }).filter(function (x) { return isFinite(x.lat) && isFinite(x.lng); });
    if (trip.latitude != null && trip.longitude != null) points.push({ trip: true, lat: Number(trip.latitude), lng: Number(trip.longitude) });
    if (!points.length) { box.appendChild(el("p", "tp-small", "尚未保存有效坐标。")); return; }
    if (!window.L) {
      TJ.loadLeaflet().then(function () { if (box.isConnected) reviewMap(trip, ctrl, box); }).catch(function () {
        if (box.isConnected) box.innerHTML = '<p class="tp-small">地图组件未加载（离线或网络不可用）。地点坐标和行程仍保存在本地。</p>';
      });
      return;
    }
    if (!box.isConnected) return;
    box.innerHTML = "";
    var map = L.map(box, { zoomControl: true, attributionControl: true });
    if (ctrl && ctrl.addMap) ctrl.addMap(map);
    var tileIdx = 0, errors = 0, layer = null;
    function addTiles() {
      var src = REVIEW_TILES[tileIdx];
      layer = L.tileLayer(src.url, src).addTo(map);
      layer.on("tileerror", function () {
        errors++;
        if (errors >= 6 && tileIdx < REVIEW_TILES.length - 1) {
          tileIdx++; errors = 0; map.removeLayer(layer); addTiles();
        }
      });
    }
    addTiles();
    points.forEach(function (x) {
      if (x.trip) {
        L.circleMarker([x.lat, x.lng], { radius: 8, color: "#FFFFFF", weight: 2, fillColor: "#C69A33", fillOpacity: 1 })
          .bindPopup(esc(trip.city || trip.title || "旅行目的地")).addTo(map);
      } else {
        L.marker([x.lat, x.lng]).bindPopup(esc(x.p.name || "未命名地点")).addTo(map);
      }
    });
    var latLngs = points.map(function (x) { return [x.lat, x.lng]; });
    if (latLngs.length > 1) L.polyline(latLngs, { color: "#B89A55", weight: 2, opacity: .65 }).addTo(map);
    try { map.fitBounds(L.latLngBounds(latLngs), { padding: [24, 24], maxZoom: 12 }); } catch (e) { map.setView(latLngs[0], 6); }
  }
  function buildReview(trip, ctrl) {
    var wrap = el("div", "v6-review");
    var stats = TJPlan.summaryStats(trip);
    var cur = trip.currency || "CNY";
    var summaries = rows("trip_summaries", trip.uuid);
    var summary = summaries[0] || null;
    var photos = H.orderedPhotos(trip.uuid);
    var selected = (summary && summary.selected_photo_uuids ? summary.selected_photo_uuids : []).map(function (id) { return byUuid(photos, id); }).filter(Boolean);
    var cover = el("section", "v6-review-cover");
    var coverImg = document.createElement("img");
    coverImg.className = "v6-review-cover-img"; coverImg.alt = trip.title || "旅行封面";
    if (trip.cover) TJ.setFileImage(coverImg, trip.cover, { thumb: "cover", alt: trip.title || "旅行封面", fallback: "./static/img/cover/fallback.jpg" });
    else { coverImg.loading = "lazy"; coverImg.src = "./static/img/cover/fallback.jpg"; }
    cover.appendChild(coverImg);
    cover.appendChild(el("div", "v6-review-cover-shade"));
    var cin = el("div", "v6-review-cover-inner");
    cin.appendChild(el("p", "v6-eyebrow", "A TRAVEL MEMOIR"));
    cin.appendChild(el("h2", "", trip.title || "未命名旅行"));
    cin.appendChild(el("p", "", [trip.country, trip.city].filter(Boolean).join(" · ") + (trip.start_date ? " · " + fmtDateLong(trip.start_date) + (trip.end_date && trip.end_date !== trip.start_date ? " — " + fmtDateLong(trip.end_date) : "") : "")));
    cover.appendChild(cin);
    wrap.appendChild(cover);
    var actions = el("div", "v6-review-actions");
    var printBtn = el("button", "primary", "打印 / 保存为 PDF");
    printBtn.type = "button"; printBtn.addEventListener("click", function () { printReview(trip); });
    actions.appendChild(printBtn);
    var pickBtn = el("button", "", "选择精选照片");
    pickBtn.type = "button"; pickBtn.addEventListener("click", function () { openReviewPhotoPicker(trip, ctrl); });
    actions.appendChild(pickBtn);
    var summaryBtn = el("button", "", summary ? "编辑旅行总结" : "写下旅行总结");
    summaryBtn.type = "button"; summaryBtn.addEventListener("click", function () { TJPlan.openSummaryForm(trip, { onSaved: function () { ctrl.refresh(true); } }); });
    actions.appendChild(summaryBtn);
    var editTripBtn = el("button", "", "编辑封面 / 档案"); editTripBtn.type = "button";
    editTripBtn.addEventListener("click", function () { if (window.TJ_EDIT_TRIP) window.TJ_EDIT_TRIP(trip.uuid); });
    actions.appendChild(editTripBtn);
    actions.appendChild((function () {
      var b = el("button", "", "保存为模板"); b.type = "button";
      b.addEventListener("click", function () { openSaveTemplateForm(trip); });
      return b;
    })());
    wrap.appendChild(actions);

    var statsGrid = el("div", "v6-review-grid");
    statsGrid.appendChild(reviewStat("旅行天数", stats.actualDays ? stats.actualDays + " 天" : "—", stats.actualDays ? "按实际记录与行程日期" : "日期未定"));
    statsGrid.appendChild(reviewStat("到访地点", stats.visited + " 个", "来自地点与已完成行程"));
    statsGrid.appendChild(reviewStat("完成的行程", stats.completed + " 项", "未完成原计划 " + stats.unfinished + " 项"));
    statsGrid.appendChild(reviewStat("临时实际", (stats.extra || 0) + " 项", "计划外增加的内容"));
    statsGrid.appendChild(reviewStat("平均时间偏差", stats.timeDeviationAvg == null ? "—" : (stats.timeDeviationAvg === 0 ? "准点" : (stats.timeDeviationAvg > 0 ? "晚 " : "早 ") + Math.abs(stats.timeDeviationAvg) + " 分钟"), stats.timeDeviationAvg == null ? "还没有实际开始时间" : "按有计划与实际时间的行程计算"));
    statsGrid.appendChild(reviewStat("实际支出", money(stats.totalSpend, cur), stats.budget != null ? (stats.totalSpend > stats.budget ? "超预算 " + money(stats.totalSpend - stats.budget, cur) : "预算结余 " + money(stats.budget - stats.totalSpend, cur)) : "未设置预算"));
    statsGrid.appendChild(reviewStat("照片", stats.photos + " 张", selected.length ? selected.length + " 张已选入纪念册" : "尚未选择精选照片"));
    statsGrid.appendChild(reviewStat("旅行日记", stats.diaries + " 篇", "按真实保存的日记统计"));
    wrap.appendChild(statsGrid);

    var mapSection = el("section", "v6-review-section");
    mapSection.appendChild(el("h3", "", "旅行路线"));
    var mapBox = el("div", "v6-review-map");
    mapSection.appendChild(mapBox);
    wrap.appendChild(mapSection);
    reviewMap(trip, ctrl, mapBox);

    var photoSection = el("section", "v6-review-section");
    var ph = el("div", "v6-section-head");
    var phl = el("div"); phl.appendChild(el("h3", "", "精选照片")); phl.appendChild(el("p", "tp-small", selected.length ? "点击照片可打开原图" : "从这次旅行的照片里选几张放进纪念册"));
    ph.appendChild(phl);
    var phb = el("button", "v6-review-pick-btn", selected.length ? "重新选择" : "选择照片"); phb.type = "button"; phb.addEventListener("click", function () { openReviewPhotoPicker(trip, ctrl); });
    ph.appendChild(phb);
    photoSection.appendChild(ph);
    if (selected.length) {
      var pg = el("div", "v6-review-photo-grid");
      selected.forEach(function (p) {
        var img = document.createElement("img"); img.alt = p.caption || "旅行照片";
        TJ.setFileImage(img, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
        img.addEventListener("click", function () { if (TJPlan.openPhoto) TJPlan.openPhoto(trip.uuid, p.uuid); });
        pg.appendChild(img);
      });
      photoSection.appendChild(pg);
    } else photoSection.appendChild(el("p", "tp-small", "还没有选择精选照片。"));
    wrap.appendChild(photoSection);

    var daySection = el("section", "v6-review-section");
    daySection.appendChild(el("h3", "", "每日回顾"));
    var dates = reviewDates(trip);
    if (!dates.length) daySection.appendChild(el("p", "tp-small", "还没有按日期记录的内容。"));
    dates.forEach(function (day) {
      var its = rows("itinerary_items", trip.uuid).filter(function (x) { return (x.actual_date || x.date) === day; });
      var ds = rows("diary_entries", trip.uuid).filter(function (x) { return x.date === day; });
      var es = rows("expenses", trip.uuid).filter(function (x) { return x.spent_on === day; });
      var ps = H.orderedPhotos(trip.uuid).filter(function (x) { return x.day === day; });
      if (!its.length && !ds.length && !es.length && !ps.length) return;
      var box = el("div", "v6-review-day");
      box.appendChild(el("h4", "", fmtDateLong(day) + " · " + weekdayOf(day)));
      var bits = [];
      if (its.length) bits.push(its.map(function (x) { return (x.actual_date || x.date) && x.actual_start ? (x.actual_start + " " + (x.title || "行程")) : (x.title || "行程"); }).slice(0, 3).join("、"));
      if (ds.length) bits.push("日记 " + ds.map(function (x) { return x.title || "旅行日记"; }).slice(0, 2).join("、"));
      if (es.length) bits.push("账单 " + es.length + " 笔 · " + money(es.reduce(function (s, x) { return s + (Number(x.amount_minor) || 0); }, 0), cur));
      if (ps.length) bits.push("照片 " + ps.length + " 张");
      box.appendChild(el("p", "", bits.join(" · ")));
      daySection.appendChild(box);
    });
    wrap.appendChild(daySection);

    var placeList = rows("places", trip.uuid).slice().sort(function (a, b) {
      var av = TJPlan.placeVisited(a, trip.uuid) ? 0 : 1, bv = TJPlan.placeVisited(b, trip.uuid) ? 0 : 1;
      return av - bv;
    });
    if (placeList.length) {
      var placeSec = el("section", "v6-review-section");
      placeSec.appendChild(el("h3", "", "重要地点"));
      var pbox = el("div", "v6-meta-list");
      placeList.slice(0, 8).forEach(function (p) {
        var row = el("div", "v6-meta-row");
        row.appendChild(el("b", "", p.name || "未命名地点"));
        row.appendChild(el("span", "", (TJPlan.placeVisited(p, trip.uuid) ? "已到访" : "已收藏") + (p.address ? " · " + p.address : "")));
        pbox.appendChild(row);
      });
      placeSec.appendChild(pbox);
      wrap.appendChild(placeSec);
    }

    if (stats.totalSpend) {
      var spendSec = el("section", "v6-review-section");
      spendSec.appendChild(el("h3", "", "消费统计"));
      var spendBars = el("div", "v6-bars");
      var cats = stats.categories || {};
      Object.keys(cats).forEach(function (c) {
        var v = Number(cats[c]) || 0; if (!v) return;
        var r = el("div", "v6-bar-row");
        r.appendChild(el("span", "", (H.CATS[c] || c)));
        var track = el("span", "v6-bar-track"); var fill = document.createElement("i");
        fill.style.width = Math.max(2, Math.round(v * 100 / stats.totalSpend)) + "%"; track.appendChild(fill); r.appendChild(track);
        r.appendChild(el("span", "", money(v, cur)));
        spendBars.appendChild(r);
      });
      spendSec.appendChild(spendBars);
      wrap.appendChild(spendSec);
    }

    var diaryList = rows("diary_entries", trip.uuid).slice().sort(function (a, b) { return String(a.date || "").localeCompare(String(b.date || "")); });
    if (diaryList.length) {
      var diarySec = el("section", "v6-review-section");
      diarySec.appendChild(el("h3", "", "旅行日记"));
      diaryList.forEach(function (d) {
        var box = el("div", "v6-diary-excerpt");
        box.appendChild(el("strong", "", (d.date ? fmtDate(d.date) + " · " : "") + (d.title || "旅行日记")));
        var txt = [d.summary, d.highlight, d.text].filter(Boolean).join(" · ");
        if (txt) box.appendChild(el("p", "", excerpt(txt, 280)));
        diarySec.appendChild(box);
      });
      wrap.appendChild(diarySec);
    }

    if (summary) {
      var writtenFields = [["favorite", "最喜欢的地方"], ["memorable", "最难忘的事情"], ["best_plan", "最满意的安排"], ["regrets", "遗憾或未完成的事情"], ["lesson", "下次旅行的经验"], ["letter", "给未来自己的话"]];
      var written = writtenFields.filter(function (f) { return trimText(summary[f[0]]); });
      if (written.length) {
        var sumSec = el("section", "v6-review-section");
        sumSec.appendChild(el("h3", "", "我写下的旅行总结"));
        written.forEach(function (f) {
          var box = el("div", "v6-diary-excerpt");
          box.appendChild(el("strong", "", f[1]));
          box.appendChild(el("p", "", summary[f[0]]));
          sumSec.appendChild(box);
        });
        wrap.appendChild(sumSec);
      }
    }
    return wrap;
  }
  function openReviewPhotoPicker(trip, ctrl) {
    if (!window.TJShare) return;
    var photos = H.orderedPhotos(trip.uuid);
    if (!photos.length) { toast("这段旅行还没有照片"); return; }
    var summary = rows("trip_summaries", trip.uuid)[0] || null;
    var selected = {};
    (summary && summary.selected_photo_uuids || []).forEach(function (u) { selected[u] = true; });
    var body = el("div", "v6-photo-picker");
    body.appendChild(el("p", "tjDialog-note", "选择要放进纪念册的照片；不会移动、删除或重新压缩照片。"));
    var checks = [];
    var grid = el("div", "v6-photo-pick-grid");
    photos.forEach(function (p) {
      var lab = el("label", "v6-photo-pick");
      var cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!selected[p.uuid];
      checks.push({ input: cb, photo: p });
      var img = document.createElement("img"); img.alt = p.caption || "旅行照片";
      TJ.setFileImage(img, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
      var cap = el("span", "", p.caption || p.day || "旅行照片");
      lab.appendChild(cb); lab.appendChild(img); lab.appendChild(cap);
      grid.appendChild(lab);
    });
    body.appendChild(grid);
    TJShare.openDialog({
      title: "选择精选照片", wide: true, sheet: !TJ.isDesktop,
      body: body,
      actions: [
        { label: "取消", onClick: function () { TJShare.closeDialog(); } },
        { label: "保存精选照片", kind: "primary", onClick: async function (btn) {
            btn.disabled = true;
            var ids = checks.filter(function (x) { return x.input.checked; }).map(function (x) { return x.photo.uuid; });
            var rec = summary ? Object.assign({}, summary) : { uuid: H.hex32(), trip_uuid: trip.uuid, created_at: H.now() };
            rec.selected_photo_uuids = ids;
            await saveNewRow("trip_summaries", rec);
            TJShare.closeDialog(true);
            toast("纪念册照片已保存");
            if (ctrl) ctrl.refresh(true); else scheduleRefresh();
          } }
      ]
    });
  }
  async function printReview(trip) {
    var old = document.querySelector(".v6-print-root");
    if (old) old.remove();
    var stats = TJPlan.summaryStats(trip);
    var cur = trip.currency || "CNY";
    var summary = rows("trip_summaries", trip.uuid)[0] || null;
    var photos = H.orderedPhotos(trip.uuid);
    var selected = (summary && summary.selected_photo_uuids || []).map(function (id) { return byUuid(photos, id); }).filter(Boolean);
    var root = el("article", "v6-print-root");
    var hero = el("div", "v6-print-cover");
    if (trip.cover) {
      try { var coverUrl = await TJ.getFileThumbURL(trip.cover, "cover"); if (coverUrl) { var im = document.createElement("img"); im.src = coverUrl; im.alt = trip.title || ""; hero.appendChild(im); } } catch (e) {}
    }
    hero.appendChild(el("h1", "", trip.title || "未命名旅行"));
    hero.appendChild(el("p", "", [trip.country, trip.city].filter(Boolean).join(" · ") + (trip.start_date ? " · " + fmtDateLong(trip.start_date) + (trip.end_date && trip.end_date !== trip.start_date ? " — " + fmtDateLong(trip.end_date) : "") : "")));
    root.appendChild(hero);
    var statsBox = el("div", "v6-print-stats");
    [["旅行天数", stats.actualDays ? stats.actualDays + " 天" : "—"], ["到访地点", stats.visited + " 个"], ["完成行程", stats.completed + " 项"], ["实际支出", money(stats.totalSpend, cur)], ["照片", stats.photos + " 张"], ["日记", stats.diaries + " 篇"]].forEach(function (x) {
      var b = el("div"); b.appendChild(el("span", "", x[0])); b.appendChild(el("strong", "", x[1])); statsBox.appendChild(b);
    });
    root.appendChild(statsBox);
    if (selected.length) {
      root.appendChild(el("h2", "", "精选照片"));
      var pg = el("div", "v6-print-photo-grid");
      for (var i = 0; i < selected.length; i++) {
        try {
          var u = await TJ.getFileThumbURL(selected[i].filename, "grid");
          if (u) { var img = document.createElement("img"); img.src = u; img.alt = selected[i].caption || ""; pg.appendChild(img); }
        } catch (e) {}
      }
      root.appendChild(pg);
    }
    root.appendChild(el("h2", "", "每日回顾"));
    var dates = reviewDates(trip);
    dates.forEach(function (day) {
      var its = rows("itinerary_items", trip.uuid).filter(function (x) { return (x.actual_date || x.date) === day; });
      var ds = rows("diary_entries", trip.uuid).filter(function (x) { return x.date === day; });
      var es = rows("expenses", trip.uuid).filter(function (x) { return x.spent_on === day; });
      var ps = H.orderedPhotos(trip.uuid).filter(function (x) { return x.day === day; });
      if (!its.length && !ds.length && !es.length && !ps.length) return;
      var sec = el("div", "v6-print-day");
      sec.appendChild(el("h3", "", fmtDateLong(day) + " · " + weekdayOf(day)));
      var lines = [];
      if (its.length) lines.push("行程：" + its.map(function (x) { return x.title || "行程"; }).join("、"));
      if (ds.length) lines.push("日记：" + ds.map(function (x) { return x.title || "旅行日记"; }).join("、"));
      if (es.length) lines.push("账单：" + es.length + " 笔 · " + money(es.reduce(function (s, x) { return s + (Number(x.amount_minor) || 0); }, 0), cur));
      if (ps.length) lines.push("照片：" + ps.length + " 张");
      lines.forEach(function (t) { sec.appendChild(el("p", "", t)); });
      root.appendChild(sec);
    });
    if (summary) {
      var labels = [["favorite", "最喜欢的地方"], ["memorable", "最难忘的事情"], ["best_plan", "最满意的安排"], ["regrets", "遗憾或未完成的事情"], ["lesson", "下次旅行的经验"], ["letter", "给未来自己的话"]];
      var written = labels.filter(function (l) { return trimText(summary[l[0]]); });
      if (written.length) {
        root.appendChild(el("h2", "", "旅行总结"));
        written.forEach(function (l) { root.appendChild(el("h3", "", l[1])); root.appendChild(el("p", "", summary[l[0]])); });
      }
    }
    root.appendChild(el("p", "v6-print-foot", "Travel Journal v6.0 · 本地旅行档案"));
    document.body.appendChild(root);
    document.body.classList.add("v6-print-mode");
    function cleanup() { root.remove(); document.body.classList.remove("v6-print-mode"); }
    window.addEventListener("afterprint", cleanup, { once: true });
    setTimeout(function () {
      try { window.print(); } catch (e) { cleanup(); alert("打印失败：" + (e && e.message ? e.message : e)); }
    }, 40);
  }

  /* ---------- local reminders ---------- */
  function reminderUuid(key) { return "rem_" + hash32(key); }
  function reminderStateMap() {
    var map = {};
    (TJ.state.reminder_states || []).forEach(function (s) { if (s && s.key) map[s.key] = s; });
    return map;
  }
  function generateReminders() {
    var today = todayStr();
    var tomorrow = addDays(today, 1);
    var out = [];
    function add(item) {
      if (!item || !item.key) return;
      item.uuid = reminderUuid(item.key);
      out.push(item);
    }
    (TJ.state.trips || []).forEach(function (trip) {
      if (!trip) return;
      var stage = (window.TJPlan && TJPlan.tripStage(trip)) || "";
      if (stage === "completed") return;
      var days = trip.start_date ? dateDiff(trip.start_date, today) : null;
      if (trip.start_date && days != null && days >= 0 && days <= 30) {
        add({
          key: "departure:" + trip.uuid, tripUuid: trip.uuid, kind: "departure", icon: "✈", priority: 3,
          title: days === 0 ? "今天出发" : "距离出发还有 " + days + " 天",
          text: "「" + (trip.title || "未命名旅行") + "」" + (trip.city || trip.country ? " · " + [trip.country, trip.city].filter(Boolean).join(" ") : ""),
          actionLabel: "打开旅行", tab: "overview", focus: null,
          fingerprint: "departure|" + (trip.start_date || "") + "|" + stage,
          dueDate: trip.start_date
        });
      }
      var checklist = rows("checklist_items", trip.uuid);
      var openTasks = checklist.filter(function (x) { return !x.done; });
      var checklistRelevant = (stage === "ongoing") || (days != null && days >= 0 && days <= 30);
      if (checklistRelevant && openTasks.length) {
        add({
          key: "checklist:" + trip.uuid, tripUuid: trip.uuid, kind: "checklist", icon: "✓", priority: 4,
          title: "准备清单还有 " + openTasks.length + " 项",
          text: "「" + (trip.title || "未命名旅行") + "」" + (openTasks.length ? " · 例如：" + (openTasks[0].title || "准备事项") : ""),
          actionLabel: "打开清单", tab: "checklist", focus: null,
          fingerprint: "checklist|" + checklist.length + "|" + openTasks.map(function (x) { return (x.uuid || "") + ":" + (x.title || ""); }).sort().join("|"),
          dueDate: trip.start_date || ""
        });
      }
      var tomorrowItems = rows("itinerary_items", trip.uuid).filter(function (x) {
        var d = x.actual_date || x.date;
        return d === tomorrow;
      });
      if (tomorrowItems.length) {
        add({
          key: "tomorrow:" + trip.uuid + ":" + tomorrow, tripUuid: trip.uuid, kind: "tomorrow", icon: "◷", priority: 2,
          title: "明天有 " + tomorrowItems.length + " 项行程",
          text: "「" + (trip.title || "未命名旅行") + "」 · " + tomorrowItems.slice(0, 2).map(function (x) { return x.title || "行程"; }).join("、"),
          actionLabel: "打开行程", tab: "itinerary", focus: { date: tomorrow },
          fingerprint: "tomorrow|" + trip.uuid + "|" + tomorrow + "|" + tomorrowItems.map(function (x) { return x.uuid; }).sort().join("|"),
          dueDate: tomorrow
        });
      }
    });
    (TJ.state.bookings || []).forEach(function (b) {
      if (!b || !b.trip_uuid) return;
      var trip = tripBy(b.trip_uuid); if (!trip) return;
      var stage = (window.TJPlan && TJPlan.tripStage(trip)) || "";
      if (stage === "completed") return;
      if (b.status === "cancelled" || b.status === "refunded") return;
      var typeLabel = (window.TJPlan && TJPlan.BOOKING_TYPES[b.type]) || b.type || "预订";
      var fingerprint = "booking|" + (b.status || "") + "|" + (b.use_date || "") + "|" + (b.payment_due_date || "");
      if (b.payment_due_date && (b.status === "pending" || b.status === "reserved")) {
        var dueDays = dateDiff(b.payment_due_date, today);
        if (dueDays != null && dueDays >= -7 && dueDays <= 14) {
          add({
            key: "payment:" + b.uuid, tripUuid: trip.uuid, kind: "booking", icon: "¥", priority: 0,
            title: dueDays < 0 ? "付款已逾期 " + Math.abs(dueDays) + " 天" : (dueDays === 0 ? "今天需要付款" : "付款截止还有 " + dueDays + " 天"),
            text: "「" + (b.name || typeLabel) + "」 · " + (trip.title || "未命名旅行"),
            actionLabel: "打开预订", tab: "bookings", focus: { uuid: b.uuid },
            fingerprint: fingerprint + "|payment", dueDate: b.payment_due_date
          });
        }
      }
      var useDays = b.use_date ? dateDiff(b.use_date, today) : null;
      if (useDays != null && useDays >= 0 && useDays <= 7) {
        var nearTitle = b.status === "pending" || b.status === "reserved" ? "预订临近，别忘了确认" : (b.type === "hotel" ? "酒店入住临近" : "预订使用日期临近");
        add({
          key: "booking-near:" + b.uuid, tripUuid: trip.uuid, kind: "booking", icon: b.type === "hotel" ? "⌂" : "▤", priority: 1,
          title: nearTitle,
          text: "「" + (b.name || typeLabel) + "」 · " + fmtDate(b.use_date) + " · " + ((window.TJPlan && TJPlan.BOOKING_STATUS[b.status]) || b.status || ""),
          actionLabel: "打开预订", tab: "bookings", focus: { uuid: b.uuid },
          fingerprint: fingerprint + "|near", dueDate: b.use_date
        });
      } else if ((b.status === "pending" || b.status === "reserved") && (!b.use_date || useDays == null || useDays >= 0)) {
        add({
          key: "booking-confirm:" + b.uuid, tripUuid: trip.uuid, kind: "booking", icon: "?", priority: 5,
          title: "尚未确认的预订",
          text: "「" + (b.name || typeLabel) + "」 · " + (trip.title || "未命名旅行"),
          actionLabel: "打开预订", tab: "bookings", focus: { uuid: b.uuid },
          fingerprint: fingerprint + "|confirm", dueDate: b.use_date || ""
        });
      }
    });
    return out.sort(function (a, b) {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return String(a.dueDate || "9999-12-31").localeCompare(String(b.dueDate || "9999-12-31"));
    });
  }
  function currentReminders() {
    var states = reminderStateMap();
    return generateReminders().filter(function (r) {
      var st = states[r.key];
      if (!st) return true;
      if (st.status === "snoozed" && st.snooze_until && Number(st.snooze_until) > H.now()) return false;
      if (st.status === "done" && st.fingerprint && st.fingerprint === r.fingerprint) return false;
      return true;
    });
  }
  function reminderStateFor(rem) {
    var found = (TJ.state.reminder_states || []).find(function (s) { return s && s.key === rem.key; });
    return found || { uuid: rem.uuid, key: rem.key, trip_uuid: rem.tripUuid, created_at: H.now() };
  }
  async function markReminder(rem, mode) {
    var rec = Object.assign({}, reminderStateFor(rem), {
      uuid: reminderStateFor(rem).uuid || rem.uuid, key: rem.key, trip_uuid: rem.tripUuid,
      status: mode === "done" ? "done" : "snoozed",
      fingerprint: rem.fingerprint, checkedFingerprint: mode === "done" ? rem.fingerprint : "",
      snooze_until: mode === "snoozed" ? H.now() + 24 * 60 * 60 * 1000 : 0
    });
    await saveNewRow("reminder_states", rec);
  }
  function reminderRow(rem, opts) {
    opts = opts || {};
    var row = el("div", "v6-reminder v6-reminder-" + rem.kind);
    row.appendChild(el("span", "v6-reminder-icon", rem.icon || "!"));
    var body = el("div", "v6-reminder-body");
    var head = el("div", "v6-reminder-head");
    head.appendChild(el("strong", "", rem.title));
    body.appendChild(head);
    body.appendChild(el("p", "", rem.text || ""));
    var actions = el("div", "v6-reminder-actions");
    var openBtn = el("button", "", rem.actionLabel || "查看"); openBtn.type = "button";
    openBtn.addEventListener("click", function () {
      if (opts.onOpen) opts.onOpen(rem);
      else openReminder(rem);
    });
    actions.appendChild(openBtn);
    var done = el("button", "", "已处理"); done.type = "button";
    done.addEventListener("click", async function () {
      try { await markReminder(rem, "done"); if (opts.onChanged) opts.onChanged(); else scheduleRefresh(); }
      catch (e) { alert("保存提醒状态失败：" + (e && e.message ? e.message : e)); }
    });
    actions.appendChild(done);
    var snooze = el("button", "", "暂时隐藏"); snooze.type = "button";
    snooze.addEventListener("click", async function () {
      try { await markReminder(rem, "snooze"); if (opts.onChanged) opts.onChanged(); else scheduleRefresh(); }
      catch (e) { alert("保存提醒状态失败：" + (e && e.message ? e.message : e)); }
    });
    actions.appendChild(snooze);
    body.appendChild(actions);
    row.appendChild(body);
    return row;
  }
  function openReminder(rem) {
    if (!rem) return;
    if (window.TJShare) TJShare.closeDialog(true);
    setTimeout(function () { openTripAt(rem.tripUuid, rem.tab, rem.focus); }, 10);
  }
  function openReminderCenter() {
    if (!window.TJShare) { toast("共享组件尚未加载"); return; }
    var list = currentReminders();
    var body = el("div", "v6-reminder-list");
    if (!list.length) {
      body.appendChild(emptySearch("目前没有需要处理的提醒", "出发前、清单未完成、预订临近、付款截止和明天行程会自动出现在这里。"));
    } else {
      body.appendChild(el("p", "tjDialog-note", "提醒只根据本机保存的日期和状态计算；已处理或暂时隐藏会保存在本机，并在数据变化时重新判断。"));
      var listBox = el("div", "v6-reminder-list");
      list.forEach(function (rem) {
        listBox.appendChild(reminderRow(rem, { onChanged: function () {
          refreshAll();
          TJShare.closeDialog(true);
          setTimeout(openReminderCenter, 20);
        }, onOpen: function (r) { TJShare.closeDialog(true); setTimeout(function () { openReminder(r); }, 10); } }));
      });
      body.appendChild(listBox);
    }
    TJShare.openDialog({ title: "近期需要处理", body: body, wide: !TJ.isDesktop, sheet: !TJ.isDesktop, actions: [{ label: "关闭", onClick: function () { TJShare.closeDialog(); } }] });
  }
  function buildHomeReminders() {
    var list = currentReminders();
    if (!list.length) return null;
    var box = el("section", "v6-home-reminders");
    var head = el("div", "v6-section-head");
    var left = el("div");
    left.appendChild(el("h2", "", "近期需要处理"));
    left.appendChild(el("p", "", "只列出真正临近的事项，完成后会自动更新。"));
    head.appendChild(left);
    var all = el("button", "tp-linkbtn", "查看全部 →"); all.type = "button";
    all.addEventListener("click", function () { openGlobalView("reminders"); });
    head.appendChild(all);
    box.appendChild(head);
    var listBox = el("div", "v6-reminder-list");
    list.slice(0, 3).forEach(function (rem) {
      listBox.appendChild(reminderRow(rem, { onOpen: function (r) { openReminder(r); } }));
    });
    box.appendChild(listBox);
    return box;
  }

  /* ---------- travel templates ---------- */
  function builtinChecklist() {
    return [
      { title: "护照 / 身份证", category: "document", important: true },
      { title: "确认交通和住宿", category: "transport", important: true },
      { title: "支付方式与少量现金", category: "document" },
      { title: "充电器 / 转接头", category: "luggage" },
      { title: "常用药品", category: "luggage" }
    ];
  }
  var BUILTIN_TEMPLATES = [
    {
      uuid: "builtin-japan-city", name: "日本城市自由行", builtin: true,
      description: "适合 3–5 天的城市慢旅行：抵达、城市漫步、博物馆与返程。",
      settings: { currency: "JPY" },
      days: [
        { offset: 0, items: [{ title: "抵达与入住" }, { title: "熟悉周边街区" }] },
        { offset: 1, items: [{ title: "城市漫步", start_time: "09:00" }, { title: "咖啡与街区", start_time: "14:00" }, { title: "晚间自由活动", start_time: "19:00" }] },
        { offset: 2, items: [{ title: "博物馆 / 公园", start_time: "09:30" }, { title: "自由探索", start_time: "15:00" }] },
        { offset: 3, items: [{ title: "最后购物", start_time: "10:00" }, { title: "返程", start_time: "17:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    },
    {
      uuid: "builtin-europe-multi", name: "欧洲多城市旅行", builtin: true,
      description: "适合 6–10 天多城市移动：每个城市留出抵达、探索和交通日。",
      settings: { currency: "EUR" },
      days: [
        { offset: 0, items: [{ title: "抵达第一座城市" }, { title: "入住与休息" }] },
        { offset: 1, items: [{ title: "城市漫步", start_time: "09:00" }, { title: "博物馆 / 老城", start_time: "14:00" }] },
        { offset: 2, items: [{ title: "前往下一座城市", start_time: "09:00" }, { title: "入住与自由探索", start_time: "16:00" }] },
        { offset: 3, items: [{ title: "第二座城市漫步", start_time: "09:00" }, { title: "当地餐馆", start_time: "18:00" }] },
        { offset: 4, items: [{ title: "城市间的交通", start_time: "10:00" }, { title: "自由活动", start_time: "15:00" }] },
        { offset: 5, items: [{ title: "最后一座城市", start_time: "09:00" }] },
        { offset: 6, items: [{ title: "返程", start_time: "11:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    },
    {
      uuid: "builtin-weekend", name: "周末短途旅行", builtin: true,
      description: "两天一夜的轻量结构，少安排一点，留出散步和休息。",
      settings: { currency: "CNY" },
      days: [
        { offset: 0, items: [{ title: "出发", start_time: "09:00" }, { title: "抵达与入住", start_time: "13:00" }, { title: "傍晚散步", start_time: "17:30" }] },
        { offset: 1, items: [{ title: "早餐与退房", start_time: "09:00" }, { title: "最后一段散步", start_time: "11:00" }, { title: "返程", start_time: "15:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    },
    {
      uuid: "builtin-self-drive", name: "自驾旅行", builtin: true,
      description: "为取车、路线、停留和还车留出空间。",
      settings: { currency: "CNY" },
      days: [
        { offset: 0, items: [{ title: "取车", start_time: "09:00" }, { title: "第一段自驾路线", start_time: "11:00" }, { title: "入住", start_time: "18:00" }] },
        { offset: 1, items: [{ title: "沿途停靠", start_time: "09:00" }, { title: "风景路段", start_time: "13:00" }, { title: "晚间休息", start_time: "19:00" }] },
        { offset: 2, items: [{ title: "返程路线", start_time: "10:00" }, { title: "还车", start_time: "17:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    },
    {
      uuid: "builtin-family", name: "家庭旅行", builtin: true,
      description: "节奏更松，给休息、用餐和突发情况留出弹性。",
      settings: { currency: "CNY" },
      days: [
        { offset: 0, items: [{ title: "抵达与入住" }, { title: "附近用餐与休息" }] },
        { offset: 1, items: [{ title: "上午轻松活动", start_time: "09:30" }, { title: "午休", start_time: "13:00" }, { title: "傍晚散步", start_time: "17:00" }] },
        { offset: 2, items: [{ title: "主要景点", start_time: "10:00" }, { title: "自由活动", start_time: "15:00" }] },
        { offset: 3, items: [{ title: "返程", start_time: "11:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    },
    {
      uuid: "builtin-business", name: "商务旅行", builtin: true,
      description: "以工作日程为主，预留交通、休息和返程时间。",
      settings: { currency: "CNY" },
      days: [
        { offset: 0, items: [{ title: "抵达与入住", start_time: "12:00" }, { title: "整理资料", start_time: "19:00" }] },
        { offset: 1, items: [{ title: "工作安排", start_time: "09:00" }, { title: "客户 / 会议", start_time: "14:00" }, { title: "晚间休息", start_time: "20:00" }] },
        { offset: 2, items: [{ title: "收尾工作", start_time: "09:00" }, { title: "返程", start_time: "16:00" }] }
      ],
      places: [], checklist: builtinChecklist(), budget: null, notes: ""
    }
  ];
  function userTemplates() { return (TJ.state.travel_templates || []).slice(); }
  function allTemplates() {
    return BUILTIN_TEMPLATES.concat(userTemplates().sort(function (a, b) { return (b.updated_at || b.t || 0) - (a.updated_at || a.t || 0); }));
  }
  function templateById(id) {
    return allTemplates().find(function (t) { return t.uuid === id; }) || null;
  }
  function templateName(t) { return (t && (t.name || t.title)) || "未命名模板"; }
  function templateCurrency(id) {
    var t = templateById(id);
    return t && t.settings && t.settings.currency ? t.settings.currency : "";
  }
  function templateOptions() {
    return [["", "不使用模板"]].concat(allTemplates().map(function (t) { return [t.uuid, templateName(t) + (t.builtin ? " · 内置" : " · 自定义")]; }));
  }
  function templateFromTrip(trip, opts) {
    var now = H.now();
    var base = trip.start_date || "";
    var places = rows("places", trip.uuid);
    var placeKeys = {};
    var tplPlaces = [];
    if (opts.includePlaces) {
      places.forEach(function (p, index) {
        var key = "p" + index;
        placeKeys[p.uuid] = key;
        tplPlaces.push({
          key: key, name: p.name || "未命名地点", type: p.type || "other", address: p.address || "",
          latitude: p.latitude != null ? p.latitude : null, longitude: p.longitude != null ? p.longitude : null,
          description: p.description || "", notes: p.notes || "", opening_hours: p.opening_hours || "",
          estimated_cost_minor: p.estimated_cost_minor != null && p.estimated_cost_minor !== "" ? p.estimated_cost_minor : null,
          estimated_stay_minutes: p.estimated_stay_minutes != null ? p.estimated_stay_minutes : null,
          favorite: p.favorite !== false
        });
      });
    }
    var days = [];
    if (opts.includeItinerary) {
      var byDay = {};
      rows("itinerary_items", trip.uuid).filter(function (x) { return x.kind !== "extra"; }).forEach(function (x) {
        var date = x.date || "";
        var offset = date && base ? dateDiff(date, base) : null;
        var key = offset == null ? "" : String(offset);
        (byDay[key] = byDay[key] || []).push({
          title: x.title || "行程", start_time: x.start_time || "", end_time: x.end_time || "",
          location_name: x.location_name || "", address: x.address || "", latitude: x.latitude != null ? x.latitude : null,
          longitude: x.longitude != null ? x.longitude : null, place_key: x.place_uuid ? placeKeys[x.place_uuid] || "" : "",
          transport: x.transport || "", estimated_cost_minor: x.estimated_cost_minor != null && x.estimated_cost_minor !== "" ? x.estimated_cost_minor : null,
          description: x.description || "", notes: x.notes || "", sort_order: x.sort_order || 0
        });
      });
      Object.keys(byDay).forEach(function (k) {
        days.push({ offset: k === "" ? null : Number(k), items: byDay[k].sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); }) });
      });
      days.sort(function (a, b) { return (a.offset == null ? 99999 : a.offset) - (b.offset == null ? 99999 : b.offset); });
    }
    var checklist = [];
    if (opts.includeChecklist) {
      rows("checklist_items", trip.uuid).forEach(function (x) {
        checklist.push({ title: x.title || "准备事项", category: x.category || "other", important: !!x.important, note: x.note || "" });
      });
    }
    var budget = null;
    if (opts.includeBudget) {
      var plan = rows("budget_plans", trip.uuid)[0] || null;
      budget = {
        total_minor: trip.budget_minor != null && trip.budget_minor !== "" ? Number(trip.budget_minor) : null,
        categories: plan && plan.categories ? JSON.parse(JSON.stringify(plan.categories)) : {}
      };
    }
    var settings = {};
    if (opts.includeSettings) settings.currency = trip.currency || "CNY";
    return {
      uuid: H.hex32(), name: opts.name || ((trip.title || "旅行") + " 模板"), description: opts.description || "",
      builtin: false, source_trip_uuid: trip.uuid, settings: settings, days: days, places: tplPlaces,
      checklist: checklist, budget: budget, notes: opts.includeNotes ? { summary: trip.summary || "", notes: trip.notes || "" } : {},
      created_at: now, updated_at: now, t: now
    };
  }
  function openSaveTemplateForm(trip) {
    var form = el("form", "tp-form");
    form.appendChild(makeField("模板名称 *", formInput("name", "text", (trip.title || "旅行") + " 模板", "例如：日本城市自由行", { required: "required", maxlength: "120" })));
    form.appendChild(makeField("模板说明（可选）", formTextarea("description", "", "适合什么类型的旅行？", 2)));
    var optionsBox = el("div", "v6-check-grid");
    [["includeItinerary", "每日行程结构", true], ["includePlaces", "常用地点", true], ["includeChecklist", "准备清单", true],
      ["includeBudget", "预算分类 / 预算", false], ["includeNotes", "常用备注", true], ["includeSettings", "旅行设置（币种）", true]].forEach(function (x) {
      var lab = el("label", "v6-check-row");
      var cb = document.createElement("input"); cb.type = "checkbox"; cb.name = x[0]; cb.checked = !!x[2];
      lab.appendChild(cb); lab.appendChild(document.createTextNode(x[1]));
      optionsBox.appendChild(lab);
    });
    var contentGroup = el("div", "v6-field");
    contentGroup.appendChild(el("span", "", "要包含的内容"));
    contentGroup.appendChild(optionsBox);
    contentGroup.appendChild(el("small", "tp-help", "不会复制账单、预订、照片、日记、实际到访记录或实际时间。"));
    form.appendChild(contentGroup);
    form.appendChild(el("p", "tp-form-hint", "模板只保存结构，应用时会生成新的 UUID；修改新旅行不会影响原旅行或模板。"));
    TJPlan.showFormDialog("保存为旅行模板", form, "保存模板", async function () {
      var name = trimText(formValue(form, "name"));
      if (!name) throw new Error("请填写模板名称");
      var div = optionsBox.querySelectorAll("input[type=checkbox]");
      var opts = { name: name, description: trimText(formValue(form, "description")), includeItinerary: div[0].checked, includePlaces: div[1].checked, includeChecklist: div[2].checked, includeBudget: div[3].checked, includeNotes: div[4].checked, includeSettings: div[5].checked };
      var tpl = templateFromTrip(trip, opts);
      for (var i = 0; i < div.length; i++) if (!div[i].checked) { /* options already read */ }
      await saveNewRow("travel_templates", tpl);
      toast("旅行模板已保存");
    });
  }
  async function applyTemplateToTrip(tripOrUuid, templateId) {
    var trip = typeof tripOrUuid === "string" ? tripBy(tripOrUuid) : tripOrUuid;
    if (!trip) throw new Error("找不到新旅行");
    var tpl = templateById(templateId);
    if (!tpl) throw new Error("找不到模板");
    var base = trip.start_date || "";
    var placeMap = {};
    var counts = { places: 0, itinerary_items: 0, checklist_items: 0, budget_plans: 0 };
    var ops = [];
    function prepare(store, rec) {
      rec.created_at = rec.created_at || H.now();
      rec.updated_at = rec.updated_at || rec.created_at;
      rec.t = rec.t || rec.updated_at;
      ops.push(TJ.put(store, rec));
      var list = TJ.state[store] || (TJ.state[store] = []);
      var idx = list.findIndex(function (x) { return x.uuid === rec.uuid; });
      if (idx >= 0) list[idx] = rec; else list.push(rec);
      return rec;
    }
    (tpl.places || []).forEach(function (p) {
      var rec = prepare("places", {
        uuid: H.hex32(), trip_uuid: trip.uuid, name: p.name || "未命名地点", type: p.type || "other",
        address: p.address || "", latitude: p.latitude != null ? p.latitude : null, longitude: p.longitude != null ? p.longitude : null,
        description: p.description || "", notes: p.notes || "", opening_hours: p.opening_hours || "",
        estimated_cost_minor: p.estimated_cost_minor != null && p.estimated_cost_minor !== "" ? p.estimated_cost_minor : null,
        estimated_stay_minutes: p.estimated_stay_minutes != null ? p.estimated_stay_minutes : null,
        favorite: p.favorite !== false, visited: false, image: ""
      });
      if (p.key) placeMap[p.key] = rec.uuid;
      counts.places++;
    });
    (tpl.days || []).forEach(function (day) {
      var date = (base && day.offset != null) ? addDays(base, Number(day.offset)) : "";
      (day.items || []).forEach(function (it, index) {
        prepare("itinerary_items", {
          uuid: H.hex32(), trip_uuid: trip.uuid, kind: "plan", title: it.title || "行程", date: date,
          start_time: it.start_time || "", end_time: it.end_time || "", location_name: it.location_name || "",
          address: it.address || "", latitude: it.latitude != null ? it.latitude : null, longitude: it.longitude != null ? it.longitude : null,
          place_uuid: it.place_key ? placeMap[it.place_key] || "" : "", transport: it.transport || "",
          estimated_cost_minor: it.estimated_cost_minor != null && it.estimated_cost_minor !== "" ? it.estimated_cost_minor : null,
          description: it.description || "", notes: it.notes || "", state: "planned",
          actual_date: "", actual_start: "", actual_end: "", actual_location_name: "", actual_transport: "", actual_cost_minor: null,
          actual_note: "", sort_order: index
        });
        counts.itinerary_items++;
      });
    });
    (tpl.checklist || []).forEach(function (it, index) {
      prepare("checklist_items", {
        uuid: H.hex32(), trip_uuid: trip.uuid, title: it.title || "准备事项", category: it.category || "other",
        important: !!it.important, note: it.note || "", done: false, due_date: "", sort_order: index
      });
      counts.checklist_items++;
    });
    if (tpl.budget && (tpl.budget.categories || tpl.budget.total_minor != null)) {
      prepare("budget_plans", {
        uuid: H.hex32(), trip_uuid: trip.uuid, categories: Object.assign({}, tpl.budget.categories || {})
      });
      counts.budget_plans++;
      if ((trip.budget_minor == null || trip.budget_minor === "") && tpl.budget.total_minor != null) {
        trip.budget_minor = Number(tpl.budget.total_minor);
        trip.t = H.now();
        ops.push(TJ.saveRecord(trip, null));
      }
    }
    if (tpl.notes && trip) {
      var changed = false;
      if (!trimText(trip.summary) && tpl.notes.summary) { trip.summary = tpl.notes.summary; changed = true; }
      if (!trimText(trip.notes) && tpl.notes.notes) { trip.notes = tpl.notes.notes; changed = true; }
      if (changed) { trip.t = H.now(); ops.push(TJ.saveRecord(trip, null)); }
    }
    await Promise.all(ops);
    if (window.TJPlan && TJPlan.toast && (counts.places || counts.itinerary_items || counts.checklist_items || counts.budget_plans)) {
      TJPlan.toast("已应用模板：" + counts.itinerary_items + " 项行程、" + counts.places + " 个地点、" + counts.checklist_items + " 项清单");
    }
    return counts;
  }
  function openTemplateManager() {
    if (!window.TJShare) { toast("共享组件尚未加载"); return; }
    var list = allTemplates();
    var body = el("div", "v6-template-manager");
    body.appendChild(el("p", "tjDialog-note", "内置模板只提供空白结构和示例，不包含虚构预订、账单或到访记录。自定义模板只保存结构，应用时会生成新的 UUID。"));
    var listBox = el("div", "v6-template-list");
    list.forEach(function (tpl) {
      var row = el("div", "v6-template-row");
      var info = el("div", "v6-template-info");
      info.appendChild(el("strong", "", templateName(tpl)));
      info.appendChild(el("span", "tp-badge " + (tpl.builtin ? "plain" : "scheduled"), tpl.builtin ? "内置" : "自定义"));
      if (tpl.description) info.appendChild(el("p", "", tpl.description));
      var use = el("button", "v6-action primary", "使用此模板"); use.type = "button";
      use.addEventListener("click", function () {
        window.TJ_V6_TEMPLATE_ID = tpl.uuid;
        TJShare.closeDialog(true);
        if (window.TJ_NEW_TRIP) window.TJ_NEW_TRIP();
      });
      info.appendChild(use);
      if (!tpl.builtin) {
        var del = el("button", "v6-action danger", "删除模板"); del.type = "button";
        del.addEventListener("click", async function () {
          if (!confirm("删除这个自定义模板？已经用它创建过的旅行不会受影响。")) return;
          try {
            await removeNewRow("travel_templates", "travel_template", tpl, "模板已删除");
            TJShare.closeDialog(true); setTimeout(openTemplateManager, 20);
          } catch (e) { alert("删除模板失败：" + (e && e.message ? e.message : e)); }
        });
        info.appendChild(del);
      }
      row.appendChild(info);
      listBox.appendChild(row);
    });
    body.appendChild(listBox);
    TJShare.openDialog({ title: "旅行模板", body: body, wide: true, sheet: !TJ.isDesktop, actions: [{ label: "新建旅行", kind: "primary", onClick: function () { window.TJ_V6_TEMPLATE_ID = ""; TJShare.closeDialog(true); if (window.TJ_NEW_TRIP) window.TJ_NEW_TRIP(); } }, { label: "关闭", onClick: function () { TJShare.closeDialog(); } }] });
  }

  /* ---------- annual report / archive ---------- */
  function tripYear(trip) { return yearOf(trip.start_date) || yearOf(trip.end_date) || ""; }
  function annualDataYears() {
    var set = {};
    (TJ.state.trips || []).forEach(function (t) { var y = tripYear(t); if (y) set[y] = true; });
    return Object.keys(set).sort().reverse();
  }
  function annualYears() {
    var current = new Date().getFullYear();
    var numbers = annualDataYears().map(Number);
    var min = Math.min.apply(null, [current - 10].concat(numbers));
    var max = Math.max.apply(null, [current + 10].concat(numbers));
    var years = [];
    for (var y = max; y >= min; y--) years.push(String(y));
    return years;
  }
  function annualTabYears(allYears) {
    var show = {};
    annualDataYears().forEach(function (y) { show[y] = true; });
    var current = new Date().getFullYear();
    for (var offset = -1; offset <= 1; offset++) show[String(current + offset)] = true;
    if (archiveYear) show[archiveYear] = true;
    return allYears.filter(function (y) { return show[y]; });
  }
  function pickArchiveYear(years) {
    if (archiveYear && years.indexOf(archiveYear) >= 0) return archiveYear;
    var current = String(new Date().getFullYear());
    if (years.indexOf(current) >= 0) return current;
    return years[0];
  }
  function cnyOfExpense(e, trip) {
    if (!e) return null;
    if ((trip.currency || "CNY") === "CNY") return Number(e.amount_minor) || 0;
    if (e.cny_minor != null && e.cny_minor !== "") return Number(e.cny_minor) || 0;
    if (e.cny_rate != null && Number(e.cny_rate) > 0) return Math.round((Number(e.amount_minor) || 0) * Number(e.cny_rate));
    return null;
  }
  function computeAnnualReport(year) {
    if (archiveCache.rev === TJ.rev && archiveCache.year === year && archiveCache.data) return archiveCache.data;
    var trips = (TJ.state.trips || []).filter(function (t) { return tripYear(t) === String(year); });
    var tripSet = {};
    trips.forEach(function (t) { tripSet[t.uuid] = true; });
    var days = 0, countries = {}, cities = {}, visitedPlaces = {}, photoCount = 0, diaryCount = 0;
    var currencyTotals = {}, monthSpend = {}, monthTrips = {}, totalCNY = 0, unconverted = 0;
    var longest = null, tripRows = [];
    trips.forEach(function (trip) {
      var d = window.TJPlan && TJPlan.duration ? TJPlan.duration(trip) : H.days ? H.days(trip) : null;
      if (d) days += d;
      if (d && (!longest || d > longest.days)) longest = { uuid: trip.uuid, title: trip.title || "未命名旅行", days: d };
      if (trip.country) countries[trimText(trip.country).toLowerCase()] = trimText(trip.country);
      if (trip.city) cities[trimText(trip.city).toLowerCase()] = trimText(trip.city);
      if (trip.start_date) {
        var mm = String(trip.start_date).slice(5, 7);
        monthTrips[mm] = (monthTrips[mm] || 0) + 1;
      }
      (TJ.state.places || []).filter(function (p) { return p.trip_uuid === trip.uuid && window.TJPlan && TJPlan.placeVisited(p, trip.uuid); }).forEach(function (p) {
        var keyBase = (p.name || "").trim().toLowerCase() + "|" + (p.latitude != null ? p.latitude : "") + "|" + (p.longitude != null ? p.longitude : "");
        var key = (p.name || p.latitude != null || p.longitude != null) ? keyBase : (p.uuid || keyBase);
        visitedPlaces[key] = true;
      });
      photoCount += (TJ.state.photos || []).filter(function (p) { return p.trip_uuid === trip.uuid; }).length;
      tripRows.push(trip);
    });
    diaryCount = (TJ.state.diary_entries || []).filter(function (d) { return tripSet[d.trip_uuid]; }).length;
    (TJ.state.expenses || []).forEach(function (e) {
      if (!tripSet[e.trip_uuid]) return;
      var trip = tripBy(e.trip_uuid);
      var cur = (trip && trip.currency) || "CNY";
      var amt = Number(e.amount_minor) || 0;
      currencyTotals[cur] = (currencyTotals[cur] || 0) + amt;
      var cny = cnyOfExpense(e, trip || { currency: cur });
      if (cny == null) unconverted += 1;
      else {
        totalCNY += cny;
        var mm = String(e.spent_on || "").slice(5, 7);
        if (mm) monthSpend[mm] = (monthSpend[mm] || 0) + cny;
      }
    });
    var photos = (TJ.state.photos || []).filter(function (p) { return tripSet[p.trip_uuid]; }).slice(0, 8);
    var data = {
      year: String(year), trips: trips.length, days: days, countries: Object.keys(countries).map(function (k) { return countries[k]; }),
      cities: Object.keys(cities).map(function (k) { return cities[k]; }), visitedPlaces: Object.keys(visitedPlaces).length,
      photoCount: photoCount, diaryCount: diaryCount, totalCNY: totalCNY, unconverted: unconverted,
      currencyTotals: currencyTotals, monthSpend: monthSpend, monthTrips: monthTrips, longest: longest,
      tripRows: tripRows, photos: photos
    };
    archiveCache = { rev: TJ.rev, year: String(year), data: data };
    return data;
  }
  function annualBars(monthMap, max, fmt) {
    var box = el("div", "v6-month-grid");
    for (var m = 1; m <= 12; m++) {
      var key = ("0" + m).slice(-2);
      var v = Number(monthMap[key]) || 0;
      var cell = el("div", "v6-month-cell");
      var bar = el("span", "v6-month-bar");
      bar.style.height = (v ? Math.max(4, Math.round(v * 100 / (max || 1))) : 1) + "%";
      if (!v) bar.style.opacity = ".25";
      cell.appendChild(bar);
      if (fmt) cell.appendChild(el("span", "", fmt(v)));
      cell.appendChild(el("span", "", String(m)));
      box.appendChild(cell);
    }
    return box;
  }
  function renderArchivePage(container, desktop) {
    container.innerHTML = "";
    var page = el("div", "v6-page v6-archive-page");
    var hero = el("section", "v6-hero v6-hero-archive");
    var hi = el("div", "v6-hero-inner");
    hi.appendChild(el("p", "v6-eyebrow", "THE YEARS, IN MEMORY"));
    hi.appendChild(el("h1", "", "年度旅行档案"));
    hi.appendChild(el("p", "v6-hero-lead", "把多年旅行按年份整理成真实的总览。所有数字都来自本地保存的行程、地点、账单和照片。"));
    hero.appendChild(hi); page.appendChild(hero);
    var body = el("div", "v6-body");
    var years = annualYears();
    var year = pickArchiveYear(years);
    archiveYear = year;
    var tabYears = annualTabYears(years);
    var toolbar = el("div", "v6-section-head");
    var tl = el("div"); tl.appendChild(el("h2", "", "按年份回看")); tl.appendChild(el("p", "", "按出发年份归属旅行；跨年旅行归入出发年。年份下拉已包含前后年份可选；没有旅行的年份显示空档案。"));
    toolbar.appendChild(tl);
    var right = el("div", "v6-archive-tools");
    var yearSel = formSelect("archive-year", years.map(function (y) { return [y, y + " 年"]; }), year);
    yearSel.addEventListener("change", function () { archiveYear = yearSel.value; renderArchivePage(container, desktop); });
    right.appendChild(makeField("年份", yearSel));
    toolbar.appendChild(right);
    body.appendChild(toolbar);
    var yearBar = el("div", "v6-year-tabs");
    tabYears.forEach(function (y) {
      var b = el("button", "v6-year-tab" + (y === year ? " on" : ""), y); b.type = "button";
      b.addEventListener("click", function () { archiveYear = y; renderArchivePage(container, desktop); });
      yearBar.appendChild(b);
    });
    body.appendChild(yearBar);
    var data = computeAnnualReport(year);
    if (!data.trips) {
      body.appendChild(emptySearch(year + " 年还没有旅行", "换一个年份，或先创建一段新的旅行。"));
    } else {
      var grid = el("div", "v6-stat-grid");
      function stat(label, value, sub) {
        var n = el("div", "v6-stat"); n.appendChild(el("span", "", label)); n.appendChild(el("strong", "", value)); if (sub) n.appendChild(el("small", "", sub)); return n;
      }
      grid.appendChild(stat("旅行次数", data.trips + " 次", data.longest ? "最长 " + data.longest.days + " 天" : ""));
      grid.appendChild(stat("旅行总天数", data.days + " 天", "按旅行开始 / 结束日期"));
      grid.appendChild(stat("国家 / 城市", data.countries.length + " / " + data.cities.length, "去重统计"));
      grid.appendChild(stat("到访地点", data.visitedPlaces + " 个", "基于已保存的到访与完成行程"));
      grid.appendChild(stat("实际支出（人民币参考）", data.totalCNY ? money(data.totalCNY, "CNY") : "—", data.unconverted ? data.unconverted + " 笔外币未填汇率，未计入" : "币种与汇率来自保存的记录"));
      grid.appendChild(stat("照片", data.photoCount + " 张", "该年度旅行内照片"));
      grid.appendChild(stat("旅行日记", data.diaryCount + " 篇", "该年度旅行内日记"));
      grid.appendChild(stat("最长的一次旅行", data.longest ? data.longest.days + " 天" : "—", data.longest ? data.longest.title : ""));
      body.appendChild(grid);
      if (data.currencyTotals && Object.keys(data.currencyTotals).length) {
        var box = el("div", "v6-card v6-year-currencies");
        box.appendChild(el("h3", "", "按币种统计的实际账单"));
        Object.keys(data.currencyTotals).forEach(function (cur) {
          var r = el("div", "v6-meta-row"); r.appendChild(el("b", "", cur)); r.appendChild(el("span", "", money(data.currencyTotals[cur], cur))); box.appendChild(r);
        });
        box.appendChild(el("p", "v6-muted", "不同币种不会直接相加。人民币参考金额只统计行程币种为 CNY 或已填写 CNY 参考汇率的账单。"));
        body.appendChild(box);
      }
      var charts = el("div", "v6-archive-charts");
      var tripMonth = el("section", "v6-card");
      tripMonth.appendChild(el("h3", "", "月度旅行分布"));
      tripMonth.appendChild(annualBars(data.monthTrips, Math.max.apply(null, [1].concat(Object.keys(data.monthTrips).map(function (k) { return data.monthTrips[k]; }))), function (v) { return v ? v + " 次" : ""; }));
      charts.appendChild(tripMonth);
      var spendMonth = el("section", "v6-card");
      spendMonth.appendChild(el("h3", "", "月度消费趋势"));
      spendMonth.appendChild(annualBars(data.monthSpend, Math.max.apply(null, [1].concat(Object.keys(data.monthSpend).map(function (k) { return data.monthSpend[k]; }))), function (v) { return v ? "¥" + Math.round(v / 100) : ""; }));
      spendMonth.appendChild(el("p", "v6-muted", "只统计可换算为人民币的账单；相同月份按自然月汇总。"));
      charts.appendChild(spendMonth);
      body.appendChild(charts);
      var dest = el("section", "v6-section");
      dest.appendChild(el("h3", "", "这一年走过的地方"));
      dest.appendChild(el("p", "v6-muted", "国家：" + (data.countries.length ? data.countries.join("、") : "暂未填写") + "　城市：" + (data.cities.length ? data.cities.join("、") : "暂未填写")));
      body.appendChild(dest);
      var tripList = el("section", "v6-section");
      tripList.appendChild(el("h3", "", year + " 年的旅行"));
      var tripBox = el("div", "v6-trip-links");
      data.tripRows.forEach(function (t) {
        var b = el("button", "v6-result");
        b.type = "button";
        var icon = el("span", "v6-result-icon", "✈");
        var main = el("span", "v6-result-main");
        var top = el("span", "v6-result-top");
        top.appendChild(el("strong", "", t.title || "未命名旅行"));
        main.appendChild(top);
        main.appendChild(el("span", "v6-result-meta", fmtDate(t.start_date) + (t.end_date ? " — " + fmtDate(t.end_date) : "") + (t.country || t.city ? " · " + [t.country, t.city].filter(Boolean).join(" ") : "")));
        b.appendChild(icon); b.appendChild(main);
        b.addEventListener("click", function () { openTripAt(t.uuid, "overview", null); });
        tripBox.appendChild(b);
      });
      tripList.appendChild(tripBox);
      body.appendChild(tripList);
      if (data.photos.length) {
        var photoSec = el("section", "v6-section");
        photoSec.appendChild(el("h3", "", "年度照片精选"));
        var pg = el("div", "v6-review-photo-grid");
        data.photos.slice(0, 8).forEach(function (p) {
          var img = document.createElement("img"); img.alt = p.caption || "旅行照片";
          TJ.setFileImage(img, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
          img.addEventListener("click", function () { if (TJPlan.openPhoto) TJPlan.openPhoto(p.trip_uuid, p.uuid); });
          pg.appendChild(img);
        });
        photoSec.appendChild(pg);
        body.appendChild(photoSec);
      }
    }
    page.appendChild(body); container.appendChild(page);
  }
  function openGlobalView(view) {
    if (TJ.isDesktop && window.TJ_DESKTOP_NAV) window.TJ_DESKTOP_NAV.navigate(view);
    else if (window.TJ_MOBILE_NAV) {
      if (view === "sync") window.TJ_MOBILE_NAV.show("settings");
      else window.TJ_MOBILE_NAV.show(view);
    }
  }

  function renderRemindersPage(container, desktop) {
    container.innerHTML = "";
    var page = el("div", "v6-page v6-reminders-page");
    var hero = el("section", "v6-hero");
    var hi = el("div", "v6-hero-inner");
    hi.appendChild(el("p", "v6-eyebrow", "REMINDERS, IN TIME"));
    hi.appendChild(el("h1", "", "近期提醒"));
    hi.appendChild(el("p", "v6-hero-lead", "只列出真正临近的事项。出发、清单、预订和付款状态变化后，提醒会自动更新。"));
    hero.appendChild(hi); page.appendChild(hero);
    var body = el("div", "v6-body");
    var list = currentReminders();
    if (!list.length) {
      body.appendChild(emptySearch("目前没有需要处理的提醒", "出发前、清单未完成、预订临近、付款截止和明天行程会自动出现在这里。"));
    } else {
      body.appendChild(el("p", "v6-small-note", "提醒只根据本机保存的日期和状态计算；已处理或暂时隐藏会保存在本机，并在数据变化时重新判断。"));
      var listBox = el("div", "v6-reminder-list");
      list.forEach(function (rem) {
        listBox.appendChild(reminderRow(rem, { onChanged: function () { refreshAll(); } }));
      });
      body.appendChild(listBox);
    }
    page.appendChild(body); container.appendChild(page);
  }

  function renderMobileBillsPage(container) {
    container.innerHTML = "";
    var page = el("div", "v6-page v6-bills-page");
    var hero = el("section", "v6-hero v6-hero-bills");
    var hi = el("div", "v6-hero-inner");
    hi.appendChild(el("p", "v6-eyebrow", "TRAVEL LEDGER"));
    hi.appendChild(el("h1", "", "旅行账本"));
    hi.appendChild(el("p", "v6-hero-lead", "所有旅程的花费与预算，按旅行汇总在这里。"));
    hero.appendChild(hi); page.appendChild(hero);
    var body = el("div", "v6-body");
    var trips = TJ.state.trips || [];
    var totals = {};
    trips.forEach(function (trip) {
      var cur = trip.currency || "CNY";
      var spent = H.sumExpenses(trip.uuid);
      if (!totals[cur]) totals[cur] = { amount: 0, trips: 0, expenses: 0 };
      totals[cur].amount += spent;
      totals[cur].trips += 1;
      totals[cur].expenses += H.expensesOf(trip.uuid).length;
    });
    var currencies = Object.keys(totals);
    if (currencies.length) {
      var grid = el("div", "v6-stat-grid");
      currencies.forEach(function (cur) {
        var n = el("div", "v6-stat");
        n.appendChild(el("span", "", "花费 · " + cur));
        n.appendChild(el("strong", "", H.money(totals[cur].amount, cur)));
        n.appendChild(el("small", "", totals[cur].trips + " 段旅行 · " + totals[cur].expenses + " 笔花费"));
        grid.appendChild(n);
      });
      body.appendChild(grid);
    }
    if (!trips.length) {
      body.appendChild(emptySearch("还没有旅行账本", "先创建一段旅行，再开始记录花费和预算。"));
    } else {
      var listHead = el("div", "v6-section-head");
      var lh = el("div");
      lh.appendChild(el("h2", "", "各旅行的花费"));
      lh.appendChild(el("p", "", trips.length + " 段旅行 · " + (TJ.state.expenses || []).length + " 笔账单"));
      listHead.appendChild(lh);
      body.appendChild(listHead);
      var list = el("div", "v6-ledger-list");
      trips.forEach(function (trip) {
        var spent = H.sumExpenses(trip.uuid);
        var cur = trip.currency || "CNY";
        var budget = trip.budget_minor != null ? Number(trip.budget_minor) : null;
        var over = budget != null && budget > 0 && spent > budget;
        var card = el("button", "v6-card v6-ledger-trip"); card.type = "button";
        var top = el("div", "v6-ledger-trip-top");
        var main = el("div", "v6-ledger-trip-main");
        main.appendChild(el("span", "v6-ledger-date", trip.start_date ? H.fmtDate(trip.start_date) : "日期未定"));
        main.appendChild(el("strong", "", trip.title || "未命名旅行"));
        main.appendChild(el("span", "v6-ledger-trip-meta", [trip.city, trip.country, H.expensesOf(trip.uuid).length + " 笔账单"].filter(Boolean).join(" · ")));
        top.appendChild(main);
        var amount = el("div", "v6-ledger-trip-amount");
        amount.appendChild(el("strong", "", H.money(spent, cur)));
        amount.appendChild(el("small", "", budget != null ? "预算 " + H.money(budget, cur) : "未设置预算"));
        top.appendChild(amount);
        card.appendChild(top);
        if (budget != null && budget > 0) {
          var pct = Math.min(100, Math.round(spent * 100 / budget));
          var line = el("div", "v6-ledger-budget");
          line.appendChild(el("span", "", over ? "超支 " + H.money(spent - budget, cur) : "剩余 " + H.money(budget - spent, cur)));
          card.appendChild(line);
          var bar = el("div", "tp-progress");
          var fill = document.createElement("i");
          fill.style.width = pct + "%"; if (over) fill.className = "over";
          bar.appendChild(fill); card.appendChild(bar);
        }
        card.addEventListener("click", function () { openTripAt(trip.uuid, "budget"); });
        list.appendChild(card);
      });
      body.appendChild(list);
    }
    page.appendChild(body); container.appendChild(page);
  }

  /* ---------- data management ---------- */
  function pickLocalFile(accept) {
    return new Promise(function (resolve) {
      var input = document.createElement("input");
      input.type = "file"; input.accept = accept || ".zip,.json,.tjshare";
      input.style.position = "fixed"; input.style.left = "-9999px"; input.setAttribute("aria-hidden", "true");
      document.body.appendChild(input);
      input.addEventListener("change", function () { resolve(input.files && input.files[0] || null); setTimeout(function () { input.remove(); }, 0); }, { once: true });
      input.click();
    });
  }
  function verifyBackupFile() {
    if (!window.TJShare) { toast("共享组件尚未加载"); return; }
    pickLocalFile(".zip,.json,.tjshare").then(async function (file) {
      if (!file) return;
      try {
        var pkg = await TJShare.parsePackage(file);
        var d = pkg.data || {};
        var rowsInfo = [
          ["旅行", (d.trips || []).length], ["照片", (d.photos || []).length], ["账单", (d.expenses || []).length],
          ["行程", (d.itinerary_items || []).length], ["地点", (d.places || []).length], ["预订", (d.bookings || []).length],
          ["日记", (d.diary_entries || []).length], ["删除标记", (d.tombstones || []).length],
          ["附件文件", (pkg.files ? Object.keys(pkg.files).length : 0)], ["自定义模板", (d.travel_templates || []).length],
          ["时间轴事件", (d.timeline_events || []).length], ["旅行备注", (d.travel_notes || []).length]
        ];
        var body = el("div");
        body.appendChild(el("p", "tjDialog-lead", "文件可以正常解析，文件结构与 manifest 通过完整性检查。未写入本地数据。"));
        var info = el("div", "tjFileInfo");
        info.appendChild(el("b", "", file.name));
        info.appendChild(el("span", "", "类型：" + (pkg.kind === "backup" ? "完整备份" : "共享包") + " · 导出时间：" + fmtTime(pkg.exportedAt) + " · " + Math.max(1, Math.round(pkg.size / 1024)) + " KB"));
        body.appendChild(info);
        var list = el("div", "v6-meta-list");
        rowsInfo.forEach(function (x) { var r = el("div", "v6-meta-row"); r.appendChild(el("b", "", x[0])); r.appendChild(el("span", "", String(x[1]))); list.appendChild(r); });
        body.appendChild(list);
        TJShare.openDialog({ title: "备份完整性检查", body: body, actions: [{ label: "关闭", onClick: function () { TJShare.closeDialog(); } }], wide: true });
      } catch (e) {
        var body2 = el("div");
        body2.appendChild(el("p", "tjDialog-error", "无法通过检查：" + (e && e.message ? e.message : e)));
        body2.appendChild(el("p", "tjDialog-note", "文件可能不是 Travel Journal 备份、被截断，或包含无法识别的内容。未修改本地数据。"));
        TJShare.openDialog({ title: "备份完整性检查失败", body: body2, actions: [{ label: "关闭", onClick: function () { TJShare.closeDialog(); } }] });
      }
    });
  }
  function renderDataPage(container, desktop) {
    container.innerHTML = "";
    var page = el("div", "v6-page v6-data-page");
    var hero = el("section", "v6-hero v6-hero-data");
    var hi = el("div", "v6-hero-inner");
    hi.appendChild(el("p", "v6-eyebrow", "YOUR DATA, YOURS"));
    hi.appendChild(el("h1", "", "数据管理与恢复"));
    hi.appendChild(el("p", "v6-hero-lead", "本地数据概览、备份、完整性检查与导入恢复。没有账号、没有云端同步，所有数据都在这台设备的浏览器里。"));
    hero.appendChild(hi); page.appendChild(hero);
    var body = el("div", "v6-body");
    var counts = [
      ["旅行", (TJ.state.trips || []).length], ["行程", (TJ.state.itinerary_items || []).length], ["地点", (TJ.state.places || []).length],
      ["账单", (TJ.state.expenses || []).length], ["预订", (TJ.state.bookings || []).length], ["照片", (TJ.state.photos || []).length],
      ["日记", (TJ.state.diary_entries || []).length], ["自定义模板", (TJ.state.travel_templates || []).length],
      ["时间轴事件", (TJ.state.timeline_events || []).length], ["旅行备注", (TJ.state.travel_notes || []).length]
    ];
    var grid = el("div", "v6-stat-grid");
    counts.forEach(function (c) { var n = el("div", "v6-stat"); n.appendChild(el("span", "", c[0])); n.appendChild(el("strong", "", String(c[1]))); grid.appendChild(n); });
    body.appendChild(grid);
    var metaCard = el("section", "v6-card v6-data-meta");
    metaCard.appendChild(el("h2", "", "最近一次备份与导入"));
    var metaList = el("div", "v6-meta-list");
    var backupRow = el("div", "v6-meta-row"); backupRow.appendChild(el("b", "", "最近一次完整备份")); var backupVal = el("span", "", "读取中…"); backupRow.appendChild(backupVal); metaList.appendChild(backupRow);
    var backupContentRow = el("div", "v6-meta-row"); backupContentRow.appendChild(el("b", "", "上次备份内容")); var backupContentVal = el("span", "", "读取中…"); backupContentRow.appendChild(backupContentVal); metaList.appendChild(backupContentRow);
    var importRow = el("div", "v6-meta-row"); importRow.appendChild(el("b", "", "最近一次导入")); var importVal = el("span", "", "读取中…"); importRow.appendChild(importVal); metaList.appendChild(importRow);
    metaCard.appendChild(metaList);
    var metaNote = el("p", "v6-muted", "完整备份包含全部旅行、照片、行程、地点、清单、预订、账单、日记、总结、模板、时间轴事件、旅行备注、提醒状态和删除标记。");
    metaCard.appendChild(metaNote);
    body.appendChild(metaCard);
    (async function () {
      var backup = await TJ.kvGet("lastBackup");
      if (!backup) backup = await TJ.kvGet("lastExport");
      if (backup && backup.kind === "backup") {
        backupVal.textContent = fmtTime(backup.exportedAt) + " · " + (backup.tripCount != null ? backup.tripCount + " 段旅行" : "");
        if (backup.counts) {
          var bc = backup.counts;
          backupContentVal.textContent = "旅行 " + (bc.trips || 0) + " · 照片 " + (bc.photos || 0) + " · 账单 " + (bc.expenses || 0) +
            " · 行程 " + (bc.itinerary_items || 0) + " · 地点 " + (bc.places || 0) + " · 预订 " + (bc.bookings || 0) +
            " · 日记 " + (bc.diary_entries || 0) + " · 模板 " + (bc.travel_templates || 0);
        } else backupContentVal.textContent = "旧版本备份，未记录分类摘要";
      } else { backupVal.textContent = "还没有完整备份"; backupContentVal.textContent = "—"; }
      var imp = await TJ.kvGet("lastImport");
      if (imp) importVal.textContent = fmtTime(imp.receivedAt || imp.exportedAt) + " · " + ((imp.sender && imp.sender.name) || imp.filename || "已导入");
      else importVal.textContent = "还没有导入记录";
    })().catch(function () { backupVal.textContent = "—"; backupContentVal.textContent = "—"; importVal.textContent = "—"; });

    var backupCard = el("section", "v6-card v6-data-actions");
    backupCard.appendChild(el("h2", "", "备份与恢复"));
    backupCard.appendChild(el("p", "v6-muted", "建议在换设备、清除浏览器数据或大量修改前导出完整备份。导入前会先给出新增、更新、重复与缺失文件预览，只有确认后才会写入。"));
    var row = el("div", "v6-action-row");
    function act(label, fn, cls) { var b = el("button", "v6-action" + (cls ? " " + cls : ""), label); b.type = "button"; b.addEventListener("click", fn); row.appendChild(b); }
    act("导出完整备份", function () { if (window.TJShare) TJShare.openExportDialog("backup"); }, "primary");
    act("校验备份 ZIP", verifyBackupFile);
    act("导入共享包 / 备份", function () { if (window.TJShare) TJShare.openImportFlow(); });
    act("模板管理", function () { openTemplateManager(); });
    backupCard.appendChild(row);
    backupCard.appendChild(el("p", "v6-muted", "覆盖恢复会清空当前本地数据；合并导入保留两边较新的记录并遵守删除标记。当前没有跨设备自动同步。"));
    body.appendChild(backupCard);

    var note = el("p", "v6-muted v6-data-note", "本页面不显示无法准确获取的“数据大小”。文件体积取决于原始照片与附件，照片数量、文件索引和 ZIP 校验结果均来自真实本地数据。");
    body.appendChild(note);
    page.appendChild(body); container.appendChild(page);
  }

  window.TJV6 = {
    setSearchQuery: setSearchQuery,
    openQuickRecordCenter: openQuickRecordCenter,
    openTravelNoteForm: openTravelNoteForm,
    openTripAt: openTripAt,
    buildTimeline: buildTimeline,
    buildReview: buildReview,
    buildHomeReminders: buildHomeReminders,
    openReminderCenter: openReminderCenter,
    openTemplateManager: openTemplateManager,
    openSaveTemplateForm: openSaveTemplateForm,
    templateOptions: templateOptions,
    templateCurrency: templateCurrency,
    applyTemplateToTrip: applyTemplateToTrip,
    renderMobilePage: function (view, container) {
      if (view === "search") return renderSearchPage(container, false);
      if (view === "archive") return renderArchivePage(container, false);
      if (view === "data") return renderDataPage(container, false);
      if (view === "bills") return renderMobileBillsPage(container);
      if (view === "reminders") return renderRemindersPage(container, false);
    },
    renderDesktopPage: function (view, container) {
      if (view === "search") return renderSearchPage(container, true);
      if (view === "archive") return renderArchivePage(container, true);
      if (view === "data") return renderDataPage(container, true);
      if (view === "reminders") return renderRemindersPage(container, true);
    }
  };
})();
