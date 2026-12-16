/* Travel Journal v6 · planning, live journal and trip workspace (shared by desktop + mobile) */
(function () {
  "use strict";
  if (!window.TJ) return;
  var TJ = window.TJ;
  var H = TJ.helpers;
  var el = H.el, esc = H.esc, now = H.now, money = H.money, parseMinor = H.parseMinor, fmtDate = H.fmtDate;

  var STATUS = {
    idea: { label: "旅行构想", hint: "先记下想去的地方" },
    planning: { label: "计划中", hint: "日期和安排正在成形" },
    ongoing: { label: "进行中", hint: "正在路上，记录发生的事" },
    completed: { label: "已完成", hint: "这段旅程已经结束" }
  };
  var ITIN_STATE = { planned: "待完成", done: "已完成", partial: "部分完成", skipped: "未完成" };
  var PLACE_TYPES = { attraction: "景点", restaurant: "餐厅", cafe: "咖啡店", shop: "商店", hotel: "酒店", transport: "交通枢纽", other: "其他" };
  var CHECK_CATS = { document: "证件", transport: "交通", lodging: "住宿", luggage: "行李", communication: "通讯", insurance: "保险", other: "其他" };
  var DEFAULT_CHECKLIST = [
    { title: "护照", category: "document", important: true },
    { title: "身份证", category: "document", important: true },
    { title: "签证", category: "document", important: true },
    { title: "购买机票", category: "transport", important: true },
    { title: "确认机场交通", category: "transport" },
    { title: "下载车票", category: "transport" },
    { title: "预订酒店", category: "lodging", important: true },
    { title: "确认入住时间", category: "lodging" },
    { title: "衣物", category: "luggage" },
    { title: "充电器", category: "luggage", important: true },
    { title: "转换插头", category: "luggage" },
    { title: "购买 SIM 卡或 eSIM", category: "communication" },
    { title: "确认漫游", category: "communication" },
    { title: "购买旅行保险", category: "insurance" }
  ];
  var BOOKING_TYPES = { flight: "飞机", train: "火车", hotel: "酒店", ticket: "门票", show: "演出", car: "租车", other: "其他" };
  var BOOKING_STATUS = { pending: "待预订", reserved: "已预订待付款", paid: "已付款", used: "已使用", cancelled: "已取消", refunded: "已退款" };
  var REFUND_STATUS = { "": "未申请退款", processing: "退款中", done: "已退款" };
  var MOODS = ["", "开心", "平静", "兴奋", "感动", "满足", "疲惫", "惊喜"];
  var BUDGET_CATS = ["transport", "lodging", "food", "tickets", "shopping", "other"];
  var TILE_SOURCES = [
    { url: "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}", maxZoom: 18, subdomains: "1234", attribution: "&copy; 高德地图" },
    { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", maxZoom: 19, attribution: "&copy; OpenStreetMap" }
  ];
  var TAB_GROUPS = [
    { id: "overview", label: "总览", items: [{ id: "overview", label: "总览" }, { id: "timeline", label: "旅行时间轴" }] },
    {
      id: "schedule", label: "旅行安排", items: [
        { id: "itinerary", label: "每日行程" },
        { id: "places", label: "地点收藏" },
        { id: "map", label: "旅行地图" }
      ]
    },
    {
      id: "prepare", label: "出发准备", items: [
        { id: "checklist", label: "准备清单" },
        { id: "bookings", label: "预订管理" }
      ]
    },
    {
      id: "record", label: "旅行记录", items: [
        { id: "budget", label: "预算账单" },
        { id: "photos", label: "照片" },
        { id: "diary", label: "旅行日记" },
        { id: "summary", label: "旅行总结" },
        { id: "review", label: "纪念册" }
      ]
    }
  ];
  var TAB_DEFS = [];
  TAB_GROUPS.forEach(function (group) {
    group.items.forEach(function (item) { TAB_DEFS.push({ id: item.id, label: item.label, group: group.id }); });
  });
  function groupOfTab(tabId) {
    var found = TAB_GROUPS.find(function (g) { return g.items.some(function (item) { return item.id === tabId; }); });
    return found ? found.id : "overview";
  }

  function tripBy(uuid) { return TJ.state.trips.find(function (t) { return t.uuid === uuid; }); }
  function rows(store, tripUuid) { return (TJ.state[store] || []).filter(function (x) { return x.trip_uuid === tripUuid; }); }
  function rowBy(store, uuid) { return (TJ.state[store] || []).find(function (x) { return x.uuid === uuid; }); }
  function photoBy(uuid) { return (TJ.state.photos || []).find(function (x) { return x.uuid === uuid; }); }
  function expenseBy(uuid) { return (TJ.state.expenses || []).find(function (x) { return x.uuid === uuid; }); }
  function trim(v) { return String(v == null ? "" : v).trim(); }
  function parseDate(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return null;
    var p = String(s).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (d.getFullYear() !== Number(p[0]) || d.getMonth() !== Number(p[1]) - 1 || d.getDate() !== Number(p[2])) return null;
    return d;
  }
  function dayDiff(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return null;
    return Math.round((Date.UTC(da.getFullYear(), da.getMonth(), da.getDate()) - Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())) / 86400000);
  }
  function addDays(dateStr, n) {
    var d = parseDate(dateStr); if (!d) return "";
    d.setDate(d.getDate() + n);
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }
  function dateRange(start, end, max) {
    var out = [], d = start, guard = 0;
    while (d && guard < (max || 370)) {
      out.push(d);
      if (!end || d >= end) break;
      d = addDays(d, 1); guard++;
    }
    return out;
  }
  function dateLabel(date) {
    if (!date) return "日期未定";
    return String(date).slice(5, 7) + "月" + String(date).slice(8, 10) + "日";
  }
  function dateLong(date) {
    if (!date) return "日期未定";
    return String(date).slice(0, 4) + "年" + Number(String(date).slice(5, 7)) + "月" + Number(String(date).slice(8, 10)) + "日";
  }
  function weekday(date) {
    var d = parseDate(date); if (!d) return "";
    return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  }
  function duration(trip) {
    if (trip.start_date && trip.end_date) {
      var n = dayDiff(trip.end_date, trip.start_date);
      return n != null && n >= 0 ? n + 1 : null;
    }
    return null;
  }
  function timeText(t) { return t ? String(t) : "时间待定"; }
  function minutesOfTime(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ""));
    if (!m) return null;
    var h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }
  function itineraryDeviationMinutes(x) {
    if (!x || x.kind === "extra") return null;
    var planned = minutesOfTime(x.start_time), actual = minutesOfTime(x.actual_start);
    if (planned == null || actual == null) return null;
    var dd = (x.actual_date && x.date) ? dayDiff(x.actual_date, x.date) : 0;
    return (dd || 0) * 1440 + actual - planned;
  }
  function deviationLabel(min) {
    if (min == null) return "";
    if (!min) return "时间准点";
    return min > 0 ? "晚 " + Math.abs(min) + " 分钟" : "提前 " + Math.abs(min) + " 分钟";
  }
  function itineraryActualCost(x) {
    if (!x) return null;
    if (x.actual_cost_minor != null && x.actual_cost_minor !== "") return Number(x.actual_cost_minor);
    var linked = TJ.state.expenses.filter(function (e) { return e.itinerary_uuid === x.uuid; });
    if (!linked.length) return null;
    return linked.reduce(function (sum, e) { return sum + (Number(e.amount_minor) || 0); }, 0);
  }
  function slugLabel(map, key) { return map[key] || key || ""; }
  function inferStatus(t) { return H.inferTripStatus(t); }
  function tripStage(trip) {
    if (!trip) return "idea";
    if (trip.status === "completed") return "completed";
    if (trip.status === "ongoing") return "ongoing";
    var td = H.todayStr();
    if (trip.start_date && trip.end_date) {
      if (td > trip.end_date) return "completed";
      if (td >= trip.start_date) return "ongoing";
      return "planning";
    }
    if (trip.start_date) return td >= trip.start_date ? "ongoing" : "planning";
    return STATUS[trip.status] ? trip.status : "idea";
  }
  function statusLabel(stage) { return STATUS[stage] ? STATUS[stage].label : stage; }
  function statusCls(stage) { return "tp-status " + (stage === "completed" ? "is-completed" : stage === "ongoing" ? "is-ongoing" : stage === "idea" ? "is-idea" : "is-planning"); }
  function statusSuggestion(trip) {
    var stage = tripStage(trip);
    var stored = trip.status || "idea";
    if (stage !== stored && (trip.start_date || stored === "idea")) {
      return { from: stored, to: stage, label: statusLabel(stage) };
    }
    return null;
  }
  function daysUntil(trip) {
    if (!trip || !trip.start_date) return null;
    return dayDiff(trip.start_date, H.todayStr());
  }
  function plannedDays(tripUuid) {
    var set = {};
    rows("itinerary_items", tripUuid).forEach(function (x) {
      if (x.kind === "extra") return;
      if (x.date) set[x.date] = true;
    });
    return Object.keys(set).length;
  }
  var statsCache = { rev: null, spend: {}, itin: {}, prep: {} };
  function statsCacheForCurrentRev() {
    var rev = window.TJ && TJ.rev != null ? TJ.rev : 0;
    if (statsCache.rev !== rev) statsCache = { rev: rev, spend: {}, itin: {}, prep: {} };
    return statsCache;
  }
  function itineraryStats(tripUuid) {
    var cache = statsCacheForCurrentRev();
    if (cache.itin[tripUuid]) return cache.itin[tripUuid];
    var items = rows("itinerary_items", tripUuid);
    var plans = items.filter(function (x) { return x.kind !== "extra"; });
    var out = { total: plans.length, planned: 0, done: 0, partial: 0, skipped: 0, extra: 0, dates: plannedDays(tripUuid) };
    plans.forEach(function (x) {
      var s = ITIN_STATE[x.state] ? x.state : "planned";
      out[s] = (out[s] || 0) + 1;
    });
    out.extra = items.length - plans.length;
    cache.itin[tripUuid] = out;
    return out;
  }
  function prepStats(tripUuid) {
    var cache = statsCacheForCurrentRev();
    if (cache.prep[tripUuid]) return cache.prep[tripUuid];
    var items = rows("checklist_items", tripUuid);
    var done = items.filter(function (x) { return !!x.done; }).length;
    var out = { total: items.length, done: done, percent: items.length ? Math.round(done * 100 / items.length) : 0, has: items.length > 0 };
    cache.prep[tripUuid] = out;
    return out;
  }
  function checklistOpen(tripUuid) {
    return rows("checklist_items", tripUuid).filter(function (x) { return !x.done; });
  }
  function checklistRecent(tripUuid, limit) {
    var list = checklistOpen(tripUuid).sort(function (a, b) {
      var da = a.due_date || "9999-99-99", db = b.due_date || "9999-99-99";
      if (da !== db) return da < db ? -1 : 1;
      if (!!b.important !== !!a.important) return b.important ? 1 : -1;
      return (a.sort_order || 0) - (b.sort_order || 0);
    });
    return limit ? list.slice(0, limit) : list;
  }
  function placeScheduledUuidSet(tripUuid) {
    var set = {};
    rows("itinerary_items", tripUuid).forEach(function (x) { if (x.place_uuid) set[x.place_uuid] = true; });
    return set;
  }
  function placeVisited(place, tripUuid) {
    if (!place) return false;
    if (place.visited) return true;
    return rows("itinerary_items", tripUuid).some(function (x) {
      return x.place_uuid === place.uuid && (x.state === "done" || x.state === "partial");
    });
  }
  function placePlannedDate(place, tripUuid) {
    var dates = rows("itinerary_items", tripUuid).filter(function (x) { return x.place_uuid === place.uuid && x.kind !== "extra" && x.date; })
      .map(function (x) { return x.date; }).sort();
    return dates[0] || "";
  }
  function bookingCategory(b) {
    if (b && b.budget_category && H.CATS[b.budget_category]) return b.budget_category;
    var t = b && b.type;
    if (t === "flight" || t === "train" || t === "car") return "transport";
    if (t === "hotel") return "lodging";
    if (t === "ticket" || t === "show") return "tickets";
    return "other";
  }
  function bookingContribution(b) {
    if (!b) return 0;
    if (["pending", "reserved"].indexOf(b.status) >= 0) return 0;
    var paid = Number(b.paid_minor) || 0, refund = Number(b.refund_minor) || 0;
    var rate = Number(b.rate_to_trip);
    if (!isFinite(rate) || rate <= 0) rate = 1;
    var net = Math.max(0, paid - refund) * rate;
    if (b.linked_expense_uuid && expenseBy(b.linked_expense_uuid)) return 0;
    return Math.round(net);
  }
  function bookingBookedAmount(b) {
    if (!b) return 0;
    if (["cancelled", "refunded"].indexOf(b.status) >= 0) return 0;
    var rate = Number(b.rate_to_trip);
    if (!isFinite(rate) || rate <= 0) rate = 1;
    var paid = Number(b.paid_minor) || 0, refund = Number(b.refund_minor) || 0;
    if (["paid", "used"].indexOf(b.status) >= 0) return Math.round(Math.max(0, paid - refund) * rate);
    return Math.round((Number(b.estimated_minor) || paid) * rate);
  }
  function spendSummary(trip) {
    var cache = statsCacheForCurrentRev();
    if (cache.spend[trip.uuid]) return cache.spend[trip.uuid];
    var expenses = TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid; });
    var bookings = rows("bookings", trip.uuid);
    var expensesTotal = 0, bookingTotal = 0, bookedTotal = 0, categories = {}, byDay = {};
    BUDGET_CATS.forEach(function (c) { categories[c] = 0; });
    expenses.forEach(function (e) {
      var amt = Number(e.amount_minor) || 0;
      expensesTotal += amt;
      var c = H.CATS[e.category] ? e.category : "other";
      categories[c] = (categories[c] || 0) + amt;
      var day = e.spent_on || "";
      if (day) byDay[day] = (byDay[day] || 0) + amt;
    });
    bookings.forEach(function (b) {
      bookedTotal += bookingBookedAmount(b);
      var amt = bookingContribution(b);
      if (!amt) return;
      bookingTotal += amt;
      var c = bookingCategory(b);
      categories[c] = (categories[c] || 0) + amt;
    });
    var out = {
      expenses: expenses, bookings: bookings, expensesTotal: expensesTotal, bookingTotal: bookingTotal, bookedTotal: bookedTotal,
      total: expensesTotal + bookingTotal, categories: categories, byDay: byDay
    };
    cache.spend[trip.uuid] = out;
    return out;
  }
  function todayItinerary(trip, today) {
    today = today || H.todayStr();
    return rows("itinerary_items", trip.uuid).filter(function (x) {
      return (x.kind === "extra" ? (x.actual_date || x.date) : x.date) === today;
    }).sort(function (a, b) {
      return String(a.start_time || a.actual_start || "99:99").localeCompare(String(b.start_time || b.actual_start || "99:99"));
    });
  }
  function todaySpend(trip, today) {
    today = today || H.todayStr();
    return TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid && e.spent_on === today; })
      .reduce(function (s, e) { return s + (Number(e.amount_minor) || 0); }, 0);
  }
  function todayTasks(trip, today) {
    today = today || H.todayStr();
    return checklistOpen(trip.uuid).filter(function (x) { return x.due_date && x.due_date <= today; })
      .sort(function (a, b) { return String(a.due_date).localeCompare(String(b.due_date)); });
  }
  function nextItinerary(trip) {
    var today = H.todayStr();
    return rows("itinerary_items", trip.uuid).filter(function (x) {
      if (x.state === "done" || x.state === "skipped") return false;
      var day = x.kind === "extra" ? (x.actual_date || x.date) : x.date;
      return !!day && day >= today;
    }).sort(function (a, b) {
      var da = (a.kind === "extra" ? (a.actual_date || a.date) : a.date) || "";
      var db = (b.kind === "extra" ? (b.actual_date || b.date) : b.date) || "";
      if (da !== db) return da < db ? -1 : 1;
      return String(a.start_time || a.actual_start || "99:99").localeCompare(String(b.start_time || b.actual_start || "99:99"));
    })[0] || null;
  }
  function homeStats() {
    var out = { total: TJ.state.trips.length, planning: 0, ongoing: 0, completed: 0 };
    TJ.state.trips.forEach(function (t) {
      var stage = tripStage(t);
      if (stage === "ongoing") out.ongoing++;
      else if (stage === "completed") out.completed++;
      else out.planning++;
    });
    return out;
  }
  function upcomingTrips() {
    return TJ.state.trips.filter(function (t) {
      var stage = tripStage(t);
      return t.start_date && t.start_date > H.todayStr() && (stage === "planning" || stage === "idea");
    }).sort(function (a, b) { return String(a.start_date).localeCompare(String(b.start_date)); });
  }
  function ongoingTrips() {
    return TJ.state.trips.filter(function (t) { return tripStage(t) === "ongoing"; })
      .sort(function (a, b) { return String(a.start_date || "").localeCompare(String(b.start_date || "")); });
  }
  function memoryTrips() {
    return TJ.state.trips.filter(function (t) { return tripStage(t) === "completed"; })
      .sort(function (a, b) {
        return String(b.end_date || b.start_date || "").localeCompare(String(a.end_date || a.start_date || ""));
      });
  }
  function activeTrip() {
    var ongoing = ongoingTrips(); if (ongoing.length) return ongoing[0];
    var up = upcomingTrips(); if (up.length) return up[0];
    var open = TJ.state.trips.filter(function (t) { var s = tripStage(t); return s === "planning" || s === "idea"; });
    open.sort(function (a, b) {
      if (!!b.start_date !== !!a.start_date) return b.start_date ? 1 : -1;
      return (b.t || 0) - (a.t || 0);
    });
    if (open.length) return open[0];
    return TJ.state.trips.slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); })[0] || null;
  }
  function actualTripDays(trip) {
    var days = {};
    rows("itinerary_items", trip.uuid).forEach(function (x) {
      if (x.state === "done" || x.state === "partial" || x.kind === "extra") {
        var d = x.actual_date || x.date;
        if (d) days[d] = true;
      }
    });
    var n = Object.keys(days).length;
    if (n) return n;
    return duration(trip) || 0;
  }
  function visitedPlaceCount(trip) {
    return rows("places", trip.uuid).filter(function (p) { return placeVisited(p, trip.uuid); }).length;
  }
  function summaryStats(trip) {
    var st = spendSummary(trip);
    var is = itineraryStats(trip.uuid);
    var deviations = rows("itinerary_items", trip.uuid).filter(function (x) { return x.kind !== "extra"; })
      .map(itineraryDeviationMinutes).filter(function (n) { return n != null; });
    var deviationAvg = deviations.length ? Math.round(deviations.reduce(function (s, n) { return s + n; }, 0) / deviations.length) : null;
    return {
      actualDays: actualTripDays(trip), visited: visitedPlaceCount(trip), completed: is.done,
      unfinished: is.total - is.done, totalSpend: st.total, categories: st.categories,
      budget: trip.budget_minor != null ? Number(trip.budget_minor) : null,
      photos: H.photoCount(trip.uuid), diaries: rows("diary_entries", trip.uuid).length,
      byDay: st.byDay, extra: is.extra, timeDeviationAvg: deviationAvg
    };
  }

  /* ---------- small DOM / text helpers ---------- */
  function pct(n, d) { return d ? Math.max(0, Math.min(100, Math.round(n * 100 / d))) : 0; }
  function button(label, cls, onClick) {
    var b = el("button", "tp-btn" + (cls ? " " + cls : ""), label);
    b.type = "button";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }
  function linkButton(label, onClick) {
    var b = el("button", "tp-linkbtn", label); b.type = "button"; if (onClick) b.addEventListener("click", onClick); return b;
  }
  function card(cls) { return el("div", "tp-card" + (cls ? " " + cls : "")); }
  function emptyBlock(text, buttons) {
    var box = el("div", "tp-empty");
    box.appendChild(el("div", "tp-empty-icon", "✳"));
    box.appendChild(el("p", "", text));
    if (buttons && buttons.length) {
      var row = el("div", "tp-empty-actions");
      buttons.forEach(function (b) { row.appendChild(b); });
      box.appendChild(row);
    }
    return box;
  }
  function sectionTitle(title, small, right) {
    var head = el("div", "tp-section-head");
    var left = el("div");
    left.appendChild(el("h3", "", title));
    if (small) left.appendChild(el("p", "tp-small", small));
    head.appendChild(left);
    if (right) head.appendChild(right);
    return head;
  }
  function metaLine(parts) {
    return el("p", "tp-meta", parts.filter(Boolean).join(" · "));
  }
  function badge(text, cls) { return el("span", "tp-badge" + (cls ? " " + cls : ""), text); }
  function toast(msg) {
    var d = el("div", "tp-toast", msg);
    d.setAttribute("role", "status");
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add("out"); }, 2100);
    setTimeout(function () { d.remove(); }, 2500);
  }
  function refreshController(ctrl, keepScroll) { if (ctrl && ctrl.refresh) ctrl.refresh(keepScroll); }

  /* ---------- form controls ---------- */
  function input(name, type, value, placeholder, extra) {
    var i = document.createElement("input");
    i.name = name; i.type = type || "text";
    if (value != null) i.value = value;
    if (placeholder) i.placeholder = placeholder;
    Object.keys(extra || {}).forEach(function (k) {
      if (k === "required" || k === "disabled" || k === "checked") i[k] = !!extra[k];
      else i.setAttribute(k, extra[k]);
    });
    return i;
  }
  function textarea(name, value, placeholder, rows) {
    var t = document.createElement("textarea");
    t.name = name; t.rows = rows || 3; if (placeholder) t.placeholder = placeholder;
    t.value = value == null ? "" : value;
    return t;
  }
  function select(name, choices, value) {
    var s = document.createElement("select"); s.name = name;
    (choices || []).forEach(function (c) {
      var o = document.createElement("option");
      if (Array.isArray(c)) { o.value = c[0]; o.textContent = c[1]; }
      else { o.value = c; o.textContent = c; }
      s.appendChild(o);
    });
    if (value != null) s.value = value;
    return s;
  }
  function multiSelect(name, choices, values, size) {
    var s = document.createElement("select");
    s.name = name; s.multiple = true;
    s.size = Math.min(6, Math.max(2, size || (choices || []).length || 2));
    var chosen = {};
    (values || []).forEach(function (v) { chosen[String(v)] = true; });
    (choices || []).forEach(function (c) {
      var o = document.createElement("option");
      o.value = Array.isArray(c) ? c[0] : c;
      o.textContent = Array.isArray(c) ? c[1] : c;
      if (chosen[String(o.value)]) o.selected = true;
      s.appendChild(o);
    });
    return s;
  }
  function field(label, control, hint) {
    var l = document.createElement("label"); l.className = "tp-field";
    if (label) l.appendChild(el("span", "", label));
    l.appendChild(control);
    if (hint) l.appendChild(el("small", "tp-help", hint));
    return l;
  }
  function checkField(name, label, checked) {
    var l = document.createElement("label"); l.className = "tp-checkfield";
    var i = document.createElement("input"); i.type = "checkbox"; i.name = name; i.checked = !!checked;
    l.appendChild(i); l.appendChild(document.createTextNode(label));
    return l;
  }
  function row() {
    var r = el("div", "tp-row");
    Array.prototype.forEach.call(arguments, function (x) { if (x) r.appendChild(x); });
    return r;
  }
  function sectionTitleForm(text) { return el("h3", "tp-form-section", text); }
  function selectMap(map, value, blank) {
    var arr = [];
    if (blank != null) arr.push(["", blank]);
    Object.keys(map).forEach(function (k) { arr.push([k, map[k]]); });
    return select(value && value.name ? value.name : "", arr, value);
  }
  function selectFromMap(name, map, selected, blank) {
    var arr = [];
    if (blank != null) arr.push(["", blank]);
    Object.keys(map).forEach(function (k) { arr.push([k, map[k]]); });
    return select(name, arr, selected);
  }
  function inputVal(form, name) { var x = form.elements.namedItem(name); return x ? x.value : ""; }
  function checkedVal(form, name) { var x = form.elements.namedItem(name); return !!(x && x.checked); }
  function selectedValues(form, name) {
    var x = form.elements.namedItem(name);
    if (!x || !x.options) return [];
    return Array.prototype.slice.call(x.options).filter(function (o) { return o.selected; }).map(function (o) { return o.value; });
  }
  function formSnapshot(form) {
    var parts = [];
    Array.prototype.forEach.call(form.elements || [], function (el) {
      if (!el.name || el.type === "submit" || el.type === "button") return;
      if (el.type === "checkbox" || el.type === "radio") parts.push(el.name + "=" + (el.checked ? "1" : "0"));
      else if (el.type === "file") parts.push(el.name + "=" + Array.prototype.map.call(el.files || [], function (f) { return f.name; }).join(","));
      else parts.push(el.name + "=" + el.value);
    });
    return parts.join("|");
  }
  function showFormDialog(title, form, submitLabel, onSubmit, opts) {
    opts = opts || {};
    var saving = false;
    var initialSnapshot = formSnapshot(form);
    TJShare.openDialog({
      title: title, body: form, wide: true, sheet: true,
      beforeClose: function () {
        if (saving) return false;
        if (formSnapshot(form) === initialSnapshot) return true;
        return confirm("表单里还有未保存的修改，确定关闭吗？");
      },
      actions: [
        { label: "取消", onClick: function () { TJShare.closeDialog(); } },
        { label: submitLabel || "保存", kind: "primary", onClick: function () { if (form.reportValidity()) form.requestSubmit(); else form.reportValidity(); } }
      ]
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (saving) return;
      if (!form.reportValidity()) return;
      saving = true;
      var btn = document.querySelector("#tjDialog .tjDialog-btn.primary");
      if (btn) { btn.disabled = true; btn.textContent = "保存中…"; }
      try {
        await onSubmit(e);
        TJShare.closeDialog(true);
        if (opts.success) toast(opts.success);
        if (opts.onSaved) opts.onSaved();
      } catch (err) {
        saving = false;
        if (btn) { btn.disabled = false; btn.textContent = submitLabel || "保存"; }
        alert("保存失败：" + (err && err.message ? err.message : err));
      }
    });
  }

  /* ---------- generic row helpers (new stores) ---------- */
  function newId() { return H.hex32(); }
  function stampRecord(rec) {
    var n = now();
    if (!rec.created_at) rec.created_at = n;
    rec.updated_at = n;
    rec.t = n;
    return rec;
  }
  async function saveRow(store, rec) {
    stampRecord(rec);
    await TJ.put(store, rec);
    var arr = TJ.state[store];
    var i = arr.findIndex(function (x) { return x.uuid === rec.uuid; });
    if (i >= 0) arr[i] = rec; else arr.push(rec);
    return rec;
  }
  async function removeRow(store, rec) {
    var tb = { kind: TJ.TOMB_KINDS[store], uuid: rec.uuid, trip_uuid: rec.trip_uuid || null, t: now() };
    await TJ.del(store, rec.uuid);
    TJ.state[store] = TJ.state[store].filter(function (x) { return x.uuid !== rec.uuid; });
    await TJ.put("tombstones", tb);
    var old = TJ.state.tombstones.findIndex(function (x) { return x.uuid === tb.uuid && x.kind === tb.kind; });
    if (old >= 0) TJ.state.tombstones[old] = tb; else TJ.state.tombstones.push(tb);
    return tb;
  }
  async function updatePhoto(photo) {
    photo.updated_at = now(); photo.t = photo.updated_at;
    await TJ.put("photos", photo);
    return photo;
  }
  function updateTripRecord(trip, patch) {
    var rec = Object.assign({}, trip, patch || {});
    rec.t = now();
    if (patch && Object.prototype.hasOwnProperty.call(patch, "status")) rec.status_updated_at = now();
    return TJ.saveRecord(rec, null).then(function () { return rec; });
  }
  async function unlinkPhotoReference(tripUuid, field, value) {
    var list = TJ.state.photos.filter(function (p) { return p.trip_uuid === tripUuid && p[field] === value; });
    for (var i = 0; i < list.length; i++) { list[i][field] = ""; await updatePhoto(list[i]); }
  }
  async function deleteFileIfPresent(name) {
    if (!name) return;
    TJ.revokeFile(name);
    try { await TJ.del("files", name); } catch (e) {}
    delete TJ.state.files[name];
  }
  async function deleteFileRefs(names, keep) {
    var live = {};
    keep = keep || [];
    keep.forEach(function (n) { if (n) live[n] = true; });
    recheckFiles(live);
    for (var i = 0; i < names.length; i++) {
      if (!names[i] || live[names[i]]) continue;
      await deleteFileIfPresent(names[i]);
    }
  }
  function recheckFiles(live) {
    TJ.state.trips.forEach(function (t) { if (t.cover) live[t.cover] = true; });
    TJ.state.photos.forEach(function (p) { if (p.filename) live[p.filename] = true; });
    TJ.state.places.forEach(function (p) { if (p.image) live[p.image] = true; });
    TJ.state.bookings.forEach(function (b) {
      (b.attachments || []).forEach(function (a) { var n = typeof a === "string" ? a : (a && a.name); if (n) live[n] = true; });
    });
  }
  function referencedFile(name) {
    var live = {};
    recheckFiles(live);
    return !!live[name];
  }

  function openPhotoLightbox(tripUuid, photoUuid) {
    if (typeof window.TJ_OPEN_PHOTO === "function") { window.TJ_OPEN_PHOTO(tripUuid, photoUuid); return; }
    var p = photoBy(photoUuid);
    if (p) TJ.ensureFileURL(p.filename).then(function (url) { if (url) window.open(url, "_blank"); });
  }

  function detailSummary(trip) {
    var stage = tripStage(trip);
    var cur = trip.currency || "CNY";
    var sp = spendSummary(trip);
    var st = itineraryStats(trip.uuid);
    var dd = daysUntil(trip);
    var timeValue = "日期待定", timeSub = "";
    if (stage === "ongoing") {
      var dayNo = trip.start_date ? dayDiff(H.todayStr(), trip.start_date) + 1 : null;
      timeValue = dayNo ? "旅行第 " + dayNo + " 天" : "正在旅行";
      timeSub = trip.end_date ? "到 " + fmtDate(trip.end_date) : "";
    } else if (stage === "completed") {
      timeValue = "已结束";
      timeSub = [trip.start_date, trip.end_date].filter(Boolean).map(fmtDate).join(" — ");
    } else if (dd != null) {
      timeValue = dd > 0 ? "距出发 " + dd + " 天" : "今天出发";
      timeSub = (trip.start_date ? fmtDate(trip.start_date) : "") + (duration(trip) ? " · " + duration(trip) + " 天" : "");
    } else {
      timeSub = "还没有确定日期";
    }
    var box = el("div", "tp-detail-summary");
    function item(label, value, sub, cls) {
      var n = el("div", "tp-detail-summary-item" + (cls ? " " + cls : ""));
      n.appendChild(el("span", "tp-stat-label", label));
      n.appendChild(el("strong", "", value));
      if (sub) n.appendChild(el("small", "", sub));
      return n;
    }
    box.appendChild(item("旅行时间", timeValue, timeSub));
    box.appendChild(item("计划预算", trip.budget_minor != null && trip.budget_minor !== "" ? money(trip.budget_minor, cur) : "未设置", "已预订 " + money(sp.bookedTotal, cur)));
    var budgetNum = trip.budget_minor != null && trip.budget_minor !== "" ? Number(trip.budget_minor) : null;
    box.appendChild(item("实际支出", money(sp.total, cur), budgetNum != null ? (sp.total <= budgetNum ? "剩余 " + money(budgetNum - sp.total, cur) : "已超支 " + money(sp.total - budgetNum, cur)) : "未设置预算"));
    var progress = el("div", "tp-detail-summary-item tp-detail-summary-progress");
    progress.appendChild(el("span", "tp-stat-label", "行程完成"));
    progress.appendChild(el("strong", "", st.done + " / " + st.total));
    var bar = el("div", "tp-progress"); var fill = document.createElement("i");
    fill.style.width = (st.total ? Math.round(st.done * 100 / st.total) : 0) + "%";
    bar.appendChild(fill); progress.appendChild(bar);
    progress.appendChild(el("small", "", st.extra ? "另有临时实际 " + st.extra + " 项" : "按原计划统计"));
    box.appendChild(progress);
    return box;
  }

  /* ---------- shared detail controller ---------- */
  function mount(container, trip, opts) {
    opts = opts || {};
    if (!trip) return null;
    var mode = opts.mode || (window.matchMedia("(min-width: 900px)").matches ? "desktop" : "mobile");
    var activeTab = opts.initialTab || "overview";
    if (!TAB_DEFS.some(function (t) { return t.id === activeTab; })) activeTab = "overview";
    var activeGroup = groupOfTab(activeTab);
    var maps = [];
    var summaryHost, nav, panel, groupButtons = [], tabButtons = [], groupSections = [];
    var ctrl = {
      tripUuid: trip.uuid, mode: mode, opts: opts, activeTab: activeTab, activeGroup: activeGroup,
      view: {
        placeQuery: "", placeType: "all", placeView: "cards",
        mapDate: "all", mapType: "all", focusPlace: null, pickingPlace: false,
        checklistFilter: "all", checklistCollapsed: false, checklistSort: "default",
        itineraryCollapsed: {},
        budgetCat: "all", photoDate: "all", budgetLimit: 40, photoLimit: 24
      },
      maps: maps,
      addMap: function (m) { maps.push(m); return m; },
      destroyMaps: function () {
        maps.forEach(function (m) { try { m.remove(); } catch (e) {} });
        maps.length = 0;
      },
      currentTrip: function () { return tripBy(ctrl.tripUuid); },
      refresh: function (keepScroll) {
        var y = window.scrollY;
        ctrl.destroyMaps();
        ctrl.opts.view = ctrl.view;
        renderSummary();
        panel.innerHTML = "";
        renderPanel();
        updateNavUI();
        if (opts.onChanged) { try { opts.onChanged(tripBy(ctrl.tripUuid)); } catch (e) {} }
        if (keepScroll) window.scrollTo(0, y);
      },
      setTab: function (tab, keepScroll) {
        if (!TAB_DEFS.some(function (t) { return t.id === tab; })) return;
        activeTab = tab; ctrl.activeTab = tab; activeGroup = groupOfTab(tab); ctrl.activeGroup = activeGroup;
        var stickyTop = mode === "desktop" ? 86 : 56;
        var wasSticky = nav.getBoundingClientRect().top <= stickyTop + 2;
        ctrl.refresh(false);
        if (!wasSticky && !keepScroll) {
          var barTop = nav.getBoundingClientRect().top + window.scrollY - (mode === "desktop" ? 92 : 64);
          window.scrollTo(0, Math.max(0, barTop));
        }
      },
      setGroup: function (groupId) {
        var group = TAB_GROUPS.find(function (g) { return g.id === groupId; });
        if (!group) return;
        var inGroup = group.items.some(function (item) { return item.id === activeTab; });
        if (!inGroup) { ctrl.setTab(group.items[0].id, false); return; }
        activeGroup = groupId; ctrl.activeGroup = groupId;
        updateNavUI();
      }
    };
    if (opts.focus) {
      var focus = opts.focus;
      if (focus.date) ctrl.view.itineraryCollapsed[focus.date] = false;
      if (activeTab === "photos" && focus.uuid && H.orderedPhotos) {
        var photoList = H.orderedPhotos(trip.uuid);
        var photoIndex = photoList.findIndex(function (p) { return p.uuid === focus.uuid; });
        if (photoIndex >= 0) ctrl.view.photoLimit = Math.max(Number(ctrl.view.photoLimit) || 24, photoIndex + 1);
      }
      if (activeTab === "budget" && focus.uuid && H.sortExpenses) {
        var expenseList = H.sortExpenses(TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid; }));
        var expenseIndex = expenseList.findIndex(function (e) { return e.uuid === focus.uuid; });
        if (expenseIndex >= 0) ctrl.view.budgetLimit = Math.max(Number(ctrl.view.budgetLimit) || 40, expenseIndex + 1);
      }
    }
    container.innerHTML = "";
    var wrap = el("div", "tp-detail");
    summaryHost = el("div", "tp-detail-summary-host");
    wrap.appendChild(summaryHost);
    var body = el("div", "tp-detail-body");
    nav = el("nav", "tp-nav");
    nav.setAttribute("aria-label", "旅行详情导航");
    var groupBar = el("div", "tp-groupbar");
    groupBar.setAttribute("role", "tablist");
    TAB_GROUPS.forEach(function (group) {
      var gb = el("button", "tp-group-btn", group.label);
      gb.type = "button"; gb.setAttribute("data-group", group.id);
      gb.setAttribute("role", "tab");
      gb.addEventListener("click", function () { ctrl.setGroup(group.id); });
      groupButtons.push(gb); groupBar.appendChild(gb);
    });
    nav.appendChild(groupBar);
    var groupsBox = el("div", "tp-groups");
    TAB_GROUPS.forEach(function (group) {
      var sec = el("section", "tp-group");
      sec.setAttribute("data-group", group.id);
      sec.appendChild(el("p", "tp-group-title", group.label));
      var items = el("div", "tp-group-items");
      group.items.forEach(function (td) {
        var b = el("button", "tp-tab" + (td.id === activeTab ? " on" : ""), td.label);
        b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("data-tab", td.id);
        b.setAttribute("data-group", group.id);
        b.setAttribute("aria-selected", td.id === activeTab ? "true" : "false");
        b.addEventListener("click", function () { ctrl.setTab(td.id, false); });
        tabButtons.push(b); items.appendChild(b);
      });
      sec.appendChild(items);
      groupSections.push(sec); groupsBox.appendChild(sec);
    });
    nav.appendChild(groupsBox);
    panel = el("div", "tp-panel");
    body.appendChild(nav); body.appendChild(panel);
    wrap.appendChild(body);
    container.appendChild(wrap);
    function updateNavUI() {
      tabButtons.forEach(function (b) {
        var on = b.getAttribute("data-tab") === activeTab;
        b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false");
      });
      groupButtons.forEach(function (b) {
        var on = b.getAttribute("data-group") === activeGroup;
        b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false");
      });
      groupSections.forEach(function (sec) {
        sec.classList.toggle("is-active-group", sec.getAttribute("data-group") === activeGroup);
      });
    }
    function renderSummary() {
      summaryHost.innerHTML = "";
      var t = tripBy(ctrl.tripUuid);
      if (t) summaryHost.appendChild(detailSummary(t));
    }
    function renderPanel() {
      var t = tripBy(ctrl.tripUuid);
      if (!t) { panel.appendChild(emptyBlock("这段旅行已不存在。")); return; }
      var builder = {
        overview: buildOverview, itinerary: buildItinerary, places: buildPlaces, budget: buildBudget,
        checklist: buildChecklist, bookings: buildBookings, photos: buildPhotos,
        diary: buildDiary, map: buildMapTab, summary: buildSummary,
        timeline: function (t, c) { return window.TJV6 ? window.TJV6.buildTimeline(t, c) : emptyBlock("时间轴组件尚未加载。"); },
        review: function (t, c) { return window.TJV6 ? window.TJV6.buildReview(t, c) : emptyBlock("纪念册组件尚未加载。"); }
      }[activeTab] || buildOverview;
      panel.appendChild(builder(t, ctrl));
    }
    // initial render (callable even though builder functions are declared below)
    updateNavUI();
    renderSummary();
    renderPanel();
    if (opts.focus) {
      var focusTarget = null;
      var focusUuid = opts.focus.uuid || "";
      if (focusUuid) focusTarget = panel.querySelector('[data-uuid="' + focusUuid.replace(/"/g, "") + '"]');
      if (!focusTarget && opts.focus.date) {
        focusTarget = panel.querySelector('[data-day="' + opts.focus.date.replace(/"/g, "") + '"]') ||
          panel.querySelector('[data-date="' + opts.focus.date.replace(/"/g, "") + '"]');
      }
      if (focusTarget) {
        focusTarget.classList.add("tj-focus-target");
        focusTarget.scrollIntoView({ block: "center" });
        setTimeout(function () { focusTarget.classList.remove("tj-focus-target"); }, 3600);
      }
    }
    if (opts.onChanged) { try { opts.onChanged(tripBy(ctrl.tripUuid)); } catch (e) {} }
    return ctrl;
  }

  async function setTripStatus(trip, status) {
    return updateTripRecord(trip, { status: status });
  }
  function statusCard(trip, ctrl) {
    var stage = tripStage(trip);
    var cardBox = card("tp-status-card");
    var saved = trip.status || stage;
    var top = el("div", "tp-status-top");
    var title = el("div", "tp-status-name");
    title.appendChild(el("span", "tp-eyebrow", "TRIP STATUS"));
    var line = el("div", "tp-status-line");
    line.appendChild(badge(statusLabel(stage), statusCls(stage)));
    if (trip.start_date) {
      line.appendChild(el("span", "tp-small", trip.start_date + (trip.end_date ? " — " + trip.end_date : "") + " · " + (duration(trip) ? duration(trip) + " 天" : "天数未定")));
    }
    title.appendChild(line);
    top.appendChild(title);
    var sel = selectFromMap("status", (function () {
      var m = {}; Object.keys(STATUS).forEach(function (k) { m[k] = STATUS[k].label; }); return m;
    })(), saved, null);
    sel.setAttribute("aria-label", "旅行状态");
    sel.className = "tp-mini-select tp-status-select";
    if (sel.value !== saved) sel.value = saved;
    sel.addEventListener("change", async function () {
      try {
        await setTripStatus(trip, sel.value);
        toast("状态已更新为「" + statusLabel(sel.value) + "」");
        ctrl.refresh(true);
      } catch (e) { alert("更新状态失败：" + (e && e.message ? e.message : e)); }
    });
    top.appendChild(sel);
    cardBox.appendChild(top);
    var sug = statusSuggestion(trip);
    if (sug) {
      var sugBox = el("div", "tp-suggestion");
      sugBox.appendChild(el("span", "", "按日期，这段旅行现在是「" + statusLabel(sug.to) + "」。"));
      sugBox.appendChild(button("更新状态", "tp-btn-small", async function () {
        try { await setTripStatus(trip, sug.to); ctrl.refresh(true); } catch (e) { alert("更新状态失败：" + (e && e.message ? e.message : e)); }
      }));
      cardBox.appendChild(sugBox);
    }
    if (trip.status_updated_at) cardBox.appendChild(el("p", "tp-small tp-status-note", "状态更新时间：" + new Date(trip.status_updated_at).toLocaleString("zh-CN", { hour12: false })));
    return cardBox;
  }
  function overviewStat(label, value, sub) {
    var b = card("tp-stat");
    b.appendChild(el("span", "tp-stat-label", label));
    b.appendChild(el("strong", "", value));
    if (sub) b.appendChild(el("small", "", sub));
    return b;
  }
  function miniList(items, emptyText) {
    if (!items.length) return el("p", "tp-small", emptyText);
    var box = el("div", "tp-mini-list");
    items.forEach(function (it) {
      var row = el("div", "tp-mini-row");
      if (Array.isArray(it)) {
        if (it[0] !== undefined) row.appendChild(el("span", "tp-mini-time", it[0]));
        row.appendChild(el("span", "tp-mini-title", it[1]));
        if (it[2]) row.appendChild(el("span", "tp-mini-meta", it[2]));
      } else row.appendChild(el("span", "tp-mini-title", it));
      box.appendChild(row);
    });
    return box;
  }
  function buildOverview(trip, ctrl) {
    var stage = tripStage(trip);
    var wrap = el("div", "tp-overview");
    wrap.appendChild(statusCard(trip, ctrl));

    var d = duration(trip);
    var prep = prepStats(trip.uuid);
    var sp = spendSummary(trip);
    var stats = el("div", "tp-stats tp-overview-stats");
    stats.appendChild(overviewStat("旅行天数", d ? d + " 天" : "日期未定", d ? "已安排 " + plannedDays(trip.uuid) + " 天" : "先设置日期"));
    stats.appendChild(overviewStat("出发准备", prep.has ? prep.percent + "%" : "未开始", prep.has ? prep.done + " / " + prep.total + " 项已完成" : "还没有清单"));
    stats.appendChild(overviewStat("实际花费", money(sp.total, trip.currency || "CNY"), trip.budget_minor ? "预算 " + money(trip.budget_minor, trip.currency || "CNY") : "未设置预算"));
    stats.appendChild(overviewStat("行程完成", itineraryStats(trip.uuid).done + " / " + itineraryStats(trip.uuid).total, "计划项目"));
    wrap.appendChild(stats);

    var quick = card("tp-quick-card");
    quick.appendChild(el("p", "tp-eyebrow", "PLAN · PREPARE · GO"));
    quick.appendChild(el("h3", "", "接下来"));
    var q = el("div", "tp-quick-grid");
    q.appendChild(button("继续规划行程", "tp-btn-small", function () { ctrl.setTab("itinerary"); }));
    q.appendChild(button("添加想去的地点", "tp-btn-small", function () { openPlaceForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
    q.appendChild(button("出发准备清单", "tp-btn-small", function () { ctrl.setTab("checklist"); }));
    q.appendChild(button("记一笔实际花费", "tp-btn-small", function () { openExpenseDialog(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
    quick.appendChild(q);
    wrap.appendChild(quick);

    if (stage === "ongoing") {
      var today = el("section", "tp-card tp-today-card");
      var th = sectionTitle("今天 · " + dateLong(H.todayStr()), "正在旅行中的一天");
      today.appendChild(th);
      var tis = todayItinerary(trip);
      var trows = tis.slice(0, 4).map(function (x) {
        return [x.kind === "extra" ? (x.actual_start || x.start_time || "—") : (x.start_time || "—"), x.title || "未命名行程",
          [x.kind === "extra" ? "临时实际" : "", ITIN_STATE[x.state] || "", x.location_name || ""].filter(Boolean).join(" · ")];
      });
      today.appendChild(miniList(trows, "今天还没有安排行程。"));
      var next = nextItinerary(trip);
      if (next) today.appendChild(el("p", "tp-next-line", "下一项：" + (next.title || "未命名行程") + " · " + dateLabel(next.kind === "extra" ? (next.actual_date || next.date) : next.date) + (next.start_time ? " " + next.start_time : "")));
      var tasks = todayTasks(trip);
      if (tasks.length) today.appendChild(el("p", "tp-next-line", "今天要处理：" + tasks.slice(0, 3).map(function (x) { return x.title; }).join("、")));
      var tfoot = el("div", "tp-today-foot");
      tfoot.appendChild(el("span", "", "今日已花费 " + money(todaySpend(trip), trip.currency || "CNY")));
      tfoot.appendChild(button("看行程计划", "tp-btn-small", function () { ctrl.setTab("itinerary"); }));
      tfoot.appendChild(button("记一笔", "tp-btn-small primary", function () { openExpenseDialog(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
      today.appendChild(tfoot);
      wrap.appendChild(today);
    }

    if (stage === "completed") {
      var doneCard = card("tp-done-card");
      doneCard.appendChild(el("h3", "", "整理这段旅行"));
      doneCard.appendChild(el("p", "tp-small", "查看计划与实际的差异，写下最喜欢的地方、遗憾和下一次的经验。"));
      doneCard.appendChild(button("打开旅行总结", "tp-btn-small primary", function () { ctrl.setTab("summary"); }));
      wrap.appendChild(doneCard);
    }

    var story = card();
    story.appendChild(el("p", "tp-eyebrow", "THE STORY"));
    story.appendChild(el("h3", "", "关于这段旅程"));
    story.appendChild(el("p", "tp-story", trip.notes || trip.summary || "这段旅程的故事，还等待你亲自写下。"));
    wrap.appendChild(story);

    var facts = card();
    facts.appendChild(el("p", "tp-eyebrow", "TRIP DETAILS"));
    facts.appendChild(el("h3", "", "旅行概况"));
    var dl = el("dl", "tp-facts");
    [
      ["目的地", [trip.city, trip.country].filter(Boolean).join("，") || "未填写"],
      ["开始日期", trip.start_date || "未填写"],
      ["结束日期", trip.end_date || "未填写"],
      ["旅行状态", statusLabel(stage)],
      ["共享", trip.shared === false ? "仅自己" : "与对象共享"],
      ["最近修改", now ? new Date(trip.t || 0).toLocaleString("zh-CN", { hour12: false }) : "—"]
    ].forEach(function (pair) {
      dl.appendChild(el("dt", "", pair[0])); dl.appendChild(el("dd", "", pair[1]));
    });
    facts.appendChild(dl);
    wrap.appendChild(facts);
    return wrap;
  }

  function itinSort(list) {
    return list.slice().sort(function (a, b) {
      var ao = (a.sort_order == null || !isFinite(Number(a.sort_order))) ? 1e9 : Number(a.sort_order);
      var bo = (b.sort_order == null || !isFinite(Number(b.sort_order))) ? 1e9 : Number(b.sort_order);
      if (ao !== bo) return ao - bo;
      var at = String(a.actual_start || a.start_time || "99:99"), bt = String(b.actual_start || b.start_time || "99:99");
      if (at !== bt) return at < bt ? -1 : 1;
      return (a.created_at || 0) - (b.created_at || 0);
    });
  }
  function itineraryDateOf(item) {
    return item.kind === "extra" ? (item.actual_date || item.date || "") : (item.date || "");
  }
  function markItemState(item, state, ctrl) {
    item.state = state;
    return saveRow("itinerary_items", item).then(function () { toast("行程状态已更新"); ctrl.refresh(true); })
      .catch(function (e) { alert("更新行程状态失败：" + (e && e.message ? e.message : e)); });
  }
  function nextItinSortOrder(list) {
    return list.reduce(function (max, x) { var n = Number(x.sort_order); return isFinite(n) && n > max ? n : max; }, -1) + 1;
  }
  async function moveItineraryItem(item, delta, trip, ctrl) {
    var list = itinSort(rows("itinerary_items", trip.uuid).filter(function (x) { return itineraryDateOf(x) === itineraryDateOf(item); }));
    var i = list.findIndex(function (x) { return x.uuid === item.uuid; });
    var j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    var stamp = now();
    for (var k = 0; k < list.length; k++) {
      list[k].sort_order = k; list[k].updated_at = stamp; list[k].t = stamp;
      await TJ.put("itinerary_items", list[k]);
    }
    toast("行程顺序已调整");
    ctrl.refresh(true);
  }
  function dragItinerary(dayList, trip, ctrl) {
    dayList.querySelectorAll(".tp-drag").forEach(function (handle) {
      handle.addEventListener("pointerdown", function (ev) {
        if (ev.button != null && ev.button !== 0) return;
        var item = handle.closest(".tp-itinerary-item");
        if (!item || !item.parentNode) return;
        ev.preventDefault();
        var parent = item.parentNode;
        var before = Array.prototype.slice.call(parent.children).map(function (x) { return x.getAttribute("data-uuid"); });
        item.classList.add("dragging");
        document.body.classList.add("tp-dragging");
        function move(e) {
          var elAt = document.elementFromPoint(e.clientX, e.clientY);
          var target = elAt && elAt.closest ? elAt.closest(".tp-itinerary-item") : null;
          if (!target || target === item || target.parentNode !== parent) return;
          var rect = target.getBoundingClientRect();
          if (e.clientY < rect.top + rect.height / 2) parent.insertBefore(item, target);
          else parent.insertBefore(item, target.nextSibling);
        }
        function end() {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", end);
          document.removeEventListener("pointercancel", end);
          item.classList.remove("dragging");
          document.body.classList.remove("tp-dragging");
          var after = Array.prototype.slice.call(parent.children).map(function (x) { return x.getAttribute("data-uuid"); });
          if (before.join("|") === after.join("|")) return;
          var stamp = now();
          (async function () {
            for (var k = 0; k < after.length; k++) {
              var row = rowBy("itinerary_items", after[k]);
              if (!row) continue;
              row.sort_order = k; row.updated_at = stamp; row.t = stamp;
              await TJ.put("itinerary_items", row);
            }
            toast("行程顺序已调整");
            ctrl.refresh(true);
          })().catch(function (e) { alert("保存顺序失败：" + (e && e.message ? e.message : e)); });
        }
        document.addEventListener("pointermove", move, { passive: false });
        document.addEventListener("pointerup", end);
        document.addEventListener("pointercancel", end);
      });
    });
  }
  function itineraryNode(trip, x, ctrl, index, count) {
    var stateKey = ITIN_STATE[x.state] ? x.state : "planned";
    var node = el("article", "tp-itinerary-item state-" + stateKey + (x.kind === "extra" ? " extra" : "") + (x.state === "done" ? " done" : "") + (x.state === "skipped" ? " skipped" : ""));
    node.setAttribute("data-uuid", x.uuid);
    node.setAttribute("data-date", itineraryDateOf(x));
    node.setAttribute("data-state", stateKey);
    var handle = el("button", "tp-drag", "⋮⋮");
    handle.type = "button"; handle.title = "拖动排序"; handle.setAttribute("aria-label", "拖动排序");
    node.appendChild(handle);
    var body = el("div", "tp-itinerary-main");
    var top = el("div", "tp-itinerary-top");
    var time = el("span", "tp-time", x.kind === "extra" ? timeText(x.actual_start || x.start_time) : timeText(x.start_time) + (x.end_time ? "–" + x.end_time : ""));
    top.appendChild(time);
    var title = el("strong", "tp-itinerary-title", x.title || "未命名行程");
    top.appendChild(title);
    top.appendChild(badge(x.kind === "extra" ? "临时实际" : "原计划", x.kind === "extra" ? "extra" : ""));
    var stateLabel = ITIN_STATE[x.state] || ITIN_STATE.planned;
    var stateSelect = selectFromMap("state", ITIN_STATE, x.state || "planned", null);
    stateSelect.className = "tp-mini-select tp-item-state";
    stateSelect.setAttribute("aria-label", "实际完成状态");
    stateSelect.addEventListener("change", function () { markItemState(x, stateSelect.value, ctrl); });
    top.appendChild(stateSelect);
    body.appendChild(top);
    if (x.start_time || x.end_time || x.kind === "extra") {
      var planLine = [];
      if (x.kind !== "extra") planLine.push("原计划：" + timeText(x.start_time) + (x.end_time ? " – " + x.end_time : ""));
      if (x.actual_start || x.actual_end || x.actual_date) planLine.push("实际：" + [x.actual_date ? dateLabel(x.actual_date) : "", timeText(x.actual_start), x.actual_end ? "–" + x.actual_end : ""].filter(Boolean).join(" "));
      if (planLine.length) body.appendChild(el("p", "tp-itinerary-line", planLine.join("　")));
    }
    if (x.kind !== "extra") {
      var compareBits = [];
      var devMin = itineraryDeviationMinutes(x);
      if (devMin != null) compareBits.push(deviationLabel(devMin));
      if (x.actual_date && x.date && x.actual_date !== x.date) compareBits.push("实际日期 " + dateLabel(x.actual_date));
      if (x.actual_location_name && x.actual_location_name !== x.location_name) compareBits.push("实际地点 " + x.actual_location_name);
      if (x.actual_transport && x.actual_transport !== x.transport) compareBits.push("实际交通 " + x.actual_transport);
      var madeCost = itineraryActualCost(x);
      if (madeCost != null) {
        var costText = "实际花费 " + money(madeCost, trip.currency || "CNY");
        if (x.estimated_cost_minor != null && x.estimated_cost_minor !== "") {
          var costDiff = madeCost - (Number(x.estimated_cost_minor) || 0);
          costText += "（" + (costDiff > 0 ? "超 " + money(costDiff, trip.currency || "CNY") : costDiff < 0 ? "省 " + money(Math.abs(costDiff), trip.currency || "CNY") : "与预计相同") + "）";
        }
        compareBits.push(costText);
      }
      if (compareBits.length) body.appendChild(el("p", "tp-itinerary-compare", "计划 ↔ 实际：" + compareBits.join(" · ")));
    }
    var loc = [];
    if (x.location_name) loc.push(x.location_name);
    if (x.address && x.address !== x.location_name) loc.push(x.address);
    if (loc.length) body.appendChild(el("p", "tp-itinerary-meta", loc.join(" · ")));
    var extras = [];
    if (x.transport) extras.push("交通：" + x.transport);
    if (x.estimated_cost_minor != null && x.estimated_cost_minor !== "") extras.push("预计 " + money(x.estimated_cost_minor, trip.currency || "CNY"));
    if (x.booking_link) extras.push("有预订链接");
    if (x.place_uuid && rowBy("places", x.place_uuid)) extras.push("关联地点：" + rowBy("places", x.place_uuid).name);
    if (extras.length) body.appendChild(el("p", "tp-itinerary-meta", extras.join(" · ")));
    if (x.description) body.appendChild(el("p", "tp-itinerary-desc", x.description));
    if (x.actual_note) body.appendChild(el("p", "tp-itinerary-actual", "实际情况：" + x.actual_note));
    if (x.notes) body.appendChild(el("p", "tp-itinerary-note", "备注：" + x.notes));
    var actions = el("div", "tp-itinerary-actions");
    actions.appendChild(button("编辑", "tp-btn-tiny", function () { openItineraryForm(trip, x, { onSaved: function () { ctrl.refresh(true); } }); }));
    actions.appendChild(button("复制", "tp-btn-tiny", function () {
      openItineraryForm(trip, cloneItemForCopy(x), { onSaved: function () { ctrl.refresh(true); } });
    }));
    actions.appendChild(button("↑", "tp-btn-tiny", function () { moveItineraryItem(x, -1, trip, ctrl); }));
    actions.appendChild(button("↓", "tp-btn-tiny", function () { moveItineraryItem(x, 1, trip, ctrl); }));
    actions.appendChild(button("删除", "tp-btn-tiny danger", async function () {
      if (!confirm("删除这项行程？已记录的消费、预订或照片不会被删除。")) return;
      try {
        await removeRow("itinerary_items", x);
        await unlinkPhotoReference(trip.uuid, "itinerary_uuid", x.uuid);
        var bs = rows("bookings", trip.uuid).filter(function (b) { return b.itinerary_uuid === x.uuid; });
        for (var bi = 0; bi < bs.length; bi++) { bs[bi].itinerary_uuid = ""; await saveRow("bookings", bs[bi]); }
        var exs = TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid && e.itinerary_uuid === x.uuid; });
        for (var ei = 0; ei < exs.length; ei++) { exs[ei].itinerary_uuid = ""; await saveRow("expenses", exs[ei]); }
        var diaryRows = TJ.state.diary_entries.filter(function (d) { return d.trip_uuid === trip.uuid && Array.isArray(d.itinerary_uuids) && d.itinerary_uuids.indexOf(x.uuid) >= 0; });
        for (var di = 0; di < diaryRows.length; di++) {
          diaryRows[di].itinerary_uuids = diaryRows[di].itinerary_uuids.filter(function (id) { return id !== x.uuid; });
          await saveRow("diary_entries", diaryRows[di]);
        }
        var timelineRows = (TJ.state.timeline_events || []).filter(function (ev) { return ev.trip_uuid === trip.uuid && ev.itinerary_uuid === x.uuid; });
        for (var ti = 0; ti < timelineRows.length; ti++) { timelineRows[ti].itinerary_uuid = ""; await saveRow("timeline_events", timelineRows[ti]); }
        toast("行程已删除，消费和预订仍保留");
        ctrl.refresh(true);
      } catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
    }));
    body.appendChild(actions);
    node.appendChild(body);
    return node;
  }
  function cloneItemForCopy(x) {
    var c = JSON.parse(JSON.stringify(x));
    c.uuid = newId(); c.created_at = 0; c.updated_at = 0; c.t = 0;
    c.state = "planned"; c.actual_date = ""; c.actual_start = ""; c.actual_end = ""; c.actual_note = "";
    c.actual_location_name = ""; c.actual_transport = ""; c.actual_cost_minor = null;
    c.sort_order = null;
    return c;
  }
  function buildItinerary(trip, ctrl) {
    var wrap = el("div", "tp-itinerary-wrap");
    var items = rows("itinerary_items", trip.uuid);
    var st = itineraryStats(trip.uuid);
    var totalDays = duration(trip) || 0;
    var top = el("div", "tp-itinerary-summary");
    top.appendChild(el("p", "tp-eyebrow", "DAY BY DAY"));
    top.appendChild(el("h3", "", "每日行程"));
    top.appendChild(el("p", "tp-small", totalDays ? "已安排 " + st.dates + " / " + totalDays + " 天 · 原计划 " + st.total + " 项 · 临时实际 " + st.extra + " 项" : "原计划 " + st.total + " 项 · 临时实际 " + st.extra + " 项"));
    var actions = el("div", "tp-head-actions");
    actions.appendChild(button("＋ 添加行程", "tp-btn-small primary", function () {
      openItineraryForm(trip, null, { date: trip.start_date || H.todayStr(), kind: "plan", onSaved: function () { ctrl.refresh(true); } });
    }));
    actions.appendChild(button("＋ 临时实际", "tp-btn-small", function () {
      openItineraryForm(trip, null, { date: H.todayStr(), kind: "extra", onSaved: function () { ctrl.refresh(true); } });
    }));
    top.appendChild(actions);
    wrap.appendChild(top);

    var groups = {};
    var dayList = dateRange(trip.start_date, trip.end_date);
    dayList.forEach(function (d) { groups[d] = []; });
    items.forEach(function (x) {
      var d = itineraryDateOf(x);
      if (!groups[d]) groups[d] = [];
      groups[d].push(x);
    });
    var dates = Object.keys(groups).filter(function (d) { return !!d; }).sort();
    if (groups[""]) dates.push("");
    if (!dates.length) {
      wrap.appendChild(emptyBlock("这段旅行还没有行程。先安排一个想去的地方，或建立一个空白的 Day 1。", [
        button("＋ 添加第一项行程", "primary", function () {
          openItineraryForm(trip, null, { date: trip.start_date || H.todayStr(), kind: "plan", onSaved: function () { ctrl.refresh(true); } });
        })
      ]));
      return wrap;
    }
    var today = H.todayStr();
    dates.forEach(function (d) {
      var list = itinSort(groups[d] || []);
      var key = d || "";
      var collapsed = !!(ctrl.view.itineraryCollapsed && ctrl.view.itineraryCollapsed[key]);
      var dayBox = el("section", "tp-day" + (d && d === today ? " today" : "") + (collapsed ? " collapsed" : ""));
      dayBox.setAttribute("data-day", key);
      var head = el("div", "tp-day-head");
      var left = el("div");
      if (d) {
        var dn = trip.start_date ? dayDiff(d, trip.start_date) + 1 : null;
        var dayLabel = dn && dn > 0 ? "Day " + dn : dateLabel(d);
        var h = el("h3");
        h.appendChild(document.createTextNode(dayLabel + " · " + dateLabel(dedupDate(d))));
        if (d === today) h.appendChild(badge("今天", "scheduled"));
        left.appendChild(h);
        left.appendChild(el("p", "tp-small", weekday(d) + (list.length ? " · " + list.length + " 项" : " · 还没有安排")));
      } else {
        left.appendChild(el("h3", "", "日期未定"));
        left.appendChild(el("p", "tp-small", "这些行程还没有指定日期"));
      }
      head.appendChild(left);
      var dayActions = el("div", "tp-day-actions");
      var toggle = button(collapsed ? "展开" : "收起", "tp-btn-tiny", function () {
        var nextCollapsed = !dayListEl.hidden;
        dayListEl.hidden = nextCollapsed;
        dayBox.classList.toggle("collapsed", nextCollapsed);
        toggle.textContent = nextCollapsed ? "展开" : "收起";
        toggle.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
        ctrl.view.itineraryCollapsed[key] = nextCollapsed;
      });
      toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
      toggle.title = "展开或收起这一天的行程";
      dayActions.appendChild(toggle);
      dayActions.appendChild(button("＋ 添加", "tp-btn-tiny", function () {
        openItineraryForm(trip, null, { date: d || trip.start_date || H.todayStr(), kind: "plan", onSaved: function () { ctrl.refresh(true); } });
      }));
      head.appendChild(dayActions);
      dayBox.appendChild(head);
      var dayListEl = el("div", "tp-day-list");
      list.forEach(function (x, i) { dayListEl.appendChild(itineraryNode(trip, x, ctrl, i, list.length)); });
      dayListEl.hidden = collapsed;
      dayBox.appendChild(dayListEl);
      if (list.length) dragItinerary(dayListEl, trip, ctrl);
      wrap.appendChild(dayBox);
    });
    return wrap;
  }
  function dedupDate(d) { return d; }

  function placeAutoVisited(place, tripUuid) {
    return rows("itinerary_items", tripUuid).some(function (x) {
      return x.place_uuid === place.uuid && (x.state === "done" || x.state === "partial");
    });
  }
  function placeCard(trip, p, ctrl, scheduledSet) {
    var scheduled = !!scheduledSet[p.uuid];
    var visited = placeVisited(p, trip.uuid);
    var autoVisited = placeAutoVisited(p, trip.uuid);
    var plannedDate = placePlannedDate(p, trip.uuid);
    var box = el("article", "tp-place-card");
    box.setAttribute("data-uuid", p.uuid);
    box.setAttribute("data-type", p.type || "other");
    box.setAttribute("data-search", [p.name, p.address, p.notes, p.description, slugLabel(PLACE_TYPES, p.type)].filter(Boolean).join(" ").toLowerCase());
    var imgWrap = el("div", "tp-place-img");
    if (p.image) {
      var im = document.createElement("img");
      TJ.setFileImage(im, p.image, { thumb: "grid", alt: p.name || "地点图片", fallback: "./static/img/cover/fallback.jpg" });
      imgWrap.appendChild(im);
    } else {
      imgWrap.appendChild(el("span", "", p.type === "restaurant" || p.type === "cafe" ? "☕" : p.type === "hotel" ? "⌂" : "⌖"));
    }
    box.appendChild(imgWrap);
    var body = el("div", "tp-place-body");
    var titleRow = el("div", "tp-place-title-row");
    titleRow.appendChild(el("h3", "", p.name || "未命名地点"));
    titleRow.appendChild(badge(slugLabel(PLACE_TYPES, p.type), "plain"));
    body.appendChild(titleRow);
    var tags = el("div", "tp-tag-row");
    if (visited) tags.appendChild(badge("已到访", "visited"));
    else if (scheduled) tags.appendChild(badge("已安排" + (plannedDate ? " · " + dateLabel(plannedDate) : ""), "scheduled"));
    else tags.appendChild(badge("待安排", "unscheduled"));
    if (p.favorite === false) tags.appendChild(badge("未收藏", "plain"));
    body.appendChild(tags);
    if (p.address) body.appendChild(el("p", "tp-place-address", p.address));
    var moreParts = [];
    if (p.estimated_cost_minor != null && p.estimated_cost_minor !== "") moreParts.push("预计消费 " + money(p.estimated_cost_minor, trip.currency || "CNY") + (p.estimated_stay_minutes ? " · 停留约 " + p.estimated_stay_minutes + " 分钟" : ""));
    if (p.opening_hours) moreParts.push("营业时间：" + p.opening_hours);
    if (autoVisited) moreParts.push("已由完成的行程自动标记到访。");
    if (p.description || moreParts.length) {
      var info = document.createElement("details");
      info.className = "tp-place-more";
      var summary = document.createElement("summary"); summary.textContent = "更多信息";
      info.appendChild(summary);
      if (p.description) info.appendChild(el("p", "tp-small tp-place-desc", p.description));
      moreParts.forEach(function (line) { info.appendChild(el("p", "tp-small", line)); });
      body.appendChild(info);
    }
    var actions = el("div", "tp-place-actions");
    actions.appendChild(button("编辑", "tp-btn-tiny", function () { openPlaceForm(trip, p, { onSaved: function () { ctrl.refresh(true); } }); }));
    actions.appendChild(button("加入行程", "tp-btn-tiny", function () {
      openItineraryForm(trip, null, {
        place: p, date: trip.start_date || H.todayStr(), kind: "plan",
        onSaved: function () { ctrl.refresh(true); }
      });
    }));
    if (p.latitude != null && p.longitude != null) {
      actions.appendChild(button("地图", "tp-btn-tiny", function () {
        ctrl.view.focusPlace = p.uuid;
        ctrl.setTab("map");
      }));
    }
    if (!autoVisited) {
      actions.appendChild(button(p.visited ? "取消到访" : "标记到访", "tp-btn-tiny", async function () {
        p.visited = !p.visited;
        try { await saveRow("places", p); toast(p.visited ? "已标记到访" : "已取消到访"); ctrl.refresh(true); }
        catch (e) { alert("保存失败：" + (e && e.message ? e.message : e)); }
      }));
    }
    actions.appendChild(button("删除", "tp-btn-tiny danger", async function () {
      if (!confirm("删除这个地点？关联的行程不会被删除，照片、日记和消费也不会被删除。")) return;
      try {
        var image = p.image;
        await removeRow("places", p);
        var its = rows("itinerary_items", trip.uuid).filter(function (x) { return x.place_uuid === p.uuid; });
        for (var i = 0; i < its.length; i++) { its[i].place_uuid = ""; await saveRow("itinerary_items", its[i]); }
        await unlinkPhotoReference(trip.uuid, "place_uuid", p.uuid);
        var bs = rows("bookings", trip.uuid).filter(function (b) { return b.place_uuid === p.uuid; });
        for (var j = 0; j < bs.length; j++) { bs[j].place_uuid = ""; await saveRow("bookings", bs[j]); }
        var pExps = TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid && e.place_uuid === p.uuid; });
        for (var pe = 0; pe < pExps.length; pe++) { pExps[pe].place_uuid = ""; await saveRow("expenses", pExps[pe]); }
        var pDiaries = TJ.state.diary_entries.filter(function (d) { return d.trip_uuid === trip.uuid && Array.isArray(d.place_uuids) && d.place_uuids.indexOf(p.uuid) >= 0; });
        for (var pd = 0; pd < pDiaries.length; pd++) {
          pDiaries[pd].place_uuids = pDiaries[pd].place_uuids.filter(function (id) { return id !== p.uuid; });
          await saveRow("diary_entries", pDiaries[pd]);
        }
        var pTimeline = (TJ.state.timeline_events || []).filter(function (ev) { return ev.trip_uuid === trip.uuid && ev.place_uuid === p.uuid; });
        for (var pt = 0; pt < pTimeline.length; pt++) { pTimeline[pt].place_uuid = ""; await saveRow("timeline_events", pTimeline[pt]); }
        if (image && !referencedFile(image)) await deleteFileIfPresent(image);
        toast("地点已删除；行程、日记和消费保留");
        ctrl.refresh(true);
      } catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
    }));
    body.appendChild(actions);
    box.appendChild(body);
    return box;
  }
  function buildPlaces(trip, ctrl) {
    var wrap = el("div", "tp-places");
    var view = ctrl.view;
    var places = rows("places", trip.uuid).slice().sort(function (a, b) {
      var na = String(a.name || ""), nb = String(b.name || "");
      return na.localeCompare(nb, "zh-CN");
    });
    var head = el("div", "tp-places-head");
    head.appendChild(el("p", "tp-eyebrow", "SAVED PLACES"));
    head.appendChild(el("h3", "", "想去的地方"));
    head.appendChild(el("p", "tp-small", "先收藏，再慢慢安排。还没有日期的地点会一直留在「尚未安排」里。"));
    head.appendChild(button("＋ 添加地点", "tp-btn-small primary", function () {
      openPlaceForm(trip, null, { onSaved: function () { ctrl.refresh(true); } });
    }));
    wrap.appendChild(head);
    var schedSet = placeScheduledUuidSet(trip.uuid);
    var unscheduled = places.filter(function (p) { return !schedSet[p.uuid]; });
    var scheduled = places.filter(function (p) { return !!schedSet[p.uuid]; });
    var topRow = el("div", "tp-place-toolbar");
    var searchInput = input("place-search", "search", view.placeQuery || "", "搜索地点、地址或备注");
    searchInput.className = "tp-search";
    searchInput.setAttribute("aria-label", "搜索地点");
    var typeSel = selectFromMap("place-type", PLACE_TYPES, view.placeType === "all" ? "all" : view.placeType, null);
    typeSel.insertBefore((function () { var o = document.createElement("option"); o.value = "all"; o.textContent = "全部类型"; return o; })(), typeSel.firstChild);
    typeSel.value = view.placeType === "all" ? "all" : view.placeType;
    typeSel.className = "tp-select-inline";
    topRow.appendChild(searchInput);
    topRow.appendChild(typeSel);
    var toggle = el("div", "tp-view-toggle");
    var cv = button("卡片", "tp-btn-small" + (view.placeView !== "map" ? " on" : ""), function () { view.placeView = "cards"; ctrl.refresh(true); });
    var mv = button("地图", "tp-btn-small" + (view.placeView === "map" ? " on" : ""), function () { view.placeView = "map"; ctrl.refresh(true); });
    toggle.appendChild(cv); toggle.appendChild(mv);
    topRow.appendChild(toggle);
    wrap.appendChild(topRow);
    if (view.placeView === "map") {
      searchInput.hidden = true;
      typeSel.hidden = true;
      wrap.appendChild(el("p", "tp-small", "当前为地图视图。日期、类型和到访状态筛选在「旅行地图」里也可以使用。"));
      var box = el("div", "tp-places-map", "地图加载中…");
      wrap.appendChild(box);
      setTimeout(function () {
        if (box.isConnected) initTripMap(box, trip, ctrl, { simple: true, places: places }).catch(function () {});
      }, 0);
      wrap.appendChild(el("p", "tp-small", "不能加载在线地图时，行程和地点数据仍保存在本机，联网后再打开即可。"));
      return wrap;
    }
    if (!places.length) {
      wrap.appendChild(emptyBlock("还没有收藏地点。先把想去看看的地方放进来，之后再安排到某一天。", [
        button("＋ 添加第一个地点", "primary", function () { openPlaceForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); })
      ]));
      return wrap;
    }
    var sections = [];
    function addSection(title, subtitle, list, emptyText) {
      var sec = el("section", "tp-place-section");
      sec.appendChild(sectionTitle(title, subtitle));
      if (!list.length) {
        sec.appendChild(el("p", "tp-small", emptyText));
      } else {
        var grid = el("div", "tp-place-grid");
        list.forEach(function (p) { grid.appendChild(placeCard(trip, p, ctrl, schedSet)); });
        sec.appendChild(grid);
      }
      sections.push(sec); wrap.appendChild(sec);
    }
    addSection("尚未安排", unscheduled.length + " 个地点 · 想好了再加进某一天", unscheduled, "所有地点都已经安排进行程了。");
    addSection("已加入行程", scheduled.length + " 个地点", scheduled, "还没有把地点加入每日行程。");
    // Search/type filter works on the already-rendered cards so typing does not lose focus.
    function applyFilter() {
      var q = trim(searchInput.value).toLowerCase(), typ = typeSel.value;
      view.placeQuery = searchInput.value; view.placeType = typ;
      var visible = 0;
      sections.forEach(function (sec) {
        var cards = sec.querySelectorAll(".tp-place-card");
        var shown = 0;
        cards.forEach(function (c) {
          var ok = (!q || (c.getAttribute("data-search") || "").indexOf(q) >= 0) && (typ === "all" || c.getAttribute("data-type") === typ);
          c.hidden = !ok; if (ok) shown++;
        });
        sec.hidden = cards.length > 0 && shown === 0;
        visible += shown;
      });
      var no = wrap.querySelector("#tpPlaceNoResult");
      if (!no) {
        no = el("p", "tp-place-noresult tp-small", "没有符合条件的地点。");
        no.id = "tpPlaceNoResult";
        wrap.appendChild(no);
      }
      no.hidden = visible > 0;
    }
    var searchTimer = null;
    searchInput.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(applyFilter, 120);
    });
    typeSel.addEventListener("change", applyFilter);
    applyFilter();
    return wrap;
  }

  function budgetPlanOf(trip) { return rows("budget_plans", trip.uuid)[0] || null; }
  function budgetPlanCategories(trip) {
    var p = budgetPlanOf(trip);
    var out = {};
    BUDGET_CATS.forEach(function (c) { out[c] = p && p.categories && p.categories[c] != null && p.categories[c] !== "" ? Number(p.categories[c]) : null; });
    return out;
  }
  function renderTrend(byDay, cur) {
    var dates = Object.keys(byDay || {}).sort();
    if (!dates.length) return el("p", "tp-small", "还没有实际消费记录。");
    var max = dates.reduce(function (m, d) { return Math.max(m, Number(byDay[d]) || 0); }, 0) || 1;
    var box = el("div", "tp-trend");
    dates.forEach(function (d) {
      var row = el("div", "tp-trend-row");
      row.appendChild(el("span", "tp-trend-date", dateLabel(d)));
      var bar = el("span", "tp-trend-bar"); var fill = document.createElement("i");
      fill.style.width = Math.max(2, Math.round((Number(byDay[d]) || 0) * 100 / max)) + "%";
      bar.appendChild(fill); row.appendChild(bar);
      row.appendChild(el("span", "tp-trend-amt", money(byDay[d], cur)));
      box.appendChild(row);
    });
    return box;
  }
  function buildBudget(trip, ctrl) {
    var wrap = el("div", "tp-budget");
    var cur = trip.currency || "CNY";
    var sp = spendSummary(trip);
    var plan = budgetPlanOf(trip);
    var catsPlan = budgetPlanCategories(trip);
    var budget = trip.budget_minor != null && trip.budget_minor !== "" ? Number(trip.budget_minor) : null;
    var head = el("div", "tp-section-head tp-budget-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "PLAN & ACTUAL"));
    hleft.appendChild(el("h3", "", "预算账单"));
    hleft.appendChild(el("p", "tp-small", "计划预算、预订付款和实际账单分开保存。"));
    head.appendChild(hleft);
    var ha = el("div", "tp-head-actions");
    ha.appendChild(button("编辑预算", "tp-btn-small", function () { openBudgetForm(trip, { onSaved: function () { ctrl.refresh(true); } }); }));
    ha.appendChild(button("＋ 记一笔", "tp-btn-small primary", function () { openExpenseDialog(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
    head.appendChild(ha);
    wrap.appendChild(head);

    var summary = card("tp-budget-summary");
    var sleft = el("div", "tp-budget-main");
    sleft.appendChild(el("span", "tp-stat-label", "实际总支出（账单 + 未关联预订）"));
    sleft.appendChild(el("strong", "tp-budget-total", money(sp.total, cur)));
    sleft.appendChild(el("p", "tp-small", "实际账单 " + money(sp.expensesTotal, cur) + (sp.bookingTotal ? " · 预订已付 " + money(sp.bookingTotal, cur) : "")));
    summary.appendChild(sleft);
    var sright = el("div", "tp-budget-progress");
    if (budget != null && budget > 0) {
      var over = sp.total > budget;
      sright.appendChild(el("span", "tp-stat-label", "总预算"));
      sright.appendChild(el("strong", over ? "over" : "", money(budget, cur)));
      var bar = el("div", "tp-progress"); var fill = document.createElement("i");
      fill.style.width = Math.min(100, pct(sp.total, budget)) + "%"; if (over) fill.className = "over";
      bar.appendChild(fill); sright.appendChild(bar);
      sright.appendChild(el("p", "tp-small", over ? "已超支 " + money(sp.total - budget, cur) : "剩余 " + money(budget - sp.total, cur) + " · 使用率 " + pct(sp.total, budget) + "%"));
    } else {
      sright.appendChild(el("span", "tp-stat-label", "总预算"));
      sright.appendChild(el("strong", "", "未设置"));
      sright.appendChild(el("p", "tp-small", "不设置预算时，不显示剩余金额。"));
    }
    summary.appendChild(sright);
    wrap.appendChild(summary);
    var kpis = el("div", "tp-budget-kpis");
    function budgetKpi(label, value, sub, cls) {
      var n = el("div", "tp-budget-kpi" + (cls ? " " + cls : ""));
      n.appendChild(el("span", "tp-stat-label", label));
      n.appendChild(el("strong", "", value));
      if (sub) n.appendChild(el("small", "", sub));
      return n;
    }
    kpis.appendChild(budgetKpi("计划预算", budget != null ? money(budget, cur) : "未设置", trip.budget_minor != null ? "旅行预算" : "未设置总预算"));
    kpis.appendChild(budgetKpi("已预订金额", money(sp.bookedTotal, cur), "预订确认金额，不等同实际支出"));
    kpis.appendChild(budgetKpi("实际支出", money(sp.total, cur), "账单 + 未关联预订"));
    kpis.appendChild(budgetKpi("剩余预算", budget == null ? "未设置" : (sp.total <= budget ? money(budget - sp.total, cur) : "超支 " + money(sp.total - budget, cur)), budget == null ? "设置预算后显示" : "已使用 " + pct(sp.total, budget) + "%", budget != null && sp.total > budget ? "over" : ""));
    wrap.appendChild(kpis);
    if (sp.bookingTotal > 0 || sp.bookings.some(function (b) { return b.linked_expense_uuid; })) {
      wrap.appendChild(el("p", "tp-small tp-budget-note", "已付款预订会先计入实际支出；如果已经关联了实际账单，就不会再次计入。可在「预订管理」里查看和关联。"));
    }
    var meta = el("div", "tp-budget-meta");
    var dayCount = duration(trip) || Object.keys(sp.byDay).length || 1;
    meta.appendChild(el("span", "", "日均消费 " + money(Math.round(sp.total / dayCount), cur)));
    meta.appendChild(el("span", "", "实际账单 " + sp.expenses.length + " 笔 · 预订 " + sp.bookings.length + " 条"));
    wrap.appendChild(meta);

    var catCard = card("tp-budget-cats");
    catCard.appendChild(sectionTitle("各分类预算与实际", "点击分类可筛选下面的实际账单", el("button", "tp-linkbtn", "显示全部")));
    catCard.querySelector(".tp-linkbtn").type = "button";
    catCard.querySelector(".tp-linkbtn").addEventListener("click", function () { ctrl.view.budgetCat = "all"; ctrl.view.budgetLimit = 40; ctrl.refresh(true); });
    BUDGET_CATS.forEach(function (c) {
      var planVal = catsPlan[c];
      var actualVal = Number(sp.categories[c]) || 0;
      var row = el("button", "tp-catrow" + (ctrl.view.budgetCat === c ? " on" : ""));
      row.type = "button";
      row.appendChild(el("span", "tp-catrow-name", H.CATS[c] || c));
      var planTxt = planVal != null ? money(planVal, cur) : "未设置";
      row.appendChild(el("span", "tp-catrow-plan", "计划 " + planTxt));
      var actualTxt = money(actualVal, cur);
      row.appendChild(el("span", "tp-catrow-actual" + (planVal != null && actualVal > planVal ? " over" : ""), "实际 " + actualTxt));
      var bar = el("span", "tp-catrow-bar");
      var fill = document.createElement("i");
      if (planVal != null && planVal > 0) {
        fill.style.width = Math.min(100, pct(actualVal, planVal)) + "%";
        if (actualVal > planVal) fill.className = "over";
      } else if (actualVal > 0) {
        fill.style.width = "100%"; fill.className = "no-plan";
      }
      bar.appendChild(fill); row.appendChild(bar);
      row.addEventListener("click", function () { ctrl.view.budgetCat = ctrl.view.budgetCat === c ? "all" : c; ctrl.view.budgetLimit = 40; ctrl.refresh(true); });
      catCard.appendChild(row);
    });
    wrap.appendChild(catCard);

    var trendCard = card("tp-budget-trend");
    trendCard.appendChild(sectionTitle("每日消费趋势", "只统计实际账单，预订付款在预算汇总中单独说明"));
    trendCard.appendChild(renderTrend(sp.byDay, cur));
    wrap.appendChild(trendCard);

    var exps = H.sortExpenses(sp.expenses);
    if (ctrl.view.budgetCat !== "all") exps = exps.filter(function (e) { return (H.CATS[e.category] ? e.category : "other") === ctrl.view.budgetCat; });
    var listHead = sectionTitle("实际账单", exps.length + " 笔" + (ctrl.view.budgetCat !== "all" ? " · 仅显示「" + (H.CATS[ctrl.view.budgetCat] || ctrl.view.budgetCat) + "」" : ""), button(ctrl.view.budgetCat !== "all" ? "显示全部" : "＋ 记一笔", "tp-btn-small", function () {
      if (ctrl.view.budgetCat !== "all") { ctrl.view.budgetCat = "all"; ctrl.view.budgetLimit = 40; ctrl.refresh(true); }
      else openExpenseDialog(trip, null, { onSaved: function () { ctrl.refresh(true); } });
    }));
    wrap.appendChild(listHead);
    if (!exps.length) wrap.appendChild(el("p", "tp-small", ctrl.view.budgetCat !== "all" ? "这个分类下还没有实际账单。" : "还没有实际账单，点「记一笔」记录第一笔花费。"));
    else {
      var list = el("div", "tp-expense-list");
      var limit = Math.max(40, Number(ctrl.view.budgetLimit) || 40);
      exps.slice(0, limit).forEach(function (e) {
        var row = el("div", "tp-expense-row");
        row.setAttribute("data-uuid", e.uuid);
        var main = el("div", "tp-expense-main");
        main.appendChild(el("strong", "", e.title || H.CATS[e.category] || "其他"));
        main.appendChild(el("span", "tp-badge plain", H.CATS[e.category] || "其他"));
        var expMeta = [(e.spent_on || "日期未定") + (e.spent_time ? " " + e.spent_time : "")];
        if (e.payment_method && H.PAYMENTS[e.payment_method]) expMeta.push(H.PAYMENTS[e.payment_method]);
        var expPlace = e.place_uuid ? rowBy("places", e.place_uuid) : null;
        if (expPlace) expMeta.push("地点：" + (expPlace.name || ""));
        var expItin = e.itinerary_uuid ? rowBy("itinerary_items", e.itinerary_uuid) : null;
        if (expItin) expMeta.push("行程：" + (expItin.title || ""));
        if (e.note) expMeta.push(e.note);
        main.appendChild(el("span", "tp-small", expMeta.filter(Boolean).join(" · ")));
        row.appendChild(main);
        var amt = el("div", "tp-expense-amount");
        amt.appendChild(el("strong", "", money(e.amount_minor, cur)));
        if (cur !== "CNY" && e.cny_minor != null) amt.appendChild(el("small", "", "≈ " + money(e.cny_minor, "CNY")));
        row.appendChild(amt);
        var acts = el("div", "tp-row-actions");
        acts.appendChild(button("编辑", "tp-btn-tiny", function () { openExpenseDialog(trip, e, { onSaved: function () { ctrl.refresh(true); } }); }));
        acts.appendChild(button("删除", "tp-btn-tiny danger", async function () {
          if (!confirm("删除这笔实际账单？")) return;
          try { await TJ.data.removeExpense(e); toast("账单已删除"); ctrl.refresh(true); }
          catch (err) { alert("删除失败：" + (err && err.message ? err.message : err)); }
        }));
        row.appendChild(acts);
        list.appendChild(row);
      });
      wrap.appendChild(list);
      if (exps.length > limit) {
        var more = el("div", "tp-loadmore");
        more.appendChild(el("span", "tp-small", "已显示 " + limit + " / " + exps.length + " 笔"));
        more.appendChild(button("显示更多账单", "tp-btn-small", function () {
          ctrl.view.budgetLimit = limit + 40;
          ctrl.refresh(true);
        }));
        wrap.appendChild(more);
      }
    }
    return wrap;
  }

  function checklistCategoryOrder(cat) { return Object.keys(CHECK_CATS).indexOf(cat); }
  function taskNode(trip, task, ctrl) {
    var row = el("div", "tp-task" + (task.done ? " done" : ""));
    var check = document.createElement("input"); check.type = "checkbox"; check.checked = !!task.done;
    check.setAttribute("aria-label", "完成 " + (task.title || "任务"));
    check.addEventListener("change", async function () {
      task.done = check.checked;
      try { await saveRow("checklist_items", task); toast(task.done ? "已完成" : "已放回待办"); ctrl.refresh(true); }
      catch (e) { alert("更新任务失败：" + (e && e.message ? e.message : e)); }
    });
    row.appendChild(check);
    var main = el("div", "tp-task-main");
    main.appendChild(el("strong", "", task.title || "未命名任务"));
    var m = [];
    if (task.due_date) m.push("截止 " + task.due_date);
    if (task.important) m.push("重要");
    if (task.note) m.push(task.note);
    if (m.length) main.appendChild(el("span", "tp-small", m.join(" · ")));
    row.appendChild(main);
    var acts = el("div", "tp-row-actions");
    acts.appendChild(button("编辑", "tp-btn-tiny", function () { openChecklistForm(trip, task, { onSaved: function () { ctrl.refresh(true); } }); }));
    acts.appendChild(button("删除", "tp-btn-tiny danger", async function () {
      if (!confirm("删除这个准备事项？")) return;
      try { await removeRow("checklist_items", task); toast("任务已删除"); ctrl.refresh(true); }
      catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
    }));
    row.appendChild(acts);
    return row;
  }
  function buildChecklist(trip, ctrl) {
    var wrap = el("div", "tp-checklist");
    var items = rows("checklist_items", trip.uuid);
    var done = items.filter(function (x) { return x.done; }).length;
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "BEFORE YOU GO"));
    hleft.appendChild(el("h3", "", "出发准备"));
    hleft.appendChild(el("p", "tp-small", items.length ? done + " / " + items.length + " 项已完成" : "把证件、交通、住宿和行李准备好。"));
    head.appendChild(hleft);
    var ha = el("div", "tp-head-actions");
    ha.appendChild(button("＋ 添加任务", "tp-btn-small primary", function () { openChecklistForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
    ha.appendChild(button("复制清单模板", "tp-btn-small", async function () {
      try { await addDefaultChecklist(trip); toast("已复制默认清单"); ctrl.refresh(true); }
      catch (e) { alert("复制模板失败：" + (e && e.message ? e.message : e)); }
    }));
    head.appendChild(ha);
    wrap.appendChild(head);
    if (items.length) {
      var prog = card("tp-checklist-progress");
      prog.appendChild(el("div", "tp-progress-label", done + " / " + items.length + " 已完成 · " + (items.length ? pct(done, items.length) : 0) + "%"));
      var bar = el("div", "tp-progress"); var fill = document.createElement("i"); fill.style.width = pct(done, items.length) + "%"; bar.appendChild(fill); prog.appendChild(bar);
      wrap.appendChild(prog);
      var filters = el("div", "tp-filter-bar");
      filters.appendChild(button(ctrl.view.checklistFilter === "incomplete" ? "显示全部" : "只看未完成", "tp-btn-small" + (ctrl.view.checklistFilter === "incomplete" ? " on" : ""), function () {
        ctrl.view.checklistFilter = ctrl.view.checklistFilter === "incomplete" ? "all" : "incomplete"; ctrl.refresh(true);
      }));
      filters.appendChild(button(ctrl.view.checklistCollapsed ? "全部展开" : "全部折叠", "tp-btn-small", function () {
        ctrl.view.checklistCollapsed = !ctrl.view.checklistCollapsed; ctrl.refresh(true);
      }));
      filters.appendChild(button(ctrl.view.checklistSort === "due" ? "按分类排序" : "按截止日期排序", "tp-btn-small" + (ctrl.view.checklistSort === "due" ? " on" : ""), function () {
        ctrl.view.checklistSort = ctrl.view.checklistSort === "due" ? "default" : "due"; ctrl.refresh(true);
      }));
      wrap.appendChild(filters);
    }
    if (!items.length) {
      wrap.appendChild(emptyBlock("还没有准备清单。可以先添加一个任务，或者直接复制一份默认清单。", [
        button("＋ 添加任务", "primary", function () { openChecklistForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }),
        button("使用默认清单", "", async function () {
          try { await addDefaultChecklist(trip); toast("已复制默认清单"); ctrl.refresh(true); }
          catch (e) { alert("复制模板失败：" + (e && e.message ? e.message : e)); }
        })
      ]));
      return wrap;
    }
    Object.keys(CHECK_CATS).forEach(function (cat) {
      var list = items.filter(function (x) { return (x.category || "other") === cat; });
      if (ctrl.view.checklistFilter === "incomplete") list = list.filter(function (x) { return !x.done; });
      if (!list.length) return;
      if (ctrl.view.checklistSort === "due") list.sort(function (a, b) {
        var da = a.due_date || "9999-99-99", db = b.due_date || "9999-99-99";
        if (da !== db) return da < db ? -1 : 1;
        return (a.sort_order || 0) - (b.sort_order || 0);
      });
      else list.sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
      var details = document.createElement("details");
      details.className = "tp-chk-cat";
      details.open = !ctrl.view.checklistCollapsed;
      var summary = document.createElement("summary");
      summary.appendChild(el("span", "tp-chk-name", CHECK_CATS[cat] || "其他"));
      var allCat = items.filter(function (x) { return (x.category || "other") === cat; });
      summary.appendChild(el("span", "tp-chk-count", allCat.filter(function (x) { return x.done; }).length + " / " + allCat.length));
      details.appendChild(summary);
      var body = el("div", "tp-chk-body");
      list.forEach(function (x) { body.appendChild(taskNode(trip, x, ctrl)); });
      details.appendChild(body);
      wrap.appendChild(details);
    });
    return wrap;
  }
  async function addDefaultChecklist(trip) {
    var existing = rows("checklist_items", trip.uuid);
    var seen = {};
    existing.forEach(function (x) { seen[(x.category || "other") + "|" + String(x.title || "").trim()] = true; });
    var maxOrder = existing.reduce(function (m, x) { return Math.max(m, Number(x.sort_order) || 0); }, 0);
    for (var i = 0; i < DEFAULT_CHECKLIST.length; i++) {
      var d = DEFAULT_CHECKLIST[i];
      var key = d.category + "|" + d.title;
      if (seen[key]) continue;
      var rec = {
        uuid: newId(), trip_uuid: trip.uuid, title: d.title, category: d.category, done: false,
        due_date: "", note: "", important: !!d.important, sort_order: ++maxOrder, created_at: now(), updated_at: now(), t: now()
      };
      await saveRow("checklist_items", rec);
    }
  }

  function bookingStatusCls(status) {
    if (status === "paid" || status === "used") return "status-paid";
    if (status === "cancelled" || status === "refunded") return "status-cancel";
    if (status === "reserved") return "status-reserved";
    return "status-pending";
  }
  function attachmentNode(name) {
    if (!name) return null;
    if (!TJ.state.files[name]) return el("span", "tp-attachment missing", name);
    var isPdf = /\.pdf$/i.test(name) || (TJ.state.files[name] && TJ.state.files[name].mime === "application/pdf");
    var a = document.createElement("a");
    a.className = "tp-attachment";
    a.href = "#"; a.setAttribute("role", "link");
    a.title = "打开附件";
    a.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      TJ.ensureFileURL(name).then(function (url) {
        if (url) window.open(url, "_blank");
        else alert("附件文件不存在");
      });
    });
    if (isPdf) a.textContent = "PDF · " + name;
    else {
      var im = document.createElement("img");
      TJ.setFileImage(im, name, { thumb: "grid", alt: name, fallback: "./static/img/cover/fallback.jpg" });
      a.appendChild(im);
    }
    return a;
  }
  async function makeExpenseFromBooking(trip, b, ctrl) {
    var amount = bookingContribution(b);
    if (!amount) return;
    if (!confirm("为这笔预订生成一条实际账单？\n\n金额 " + money(amount, trip.currency || "CNY") + " 将按行程币种写入实际账单，并自动关联；这样不会再重复计入预算。")) return;
    try {
      var rec = {
        uuid: newId(), trip_uuid: trip.uuid, title: "预订：" + (b.name || "预订"),
        category: bookingCategory(b), amount_minor: amount,
        spent_on: b.use_date || b.booking_date || H.todayStr(),
        note: "由预订管理生成并关联，避免重复计入", subcategory: BOOKING_TYPES[b.type] || "",
        payment_method: "", cny_rate: null, cny_minor: null,
        place_uuid: b.place_uuid || "", itinerary_uuid: b.itinerary_uuid || "",
        spent_time: b.start_time || "", t: now()
      };
      await TJ.data.saveExpense(rec);
      b.linked_expense_uuid = rec.uuid;
      await saveRow("bookings", b);
      toast("已生成并关联实际账单");
      if (ctrl) ctrl.refresh(true);
    } catch (e) { alert("生成账单失败：" + (e && e.message ? e.message : e)); }
  }
  function bookingNode(trip, b, ctrl) {
    var box = card("tp-booking-card");
    box.setAttribute("data-uuid", b.uuid);
    var head = el("div", "tp-booking-head");
    var titleBox = el("div");
    var titleRow = el("div", "tp-booking-title-row");
    titleRow.appendChild(el("h3", "", b.name || "未命名预订"));
    titleRow.appendChild(badge(slugLabel(BOOKING_TYPES, b.type), "plain"));
    titleRow.appendChild(badge(slugLabel(BOOKING_STATUS, b.status), "booking " + bookingStatusCls(b.status)));
    if (b.refund_state) titleRow.appendChild(badge(slugLabel(REFUND_STATUS, b.refund_state), "booking " + (b.refund_state === "done" ? "status-cancel" : "status-reserved")));
    titleBox.appendChild(titleRow);
    box.appendChild(head);
    box.appendChild(titleBox);
    var dates = [];
    if (b.use_date) dates.push("使用 " + b.use_date + (b.start_time ? " " + b.start_time : "") + (b.end_time ? "–" + b.end_time : ""));
    if (b.booking_date) dates.push("预订于 " + b.booking_date);
    if (b.payment_due_date) dates.push("付款截止 " + b.payment_due_date);
    if (dates.length) box.appendChild(el("p", "tp-booking-dates", dates.join(" · ")));
    var info = [];
    if (b.platform) info.push(b.platform);
    if (b.order_no) info.push("订单 " + b.order_no);
    if (b.location) info.push(b.location);
    if (info.length) box.appendChild(el("p", "tp-itinerary-meta", info.join(" · ")));
    if (b.address) box.appendChild(el("p", "tp-small", b.address));
    if (b.notes) box.appendChild(el("p", "tp-small", b.notes));
    var links = [];
    var itin = b.itinerary_uuid ? rowBy("itinerary_items", b.itinerary_uuid) : null;
    if (itin) links.push("关联行程：" + (itin.title || "行程") + " · " + dateLabel(itineraryDateOf(itin)));
    var pl = b.place_uuid ? rowBy("places", b.place_uuid) : null;
    if (pl) links.push("关联地点：" + pl.name);
    var exp = b.linked_expense_uuid ? expenseBy(b.linked_expense_uuid) : null;
    if (exp) links.push("已关联账单：" + (exp.title || "账单") + " " + money(exp.amount_minor, trip.currency || "CNY"));
    if (links.length) box.appendChild(el("p", "tp-small tp-booking-links", links.join(" · ")));
    var moneyRow = el("div", "tp-booking-money");
    var cur = b.currency || trip.currency || "CNY";
    if (b.estimated_minor != null && b.estimated_minor !== "") moneyRow.appendChild(el("span", "", "预计 " + money(b.estimated_minor, trip.currency || "CNY")));
    if (b.paid_minor != null && b.paid_minor !== "") moneyRow.appendChild(el("strong", "", "实付 " + money(b.paid_minor, cur)));
    if (b.refund_minor != null && Number(b.refund_minor) > 0) moneyRow.appendChild(el("span", "", "退款 " + money(b.refund_minor, cur)));
    if (cur !== (trip.currency || "CNY") && Number(b.rate_to_trip) > 0) moneyRow.appendChild(el("span", "tp-small", "折合行程币种 " + money(Math.round((Number(b.paid_minor) || 0) * Number(b.rate_to_trip)), trip.currency || "CNY")));
    if (moneyRow.children.length) box.appendChild(moneyRow);
    if (b.linked_expense_uuid && exp) box.appendChild(el("p", "tp-small", "已关联账单的预订不会再次计入预算。"));
    if ((b.attachments || []).length) {
      var attachments = el("div", "tp-attachments");
      (b.attachments || []).forEach(function (name) {
        var node = attachmentNode(typeof name === "string" ? name : name && name.name);
        if (node) attachments.appendChild(node);
      });
      box.appendChild(attachments);
    }
    var acts = el("div", "tp-row-actions");
    acts.appendChild(button("编辑", "tp-btn-tiny", function () { openBookingForm(trip, b, { onSaved: function () { ctrl.refresh(true); } }); }));
    var contrib = bookingContribution(b);
    if (contrib > 0) acts.appendChild(button("生成关联账单", "tp-btn-tiny", function () { makeExpenseFromBooking(trip, b, ctrl); }));
    if (b.booking_url) {
      var link = document.createElement("a"); link.className = "tp-btn tp-btn-tiny"; link.href = b.booking_url; link.target = "_blank"; link.rel = "noopener"; link.textContent = "预订链接";
      acts.appendChild(link);
    }
    acts.appendChild(button("删除", "tp-btn-tiny danger", async function () {
      if (!confirm("删除这条预订？关联的实际账单和地点不会被删除。")) return;
      try {
        var names = (b.attachments || []).map(function (a) { return typeof a === "string" ? a : a && a.name; }).filter(Boolean);
        await removeRow("bookings", b);
        for (var i = 0; i < names.length; i++) if (!referencedFile(names[i])) await deleteFileIfPresent(names[i]);
        toast("预订已删除；账单和地点保留");
        ctrl.refresh(true);
      } catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
    }));
    box.appendChild(acts);
    return box;
  }
  function buildBookings(trip, ctrl) {
    var wrap = el("div", "tp-bookings");
    var bookings = rows("bookings", trip.uuid).slice().sort(function (a, b) {
      var da = a.use_date || a.booking_date || "9999-99-99", db = b.use_date || b.booking_date || "9999-99-99";
      if (da !== db) return da < db ? -1 : 1;
      return (a.t || 0) - (b.t || 0);
    });
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "TICKETS & STAYS"));
    hleft.appendChild(el("h3", "", "预订管理"));
    hleft.appendChild(el("p", "tp-small", "飞机、火车、酒店、门票和租车都收在这里。已关联账单的预订不会重复计入实际支出。"));
    head.appendChild(hleft);
    head.appendChild(button("＋ 添加预订", "tp-btn-small primary", function () { openBookingForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); }));
    wrap.appendChild(head);
    if (!bookings.length) {
      wrap.appendChild(emptyBlock("还没有预订记录。可以先把机票、酒店或门票放在这里，出发前就不会漏掉。", [
        button("＋ 添加第一条预订", "primary", function () { openBookingForm(trip, null, { onSaved: function () { ctrl.refresh(true); } }); })
      ]));
      return wrap;
    }
    bookings.forEach(function (b) { wrap.appendChild(bookingNode(trip, b, ctrl)); });
    return wrap;
  }

  function photoMetaText(trip, p) {
    var bits = [];
    if (p.day) bits.push(dateLabel(p.day));
    var pl = p.place_uuid ? rowBy("places", p.place_uuid) : null; if (pl) bits.push("地点：" + pl.name);
    var it = p.itinerary_uuid ? rowBy("itinerary_items", p.itinerary_uuid) : null; if (it) bits.push("行程：" + (it.title || "行程"));
    var ex = p.expense_uuid ? expenseBy(p.expense_uuid) : null; if (ex) bits.push("账单：" + (ex.title || "账单"));
    return bits.join(" · ");
  }
  function buildPhotos(trip, ctrl) {
    var wrap = el("div", "tp-photos");
    var all = H.orderedPhotos(trip.uuid);
    var days = {};
    all.forEach(function (p) { if (p.day) days[p.day] = true; });
    var dates = Object.keys(days).sort();
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "PHOTO COLLECTION"));
    hleft.appendChild(el("h3", "", "照片记录"));
    hleft.appendChild(el("p", "tp-small", all.length + " 张照片。点击照片可以打开灯箱；「整理」可以给照片关联日期、地点、行程或账单。"));
    head.appendChild(hleft);
    var ha = el("div", "tp-head-actions");
    ha.appendChild(button("＋ 上传照片", "tp-btn-small primary", function () { openPhotoUploadDialog(trip, { onSaved: function () { ctrl.refresh(true); } }); }));
    head.appendChild(ha);
    wrap.appendChild(head);
    if (dates.length) {
      var filters = el("div", "tp-filter-bar");
      var sel = selectFromMap("photo-date", (function () { var m = {}; dates.forEach(function (d) { m[d] = dateLabel(d); }); return m; })(), ctrl.view.photoDate || "all", "全部日期");
      sel.insertBefore((function () { var o = document.createElement("option"); o.value = "all"; o.textContent = "全部日期"; return o; })(), sel.firstChild);
      sel.value = ctrl.view.photoDate || "all";
      sel.addEventListener("change", function () { ctrl.view.photoDate = sel.value; ctrl.view.photoLimit = 24; ctrl.refresh(true); });
      filters.appendChild(sel);
      wrap.appendChild(filters);
    }
    var photos = all;
    if (ctrl.view.photoDate && ctrl.view.photoDate !== "all") photos = photos.filter(function (p) { return p.day === ctrl.view.photoDate; });
    if (!all.length) {
      wrap.appendChild(emptyBlock("还没有照片。记录一些沿途的风景、食物和同行的人吧。", [
        button("＋ 上传第一张照片", "primary", function () { openPhotoUploadDialog(trip, { onSaved: function () { ctrl.refresh(true); } }); })
      ]));
      return wrap;
    }
    if (!photos.length) { wrap.appendChild(el("p", "tp-small", "这个日期下还没有照片。")); return wrap; }
    var allIndex = {};
    all.forEach(function (p, i) { allIndex[p.uuid] = i; });
    var limit = Math.max(24, Number(ctrl.view.photoLimit) || 24);
    var shown = photos.slice(0, limit);
    var grid = el("div", "tp-photo-grid");
    shown.forEach(function (p) {
      var fig = el("figure", "tp-photo-card");
      fig.setAttribute("data-uuid", p.uuid);
      var img = document.createElement("img");
      TJ.setFileImage(img, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
      img.addEventListener("click", function () { openPhotoLightbox(trip.uuid, p.uuid); });
      fig.appendChild(img);
      var idx = allIndex[p.uuid];
      var overlay = el("div", "tp-photo-actions");
      overlay.appendChild(button("↑", "tp-btn-tiny", function (e) { e.stopPropagation(); TJ.data.movePhoto(p, -1).then(function (moved) { if (moved) ctrl.refresh(true); }); }));
      overlay.appendChild(button("↓", "tp-btn-tiny", function (e) { e.stopPropagation(); TJ.data.movePhoto(p, 1).then(function (moved) { if (moved) ctrl.refresh(true); }); }));
      fig.appendChild(overlay);
      var meta = el("figcaption", "tp-photo-meta");
      if (p.caption) meta.appendChild(el("strong", "", p.caption));
      var assoc = photoMetaText(trip, p);
      if (assoc) meta.appendChild(el("span", "", assoc));
      fig.appendChild(meta);
      var acts = el("div", "tp-photo-foot");
      acts.appendChild(button("整理", "tp-btn-tiny", function () { openPhotoMetaForm(trip, p, { onSaved: function () { ctrl.refresh(true); } }); }));
      acts.appendChild(button("删除", "tp-btn-tiny danger", async function () {
        if (!confirm("删除这张照片？关联的日记和行程不会删除，只是照片本身不再存在。")) return;
        try { await TJ.data.removePhoto(p); toast("照片已删除"); ctrl.refresh(true); }
        catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
      }));
      fig.appendChild(acts);
      grid.appendChild(fig);
    });
    wrap.appendChild(grid);
    if (photos.length > shown.length) {
      var more = el("div", "tp-loadmore");
      more.appendChild(el("span", "tp-small", "已显示 " + shown.length + " / " + photos.length + " 张"));
      more.appendChild(button("显示更多照片", "tp-btn-small", function () {
        ctrl.view.photoLimit = limit + 24;
        ctrl.refresh(true);
      }));
      wrap.appendChild(more);
    }
    return wrap;
  }

  function diaryPhotos(tripUuid, date, diaryUuid) {
    return H.orderedPhotos(tripUuid).filter(function (p) { return p.day === date || (diaryUuid && p.diary_uuid === diaryUuid); });
  }
  function buildDiary(trip, ctrl) {
    var wrap = el("div", "tp-diary");
    var entries = rows("diary_entries", trip.uuid).slice().sort(function (a, b) {
      if ((a.date || "") !== (b.date || "")) return String(a.date || "").localeCompare(String(b.date || ""));
      return (a.created_at || 0) - (b.created_at || 0);
    });
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "TRAVEL NOTES"));
    hleft.appendChild(el("h3", "", "旅行日记"));
    hleft.appendChild(el("p", "tp-small", "不用每天写。照片和日记可以各自独立使用；给照片指定日期后，它会自动出现在当天的日记旁边。"));
    head.appendChild(hleft);
    head.appendChild(button("＋ 写旅行日记", "tp-btn-small primary", function () {
      var d = H.todayStr();
      if (!(trip.start_date && trip.end_date && trip.start_date <= d && d <= trip.end_date)) d = trip.start_date || d;
      openDiaryForm(trip, null, { date: d, onSaved: function () { ctrl.refresh(true); } });
    }));
    wrap.appendChild(head);
    if (!entries.length) {
      wrap.appendChild(emptyBlock("还没有旅行日记。写下一段今天发生的事，或者先只上传照片也可以。", [
        button("＋ 写第一篇日记", "primary", function () {
          var d = H.todayStr();
          if (!(trip.start_date && trip.end_date && trip.start_date <= d && d <= trip.end_date)) d = trip.start_date || d;
          openDiaryForm(trip, null, { date: d, onSaved: function () { ctrl.refresh(true); } });
        })
      ]));
      return wrap;
    }
    entries.forEach(function (entry) {
      var box = card("tp-diary-card");
      box.setAttribute("data-uuid", entry.uuid);
      var top = el("div", "tp-diary-head");
      var when = el("div");
      when.appendChild(el("p", "tp-eyebrow", entry.date ? dateLong(entry.date) + " · " + weekday(entry.date) : "日期未定"));
      when.appendChild(el("h3", "", entry.title || "旅行日记"));
      if (entry.mood) when.appendChild(badge(entry.mood, "plain"));
      top.appendChild(when);
      box.appendChild(top);
      if (entry.summary) box.appendChild(el("p", "tp-diary-summary", entry.summary));
      if (entry.highlight) box.appendChild(el("p", "tp-itinerary-meta", "今日亮点：" + entry.highlight));
      if (entry.text) box.appendChild(el("p", "tp-diary-text", entry.text));
      var phs = diaryPhotos(trip.uuid, entry.date, entry.uuid);
      if (phs.length) {
        var strip = el("div", "tp-diary-photos");
        phs.forEach(function (p) {
          var im = document.createElement("img");
          TJ.setFileImage(im, p.filename, { thumb: "grid", alt: p.caption || "旅行照片", fallback: "./static/img/cover/fallback.jpg" });
          im.addEventListener("click", function () { openPhotoLightbox(trip.uuid, p.uuid); });
          strip.appendChild(im);
        });
        box.appendChild(el("p", "tp-small", "这天的照片 · " + phs.length + " 张"));
        box.appendChild(strip);
      }
      var relatedPlaces = (entry.place_uuids || []).map(function (uuid) { return rowBy("places", uuid); }).filter(Boolean);
      var relatedItins = (entry.itinerary_uuids || []).map(function (uuid) { return rowBy("itinerary_items", uuid); }).filter(Boolean);
      var relatedExpenses = (entry.expense_uuids || []).map(function (uuid) { return expenseBy(uuid); }).filter(Boolean);
      if (relatedPlaces.length || relatedItins.length || relatedExpenses.length) {
        var links = el("div", "tp-diary-links");
        links.appendChild(el("span", "tp-small", "相关："));
        relatedPlaces.forEach(function (p) {
          links.appendChild(button("地点 · " + (p.name || "未命名"), "tp-linkbtn", function () {
            if (window.TJV6 && window.TJV6.openTripAt) window.TJV6.openTripAt(trip.uuid, "places", { uuid: p.uuid });
          }));
        });
        relatedItins.forEach(function (it) {
          links.appendChild(button("行程 · " + (it.title || "行程"), "tp-linkbtn", function () {
            if (window.TJV6 && window.TJV6.openTripAt) window.TJV6.openTripAt(trip.uuid, "itinerary", { uuid: it.uuid, date: itineraryDateOf(it) });
          }));
        });
        relatedExpenses.forEach(function (ex) {
          links.appendChild(button("账单 · " + (ex.title || H.CATS[ex.category] || "消费"), "tp-linkbtn", function () {
            if (window.TJV6 && window.TJV6.openTripAt) window.TJV6.openTripAt(trip.uuid, "budget", { uuid: ex.uuid });
          }));
        });
        box.appendChild(links);
      }
      var acts = el("div", "tp-row-actions");
      acts.appendChild(button("编辑", "tp-btn-tiny", function () { openDiaryForm(trip, entry, { onSaved: function () { ctrl.refresh(true); } }); }));
      acts.appendChild(button("删除", "tp-btn-tiny danger", async function () {
        if (!confirm("删除这篇日记？照片不会被删除。")) return;
        try {
          await removeRow("diary_entries", entry);
          var linkedPhotos = H.orderedPhotos(trip.uuid).filter(function (p) { return p.diary_uuid === entry.uuid; });
          for (var li = 0; li < linkedPhotos.length; li++) { linkedPhotos[li].diary_uuid = ""; await updatePhoto(linkedPhotos[li]); }
          toast("日记已删除，照片保留"); ctrl.refresh(true);
        }
        catch (e) { alert("删除失败：" + (e && e.message ? e.message : e)); }
      }));
      box.appendChild(acts);
      wrap.appendChild(box);
    });
    return wrap;
  }

  function buildSummary(trip, ctrl) {
    var wrap = el("div", "tp-summary");
    var stats = summaryStats(trip);
    var cur = trip.currency || "CNY";
    var ss = rows("trip_summaries", trip.uuid)[0] || null;
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "THE AFTERWORD"));
    hleft.appendChild(el("h3", "", "旅行总结"));
    hleft.appendChild(el("p", "tp-small", "根据真实数据自动汇总；下面这些话由你自己写。没有自动编造的感悟。"));
    head.appendChild(hleft);
    var ha = el("div", "tp-head-actions");
    if (tripStage(trip) !== "completed") ha.appendChild(button("结束这段旅行", "tp-btn-small", async function () {
      if (!confirm("把这段旅行标记为已完成，并整理它的总结？")) return;
      try { await setTripStatus(trip, "completed"); toast("旅程已完成，可以整理总结了"); ctrl.refresh(true); }
      catch (e) { alert("更新状态失败：" + (e && e.message ? e.message : e)); }
    }));
    ha.appendChild(button(ss ? "编辑旅行总结" : "开始写总结", "tp-btn-small primary", function () { openSummaryForm(trip, { onSaved: function () { ctrl.refresh(true); } }); }));
    head.appendChild(ha);
    wrap.appendChild(head);
    var grid = el("div", "tp-stats tp-summary-stats");
    grid.appendChild(overviewStat("实际旅行天数", stats.actualDays ? stats.actualDays + " 天" : "—", trip.start_date ? dateLong(trip.start_date) + " 出发" : ""));
    grid.appendChild(overviewStat("实际到访地点", stats.visited + " 个", "来自地点与行程记录"));
    grid.appendChild(overviewStat("完成的行程", stats.completed + " 项", "未完成原计划 " + stats.unfinished + " 项"));
    grid.appendChild(overviewStat("实际总支出", money(stats.totalSpend, cur), stats.budget != null ? (stats.totalSpend > stats.budget ? "超预算 " + money(stats.totalSpend - stats.budget, cur) : "结余 " + money(stats.budget - stats.totalSpend, cur)) : "未设置预算"));
    grid.appendChild(overviewStat("照片", stats.photos + " 张", "旅行中留下的画面"));
    grid.appendChild(overviewStat("旅行日记", stats.diaries + " 篇", "按天记录的回忆"));
    wrap.appendChild(grid);
    var cats = card("tp-summary-cats");
    cats.appendChild(sectionTitle("各分类消费", "实际账单 + 未关联账单的预订付款"));
    BUDGET_CATS.forEach(function (c) {
      var val = Number(stats.categories[c]) || 0;
      if (!val && !stats.totalSpend) return;
      var row = el("div", "tp-summary-cat");
      row.appendChild(el("span", "", H.CATS[c] || c));
      var bar = el("span", "tp-catrow-bar"); var fill = document.createElement("i");
      fill.style.width = (stats.totalSpend ? Math.max(2, pct(val, stats.totalSpend)) : 0) + "%"; bar.appendChild(fill); row.appendChild(bar);
      row.appendChild(el("strong", "", money(val, cur)));
      cats.appendChild(row);
    });
    wrap.appendChild(cats);
    var trend = card("tp-summary-trend");
    trend.appendChild(sectionTitle("每日消费趋势", "只统计实际账单"));
    trend.appendChild(renderTrend(stats.byDay, cur));
    wrap.appendChild(trend);
    var written = card("tp-summary-written");
    written.appendChild(sectionTitle("写下这段旅行的总结", "", button(ss ? "编辑" : "开始写", "tp-btn-small", function () { openSummaryForm(trip, { onSaved: function () { ctrl.refresh(true); } }); })));
    var fields = [["favorite", "最喜欢的地方"], ["memorable", "最难忘的事情"], ["best_plan", "最满意的安排"], ["regrets", "遗憾或未完成的事情"], ["lesson", "下次旅行的经验"], ["letter", "给未来自己的话"]];
    var hasWritten = ss && fields.some(function (f) { return trim(ss[f[0]]); });
    if (!hasWritten) {
      written.appendChild(el("p", "tp-small", "还没有写下总结。可以只在最想写的地方留一句话。"));
    } else {
      fields.forEach(function (f) {
        if (!trim(ss[f[0]])) return;
        var block = el("div", "tp-summary-field");
        block.appendChild(el("span", "tp-summary-field-label", f[1]));
        block.appendChild(el("p", "tp-story", ss[f[0]]));
        written.appendChild(block);
      });
    }
    wrap.appendChild(written);
    return wrap;
  }

  function placeMapDates(place, tripUuid) {
    var dates = [];
    rows("itinerary_items", tripUuid).forEach(function (x) {
      if (x.place_uuid !== place.uuid) return;
      var d = itineraryDateOf(x);
      if (d) dates.push(d);
    });
    return dates;
  }
  function mapPlaces(trip, ctrl, simple) {
    var all = rows("places", trip.uuid);
    var out = [];
    all.forEach(function (p) {
      if (p.latitude == null || p.longitude == null) return;
      if (simple) { out.push(p); return; }
      if (ctrl.view.mapType !== "all" && (p.type || "other") !== ctrl.view.mapType) return;
      if (ctrl.view.mapDate !== "all") {
        var dates = placeMapDates(p, trip.uuid);
        if (dates.indexOf(ctrl.view.mapDate) < 0) return;
      }
      out.push(p);
    });
    return out;
  }
  function markerColor(status) {
    return status === "visited" ? "#5F8B70" : status === "scheduled" ? "#5B7E8F" : "#C69A33";
  }
  function markerIcon(status) {
    var color = markerColor(status);
    return L.divIcon({
      className: "",
      html: '<span style="display:block;width:28px;height:28px;position:relative"><span style="position:absolute;inset:0;margin:auto;width:15px;height:15px;border-radius:50%;background:' + color + ';border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35)"></span></span>',
      iconSize: [28, 28], iconAnchor: [14, 14]
    });
  }
  async function initTripMap(box, trip, ctrl, options) {
    options = options || {};
    if (!box || !box.isConnected) return;
    if (!window.L) {
      try { await TJ.loadLeaflet(); }
      catch (e) {
        if (box.isConnected) {
          box.innerHTML = "";
          box.appendChild(el("p", "tp-map-fallback", "地图组件未加载（离线或网络不可用）。已保存的坐标和地点仍保留在本机，联网后重开即可。"));
        }
        return;
      }
      if (!box.isConnected) return;
    }
    var simple = !!options.simple;
    var places = options.places
      ? options.places.filter(function (p) { return p.latitude != null && p.longitude != null; })
      : (options.allPlaces ? rows("places", trip.uuid).filter(function (p) { return p.latitude != null && p.longitude != null; }) : mapPlaces(trip, ctrl, simple));
    box.innerHTML = "";
    var map = L.map(box, { zoomControl: true, attributionControl: true }).setView([30, 105], 3);
    ctrl.addMap(map);
    var idx = 0, errors = 0, layer = null;
    function addLayer() {
      var src = TILE_SOURCES[idx];
      layer = L.tileLayer(src.url, src).addTo(map);
      layer.on("tileerror", function () {
        errors++;
        if (errors >= 6) {
          if (idx < TILE_SOURCES.length - 1) { idx++; errors = 0; map.removeLayer(layer); addLayer(); }
          else if (!box.querySelector(".tp-map-fallback")) {
            var msg = el("p", "tp-map-fallback", "地图瓦片加载失败。地点数据仍在本地，联网后可重新打开地图。");
            box.appendChild(msg);
          }
        }
      });
    }
    addLayer();
    var markerMap = {}, entries = [];
    var canvasRenderer = places.length > 80 ? L.canvas({ padding: 0.5 }) : null;
    var scheduledSet = placeScheduledUuidSet(trip.uuid);
    places.forEach(function (p) {
      var visited = placeVisited(p, trip.uuid);
      var status = visited ? "visited" : (scheduledSet[p.uuid] ? "scheduled" : "unscheduled");
      var pop = el("div", "tp-pop");
      if (p.image) {
        var popImg = document.createElement("img");
        TJ.setFileImage(popImg, p.image, { thumb: "grid", alt: p.name || "地点图片" });
        pop.appendChild(popImg);
      }
      pop.appendChild(el("strong", "", p.name || "未命名地点"));
      pop.appendChild(el("span", "", slugLabel(PLACE_TYPES, p.type || "other") + " · " + (visited ? "已到访" : (scheduledSet[p.uuid] ? "已安排 " + placePlannedDate(p, trip.uuid) : "尚未安排"))));
      if (p.address) pop.appendChild(el("span", "", p.address));
      if (p.notes) pop.appendChild(el("span", "", p.notes));
      var marker = canvasRenderer
        ? L.circleMarker([p.latitude, p.longitude], { renderer: canvasRenderer, radius: 7, color: "#FFFFFF", weight: 2, fillColor: markerColor(status), fillOpacity: 0.95 }).bindPopup(pop)
        : L.marker([p.latitude, p.longitude], { icon: markerIcon(status) }).bindPopup(pop);
      markerMap[p.uuid] = marker;
      entries.push({ p: p, marker: marker, dates: placeMapDates(p, trip.uuid), onMap: false });
    });
    // Point-to-add mode on the map itself.
    map.on("click", function (e) {
      if (!ctrl.view.pickingPlace) return;
      openPlaceForm(trip, null, {
        lat: e.latlng.lat, lng: e.latlng.lng,
        onSaved: function () { ctrl.view.pickingPlace = false; ctrl.refresh(true); }
      });
    });
    function applyMarkerFilter() {
      var visible = [];
      entries.forEach(function (entry) {
        var show = true;
        if (!simple && options.allPlaces) {
          if (ctrl.view.mapType !== "all" && (entry.p.type || "other") !== ctrl.view.mapType) show = false;
          if (show && ctrl.view.mapDate !== "all" && entry.dates.indexOf(ctrl.view.mapDate) < 0) show = false;
        }
        if (show) {
          if (!entry.onMap) { entry.marker.addTo(map); entry.onMap = true; }
          visible.push([entry.p.latitude, entry.p.longitude]);
        } else if (entry.onMap) {
          map.removeLayer(entry.marker); entry.onMap = false;
        }
      });
      return visible;
    }
    map.tjApplyFilter = applyMarkerFilter;
    var placed = applyMarkerFilter();
    if (placed.length) {
      if (options.simple) map.fitBounds(placed, { padding: [30, 30], maxZoom: 12 });
      else if (ctrl.view.focusPlace) {
        var focusEntry = entries.find(function (x) { return x.p.uuid === ctrl.view.focusPlace; });
        if (focusEntry && focusEntry.onMap) {
          map.setView([focusEntry.p.latitude, focusEntry.p.longitude], 12);
          focusEntry.marker.openPopup();
        } else map.fitBounds(placed, { padding: [30, 30], maxZoom: 11 });
      } else map.fitBounds(placed, { padding: [30, 30], maxZoom: 11 });
    } else if (trip.latitude != null && trip.longitude != null) map.setView([trip.latitude, trip.longitude], 6);
    else map.setView([30, 105], 3);
    // Let the map fill after the panel becomes visible.
    setTimeout(function () { try { map.invalidateSize(); } catch (e) {} }, 80);
    return map;
  }
  function buildMapTab(trip, ctrl) {
    var wrap = el("div", "tp-map-tab");
    var all = rows("places", trip.uuid);
    var dateSet = {};
    (trip.start_date && trip.end_date ? dateRange(trip.start_date, trip.end_date) : []).forEach(function (d) { dateSet[d] = true; });
    all.forEach(function (p) { placeMapDates(p, trip.uuid).forEach(function (d) { dateSet[d] = true; }); });
    var dates = Object.keys(dateSet).sort();
    var head = el("div", "tp-section-head");
    var hleft = el("div");
    hleft.appendChild(el("p", "tp-eyebrow", "ON THE MAP"));
    hleft.appendChild(el("h3", "", "旅行地图"));
    hleft.appendChild(el("p", "tp-small", "三种标记：待安排、已安排、实际到访。点击地图可以给收藏地点补充坐标。"));
    head.appendChild(hleft);
    var ha = el("div", "tp-head-actions");
    ha.appendChild(button(ctrl.view.pickingPlace ? "点击地图选择位置…" : "＋ 在地图上添加地点", "tp-btn-small" + (ctrl.view.pickingPlace ? " on" : ""), function () {
      ctrl.view.pickingPlace = !ctrl.view.pickingPlace; ctrl.refresh(true);
    }));
    head.appendChild(ha);
    wrap.appendChild(head);
    if (!all.length) {
      wrap.appendChild(el("p", "tp-small", "还没有收藏地点。点右上角「在地图上添加地点」，在地图上选一个位置即可开始。"));
    }
    var filters = el("div", "tp-filter-bar");
    var dateSel = selectFromMap("map-date", (function () { var m = {}; dates.forEach(function (d) { m[d] = dateLabel(d); }); return m; })(), ctrl.view.mapDate === "all" ? "all" : ctrl.view.mapDate, null);
    dateSel.insertBefore((function () { var o = document.createElement("option"); o.value = "all"; o.textContent = "全部日期"; return o; })(), dateSel.firstChild);
    dateSel.value = ctrl.view.mapDate === "all" ? "all" : ctrl.view.mapDate;
    dateSel.addEventListener("change", function () { ctrl.view.mapDate = dateSel.value; applyMapFilter(); });
    filters.appendChild(dateSel);
    var typeSel = selectFromMap("map-type", PLACE_TYPES, ctrl.view.mapType === "all" ? "all" : ctrl.view.mapType, null);
    typeSel.insertBefore((function () { var o = document.createElement("option"); o.value = "all"; o.textContent = "全部类型"; return o; })(), typeSel.firstChild);
    typeSel.value = ctrl.view.mapType === "all" ? "all" : ctrl.view.mapType;
    typeSel.addEventListener("change", function () { ctrl.view.mapType = typeSel.value; applyMapFilter(); });
    filters.appendChild(typeSel);
    wrap.appendChild(filters);
    var legend = el("div", "tp-map-legend");
    [["unscheduled", "待安排"], ["scheduled", "已安排"], ["visited", "已到访"]].forEach(function (item) {
      var span = el("span", "", item[1]);
      var dot = el("i", "dot " + item[0]); span.insertBefore(dot, span.firstChild); legend.appendChild(span);
    });
    wrap.appendChild(legend);
    var mapBox = el("div", "tp-map-box" + (ctrl.view.pickingPlace ? " picking" : ""), "地图加载中…");
    wrap.appendChild(mapBox);
    var tripMapObj = null;
    var list = el("div", "tp-map-list");
    var withCoords = all.filter(function (p) { return p.latitude != null && p.longitude != null; });
    var scheduledAll = placeScheduledUuidSet(trip.uuid);
    withCoords.forEach(function (p) {
      var b = el("button", "tp-map-place");
      b.type = "button";
      var visited = placeVisited(p, trip.uuid), scheduled = !!scheduledAll[p.uuid];
      b.__tjDates = placeMapDates(p, trip.uuid);
      b.dataset.type = p.type || "other";
      b.appendChild(el("span", "tp-map-place-dot " + (visited ? "visited" : scheduled ? "scheduled" : "unscheduled")));
      b.appendChild(el("span", "", (p.name || "未命名地点") + " · " + slugLabel(PLACE_TYPES, p.type || "other") + (scheduled ? " · " + dateLabel(placePlannedDate(p, trip.uuid)) : visited ? " · 实际到访" : "")));
      b.addEventListener("click", function () {
        if (!window.L) return;
        if (tripMapObj && p.latitude != null) { tripMapObj.setView([p.latitude, p.longitude], 12); }
      });
      list.appendChild(b);
    });
    wrap.appendChild(list);
    var emptyNote = el("p", "tp-small", "这个筛选下没有带坐标的地点。");
    wrap.appendChild(emptyNote);
    function applyMapFilter() {
      var date = ctrl.view.mapDate, type = ctrl.view.mapType;
      var visible = 0;
      list.querySelectorAll(".tp-map-place").forEach(function (b) {
        var ok = (type === "all" || b.dataset.type === type) && (date === "all" || (b.__tjDates || []).indexOf(date) >= 0);
        b.hidden = !ok;
        if (ok) visible++;
      });
      emptyNote.hidden = visible > 0;
      if (tripMapObj && tripMapObj.tjApplyFilter) tripMapObj.tjApplyFilter();
    }
    applyMapFilter();
    setTimeout(function () {
      if (!mapBox.isConnected) return;
      initTripMap(mapBox, trip, ctrl, { allPlaces: true }).then(function (map) {
        tripMapObj = map || null;
        if (tripMapObj && tripMapObj.tjApplyFilter) tripMapObj.tjApplyFilter();
      }).catch(function () {});
    }, 0);
    return wrap;
  }

  function dynamicSelect(name, items, selected, blankText, labeler) {
    var s = document.createElement("select"); s.name = name;
    if (blankText != null) { var o = document.createElement("option"); o.value = ""; o.textContent = blankText; s.appendChild(o); }
    (items || []).forEach(function (x) {
      var o = document.createElement("option");
      var val = typeof x === "string" ? x : x.value;
      o.value = val; o.textContent = labeler ? labeler(x) : val;
      s.appendChild(o);
    });
    if (selected != null) s.value = String(selected);
    return s;
  }
  function parseNum(text) {
    var v = trim(text);
    if (!v) return null;
    var n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function safeHttp(s) {
    var v = trim(s);
    return /^https?:\/\//i.test(v) ? v : "";
  }
  function itineraryPlaceOptions(trip, selected) {
    return dynamicSelect("place_uuid", rows("places", trip.uuid).map(function (p) {
      return { value: p.uuid, label: (p.name || "未命名地点") + " · " + slugLabel(PLACE_TYPES, p.type || "other") };
    }), selected || "", "不关联收藏地点");
  }
  function itineraryLinkOptions(trip, selected) {
    return dynamicSelect("itinerary_uuid", rows("itinerary_items", trip.uuid).map(function (x) {
      return { value: x.uuid, label: (x.title || "行程") + " · " + (itineraryDateOf(x) ? dateLabel(itineraryDateOf(x)) + " " + (x.start_time || "") : "日期未定") };
    }), selected || "", "不关联行程");
  }
  function placeLinkOptions(trip, selected) {
    return dynamicSelect("place_uuid", rows("places", trip.uuid).map(function (p) {
      return { value: p.uuid, label: p.name || "未命名地点" };
    }), selected || "", "不关联地点");
  }
  function openItineraryForm(trip, rec, opts) {
    opts = opts || {};
    var existing = rec && rec.created_at ? rec : null;
    var base = rec || {};
    var place = opts.place || (base.place_uuid ? rowBy("places", base.place_uuid) : null);
    var kind = existing ? (existing.kind || "plan") : (base.kind || opts.kind || "plan");
    var dateVal = base.date || (opts.place ? (trip.start_date || H.todayStr()) : "") || opts.date || "";
    var actualDateVal = base.actual_date || "";
    if (!existing && kind === "extra" && !actualDateVal) actualDateVal = opts.date || H.todayStr();
    var titleVal = base.title || (place ? place.name : "");
    var record = base;
    if (opts.place && !base.location_name) {
      titleVal = opts.place.name || titleVal;
      dateVal = opts.date || trip.start_date || H.todayStr();
      actualDateVal = kind === "extra" ? (opts.date || H.todayStr()) : actualDateVal;
    }
    var form = el("form", "tp-form");
    if (!existing) {
      form.appendChild(checkField("is_extra", "临时增加的实际行程（不覆盖原计划）", kind === "extra"));
    } else form.appendChild(el("p", "tp-small", kind === "extra" ? "这是一项临时增加的实际行程。" : "正在编辑原计划；下面是计划内容，实际情况会单独保存。"));
    form.appendChild(sectionTitleForm("行程内容"));
    form.appendChild(field("行程标题 *", input("title", "text", titleVal, "例如：大阪城公园", { required: true, maxlength: 100 })));
    form.appendChild(row(
      field("日期", input("date", "date", dateVal)),
      field("开始时间", input("start_time", "time", base.start_time || "")),
      field("结束时间", input("end_time", "time", base.end_time || ""))
    ));
    form.appendChild(row(
      field("地点名称", input("location_name", "text", base.location_name || (place ? place.name : ""), "例如：大阪城公园")),
      field("地址", input("address", "text", base.address || (place ? place.address : ""), "可选"))
    ));
    form.appendChild(row(
      field("纬度", input("latitude", "number", base.latitude != null ? base.latitude : (place && place.latitude != null ? place.latitude : ""), "", { step: "any" })),
      field("经度", input("longitude", "number", base.longitude != null ? base.longitude : (place && place.longitude != null ? place.longitude : ""), "", { step: "any" }))
    ));
    form.appendChild(field("关联地点收藏", itineraryPlaceOptions(trip, base.place_uuid || (place ? place.uuid : "")), "添加后可以在地图和地点收藏里看到关联"));
    form.appendChild(row(
      field("交通方式", input("transport", "text", base.transport || "", "例如：地铁、步行、租车")),
      field("预计花费（" + (trip.currency || "CNY") + "）", input("estimated", "number", base.estimated_cost_minor != null && base.estimated_cost_minor !== "" ? (Number(base.estimated_cost_minor) / 100).toFixed(2) : "", "0.00", { step: "0.01", min: "0" }))
    ));
    form.appendChild(field("外部预订链接", input("booking_link", "text", base.booking_link || "", "https://…")));
    form.appendChild(field("行程说明", textarea("description", base.description || "", "想在这里做什么、看什么……", 2)));
    form.appendChild(field("备注", textarea("notes", base.notes || "", "其他提醒……", 2)));
    form.appendChild(sectionTitleForm("实际记录（与计划分开保存）"));
    var stateSel = selectFromMap("state", ITIN_STATE, base.state || (kind === "extra" ? "done" : "planned"), null);
    form.appendChild(row(
      field("实际状态", stateSel),
      field("实际日期", input("actual_date", "date", actualDateVal || ""))
    ));
    form.appendChild(row(
      field("实际开始", input("actual_start", "time", base.actual_start || "")),
      field("实际结束", input("actual_end", "time", base.actual_end || ""))
    ));
    form.appendChild(row(
      field("实际地点", input("actual_location_name", "text", base.actual_location_name || "", "和计划不同时填写")),
      field("实际交通", input("actual_transport", "text", base.actual_transport || "", "和计划不同时填写"))
    ));
    form.appendChild(field("实际花费（" + (trip.currency || "CNY") + "）", input("actual_cost", "number", base.actual_cost_minor != null && base.actual_cost_minor !== "" ? (Number(base.actual_cost_minor) / 100).toFixed(2) : "", "可选", { step: "0.01", min: "0" })));
    form.appendChild(field("实际情况备注", textarea("actual_note", base.actual_note || "", "实际去了哪里、发生了什么变化……", 2)));
    form.appendChild(el("p", "tp-form-hint", "修改实际时间或实际备注不会改动上面的原计划。也可以标记部分完成、未完成，或临时增加另一项实际行程。"));
    var saveLabel = existing ? "保存修改" : "保存行程";
    showFormDialog(existing ? "编辑行程" : "添加行程", form, saveLabel, async function () {
      var title = trim(inputVal(form, "title"));
      if (!title) throw new Error("请填写行程标题");
      var isExtra = existing ? kind === "extra" : checkedVal(form, "is_extra");
      var dateValue = inputVal(form, "date") || "";
      var actualDate = inputVal(form, "actual_date") || "";
      var recDate = dateValue;
      if (isExtra) {
        if (!actualDate) actualDate = dateValue || H.todayStr();
        if (!recDate) recDate = actualDate;
      }
      var lat = parseNum(inputVal(form, "latitude")), lng = parseNum(inputVal(form, "longitude"));
      if ((lat == null) !== (lng == null)) throw new Error("纬度和经度需要一起填写，或一起留空");
      if (lat != null && (lat < -90 || lat > 90)) throw new Error("纬度需要在 -90 到 90 之间");
      if (lng != null && (lng < -180 || lng > 180)) throw new Error("经度需要在 -180 到 180 之间");
      var estTxt = trim(inputVal(form, "estimated"));
      var est = estTxt ? parseMinor(estTxt) : null;
      if (estTxt && (est == null || est < 0)) throw new Error("预计花费需要是非负数字，最多两位小数");
      var actualCostTxt = trim(inputVal(form, "actual_cost"));
      var actualCost = actualCostTxt ? parseMinor(actualCostTxt) : null;
      if (actualCostTxt && (actualCost == null || actualCost < 0)) throw new Error("实际花费需要是非负数字，最多两位小数");
      var link = trim(inputVal(form, "booking_link"));
      if (link && !safeHttp(link)) throw new Error("预订链接需要以 http:// 或 https:// 开头");
      var nowStamp = now();
      var next = Object.assign({}, existing || base, {
        trip_uuid: trip.uuid, kind: isExtra ? "extra" : "plan",
        title: title, date: recDate,
        start_time: inputVal(form, "start_time"), end_time: inputVal(form, "end_time"),
        location_name: trim(inputVal(form, "location_name")), address: trim(inputVal(form, "address")),
        latitude: lat, longitude: lng, place_uuid: inputVal(form, "place_uuid") || "",
        transport: trim(inputVal(form, "transport")), estimated_cost_minor: est,
        booking_link: link, description: trim(inputVal(form, "description")), notes: thankyouNote(inputVal(form, "notes")),
        state: inputVal(form, "state") || (isExtra ? "done" : "planned"),
        actual_date: actualDate, actual_start: inputVal(form, "actual_start"), actual_end: inputVal(form, "actual_end"),
        actual_location_name: trim(inputVal(form, "actual_location_name")),
        actual_transport: trim(inputVal(form, "actual_transport")),
        actual_cost_minor: actualCost,
        actual_note: trim(inputVal(form, "actual_note"))
      });
      next.uuid = existing ? existing.uuid : (base.uuid || newId());
      if (!next.uuid) next.uuid = newId();
      if (existing) next.created_at = existing.created_at || nowStamp;
      else if (!base.created_at) next.created_at = nowStamp;
      var newKey = itineraryDateOf(next);
      var oldKey = existing ? itineraryDateOf(existing) : null;
      if (!existing || oldKey !== newKey || existing.sort_order == null) {
        var others = rows("itinerary_items", trip.uuid).filter(function (x) { return x.uuid !== next.uuid && itineraryDateOf(x) === newKey; });
        next.sort_order = nextItinSortOrder(others);
      }
      await saveRow("itinerary_items", next);
      if (opts.onSaved) opts.onSaved(next);
    }, { success: existing ? "行程已更新" : "行程已保存" });
  }
  function thankyouNote(v) { return trim(v); }

  function openPlaceForm(trip, rec, opts) {
    opts = opts || {};
    var existing = rec && rec.created_at ? rec : null;
    var base = rec || {};
    var form = el("form", "tp-form");
    form.appendChild(field("地点名称 *", input("name", "text", base.name || "", "例如：大阪城公园", { required: true, maxlength: 100 })));
    var typeSel = selectFromMap("type", PLACE_TYPES, base.type || "attraction", null);
    form.appendChild(field("类型", typeSel));
    form.appendChild(field("地址", input("address", "text", base.address || "", "可选")));
    form.appendChild(row(
      field("纬度", input("latitude", "number", base.latitude != null ? base.latitude : (opts.lat != null ? opts.lat : ""), "", { step: "any" })),
      field("经度", input("longitude", "number", base.longitude != null ? base.longitude : (opts.lng != null ? opts.lng : ""), "", { step: "any" }))
    ));
    var cur = trip.currency || "CNY";
    form.appendChild(row(
      field("预计消费（" + cur + "）", input("estimated", "number", base.estimated_cost_minor != null && base.estimated_cost_minor !== "" ? (Number(base.estimated_cost_minor) / 100).toFixed(2) : "", "0.00", { step: "0.01", min: "0" })),
      field("预计停留（分钟）", input("stay", "number", base.estimated_stay_minutes != null ? base.estimated_stay_minutes : "", "例如 90", { min: "0", step: "1" }))
    ));
    form.appendChild(field("营业时间", input("hours", "text", base.opening_hours || "", "例如 09:00–17:00")));
    var desc = textarea("description", base.description || "", "一句话介绍这个地方……", 2);
    form.appendChild(field("简介", desc));
    form.appendChild(field("备注", textarea("notes", base.notes || "", "为什么想去、和谁去……", 2)));
    var imgField = el("label", "tp-field");
    imgField.appendChild(el("span", "", "地点图片"));
    if (existing && existing.image) {
      var preview = document.createElement("img"); preview.className = "tp-form-preview";
      TJ.setFileImage(preview, existing.image, { thumb: "grid", alt: "地点图片", fallback: "./static/img/cover/fallback.jpg" });
      imgField.appendChild(preview);
    }
    var fileInput = input("image", "file", "", "", { accept: "image/*" });
    imgField.appendChild(fileInput);
    if (existing && existing.image) {
      var removeCheck = checkField("remove_image", "移除现有图片", false);
      imgField.appendChild(removeCheck);
    }
    form.appendChild(imgField);
    form.appendChild(row(
      checkField("favorite", "保留在收藏夹", base.favorite !== false),
      checkField("visited", "已经实际到访", !!base.visited)
    ));
    form.appendChild(el("p", "tp-form-hint", "同一段旅行里，相同名称和地址的地点不会重复创建。地点可以先收藏、不安排日期。"));
    showFormDialog(existing ? "编辑地点" : "添加地点", form, existing ? "保存修改" : "保存地点", async function () {
      var name = trim(inputVal(form, "name"));
      if (!name) throw new Error("请填写地点名称");
      var address = trim(inputVal(form, "address"));
      var lat = parseNum(inputVal(form, "latitude")), lng = parseNum(inputVal(form, "longitude"));
      if ((lat == null) !== (lng == null)) throw new Error("纬度和经度需要一起填写，或一起留空");
      if (lat != null && (lat < -90 || lat > 90)) throw new Error("纬度需要在 -90 到 90 之间");
      if (lng != null && (lng < -180 || lng > 180)) throw new Error("经度需要在 -180 到 180 之间");
      var estTxt = trim(inputVal(form, "estimated"));
      var est = estTxt ? parseMinor(estTxt) : null;
      if (estTxt && (est == null || est < 0)) throw new Error("预计消费需要是非负数字，最多两位小数");
      var stay = parseNum(inputVal(form, "stay"));
      if (stay != null && (stay < 0 || !Number.isInteger(stay))) throw new Error("预计停留需要是非负整数分钟");
      var norm = function (v) { return trim(v).toLowerCase().replace(/\s+/g, " "); };
      var duplicate = rows("places", trip.uuid).find(function (p) {
        if (p.uuid === (existing ? existing.uuid : base.uuid)) return false;
        if (norm(p.name) !== norm(name)) return false;
        if (norm(p.address) && norm(address) && norm(p.address) === norm(address)) return true;
        if (p.latitude != null && p.longitude != null && lat != null && lng != null && Math.abs(Number(p.latitude) - lat) < 0.00001 && Math.abs(Number(p.longitude) - lng) < 0.00001) return true;
        return false;
      });
      if (duplicate) throw new Error("这段旅行里已经有一个相同地点：" + duplicate.name + "。请直接编辑已有地点。");
      var oldImage = existing ? existing.image : "";
      var imageName = oldImage;
      var newImageFile = fileInput.files && fileInput.files[0];
      if (existing && existing.image && checkedVal(form, "remove_image")) imageName = "";
      if (newImageFile) imageName = await TJ.data.addUploadFile(newImageFile, "image");
      var recNext = Object.assign({}, existing || base, {
        trip_uuid: trip.uuid, name: name, type: typeSel.value,
        address: address, latitude: lat, longitude: lng,
        estimated_cost_minor: est, estimated_stay_minutes: stay,
        opening_hours: trim(inputVal(form, "hours")), description: trim(inputVal(form, "description")),
        notes: trim(inputVal(form, "notes")), image: imageName,
        favorite: checkedVal(form, "favorite"), visited: checkedVal(form, "visited")
      });
      recNext.uuid = existing ? existing.uuid : (base.uuid || newId());
      await saveRow("places", recNext);
      if (oldImage && oldImage !== imageName && !referencedFile(oldImage)) await deleteFileIfPresent(oldImage);
      if (opts.onSaved) opts.onSaved(recNext);
    }, { success: existing ? "地点已更新" : "地点已保存" });
  }

  function openChecklistForm(trip, rec, opts) {
    opts = opts || {};
    var existing = rec && rec.created_at ? rec : null;
    var base = rec || {};
    var form = el("form", "tp-form");
    form.appendChild(field("任务标题 *", input("title", "text", base.title || "", "例如：确认酒店入住时间", { required: true, maxlength: 100 })));
    form.appendChild(field("分类", selectFromMap("category", CHECK_CATS, base.category || opts.category || "other", null)));
    form.appendChild(row(
      field("截止日期", input("due_date", "date", base.due_date || "")),
      field("备注", input("note", "text", base.note || "", "可选"))
    ));
    form.appendChild(checkField("important", "重要事项", !!base.important));
    showFormDialog(existing ? "编辑准备事项" : "添加准备事项", form, existing ? "保存修改" : "保存任务", async function () {
      var title = trim(inputVal(form, "title"));
      if (!title) throw new Error("请填写任务标题");
      var recNext = Object.assign({}, existing || base, {
        trip_uuid: trip.uuid, title: title, category: inputVal(form, "category") || "other",
        due_date: inputVal(form, "due_date") || "", note: trim(inputVal(form, "note")),
        important: checkedVal(form, "important"),
        done: existing ? !!existing.done : false
      });
      recNext.uuid = existing ? existing.uuid : (base.uuid || newId());
      if (!existing) {
        var maxOrder = rows("checklist_items", trip.uuid).reduce(function (m, x) { return Math.max(m, Number(x.sort_order) || 0); }, 0);
        recNext.sort_order = maxOrder + 1;
      }
      await saveRow("checklist_items", recNext);
      if (opts.onSaved) opts.onSaved(recNext);
    }, { success: existing ? "任务已更新" : "任务已添加" });
  }

  function openDiaryForm(trip, rec, opts) {
    opts = opts || {};
    var existing = rec && rec.created_at ? rec : null;
    var base = rec || {};
    var form = el("form", "tp-form");
    var defaultDate = base.date || opts.date || H.todayStr();
    form.appendChild(row(
      field("日期 *", input("date", "date", defaultDate, "", { required: true })),
      field("心情（可选）", select("mood", MOODS.map(function (m) { return [m, m || "不填"]; }), base.mood || ""))
    ));
    form.appendChild(field("标题", input("title", "text", base.title || "", "例如：海边的晚风")));
    form.appendChild(field("今日文字", textarea("text", base.text || "", "写下今天发生的事……", 5)));
    form.appendChild(field("今日亮点", input("highlight", "text", base.highlight || "", "一句即可，例如：第一次看到雪")));
    form.appendChild(field("今日总结", textarea("summary", base.summary || "", "如果愿意，用一句话总结今天……", 2)));
    form.appendChild(field("相关地点（可多选）", multiSelect("place_uuids", rows("places", trip.uuid).map(function (p) { return [p.uuid, p.name || "未命名地点"]; }), base.place_uuids || [], 4), "按住 Ctrl / ⌘（触屏可点选）选择多个地点"));
    form.appendChild(field("相关行程（可多选）", multiSelect("itinerary_uuids", rows("itinerary_items", trip.uuid).map(function (x) {
      return [x.uuid, (x.title || "行程") + " · " + (itineraryDateOf(x) ? dateLabel(itineraryDateOf(x)) : "日期未定")];
    }), base.itinerary_uuids || [], 5), "这条日记可以和多个计划 / 实际行程关联"));
    form.appendChild(field("相关账单（可多选）", multiSelect("expense_uuids", rows("expenses", trip.uuid).map(function (e) {
      return [e.uuid, (e.title || H.CATS[e.category] || "账单") + " · " + (e.spent_on || "日期未定") + " · " + money(e.amount_minor, trip.currency || "CNY")];
    }), base.expense_uuids || [], 4)));
    var diaryPhotoInput = input("photos", "file", "", "", { accept: "image/*" });
    diaryPhotoInput.multiple = true;
    form.appendChild(field("添加照片（可选，可多选）", diaryPhotoInput, "照片会保存到本次旅行，并标记为这篇日记的照片"));
    form.appendChild(el("p", "tp-form-hint", "照片和日记互不强制。给照片指定相同日期后，它会自动出现在这篇日记旁边。"));
    showFormDialog(existing ? "编辑旅行日记" : "写旅行日记", form, existing ? "保存修改" : "保存日记", async function () {
      var day = inputVal(form, "date");
      if (!day) throw new Error("请选择日期");
      var title = trim(inputVal(form, "title")) || "旅行日记";
      var placeIds = selectedValues(form, "place_uuids");
      var itineraryIds = selectedValues(form, "itinerary_uuids");
      var expenseIds = selectedValues(form, "expense_uuids");
      var recNext = Object.assign({}, existing || base, {
        trip_uuid: trip.uuid, date: day, title: title, mood: inputVal(form, "mood") || "",
        text: trim(inputVal(form, "text")), highlight: trim(inputVal(form, "highlight")), summary: trim(inputVal(form, "summary")),
        place_uuids: placeIds, itinerary_uuids: itineraryIds, expense_uuids: expenseIds
      });
      recNext.uuid = existing ? existing.uuid : (base.uuid || newId());
      await saveRow("diary_entries", recNext);
      var files = diaryPhotoInput.files;
      if (files && files.length) {
        try {
          var newPhotos = await TJ.data.addPhotos(files, trip, title);
          for (var pi = 0; pi < newPhotos.length; pi++) {
            newPhotos[pi].day = day;
            newPhotos[pi].diary_uuid = recNext.uuid;
            newPhotos[pi].place_uuid = placeIds[0] || "";
            newPhotos[pi].itinerary_uuid = itineraryIds[0] || "";
            await updatePhoto(newPhotos[pi]);
          }
        } catch (photoErr) {
          toast("日记已保存，但照片上传失败：" + (photoErr && photoErr.message ? photoErr.message : photoErr));
        }
      }
      if (opts.onSaved) opts.onSaved(recNext);
    }, { success: existing ? "日记已更新" : "日记已保存" });
  }

  function expenseLinkOptions(trip, selected) {
    return dynamicSelect("expense_uuid", TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid; }).map(function (e) {
      return { value: e.uuid, label: (e.title || H.CATS[e.category] || "账单") + " · " + (e.spent_on || "") + " · " + money(e.amount_minor, trip.currency || "CNY") };
    }), selected || "", "不关联实际账单");
  }
  function diaryLinkOptions(trip, selected) {
    return dynamicSelect("diary_uuid", rows("diary_entries", trip.uuid).map(function (d) {
      return { value: d.uuid, label: (d.date || "日期未定") + " · " + (d.title || "旅行日记") };
    }), selected || "", "不关联日记");
  }
  function moneyOrNull(form, name, label) {
    var txt = trim(inputVal(form, name));
    if (!txt) return null;
    var v = parseMinor(txt);
    if (v == null || v < 0) throw new Error(label + "需要是非负数字，最多两位小数");
    return v;
  }
  function openBudgetForm(trip, opts) {
    opts = opts || {};
    var existing = budgetPlanOf(trip);
    var cats = budgetPlanCategories(trip);
    var form = el("form", "tp-form");
    var cur = trip.currency || "CNY";
    form.appendChild(field("总预算（" + cur + "）", input("total", "number", trip.budget_minor != null ? (Number(trip.budget_minor) / 100).toFixed(2) : "", "例如 5000", { step: "0.01", min: "0", inputmode: "decimal" }), "可以留空；如果留空但填写了下面的分类预算，会自动按分类相加"));
    form.appendChild(sectionTitleForm("分类预算（可选）"));
    BUDGET_CATS.forEach(function (c) {
      form.appendChild(field(H.CATS[c], input("cat_" + c, "number", cats[c] != null ? (Number(cats[c]) / 100).toFixed(2) : "", "未设置", { step: "0.01", min: "0", inputmode: "decimal" })));
    });
    form.appendChild(el("p", "tp-form-hint", "修改预算不会修改已有账单；预算只是计划，实际支出来自账单和已付款预订。"));
    showFormDialog("编辑旅行预算", form, "保存预算", async function () {
      var total = moneyOrNull(form, "total", "总预算");
      var categoryPlan = {};
      BUDGET_CATS.forEach(function (c) { categoryPlan[c] = moneyOrNull(form, "cat_" + c, H.CATS[c] + "预算"); });
      if (total == null) {
        var values = BUDGET_CATS.map(function (c) { return categoryPlan[c]; }).filter(function (v) { return v != null; });
        if (values.length) total = values.reduce(function (s, v) { return s + v; }, 0);
      }
      if (total === 0) total = null;
      await updateTripRecord(trip, { budget_minor: total });
      var rec = existing ? Object.assign({}, existing) : { uuid: newId(), trip_uuid: trip.uuid, created_at: now() };
      rec.categories = categoryPlan; rec.trip_uuid = trip.uuid;
      await saveRow("budget_plans", rec);
      if (opts.onSaved) opts.onSaved(rec);
    }, { success: "预算已保存" });
  }

  function openSummaryForm(trip, opts) {
    opts = opts || {};
    var existing = rows("trip_summaries", trip.uuid)[0] || null;
    var base = existing || {};
    var form = el("form", "tp-form");
    var labels = [
      ["favorite", "最喜欢的地方"], ["memorable", "最难忘的事情"], ["best_plan", "最满意的安排"],
      ["regrets", "遗憾或未完成的事情"], ["lesson", "下次旅行的经验"], ["letter", "给未来自己的话"]
    ];
    labels.forEach(function (l) {
      form.appendChild(field(l[1], textarea(l[0], base[l[0]] || "", "写多少都可以，也可以留空。", l[0] === "letter" ? 4 : 3)));
    });
    form.appendChild(el("p", "tp-form-hint", "这里只保存你亲手写下的内容；上面的统计来自真实行程、预订和账单。"));
    showFormDialog(existing ? "编辑旅行总结" : "写下这段旅行的总结", form, existing ? "保存修改" : "保存总结", async function () {
      var rec = existing ? Object.assign({}, existing) : { uuid: newId(), trip_uuid: trip.uuid, created_at: now() };
      labels.forEach(function (l) { rec[l[0]] = trim(inputVal(form, l[0])); });
      rec.trip_uuid = trip.uuid;
      await saveRow("trip_summaries", rec);
      if (opts.onSaved) opts.onSaved(rec);
    }, { success: "旅行总结已保存" });
  }

  function openPhotoMetaForm(trip, photo, opts) {
    opts = opts || {};
    var existing = photo;
    if (!existing) return;
    var form = el("form", "tp-form");
    form.appendChild(field("照片说明", input("caption", "text", existing.caption || "", "例如：傍晚的海边", { maxlength: 200 })));
    form.appendChild(field("关联日期", input("day", "date", existing.day || ""), "这一天的照片会显示在同日旅行日记旁边"));
    form.appendChild(field("关联地点", placeLinkOptions(trip, existing.place_uuid || "")));
    form.appendChild(field("关联行程", itineraryLinkOptions(trip, existing.itinerary_uuid || "")));
    form.appendChild(field("关联账单", expenseLinkOptions(trip, existing.expense_uuid || "")));
    form.appendChild(field("关联旅行日记", diaryLinkOptions(trip, existing.diary_uuid || "")));
    form.appendChild(el("p", "tp-form-hint", "这些关联都是可选的。取消关联不会删除照片、行程或账单。"));
    showFormDialog("整理照片", form, "保存整理", async function () {
      existing.caption = trim(inputVal(form, "caption"));
      existing.day = inputVal(form, "day") || "";
      existing.place_uuid = inputVal(form, "place_uuid") || "";
      existing.itinerary_uuid = inputVal(form, "itinerary_uuid") || "";
      existing.expense_uuid = inputVal(form, "expense_uuid") || "";
      existing.diary_uuid = inputVal(form, "diary_uuid") || "";
      await updatePhoto(existing);
      if (opts.onSaved) opts.onSaved(existing);
    }, { success: "照片整理已保存" });
  }

  function openPhotoUploadDialog(trip, opts) {
    opts = opts || {};
    var form = el("form", "tp-form");
    var fileInput = input("photos", "file", "", "", { accept: "image/*", multiple: true, required: true });
    fileInput.multiple = true;
    form.appendChild(field("照片（可多选）*", fileInput));
    form.appendChild(field("说明（可选）", input("caption", "text", "", "为这批照片添加说明", { maxlength: 200 })));
    form.appendChild(row(
      field("关联日期（可选）", input("day", "date", "")),
      field("关联地点（可选）", placeLinkOptions(trip, ""))
    ));
    form.appendChild(field("关联行程（可选）", itineraryLinkOptions(trip, "")));
    form.appendChild(field("关联旅行日记（可选）", diaryLinkOptions(trip, "")));
    form.appendChild(el("p", "tp-form-hint", "上传后仍可逐张整理。照片会自动压缩（如果设置中开启了压缩）。"));
    showFormDialog("上传照片", form, "上传", async function () {
      var files = fileInput.files;
      if (!files || !files.length) throw new Error("请选择照片");
      var caption = trim(inputVal(form, "caption"));
      var day = inputVal(form, "day") || "";
      var place = inputVal(form, "place_uuid") || "";
      var itinerary = inputVal(form, "itinerary_uuid") || "";
      var diary = inputVal(form, "diary_uuid") || "";
      var newPhotos = await TJ.data.addPhotos(files, trip, caption);
      for (var i = 0; i < newPhotos.length; i++) {
        newPhotos[i].day = day;
        newPhotos[i].place_uuid = place;
        newPhotos[i].itinerary_uuid = itinerary;
        newPhotos[i].diary_uuid = diary;
        await updatePhoto(newPhotos[i]);
      }
      if (opts.onSaved) opts.onSaved(newPhotos);
    }, { success: "照片已上传" });
  }

  function openExpenseDialog(trip, expense, opts) {
    opts = opts || {};
    if (!trip) return;
    var existing = expense || null;
    var cur = trip.currency || "CNY";
    var common = { lastCategory: "", lastPayment: "" };
    TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid; }).forEach(function (e) {
      if (H.CATS[e.category]) common.lastCategory = e.category;
      if (e.payment_method && H.PAYMENTS[e.payment_method]) common.lastPayment = e.payment_method;
    });
    var defaultCat = existing && H.CATS[existing.category] ? existing.category : (common.lastCategory || "food");
    var defaultPay = existing ? existing.payment_method || "" : (common.lastPayment || "");
    var form = el("form", "tp-form");
    var cat = defaultCat;
    form.appendChild(row(
      field("金额（" + cur + "）*", input("amount", "number", existing ? (Number(existing.amount_minor) / 100).toFixed(2) : "", "例如 58", { required: true, step: "0.01", min: "0.01", inputmode: "decimal" })),
      field("分类", selectFromMap("category", H.CATS, cat, null))
    ));
    form.appendChild(row(
      field("日期 *", input("spent_on", "date", existing && existing.spent_on ? existing.spent_on : H.todayStr(), "", { required: true })),
      field("名称（可选）", input("title", "text", existing ? existing.title || "" : "", "例如：午餐", { maxlength: 100 }))
    ));
    form.appendChild(row(
      field("消费地点", placeLinkOptions(trip, existing ? existing.place_uuid || "" : "")),
      field("时间（可选）", input("spent_time", "time", existing ? existing.spent_time || "" : ""))
    ));
    form.appendChild(field("关联每日行程", itineraryLinkOptions(trip, existing ? existing.itinerary_uuid || "" : "")));
    var subSel = dynamicSelect("subcategory", (H.SUBCATS[cat] || []).slice(), existing ? existing.subcategory || "" : "", "不细分");
    form.appendChild(row(
      field("细分类别", subSel),
      field("支付方式", selectFromMap("payment_method", H.PAYMENTS, defaultPay, "暂不填写"))
    ));
    var catSel = form.elements.namedItem("category");
    catSel.addEventListener("change", function () {
      var list = H.SUBCATS[catSel.value] || [];
      subSel.innerHTML = "";
      var blank = document.createElement("option"); blank.value = ""; blank.textContent = "不细分"; subSel.appendChild(blank);
      list.forEach(function (v) { var o = document.createElement("option"); o.value = v; o.textContent = v; subSel.appendChild(o); });
    });
    var rateField = null;
    if (cur !== "CNY") {
      rateField = field("人民币参考汇率（1 " + cur + " = 多少 CNY）", input("cny_rate", "number", existing && existing.cny_rate != null ? existing.cny_rate : "", "可选；留空不换算", { step: "0.000001", min: "0.000001" }), "只作人民币参考，不会覆盖原币金额");
      form.appendChild(rateField);
    }
    form.appendChild(field("备注", input("note", "text", existing ? existing.note || "" : "", "和谁、为什么……", { maxlength: 500 })));
    showFormDialog(existing ? "编辑花费" : "记一笔", form, existing ? "保存修改" : "保存这笔花费", async function () {
      var amt = parseMinor(inputVal(form, "amount"));
      if (amt == null || amt <= 0) throw new Error("请输入正确的金额（数字，最多两位小数，且大于 0）");
      var day = inputVal(form, "spent_on");
      if (!parseDate(day)) throw new Error("日期格式不正确");
      var rateTxt = cur !== "CNY" ? trim(inputVal(form, "cny_rate")) : "";
      var rate = rateTxt ? Number(rateTxt) : null;
      if (rateTxt && (!Number.isFinite(rate) || rate <= 0 || rate > 1000000)) throw new Error("请输入大于 0 的有效人民币参考汇率");
      var rec = Object.assign({}, existing || {}, {
        uuid: existing ? existing.uuid : newId(), trip_uuid: trip.uuid,
        title: trim(inputVal(form, "title")) || H.CATS[catSel.value] || "其他",
        category: catSel.value || "other", amount_minor: amt, spent_on: day,
        spent_time: inputVal(form, "spent_time") || "",
        place_uuid: inputVal(form, "place_uuid") || "", itinerary_uuid: inputVal(form, "itinerary_uuid") || "",
        note: trim(inputVal(form, "note")), subcategory: subSel.value || "",
        payment_method: inputVal(form, "payment_method") || "",
        cny_rate: rate, cny_minor: rate != null ? Math.round(amt * rate) : null, t: now()
      });
      await TJ.data.saveExpense(rec);
      if (opts.onSaved) opts.onSaved(rec);
    }, { success: existing ? "账单已更新" : "账单已保存" });
  }

  function openBookingForm(trip, rec, opts) {
    opts = opts || {};
    var existing = rec && rec.created_at ? rec : null;
    var base = rec || {};
    var form = el("form", "tp-form");
    var tripCur = trip.currency || "CNY";
    var typeSel = selectFromMap("type", BOOKING_TYPES, base.type || "flight", null);
    var statusSel = selectFromMap("status", BOOKING_STATUS, base.status || "pending", null);
    var refundSel = selectFromMap("refund_state", REFUND_STATUS, base.refund_state || "", null);
    var budgetCatSel = selectFromMap("budget_category", H.CATS, base.budget_category || bookingCategory({ type: base.type || "flight" }), null);
    typeSel.addEventListener("change", function () {
      if (budgetCatSel.value === bookingCategory({ type: base.type || "flight" }) || !base.budget_category) budgetCatSel.value = bookingCategory({ type: typeSel.value });
    });
    form.appendChild(sectionTitleForm("预订信息"));
    form.appendChild(field("预订名称 *", input("name", "text", base.name || "", "例如：上海—大阪机票 / 京都酒店", { required: true, maxlength: 120 })));
    form.appendChild(row(
      field("类型", typeSel),
      field("状态", statusSel),
      field("退款状态", refundSel),
      field("计入预算分类", budgetCatSel)
    ));
    form.appendChild(row(
      field("预订日期", input("booking_date", "date", base.booking_date || "")),
      field("使用日期", input("use_date", "date", base.use_date || ""))
    ));
    form.appendChild(field("付款截止日期（可选）", input("payment_due_date", "date", base.payment_due_date || ""), "用于本地提醒；不会自动扣款"));
    form.appendChild(row(
      field("开始时间", input("start_time", "time", base.start_time || "")),
      field("结束时间", input("end_time", "time", base.end_time || ""))
    ));
    form.appendChild(row(
      field("位置", input("location", "text", base.location || "", "例如：关西国际机场 T1")),
      field("地址", input("address", "text", base.address || "", "可选"))
    ));
    form.appendChild(row(
      field("订单编号", input("order_no", "text", base.order_no || "", "例如：ABC123")),
      field("预订平台", input("platform", "text", base.platform || "", "例如：携程 / Booking"))
    ));
    form.appendChild(field("预订网址", input("booking_url", "text", base.booking_url || "", "https://…")));
    form.appendChild(sectionTitleForm("金额与付款"));
    form.appendChild(row(
      field("预计费用（" + tripCur + "）", input("estimated", "number", base.estimated_minor != null && base.estimated_minor !== "" ? (Number(base.estimated_minor) / 100).toFixed(2) : "", "0.00", { step: "0.01", min: "0" })),
      field("付款币种", select("currency", Object.keys(H.CUR_SYMBOLS).map(function (c) { return [c, c + " " + H.CUR_SYMBOLS[c]]; }), base.currency || tripCur))
    ));
    form.appendChild(row(
      field("实际支付金额（付款币种）", input("paid", "number", base.paid_minor != null && base.paid_minor !== "" ? (Number(base.paid_minor) / 100).toFixed(2) : "", "0.00", { step: "0.01", min: "0" })),
      field("退款金额（付款币种）", input("refund", "number", base.refund_minor != null && base.refund_minor !== "" ? (Number(base.refund_minor) / 100).toFixed(2) : "", "0.00", { step: "0.01", min: "0" }))
    ));
    form.appendChild(field("折合汇率（1 付款币种 = 多少 " + tripCur + "）", input("rate_to_trip", "number", base.rate_to_trip != null ? base.rate_to_trip : ((base.currency || tripCur) === tripCur ? "1" : ""), "例如 1 USD = 7.2 CNY", { step: "0.000001", min: "0.000001" }), "用于预算折算；付款币种与行程币种相同时填 1。退款按相同汇率计算。"));
    form.appendChild(sectionTitleForm("关联内容"));
    form.appendChild(row(
      field("关联地点收藏", placeLinkOptions(trip, base.place_uuid || "")),
      field("关联每日行程", itineraryLinkOptions(trip, base.itinerary_uuid || ""))
    ));
    form.appendChild(field("关联实际账单", dynamicSelect("linked_expense_uuid", TJ.state.expenses.filter(function (e) { return e.trip_uuid === trip.uuid; }).map(function (e) {
      return { value: e.uuid, label: (e.title || H.CATS[e.category] || "账单") + " · " + (e.spent_on || "") + " · " + money(e.amount_minor, tripCur) };
    }), base.linked_expense_uuid || "", "不关联实际账单"), "关联后，已付款金额不会再单独计入预算"));
    form.appendChild(field("备注", textarea("notes", base.notes || "", "确认号、入住要求、退改政策……", 2)));
    form.appendChild(sectionTitleForm("附件（图片或 PDF）"));
    var keptAttachments = (base.attachments || []).map(function (a) { return typeof a === "string" ? a : a && a.name; }).filter(Boolean);
    var removedAttachments = [];
    var pendingFiles = [];
    var attachBox = el("div", "tp-form-attachments");
    function renderAttachments() {
      attachBox.innerHTML = "";
      keptAttachments.forEach(function (name) {
        var chip = el("span", "tp-form-attach");
        if (!/\.pdf$/i.test(name)) {
          var im = document.createElement("img");
          TJ.setFileImage(im, name, { thumb: "grid", alt: "", fallback: "./static/img/cover/fallback.jpg" });
          chip.appendChild(im);
        }
        chip.appendChild(el("span", "", name));
        var rm = el("button", "tp-remove-attach", "×"); rm.type = "button"; rm.title = "移除附件";
        rm.addEventListener("click", function () { keptAttachments = keptAttachments.filter(function (n) { return n !== name; }); removedAttachments.push(name); renderAttachments(); });
        chip.appendChild(rm); attachBox.appendChild(chip);
      });
      pendingFiles.forEach(function (f, idx) {
        var chip = el("span", "tp-form-attach pending");
        chip.appendChild(el("span", "", f.name || "新附件"));
        var rm = el("button", "tp-remove-attach", "×"); rm.type = "button"; rm.title = "移除待上传附件";
        rm.addEventListener("click", function () { pendingFiles.splice(idx, 1); renderAttachments(); });
        chip.appendChild(rm); attachBox.appendChild(chip);
      });
      if (!keptAttachments.length && !pendingFiles.length) attachBox.appendChild(el("span", "tp-small", "还没有附件"));
    }
    renderAttachments();
    form.appendChild(attachBox);
    var fileInput = input("attachments", "file", "", "", { accept: "image/*,application/pdf", multiple: true });
    fileInput.multiple = true;
    fileInput.addEventListener("change", function () {
      var files = Array.prototype.slice.call(fileInput.files || []);
      files.forEach(function (f) {
        if (!/\.(jpe?g|png|webp|gif|pdf)$/i.test(f.name) && f.type !== "application/pdf" && !/^image\//.test(f.type)) { alert("只支持图片或 PDF 附件：" + f.name); return; }
        pendingFiles.push(f);
      });
      fileInput.value = "";
      renderAttachments();
    });
    form.appendChild(field("添加附件", fileInput));
    form.appendChild(el("p", "tp-form-hint", "附件会保存到本地，也会进入完整备份和共享包。添加后点保存才会生效。"));
    showFormDialog(existing ? "编辑预订" : "添加预订", form, existing ? "保存修改" : "保存预订", async function () {
      var name = trim(inputVal(form, "name"));
      if (!name) throw new Error("请填写预订名称");
      var currency = inputVal(form, "currency") || tripCur;
      var rateTxt = trim(inputVal(form, "rate_to_trip"));
      var rate = rateTxt ? Number(rateTxt) : (currency === tripCur ? 1 : null);
      if (currency !== tripCur && (rate == null || !Number.isFinite(rate) || rate <= 0)) throw new Error("付款币种与行程币种不同时，请填写有效的折合汇率");
      if (currency === tripCur) rate = 1;
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("折合汇率需要大于 0");
      var est = moneyOrNull(form, "estimated", "预计费用");
      var paid = moneyOrNull(form, "paid", "实际支付金额");
      var refund = moneyOrNull(form, "refund", "退款金额");
      var urlTxt = trim(inputVal(form, "booking_url"));
      if (urlTxt && !safeHttp(urlTxt)) throw new Error("预订网址需要以 http:// 或 https:// 开头");
      var newNames = [];
      var recNext;
      try {
        for (var i = 0; i < pendingFiles.length; i++) {
          var stored = await TJ.data.addUploadFile(pendingFiles[i], "attachment");
          keptAttachments.push(stored); newNames.push(stored);
        }
        recNext = Object.assign({}, existing || base, {
          uuid: existing ? existing.uuid : (base.uuid || newId()), trip_uuid: trip.uuid,
          name: name, type: typeSel.value, status: statusSel.value,
          refund_state: refundSel.value || "", budget_category: budgetCatSel.value, booking_date: inputVal(form, "booking_date") || "",
          use_date: inputVal(form, "use_date") || "", start_time: inputVal(form, "start_time") || "",
          payment_due_date: inputVal(form, "payment_due_date") || "",
          end_time: inputVal(form, "end_time") || "", location: trim(inputVal(form, "location")),
          address: trim(inputVal(form, "address")), order_no: trim(inputVal(form, "order_no")),
          platform: trim(inputVal(form, "platform")), booking_url: urlTxt,
          estimated_minor: est, currency: currency, paid_minor: paid, refund_minor: refund,
          rate_to_trip: rate, place_uuid: inputVal(form, "place_uuid") || "",
          itinerary_uuid: inputVal(form, "itinerary_uuid") || "",
          linked_expense_uuid: inputVal(form, "linked_expense_uuid") || "",
          notes: trim(inputVal(form, "notes")), attachments: keptAttachments.slice()
        });
        await saveRow("bookings", recNext);
      } catch (e) {
        for (var n = 0; n < newNames.length; n++) await deleteFileIfPresent(newNames[n]);
        throw e;
      }
      for (var r = 0; r < removedAttachments.length; r++) if (!referencedFile(removedAttachments[r])) await deleteFileIfPresent(removedAttachments[r]);
      if (opts.onSaved) opts.onSaved(recNext);
    }, { success: existing ? "预订已更新" : "预订已保存" });
  }

  window.TJPlan = {
    TABS: TAB_DEFS, STATUS: STATUS, ITIN_STATE: ITIN_STATE, PLACE_TYPES: PLACE_TYPES,
    CHECK_CATS: CHECK_CATS, BOOKING_TYPES: BOOKING_TYPES, BOOKING_STATUS: BOOKING_STATUS,
    BUDGET_CATS: BUDGET_CATS, MOODS: MOODS, DEFAULT_CHECKLIST: DEFAULT_CHECKLIST,
    mount: mount,
    tripStage: tripStage, statusLabel: statusLabel, statusCls: statusCls,
    statusSuggestion: statusSuggestion, daysUntil: daysUntil, duration: duration,
    plannedDays: plannedDays, itineraryStats: itineraryStats, prepStats: prepStats,
    todayItinerary: todayItinerary, todaySpend: todaySpend, todayTasks: todayTasks,
    nextItinerary: nextItinerary, checklistRecent: checklistRecent, checklistOpen: checklistOpen,
    homeStats: homeStats, upcomingTrips: upcomingTrips, ongoingTrips: ongoingTrips,
    memoryTrips: memoryTrips, activeTrip: activeTrip, spendSummary: spendSummary,
    summaryStats: summaryStats, placePlannedDate: placePlannedDate, placeScheduledSet: placeScheduledUuidSet,
    placeVisited: placeVisited, placeAutoVisited: placeAutoVisited, bookingContribution: bookingContribution,
    bookingCategory: bookingCategory, dateLabel: dateLabel, dateLong: dateLong, weekday: weekday,
    openPhoto: openPhotoLightbox, toast: toast,
    openItineraryForm: openItineraryForm, openPlaceForm: openPlaceForm,
    openChecklistForm: openChecklistForm, openBookingForm: openBookingForm,
    openDiaryForm: openDiaryForm, openBudgetForm: openBudgetForm,
    openSummaryForm: openSummaryForm, openPhotoMetaForm: openPhotoMetaForm,
    openPhotoUploadDialog: openPhotoUploadDialog, openExpenseDialog: openExpenseDialog,
    showFormDialog: showFormDialog
  };
})();
