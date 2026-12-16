/* Travel Journal v6 · 共享包 / 完整备份（ZIP + 旧版 JSON 兼容） */
(function () {
  "use strict";

  if (!window.TJ) return;
  var TJ = window.TJ;
  var H = TJ.helpers;
  var el = H.el;
  var profileKey = "profile";
  var lastExportKey = "lastExport";
  var lastBackupKey = "lastBackup";
  var lastImportKey = "lastImport";
  var peerAckKey = "peerAck";

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function stampForFile(ms) {
    var d = new Date(ms || Date.now());
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
  }
  function fmtTime(ms) {
    if (!ms) return "—";
    var d = new Date(ms);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " +
      pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function fmtBytes(n) {
    if (n == null) return "—";
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }
  function safeName(name) {
    return String(name || "我").replace(/[\\/:*?"<>|\r\n]/g, "_").slice(0, 24) || "我";
  }
  function fileMime(name, fallback) {
    var ext = String(name || "").split(".").pop().toLowerCase();
    return { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" }[ext] || fallback || "application/octet-stream";
  }

  async function getProfile() {
    var p = await TJ.kvGet(profileKey);
    if (!p || typeof p !== "object") p = {};
    if (!p.deviceId) p.deviceId = H.hex32();
    if (!p.name) p.name = "我";
    return p;
  }
  async function saveProfile(p) { await TJ.kvSet(profileKey, p); }
  async function getSyncState() {
    return {
      profile: await getProfile(),
      lastExport: await TJ.kvGet(lastExportKey) || null,
      lastImport: await TJ.kvGet(lastImportKey) || null,
      peerAck: await TJ.kvGet(peerAckKey) || null
    };
  }
  function statusText(st) {
    var out = [];
    out.push("上次导出：" + (st.lastExport ? fmtTime(st.lastExport.exportedAt) + (st.lastExport.kind === "share" ? "（共享包）" : "（完整备份）") : "还没有"));
    if (st.lastImport) {
      out.push("上次收到：" + (st.lastImport.sender && st.lastImport.sender.name ? st.lastImport.sender.name : "对方") +
        " · " + fmtTime(st.lastImport.exportedAt || st.lastImport.receivedAt));
    }
    if (st.peerAck) {
      var ackName = st.peerAck.sender && st.peerAck.sender.name ? st.peerAck.sender.name : "对方";
      var mine = st.lastExport && st.peerAck.exportId === st.lastExport.exportId;
      out.push(mine ? ackName + " 已收到我最近一次导出" : ackName + " 最近收到我的导出：" + fmtTime(st.peerAck.exportedAt || 0));
    } else {
      out.push("对方回执：还没有（下次收到对方发来的共享包时会带来回执）");
    }
    return out;
  }

  function statusBlock() {
    var box = el("div", "sync-status");
    box.appendChild(el("div", "sync-status-line", "正在读取同步状态…"));
    return box;
  }
  async function fillStatus(box) {
    if (!box) return;
    var st = await getSyncState();
    box.innerHTML = "";
    statusText(st).forEach(function (line) {
      var row = el("div", "sync-status-line");
      row.textContent = line;
      box.appendChild(row);
    });
  }
  async function refreshStatuses() {
    var boxes = document.querySelectorAll(".sync-status");
    for (var i = 0; i < boxes.length; i++) await fillStatus(boxes[i]);
  }

  /* ---------- 长任务进度 ---------- */
  function startProgress(title) {
    var box = document.createElement("div");
    box.className = "tjProgress";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.innerHTML = '<div class="tjProgress-card"><b></b><span></span><div class="tjProgress-bar"><i></i></div><small></small></div>';
    box.querySelector("b").textContent = title || "正在处理";
    box.querySelector("span").textContent = "准备中…";
    var fill = box.querySelector("i");
    var note = box.querySelector("small");
    note.textContent = "请保持页面打开";
    document.body.appendChild(box);
    function finish() {
      box.querySelector("span").textContent = "完成";
      fill.style.width = "100%";
      note.textContent = "即将完成";
      setTimeout(function () { box.remove(); }, 320);
    }
    function fail(message) {
      box.classList.add("error");
      box.querySelector("span").textContent = message || "处理失败";
      note.textContent = "请检查网络或文件后重试";
      setTimeout(function () { box.remove(); }, 1600);
    }
    return {
      update: function (stage, percent) {
        if (!stage) return;
        box.querySelector("span").textContent = stage;
        if (percent != null) fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
      },
      finish: finish,
      fail: fail
    };
  }
  function yieldUI() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  /* ---------- 通用弹窗 ---------- */
  var dialog = null, dialogLastFocus = null, dialogBeforeClose = null;
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement("div");
    dialog.id = "tjDialog";
    dialog.className = "tjDialog";
    dialog.hidden = true;
    dialog.innerHTML = '<div class="tjDialog-backdrop" data-tj-close></div>' +
      '<div class="tjDialog-card" role="dialog" aria-modal="true" aria-labelledby="tjDialogTitle">' +
      '<button class="tjDialog-x" type="button" aria-label="关闭" data-tj-close>×</button>' +
      '<h2 id="tjDialogTitle"></h2><div class="tjDialog-body"></div><div class="tjDialog-actions"></div></div>';
    document.body.appendChild(dialog);
    dialog.addEventListener("click", function (e) {
      if (e.target && e.target.getAttribute && e.target.hasAttribute("data-tj-close")) closeDialog();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !dialog.hidden) closeDialog();
    });
    return dialog;
  }
  function openDialog(opts) {
    var d = ensureDialog();
    dialogBeforeClose = typeof opts.beforeClose === "function" ? opts.beforeClose : null;
    dialogLastFocus = document.activeElement;
    d.querySelector("#tjDialogTitle").textContent = opts.title || "";
    var body = d.querySelector(".tjDialog-body");
    body.innerHTML = "";
    if (opts.body) body.appendChild(opts.body);
    var actions = d.querySelector(".tjDialog-actions");
    actions.innerHTML = "";
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tjDialog-btn " + (a.kind === "primary" ? "primary" : a.kind === "danger" ? "danger" : "");
      b.textContent = a.label;
      if (a.disabled) b.disabled = true;
      b.addEventListener("click", function () { if (a.onClick) a.onClick(b); });
      actions.appendChild(b);
    });
    d.classList.toggle("wide", !!opts.wide);
    d.classList.toggle("sheet", !!opts.sheet);
    d.hidden = false;
    document.body.classList.add("tjDialog-open");
    document.documentElement.classList.add("tjDialog-open");
    var sheetOnPhone = !!opts.sheet && window.matchMedia && window.matchMedia("(max-width:899px)").matches;
    var first = sheetOnPhone ? d.querySelector(".tjDialog-x") : (actions.querySelector("button:not(:disabled)") || d.querySelector(".tjDialog-x"));
    if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 0);
  }
  function closeDialog(force) {
    if (!dialog) return;
    if (!force && typeof dialogBeforeClose === "function") {
      var allow = true;
      try { allow = dialogBeforeClose(); } catch (e) { allow = true; }
      if (allow === false) return;
    }
    dialogBeforeClose = null;
    dialog.hidden = true;
    document.body.classList.remove("tjDialog-open");
    document.documentElement.classList.remove("tjDialog-open");
    if (dialogLastFocus && dialogLastFocus.isConnected) {
      try { dialogLastFocus.focus(); } catch (e) {}
    }
    dialogLastFocus = null;
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1200);
  }
  function selectFile(accept) {
    return new Promise(function (resolve) {
      var input = document.createElement("input");
      input.type = "file"; input.accept = accept || ".zip,.json";
      input.style.position = "fixed"; input.style.left = "-9999px";
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        input.remove();
        resolve(file || null);
      });
      input.addEventListener("cancel", function () {
        input.remove();
        resolve(null);
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  /* ---------- 导出 ---------- */
  function referencedFiles(trips, photos, places, bookings) {
    var names = {};
    trips.forEach(function (t) { if (t.cover) names[t.cover] = true; });
    photos.forEach(function (p) { if (p.filename) names[p.filename] = true; });
    (places || []).forEach(function (p) { if (p.image) names[p.image] = true; });
    (bookings || []).forEach(function (b) {
      (b.attachments || []).forEach(function (a) {
        var name = typeof a === "string" ? a : (a && a.name);
        if (name) names[name] = true;
      });
    });
    return names;
  }
  async function blobToBytes(blob) { return new Uint8Array(await blob.arrayBuffer()); }
  function bytesToBlob(bytes, mime) { return new Blob([bytes], { type: mime || "application/octet-stream" }); }

  async function buildPackage(kind, selectedTripUuids, onProgress) {
    if (kind !== "share" && kind !== "backup") throw new Error("导出类型不正确");
    var hasProgress = typeof onProgress === "function";
    var progress = hasProgress ? onProgress : function () {};
    progress("读取旅行数据…", 4);
    var fflate = window.fflate || (TJ.loadFflate ? await TJ.loadFflate() : null);
    if (!fflate) throw new Error("共享包组件未加载，请刷新页面后重试");
    var state = TJ.state;
    var profile = await getProfile();
    var selected = {};
    (selectedTripUuids || []).forEach(function (u) { selected[u] = true; });
    var trips = kind === "share"
      ? state.trips.filter(function (t) { return selected[t.uuid] && t.shared !== false; })
      : state.trips.slice();
    if (kind === "share" && !trips.length) throw new Error("请至少勾选一段共享旅行");
    var tripSet = {};
    trips.forEach(function (t) { tripSet[t.uuid] = true; });
    var photos = state.photos.filter(function (p) { return kind !== "share" || tripSet[p.trip_uuid]; });
    var expenses = state.expenses.filter(function (e) { return kind !== "share" || tripSet[e.trip_uuid]; });
    var itineraryItems = (state.itinerary_items || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var places = (state.places || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var checklistItems = (state.checklist_items || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var bookings = (state.bookings || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var diaryEntries = (state.diary_entries || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var budgetPlans = (state.budget_plans || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var tripSummaries = (state.trip_summaries || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var travelTemplates = (state.travel_templates || []).slice();
    var timelineEvents = (state.timeline_events || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var travelNotes = (state.travel_notes || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var reminderStates = (state.reminder_states || []).filter(function (x) { return kind !== "share" || tripSet[x.trip_uuid]; });
    var tombstones = state.tombstones.slice();
    var needed = referencedFiles(trips, photos, places, bookings);
    var manifest = {
      app: "travel-journal",
      format: "travel-journal-package-v6",
      version: 6,
      kind: kind,
      exportedAt: H.now(),
      exportId: H.hex32(),
      sender: { deviceId: profile.deviceId, name: profile.name },
      selection: kind === "share" ? trips.map(function (t) { return t.uuid; }) : [],
      ack: await TJ.kvGet(lastImportKey) || null,
      trips: clone(trips),
      photos: clone(photos),
      expenses: clone(expenses),
      itinerary_items: clone(itineraryItems),
      places: clone(places),
      checklist_items: clone(checklistItems),
      bookings: clone(bookings),
      diary_entries: clone(diaryEntries),
      budget_plans: clone(budgetPlans),
      trip_summaries: clone(tripSummaries),
      travel_templates: clone(travelTemplates),
      timeline_events: clone(timelineEvents),
      travel_notes: clone(travelNotes),
      reminder_states: clone(reminderStates),
      tombstones: clone(tombstones),
      files: []
    };
    var entries = {};
    var neededNames = Object.keys(needed);
    progress("准备文件…", 8);
    for (var ni = 0; ni < neededNames.length; ni++) {
      var name = neededNames[ni];
      var f = state.files[name];
      var sourceBlob = f && f.blob ? f.blob : await TJ.readFileBlob(name);
      if (!sourceBlob) continue;
      var bytes = await blobToBytes(sourceBlob);
      var mime = sourceBlob.type || (f && f.mime) || fileMime(name);
      manifest.files.push({ name: name, mime: mime, size: bytes.length });
      entries["files/" + name] = [bytes, { level: 0 }];
      progress("读取文件 " + (ni + 1) + " / " + neededNames.length, 8 + Math.round(62 * (ni + 1) / Math.max(1, neededNames.length)));
      if (hasProgress && ni % 12 === 0) await yieldUI();
    }
    var json = new TextEncoder().encode(JSON.stringify(manifest));
    entries["manifest.json"] = [json, { level: 6 }];
    var readme = new TextEncoder().encode("Travel Journal v6.0 共享包 / 备份\n\n请在 Travel Journal v6.0 的「数据管理」页面或旅行收藏中导入本文件。\n不要直接修改压缩包内的文件。\n");
    entries["README.txt"] = [readme, { level: 6 }];
    progress("压缩打包…", 74);
    if (hasProgress) await yieldUI();
    var bytesOut = fflate.zipSync(entries);
    progress("生成下载文件…", 96);
    var blob = new Blob([bytesOut], { type: "application/zip" });
    var label = kind === "share" ? "旅行共享" : "旅行备份";
    var filename = label + "_" + stampForFile(manifest.exportedAt) + "_" + safeName(profile.name) + ".zip";
    var info = {
      exportId: manifest.exportId, kind: kind, exportedAt: manifest.exportedAt, filename: filename,
      tripCount: trips.length, byteLength: blob.size,
      counts: packageCounts({
        trips: trips, photos: photos, expenses: expenses, itinerary_items: itineraryItems, places: places,
        checklist_items: checklistItems, bookings: bookings, diary_entries: diaryEntries, budget_plans: budgetPlans,
        trip_summaries: tripSummaries, travel_templates: travelTemplates, timeline_events: timelineEvents,
        travel_notes: travelNotes, reminder_states: reminderStates
      })
    };
    await TJ.kvSet(lastExportKey, info);
    if (kind === "backup") await TJ.kvSet(lastBackupKey, info);
    progress("完成", 100);
    return { blob: blob, filename: filename, manifest: manifest, info: info };
  }

  function openExportDialog(kind) {
    var state = TJ.state;
    var body = document.createDocumentFragment();
    body.appendChild(el("p", "tjDialog-lead", kind === "share"
      ? "勾选要分享给对象的旅行。只显示标记为「共享」的旅行；私人旅行不会放进共享包。"
      : "完整备份包含你所有的旅行、照片、行程、地点、清单、预订、账单、日记、总结、模板、时间轴事件、旅行备注、提醒状态和删除标记，适合换设备或定期留存。"));
    var sharedTrips = state.trips.filter(function (t) { return t.shared !== false; });
    var checks = [];
    var list = el("div", "tjCheckList");
    if (kind === "share") {
      if (!sharedTrips.length) {
        list.appendChild(el("p", "tjDialog-note", "目前没有共享旅行。请先在旅行编辑页勾选「与对象共享这段旅行」。"));
      } else {
        var allLabel = el("label", "tjCheckRow tjCheckAll");
        var all = document.createElement("input"); all.type = "checkbox"; all.checked = true;
        allLabel.appendChild(all);
        allLabel.appendChild(document.createTextNode("全选共享旅行（" + sharedTrips.length + " 段）"));
        list.appendChild(allLabel);
        sharedTrips.forEach(function (t) {
          var row = el("label", "tjCheckRow");
          var cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = true; cb.value = t.uuid;
          checks.push({ input: cb, trip: t });
          row.appendChild(cb);
          row.appendChild(el("span", "tjCheckTitle", t.title));
          row.appendChild(el("span", "tjCheckMeta", H.photoCount(t.uuid) + " 张照片"));
          list.appendChild(row);
        });
        all.addEventListener("change", function () { checks.forEach(function (x) { x.input.checked = all.checked; }); });
      }
      body.appendChild(list);
    } else {
      body.appendChild(el("p", "tjDialog-note", "将导出 " + state.trips.length + " 段旅行、" + state.photos.length + " 张照片、" + state.expenses.length + " 笔账单。"));
    }
    var nameRow = el("label", "tjFieldRow");
    nameRow.appendChild(el("span", "", "我的名字（用于共享包和回执）"));
    var nameInput = document.createElement("input");
    nameInput.type = "text"; nameInput.maxLength = 30; nameInput.placeholder = "例如：小明";
    nameRow.appendChild(nameInput);
    body.appendChild(nameRow);
    getProfile().then(function (p) { nameInput.value = p.name; });
    openDialog({
      title: kind === "share" ? "生成共享包" : "导出完整备份",
      body: body, wide: true,
      actions: [
        { label: "取消", onClick: closeDialog },
        { label: kind === "share" ? "生成共享包" : "生成完整备份", kind: "primary", disabled: kind === "share" && !checks.length, onClick: async function (btn) {
            var selected = checks.filter(function (x) { return x.input.checked; }).map(function (x) { return x.trip.uuid; });
            if (kind === "share" && !selected.length) { alert("请至少选择一段旅行。"); return; }
            btn.disabled = true; btn.textContent = "正在打包…";
            var ui = startProgress(kind === "share" ? "正在生成共享包" : "正在生成完整备份");
            ui.update("保存我的名字…", 2);
            try {
              var p = await getProfile();
              p.name = nameInput.value.trim() || "我";
              await saveProfile(p);
              var pkg = await buildPackage(kind, selected, ui.update);
              await refreshStatuses();
              ui.finish();
              openResultDialog(pkg);
            } catch (e) {
              ui.fail();
              btn.disabled = false; btn.textContent = kind === "share" ? "生成共享包" : "生成完整备份";
              alert("生成失败：" + (e && e.message ? e.message : e));
            }
          } }
      ]
    });
  }

  function openResultDialog(pkg) {
    var body = document.createDocumentFragment();
    body.appendChild(el("p", "tjDialog-lead", pkg.manifest.kind === "share"
      ? "共享包已经生成。把它发给对象；对方在「导入共享包 / 备份」里选择它即可合并。"
      : "完整备份已经生成。建议把它保存到安全的位置；换设备或恢复时再导入。"));
    var info = el("div", "tjFileInfo");
    info.appendChild(el("b", "", pkg.filename));
    info.appendChild(el("span", "", fmtBytes(pkg.blob.size) + " · " + pkg.manifest.trips.length + " 段旅行"));
    body.appendChild(info);
    body.appendChild(el("p", "tjDialog-note", "数据只保存在你的浏览器和这份文件里，不会上传到服务器。"));
    var file = new File([pkg.blob], pkg.filename, { type: "application/zip" });
    var actions = [{ label: "下载文件", kind: "primary", onClick: function () { downloadBlob(pkg.blob, pkg.filename); } }];
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      actions.push({ label: "发送给对象", onClick: async function () {
          try { await navigator.share({ files: [file], title: pkg.filename, text: "Travel Journal 共享包" }); }
          catch (e) { if (e && e.name !== "AbortError") alert("系统分享失败，请使用「下载文件」。"); }
        } });
    }
    actions.push({ label: "完成", onClick: closeDialog });
    openDialog({ title: pkg.manifest.kind === "share" ? "共享文件已生成" : "备份文件已生成", body: body, actions: actions, wide: true });
  }

  /* ---------- 读取 / 预览 / 导入 ---------- */
  async function parsePackage(file, onProgress) {
    if (!file) throw new Error("没有选择文件");
    var hasProgress = typeof onProgress === "function";
    var progress = hasProgress ? onProgress : function () {};
    progress("读取文件…", 4);
    var buf = new Uint8Array(await file.arrayBuffer());
    if (!buf.length) throw new Error("文件是空的");
    var isZip = buf[0] === 0x50 && buf[1] === 0x4b;
    var data, files = {};
    if (isZip) {
      var fflate = window.fflate || (TJ.loadFflate ? await TJ.loadFflate() : null);
      if (!fflate) throw new Error("共享包组件未加载，请刷新页面后重试");
      progress("解压共享包…", 34);
      if (hasProgress) await yieldUI();
      var entries = fflate.unzipSync(buf);
      var manifestBytes = entries["manifest.json"];
      if (!manifestBytes) throw new Error("压缩包里没有 manifest.json，可能不是 Travel Journal 共享包");
      try { data = JSON.parse(new TextDecoder().decode(manifestBytes)); } catch (e) { throw new Error("manifest.json 无法解析"); }
      progress("读取图片和附件…", 68);
      var manifestFiles = {};
      (data.files || []).forEach(function (f) { if (f && f.name) manifestFiles[f.name] = f; });
      Object.keys(entries).forEach(function (entry) {
        if (entry.indexOf("files/") !== 0) return;
        var name = entry.slice(6);
        if (!name || name.indexOf("/") >= 0 || name.indexOf("\\") >= 0 || name === "." || name === "..") return;
        var info = manifestFiles[name] || {};
        files[name] = { name: name, blob: bytesToBlob(entries[entry], info.mime || fileMime(name)), mime: info.mime || fileMime(name) };
      });
      if (data.kind !== "share" && data.kind !== "backup") data.kind = "backup";
    } else {
      progress("解析旧备份…", 40);
      var text;
      try { text = new TextDecoder().decode(buf).replace(/^\uFEFF/, ""); } catch (e) { throw new Error("文件编码无法识别"); }
      try { data = JSON.parse(text); } catch (e) { throw new Error("文件不是有效的 JSON 或 ZIP 备份"); }
      if (data && data.files && typeof data.files === "object") files = TJ.decodeBackupFiles(data.files);
      data.kind = "backup";
    }
    if (!data || typeof data !== "object" || !Array.isArray(data.trips) || !Array.isArray(data.photos)) {
      throw new Error("文件结构不正确：需要 trips 和 photos 列表");
    }
    var app = String(data.app || "");
    var format = String(data.format || "");
    if (app && app.indexOf("travel-journal") !== 0) throw new Error("这不是 Travel Journal 的备份文件");
    if (format && format.indexOf("travel-journal-") !== 0) throw new Error("备份格式不受支持");
    progress("完成", 100);
    return {
      data: data, files: files, kind: data.kind === "share" ? "share" : "backup",
      sender: data.sender || (data.app === "travel-journal-desktop" ? { name: "旧版电脑备份" } : { name: "旧版手机备份" }),
      exportedAt: Number(data.exportedAt || data.exported || 0) || 0,
      exportId: data.exportId || null, ack: data.ack || null, filename: file.name, size: buf.length
    };
  }

  function uniqueTombs(list) {
    var map = {};
    (list || []).forEach(function (tb) {
      if (!tb || !tb.uuid || !tb.kind) return;
      var key = tb.kind + ":" + tb.uuid;
      var old = map[key];
      if (!old || H.recTime(tb) > H.recTime(old)) map[key] = tb;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }
  var PLAN_STORE_KINDS = {
    itinerary_items: "itinerary_item", places: "place", checklist_items: "checklist_item",
    bookings: "booking", diary_entries: "diary_entry", budget_plans: "budget_plan", trip_summaries: "trip_summary",
    travel_templates: "travel_template", timeline_events: "timeline_event",
    travel_notes: "travel_note", reminder_states: "reminder_state"
  };
  var PLAN_STORES = Object.keys(PLAN_STORE_KINDS);
  var GLOBAL_STORES = ["travel_templates"];
  var STAT_KEYS = ["trips", "photos", "expenses"].concat(PLAN_STORES);
  var KIND_OF_STORE = { trips: "trip", photos: "photo", expenses: "expense" };
  PLAN_STORES.forEach(function (s) { KIND_OF_STORE[s] = PLAN_STORE_KINDS[s]; });

  function deadMaps(tombs) {
    var dead = { trip: {}, photo: {}, expense: {} };
    PLAN_STORES.forEach(function (s) { dead[PLAN_STORE_KINDS[s]] = {}; });
    (tombs || []).forEach(function (tb) {
      if (tb && tb.uuid && tb.kind && dead[tb.kind]) dead[tb.kind][tb.uuid] = true;
    });
    return dead;
  }
  function emptyCounts() {
    var o = {};
    STAT_KEYS.forEach(function (k) { o[k] = 0; });
    return o;
  }
  function dedupeSingletonStores(stores) {
    ["budget_plans", "trip_summaries"].forEach(function (s) {
      var keep = {};
      (stores[s] || []).forEach(function (row) {
        var key = row.trip_uuid;
        if (!key) return;
        var old = keep[key];
        if (!old || H.recTime(row) > H.recTime(old)) keep[key] = row;
      });
      stores[s] = Object.keys(keep).map(function (k) { return keep[k]; });
    });
  }
  function packageCounts(data) {
    var totals = {};
    STAT_KEYS.forEach(function (k) { totals[k] = (data[k] || []).length; });
    return totals;
  }

  function buildPlan(pkg, mode) {
    var incoming = TJ.normalizeBackup(pkg.data);
    var local = {
      trips: clone(TJ.state.trips), photos: clone(TJ.state.photos), expenses: clone(TJ.state.expenses),
      tombstones: clone(TJ.state.tombstones)
    };
    PLAN_STORES.forEach(function (s) { local[s] = clone(TJ.state[s] || []); });
    var localFiles = {};
    Object.keys(TJ.state.files || {}).forEach(function (n) { localFiles[n] = true; });
    var incomingFiles = pkg.files || {};
    var stats = { added: emptyCounts(), updated: emptyCounts(), removed: emptyCounts(), duplicates: emptyCounts() };

    function finalize(trips, photos, expenses, stores, tombs, files, missing) {
      dedupeSingletonStores(stores);
      var final = {
        trips: trips, photos: photos, expenses: expenses, tombstones: tombs, files: files
      };
      PLAN_STORES.forEach(function (s) { final[s] = stores[s]; });
      H.fillPhotoSortOrder(photos);
      return final;
    }
    function collectNeeded(trips, photos, stores) {
      var needed = referencedFiles(trips, photos, stores.places, stores.bookings);
      return Object.keys(needed);
    }

    if (mode === "overwrite") {
      var dead = deadMaps(incoming.tombstones);
      var trips = incoming.trips.filter(function (t) { return !dead.trip[t.uuid]; });
      var tripSet = {};
      trips.forEach(function (t) { tripSet[t.uuid] = true; });
      var photos = incoming.photos.filter(function (p) { return !dead.photo[p.uuid] && tripSet[p.trip_uuid]; });
      var expenses = incoming.expenses.filter(function (e) { return !dead.expense[e.uuid] && tripSet[e.trip_uuid]; });
      var stores = {};
      PLAN_STORES.forEach(function (s) {
        var kind = PLAN_STORE_KINDS[s];
        stores[s] = (incoming[s] || []).filter(function (row) {
          return !dead[kind][row.uuid] && (GLOBAL_STORES.indexOf(s) >= 0 || tripSet[row.trip_uuid]);
        });
      });
      var files = {};
      var needed = collectNeeded(trips, photos, stores);
      needed.forEach(function (n) { if (incomingFiles[n]) files[n] = incomingFiles[n]; });
      var missing = needed.filter(function (n) { return !files[n]; });
      return {
        mode: mode, final: finalize(trips, photos, expenses, stores, uniqueTombs(incoming.tombstones), files, missing),
        stats: stats, totals: packageCounts({ trips: trips, photos: photos, expenses: expenses, itinerary_items: stores.itinerary_items, places: stores.places, checklist_items: stores.checklist_items, bookings: stores.bookings, diary_entries: stores.diary_entries, budget_plans: stores.budget_plans, trip_summaries: stores.trip_summaries, travel_templates: stores.travel_templates, timeline_events: stores.timeline_events, travel_notes: stores.travel_notes, reminder_states: stores.reminder_states }),
        missingFiles: missing, kind: pkg.kind
      };
    }

    // merge：本地与来件的删除标记都永久生效
    var tombs = uniqueTombs(local.tombstones.concat(incoming.tombstones));
    var dead = deadMaps(tombs);
    var trips = local.trips.filter(function (t) { return !dead.trip[t.uuid]; });
    stats.removed.trips += local.trips.length - trips.length;
    var tripSet = {};
    trips.forEach(function (t) { tripSet[t.uuid] = true; });
    var stores = {};
    stores.photos = local.photos.filter(function (p) { return !dead.photo[p.uuid] && !dead.trip[p.trip_uuid]; });
    stores.expenses = local.expenses.filter(function (e) { return !dead.expense[e.uuid] && !dead.trip[e.trip_uuid]; });
    stats.removed.photos += local.photos.length - stores.photos.length;
    stats.removed.expenses += local.expenses.length - stores.expenses.length;
    PLAN_STORES.forEach(function (s) {
      var kind = PLAN_STORE_KINDS[s];
      stores[s] = local[s].filter(function (row) { return !dead[kind][row.uuid] && !dead.trip[row.trip_uuid]; });
      stats.removed[s] += local[s].length - stores[s].length;
    });

    function mergeRows(base, incomingRows, kind, key, isGlobal) {
      var out = base.slice();
      var map = {};
      out.forEach(function (r) { map[r.uuid] = r; });
      var added = 0, updated = 0, duplicates = 0;
      incomingRows.forEach(function (inc) {
        if (!inc || !inc.uuid) return;
        if (dead[kind][inc.uuid]) return;
        if (kind !== "trip" && !isGlobal && !tripSet[inc.trip_uuid]) return;
        var old = map[inc.uuid];
        if (!old) {
          var fresh = clone(inc);
          out.push(fresh); map[inc.uuid] = fresh; added++;
        } else if (H.recTime(inc) > H.recTime(old)) {
          Object.assign(old, clone(inc));
          updated++;
        } else duplicates++;
      });
      if (kind === "trip") out.forEach(function (t) { if (t.shared === undefined) t.shared = true; });
      return { rows: out, added: added, updated: updated, duplicates: duplicates };
    }

    var tr = mergeRows(trips, incoming.trips, "trip", "trips"); trips = tr.rows;
    stats.added.trips += tr.added; stats.updated.trips += tr.updated;
    stats.duplicates.trips += tr.duplicates;
    tripSet = {}; trips.forEach(function (t) { tripSet[t.uuid] = true; });
    stats.removed.photos += 0; // counted above

    var pr = mergeRows(stores.photos, incoming.photos, "photo", "photos"); stores.photos = pr.rows;
    stats.added.photos += pr.added; stats.updated.photos += pr.updated;
    stats.duplicates.photos += pr.duplicates;
    var er = mergeRows(stores.expenses, incoming.expenses, "expense", "expenses"); stores.expenses = er.rows;
    stats.added.expenses += er.added; stats.updated.expenses += er.updated;
    stats.duplicates.expenses += er.duplicates;
    stores.photos = stores.photos.filter(function (p) { return tripSet[p.trip_uuid]; });
    stores.expenses = stores.expenses.filter(function (e) { return tripSet[e.trip_uuid]; });
    PLAN_STORES.forEach(function (s) {
      var isGlobal = GLOBAL_STORES.indexOf(s) >= 0;
      var r = mergeRows(stores[s] || [], incoming[s] || [], PLAN_STORE_KINDS[s], s, isGlobal);
      stores[s] = r.rows.filter(function (row) { return isGlobal || tripSet[row.trip_uuid]; });
      stats.added[s] += r.added; stats.updated[s] += r.updated;
      stats.duplicates[s] += r.duplicates;
    });

    var files = {};
    var needed = collectNeeded(trips, stores.photos, stores);
    needed.forEach(function (n) {
      // 合并时本地文件不加载 Blob，只由来件补缺；应用阶段由 applySnapshot 保留本地文件。
      if (!localFiles[n] && incomingFiles[n]) files[n] = incomingFiles[n];
    });
    var missing = needed.filter(function (n) { return !localFiles[n] && !incomingFiles[n]; });
    return {
      mode: mode, final: finalize(trips, stores.photos, stores.expenses, stores, tombs, files, missing),
      stats: stats, totals: packageCounts({
        trips: trips, photos: stores.photos, expenses: stores.expenses, itinerary_items: stores.itinerary_items,
        places: stores.places, checklist_items: stores.checklist_items, bookings: stores.bookings,
        diary_entries: stores.diary_entries, budget_plans: stores.budget_plans, trip_summaries: stores.trip_summaries,
        travel_templates: stores.travel_templates, timeline_events: stores.timeline_events,
        travel_notes: stores.travel_notes, reminder_states: stores.reminder_states
      }),
      missingFiles: missing, kind: pkg.kind
    };
  }

  function openImportPreview(pkg) {
    var canOverwrite = pkg.kind === "backup";
    var mode = "merge";
    var backupDone = false;

    function makePanel(plan, error) {
      var panel = document.createDocumentFragment();
      var info = el("div", "tjFileInfo");
      info.appendChild(el("b", "", pkg.filename || "导入文件"));
      info.appendChild(el("span", "", "来源：" + ((pkg.sender && pkg.sender.name) || "未知") +
        " · 导出时间：" + fmtTime(pkg.exportedAt) + " · " + fmtBytes(pkg.size)));
      panel.appendChild(info);
      if (pkg.kind === "share") {
        panel.appendChild(el("p", "tjDialog-note", "这是共享包：只会把里面的旅行、照片、行程、地点、清单、预订、账单和日记合并进来，不会清空你现有的私人数据。"));
      } else {
        panel.appendChild(el("p", "tjDialog-note", "这是完整备份：默认合并；如果选择覆盖，会清空当前浏览器里的全部数据，再用这个备份替换。"));
        var modeRow = el("div", "tjModeRow");
        [["merge", "合并（保留本地较新的记录）"], ["overwrite", "覆盖恢复（清空后替换）"]].forEach(function (it) {
          var lab = el("label", "tjCheckRow");
          var r = document.createElement("input"); r.type = "radio"; r.name = "tjImportMode"; r.value = it[0]; r.checked = it[0] === mode;
          r.addEventListener("change", function () { if (r.checked) { mode = r.value; render(); } });
          lab.appendChild(r); lab.appendChild(document.createTextNode(it[1])); modeRow.appendChild(lab);
        });
        panel.appendChild(modeRow);
      }
      var statsBox = el("div", "tjPreviewStats");
      if (error) {
        statsBox.appendChild(el("p", "tjDialog-error", "无法读取这个文件：" + error.message));
      } else if (mode === "overwrite") {
        statsBox.appendChild(el("p", "tjDialog-lead", "将用这个备份替换全部数据：" + plan.totals.trips + " 段旅行、" + plan.totals.photos + " 张照片、" +
          (plan.totals.itinerary_items || 0) + " 项行程、" + (plan.totals.places || 0) + " 个地点、" +
          (plan.totals.bookings || 0) + " 条预订、" + (plan.totals.diary_entries || 0) + " 篇日记、" +
          (plan.totals.travel_templates || 0) + " 个自定义模板。"));
      } else {
        var s = plan.stats;
        function totalOf(group) {
          return STAT_KEYS.reduce(function (sum, k) { return sum + (Number(group[k]) || 0); }, 0);
        }
        var text = "将新增 " + totalOf(s.added) + " 条、更新 " + totalOf(s.updated) + " 条";
        if (totalOf(s.removed)) text += "、移除 " + totalOf(s.removed) + " 条";
        if (s.duplicates && totalOf(s.duplicates)) text += "；检测到 " + totalOf(s.duplicates) + " 条重复数据（保留现有较新版本）";
        statsBox.appendChild(el("p", "tjDialog-lead", text + "。"));
        statsBox.appendChild(el("p", "tjDialog-note", "旅行：新增 " + s.added.trips + " / 更新 " + s.updated.trips + " / 移除 " + s.removed.trips +
          "；照片：新增 " + s.added.photos + " / 更新 " + s.updated.photos + " / 移除 " + s.removed.photos +
          "；账单：新增 " + s.added.expenses + " / 更新 " + s.updated.expenses + " / 移除 " + s.removed.expenses + "。"));
        statsBox.appendChild(el("p", "tjDialog-note", "行程：新增 " + s.added.itinerary_items + " / 更新 " + s.updated.itinerary_items + "；地点：新增 " + s.added.places + " / 更新 " + s.updated.places +
          "；清单：新增 " + s.added.checklist_items + " / 更新 " + s.updated.checklist_items + "；预订：新增 " + s.added.bookings + " / 更新 " + s.updated.bookings +
          "；日记：新增 " + s.added.diary_entries + " / 更新 " + s.updated.diary_entries + "。"));
        statsBox.appendChild(el("p", "tjDialog-note", "新增模块：模板 " + s.added.travel_templates + " / 时间轴事件 " + s.added.timeline_events +
          " / 旅行备注 " + s.added.travel_notes + " / 提醒状态 " + s.added.reminder_states +
          "；更新：模板 " + s.updated.travel_templates + " / 时间轴 " + s.updated.timeline_events + " / 备注 " + s.updated.travel_notes + " / 提醒 " + s.updated.reminder_states + "。"));
        statsBox.appendChild(el("p", "tjDialog-note", "导入后共有 " + plan.totals.trips + " 段旅行、" + plan.totals.photos + " 张照片、" + plan.totals.expenses + " 笔账单、" +
          (plan.totals.itinerary_items || 0) + " 项行程、" + (plan.totals.places || 0) + " 个地点、" +
          (plan.totals.travel_templates || 0) + " 个模板。已删除的内容不会被旧备份复活。"));
      }
      if (plan && plan.missingFiles.length) statsBox.appendChild(el("p", "tjDialog-error", "警告：" + plan.missingFiles.length + " 个图片/附件文件在文件中缺失。"));
      panel.appendChild(statsBox);
      panel.appendChild(el("p", "tjDialog-note", "建议导入前先下载当前数据的完整备份。"));
      return panel;
    }

    function render() {
      var plan = null, error = null;
      try { plan = buildPlan(pkg, mode); } catch (e) { error = e; }
      if (error) {
        openDialog({ title: "确认导入", body: makePanel(null, error), actions: [{ label: "关闭", onClick: closeDialog }], wide: true });
        return;
      }
      var actions = [
        { label: backupDone ? "备份已生成" : "先下载当前备份", disabled: backupDone, onClick: async function (btn) {
            btn.disabled = true; btn.textContent = "正在生成备份…";
            var ui = startProgress("正在生成当前备份");
            ui.update("准备数据…", 2);
            try {
              var p = await buildPackage("backup", [], ui.update);
              downloadBlob(p.blob, p.filename);
              backupDone = true;
              ui.finish();
              render();
            } catch (e) {
              ui.fail();
              btn.disabled = false; btn.textContent = "先下载当前备份";
              alert("备份生成失败：" + (e && e.message ? e.message : e));
            }
          } },
        { label: "取消", onClick: closeDialog },
        { label: mode === "overwrite" ? "确认覆盖导入" : "确认合并导入", kind: mode === "overwrite" ? "danger" : "primary", onClick: async function (btn) {
            if (pkg.kind === "share" && mode === "overwrite") { alert("共享包不能覆盖导入。"); return; }
            if (!backupDone) {
              var warn = mode === "overwrite" ? "尚未下载当前备份。覆盖导入会清空当前数据，确定继续？" : "尚未下载当前备份。仍要继续导入吗？";
              if (!confirm(warn)) return;
            }
            btn.disabled = true; btn.textContent = "正在导入…";
            var ui = startProgress("正在导入数据");
            ui.update("写入本地数据…", 10);
            try { await applyImport(pkg, plan, ui.update); } catch (e) {
              ui.fail();
              btn.disabled = false; btn.textContent = mode === "overwrite" ? "确认覆盖导入" : "确认合并导入";
              alert("导入失败：" + (e && e.message ? e.message : e));
            }
          } }
      ];
      openDialog({
        title: canOverwrite ? "确认导入 / 恢复" : "确认合并共享包",
        body: makePanel(plan, null), actions: actions, wide: true
      });
    }
    render();
  }

  async function applyImport(pkg, plan, onProgress) {
    var hasProgress = typeof onProgress === "function";
    var progress = hasProgress ? onProgress : function () {};
    progress("写入本地数据…", 12);
    if (hasProgress) await yieldUI();
    await TJ.data.applySnapshot(plan.final, { preserveFiles: plan.mode === "merge" });
    progress("同步共享状态…", 88);
    await TJ.kvSet(lastImportKey, {
      receivedAt: H.now(), filename: pkg.filename, kind: pkg.kind, mode: plan.mode,
      sender: pkg.sender || null, exportedAt: pkg.exportedAt || 0,
      exportId: pkg.exportId || null, ack: pkg.ack || null
    });
    if (pkg.ack) await TJ.kvSet(peerAckKey, Object.assign({ receivedAt: H.now() }, pkg.ack));
    progress("完成", 100);
    window.setTimeout(function () { window.location.reload(); }, 360);
  }

  function openImportFlow() {
    var input = document.createElement("input");
    input.type = "file"; input.accept = ".zip,.json,.tjshare";
    input.style.position = "absolute"; input.style.width = "1px"; input.style.height = "1px";
    input.style.opacity = "0"; input.style.pointerEvents = "none";
    var zone = el("div", "tjImportDrop");
    zone.setAttribute("role", "button"); zone.tabIndex = 0;
    zone.setAttribute("aria-label", "把备份文件拖到这里，或点击选择文件");
    zone.innerHTML = '<span class="tjImportDrop-icon">⇧</span><strong>把备份文件拖到这里</strong><span>或点击选择文件</span><small>支持 v6.0 / v5.5 ZIP、旧版 JSON 备份</small>';
    zone.appendChild(input);
    var busy = false;
    async function readFile(file) {
      if (!file || busy) return;
      busy = true;
      closeDialog(true);
      var ui = startProgress("正在读取共享包");
      ui.update("读取文件…", 4);
      try {
        var pkg = await parsePackage(file, ui.update);
        ui.finish();
        openImportPreview(pkg);
      } catch (e) {
        ui.fail();
        var body = el("p", "tjDialog-error", "导入失败：" + (e && e.message ? e.message : e));
        openDialog({ title: "无法读取文件", body: body, actions: [{ label: "关闭", onClick: closeDialog }], wide: true });
      } finally {
        busy = false;
      }
    }
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      input.value = "";
      readFile(file);
    });
    zone.addEventListener("click", function (e) { if (e.target === input) return; if (!busy) input.click(); });
    zone.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!busy) input.click(); }
    });
    ["dragenter", "dragover"].forEach(function (name) {
      zone.addEventListener(name, function (e) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        zone.classList.add("dragover");
      });
    });
    zone.addEventListener("dragleave", function (e) {
      if (!e.relatedTarget || !zone.contains(e.relatedTarget)) zone.classList.remove("dragover");
    });
    zone.addEventListener("drop", function (e) {
      e.preventDefault();
      zone.classList.remove("dragover");
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      readFile(file);
    });
    var body = el("div", "tjImportBody");
    body.appendChild(zone);
    body.appendChild(el("p", "tjDialog-note", "拖入或选择文件后会先显示导入预览；确认之前不会修改本地数据。共享包只合并旅行，完整备份可合并或覆盖恢复。"));
    openDialog({
      title: "导入共享包 / 备份",
      body: body,
      wide: true,
      sheet: !TJ.isDesktop,
      actions: [
        { label: "选择文件", kind: "primary", onClick: function () { input.click(); } },
        { label: "取消", onClick: closeDialog }
      ]
    });
  }

  /* ---------- 界面：手机端设置页 / 电脑端同步页 ---------- */
  function profileRow(container, compact) {
    var row = el("div", "profileRow");
    row.appendChild(el("span", "profileLabel", "我的名字"));
    var input = document.createElement("input");
    input.type = "text"; input.maxLength = 30; input.placeholder = "例如：小明";
    row.appendChild(input);
    var save = el("button", compact ? "profileSave small" : "profileSave", "保存");
    save.type = "button";
    save.addEventListener("click", async function () {
      var p = await getProfile();
      p.name = input.value.trim() || "我";
      await saveProfile(p);
      save.textContent = "已保存";
      setTimeout(function () { save.textContent = "保存"; }, 1400);
      refreshStatuses();
    });
    row.appendChild(save);
    container.appendChild(row);
    getProfile().then(function (p) { input.value = p.name; });
  }
  function photoOption(container) {
    var label = el("label", "photoOpt");
    var input = document.createElement("input");
    input.type = "checkbox";
    label.appendChild(input);
    var text = document.createElement("span");
    text.appendChild(el("b", "", "上传时自动压缩照片"));
    text.appendChild(el("small", "", "最长边 2000px，JPEG 质量约 85%；可以省下大量本地空间和共享包体积。关闭后保留原图。"));
    label.appendChild(text);
    container.appendChild(label);
    TJ.kvGet("settings").then(function (s) { input.checked = !s || s.compressPhotos !== false; });
    input.addEventListener("change", async function () {
      var s = await TJ.kvGet("settings") || {};
      s.compressPhotos = input.checked;
      await TJ.kvSet("settings", s);
    });
  }

  function buildMobilePanel(container) {
    var set = el("div", "set");
    set.appendChild(el("h2", "v6-settings-title", "个人资料 / 同步设置"));
    var shareCard = el("div", "card2");
    shareCard.appendChild(el("h3", "", "双人共享"));
    shareCard.appendChild(el("p", "note", "数据只保存在这台设备的浏览器里。生成共享包后发给对象，对方在「导入共享包」里拖入或选择它即可合并。"));
    profileRow(shareCard, true);
    shareCard.appendChild(statusBlock());
    var shareBtn = el("button", "big", "生成共享包");
    shareBtn.addEventListener("click", function () { openExportDialog("share"); });
    var importBtn = el("button", "ghost2", "导入共享包 / 备份");
    importBtn.addEventListener("click", openImportFlow);
    shareCard.appendChild(shareBtn); shareCard.appendChild(importBtn);
    shareCard.appendChild(el("p", "note", "只有编辑旅行时勾选了「与对象共享这段旅行」的旅行才会出现在共享包中。"));
    set.appendChild(shareCard);

    var dataCard = el("div", "card2");
    dataCard.appendChild(el("h3", "", "数据与档案"));
    dataCard.appendChild(el("p", "note", "年度旅行档案和数据管理仍然保留，可从当前页面进入。"));
    var dataBtn = el("button", "ghost2", "打开数据管理与恢复");
    dataBtn.addEventListener("click", function () { if (window.TJ_MOBILE_NAV) window.TJ_MOBILE_NAV.show("data"); });
    dataCard.appendChild(dataBtn);
    var archiveBtn = el("button", "ghost2", "打开年度旅行档案");
    archiveBtn.addEventListener("click", function () { if (window.TJ_MOBILE_NAV) window.TJ_MOBILE_NAV.show("archive"); });
    dataCard.appendChild(archiveBtn);
    set.appendChild(dataCard);

    var photoCard = el("div", "card2");
    photoCard.appendChild(el("h3", "", "照片上传"));
    photoCard.appendChild(el("p", "note", "只影响之后新上传的照片；已有照片不会被重新压缩。"));
    photoOption(photoCard);
    set.appendChild(photoCard);

    var about = el("div", "card2");
    about.appendChild(el("h3", "", "关于"));
    about.appendChild(el("p", "note", "Travel Journal v6.0 · 旅行计划与档案 · 纯静态网页，数据保存在 IndexedDB。没有云端数据库，也不会上传照片。请定期导出完整备份。"));
    set.appendChild(about);
    container.appendChild(set);
    refreshStatuses();
  }

  function buildDesktopCard(title, eyebrow, desc, buttons) {
    var card = el("section", "share-card");
    card.appendChild(el("p", "eyebrow", eyebrow));
    card.appendChild(el("h2", "", title));
    card.appendChild(el("p", "share-desc", desc));
    var actions = el("div", "share-actions");
    buttons.forEach(function (b) {
      var button = document.createElement("button");
      button.type = "button"; button.className = b.className || "btn btn-ghost btn-small";
      button.textContent = b.label;
      if (b.onClick) button.addEventListener("click", b.onClick);
      actions.appendChild(button);
    });
    card.appendChild(actions);
    return card;
  }

  function renderDesktopPage(container) {
    container.innerHTML = "";
    var cover = el("section", "page-cover compact");
    var img = document.createElement("img");
    img.src = "./static/img/cover/form.jpg"; img.alt = "青绿丘陵";
    cover.appendChild(img);
    cover.appendChild(el("div", "page-cover-overlay"));
    var inner = el("div", "page-cover-inner");
    inner.appendChild(el("p", "eyebrow", "PROFILE & SYNC"));
    inner.appendChild(el("h1", "", "个人资料 / 同步设置"));
    inner.appendChild(el("p", "lead", "我的名字、共享包与本地数据入口；两个人各自保留数据，用共享包互相送达。"));
    cover.appendChild(inner);
    container.appendChild(cover);
    var page = el("div", "page-body tight");
    page.appendChild(el("p", "lead share-lead", "没有服务器，也没有云端数据库。我的名字、上次导出和回执只保存在当前浏览器里；你和对象通过 ZIP 共享包交换旅行、行程、地点、清单、预订、照片、账单和日记。导入文件支持拖放；完整备份和恢复统一放在数据管理页。"));
    var statusWrap = el("section", "share-card share-status-card");
    statusWrap.appendChild(el("p", "eyebrow", "SYNC STATUS"));
    statusWrap.appendChild(el("h2", "", "同步状态"));
    var statusBox = statusBlock();
    statusWrap.appendChild(statusBox);
    profileRow(statusWrap, false);
    page.appendChild(statusWrap);
    var grid = el("div", "share-grid");
    grid.appendChild(buildDesktopCard("共享给对象", "SHARED TRIPS", "勾选共享旅行生成 ZIP 共享包。只包含标记为共享的旅行，私人旅行不会进入共享包。", [
      { label: "生成共享包", className: "btn btn-gold btn-small", onClick: function () { openExportDialog("share"); } },
      { label: "导入共享包 / 备份", onClick: openImportFlow }
    ]));
    page.appendChild(grid);
    var dataCard = el("section", "share-card");
    dataCard.appendChild(el("p", "eyebrow", "LOCAL DATA"));
    dataCard.appendChild(el("h2", "", "数据管理与年度档案"));
    dataCard.appendChild(el("p", "share-desc", "备份与恢复、数据概览和年度旅行档案仍然保留，可从个人资料 / 同步设置页进入。"));
    var dataActions = el("div", "share-actions");
    function dataLink(label, view) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-ghost btn-small"; b.textContent = label;
      b.addEventListener("click", function () { if (window.TJ_DESKTOP_NAV) window.TJ_DESKTOP_NAV.navigate(view); });
      dataActions.appendChild(b);
    }
    dataLink("打开数据管理与恢复", "data");
    dataLink("打开年度旅行档案", "archive");
    dataCard.appendChild(dataActions);
    grid.appendChild(dataCard);
    var photoCard = el("section", "share-card share-status-card");
    photoCard.appendChild(el("p", "eyebrow", "PHOTO SETTINGS"));
    photoCard.appendChild(el("h2", "", "照片上传"));
    photoCard.appendChild(el("p", "share-desc", "只影响之后新上传的照片；已有照片不会被重新压缩。"));
    photoOption(photoCard);
    page.appendChild(photoCard);
    var steps = el("div", "share-steps");
    [["01", "勾选共享旅行", "先生成共享包"], ["02", "发给对象", "微信 / 隔空投送 / 文件"], ["03", "对方导入", "选择 ZIP 并合并"]].forEach(function (s) {
      var item = el("div", "share-step");
      item.appendChild(el("span", "share-step-no", s[0]));
      item.appendChild(el("b", "", s[1]));
      item.appendChild(el("small", "", s[2]));
      steps.appendChild(item);
    });
    page.appendChild(steps);
    page.appendChild(el("p", "muted share-note", "共享包不会上传到任何服务器。请通过你信任的渠道发送；如果旅行里包含隐私照片，请只分享给对象。旧备份里的删除标记会让已删除内容保持删除；要恢复旧备份请选择「覆盖恢复」。"));
    container.appendChild(page);
    refreshStatuses();
  }

  window.TJShare = {
    getProfile: getProfile,
    saveProfile: saveProfile,
    openExportDialog: openExportDialog,
    openImportFlow: openImportFlow,
    openImportPreview: openImportPreview,
    renderMobilePanel: buildMobilePanel,
    renderDesktopPage: renderDesktopPage,
    refreshStatuses: refreshStatuses,
    parsePackage: parsePackage,
    buildPlan: buildPlan,
    buildPackage: buildPackage
    ,openDialog: openDialog
    ,closeDialog: closeDialog
  };
})();
