"use strict";
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  root = document.documentElement;
const post = (op, value = "") =>
  window.webkit.messageHandlers.leaf.postMessage({ op, value });
window.onerror = (m, f, l) => post("error", String(m) + " @ " + l);
const ring =
  '<svg viewBox="0 0 310 144" fill="none" stroke="currentColor" stroke-width="28">' +
  rhineLoops()
    .map((d) => '<path d="' + d + '"/>')
    .join("") +
  '<path stroke-width="12" d="M44 71h51M69 45v52M218 71h45"/></svg>';
$("#seal").innerHTML = ring;
$("#loader").innerHTML = ring + "RHINE LAB　/　09";
let p,
  ed,
  pr,
  dial,
  entry,
  night,
  clientMode,
  manualMode,
  active = false,
  tab = 0,
  layoutRoot,
  src,
  customURL,
  lastSync = "",
  forecast,
  solarKey,
  measurements = {},
  mark = "",
  lastTick = 0,
  total = 0,
  left,
  bag = [],
  history = [],
  lastIdle = 0,
  entered = 0;
const shade = $("#shade"),
  box = $("#cinema"),
  video = $("video"),
  caption = $("#caption");
const opts = {
  voice: "ja",
  mode: "short",
  frame: "auto",
  wave: true,
  sound: false,
  volume: 45,
  remind: false,
  interval: 50,
  whisperVolume: 40,
  spoken: true,
  task: false,
  threshold: 15,
  bg: true,
  taskVolume: 40,
  dnd: false,
  start: "22:00",
  end: "08:00",
  pause: 0,
  quota: false,
  speed: false,
  timer: false,
  online: false,
  pacing: true,
  hide: false,
  side: 278,
  bar: 88,
  appearance: "follow",
  sync: false,
  city: "北京",
  lat: 39.9,
  lon: 116.41,
  left: false,
  hover: true,
  sweep: true,
  custom: false,
  chosen: 0,
  autoOpen: false,
  landing: "resume",
  uiFont: "keep",
  codeFont: "keep",
};
const note = (s) => ($("#note").textContent = s),
  btn = (k, v) => '<button data-action="' + k + '">' + v + "</button>",
  row = (label, ctrl) =>
    '<div class="row"><span>' + label + "</span>" + ctrl + "</div>",
  toggle = (k, name, extra = "") =>
    row(
      name,
      extra +
        '<input aria-label="' +
        name +
        '" data-k="' +
        k +
        '" type="checkbox">',
    ),
  field = (k, type = "number", extra = "") =>
    '<input data-k="' + k + '" type="' + type + '" ' + extra + ">",
  range = (k, title, max = 100) =>
    row(
      title,
      field(k, "range", 'min="0" max="' + max + '"') +
        '<output id="' +
        k +
        'Value"></output>',
    ),
  group = (k, d) =>
    '<div class="group">' +
    Object.entries(d)
      .map(
        ([v, t]) =>
          '<button data-opt="' + k + '" data-v="' + v + '">' + t + "</button>",
      )
      .join("") +
    "</div>",
  actions = (...a) => '<div class="actions">' + a.join("") + "</div>",
  h = (t) => "<h3>" + t + "</h3>",
  tip = (t) => "<p>" + t + "</p>";
const time = (t) =>
    new Date(t).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
  clock = (s) =>
    [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s % 60)]
      .map((i) => ("0" + Math.max(0, i)).slice(-2))
      .join(":");
const cities = leafCities();
function settings() {
  let [work, tone, alerts] = all("article");
  work.innerHTML =
    h("工作区") +
    actions(btn("layout", "窗口布局　↗"), btn("studio", "离线工坊　↗")) +
    toggle("hide", "专注模式") +
    toggle("hover", "鼠标靠近时避让") +
    toggle("left", "双环移到左下角") +
    range("side", "侧栏留白", 520) +
    tip("把留白调到侧栏的实际宽度。布局编辑器里可单独移动档案、标志和数据。") +
    h("用量与计时") +
    toggle("quota", "剩余额度") +
    toggle("pacing", "额度消耗进度标记") +
    toggle("online", "允许通过本机 Codex CLI 查询") +
    tip(
      "默认仅看最近活跃主会话的本地快照。开启在线查询后，每 5 分钟读取一次 CLI 登录账号的额度。",
    ) +
    toggle("speed", "输出速度估算") +
    tip("按相邻两次用量记录估算，可能包含工具与推理输出。") +
    toggle("timer", "显示前台计时") +
    row("前台累计", '<output id="elapsed"></output>' + btn("reset", "清零")) +
    h("启动与切换") +
    toggle("sweep", "检测到活跃会话变化时显示细线", btn("sweep", "试播")) +
    toggle("autoOpen", "打开叶脉时启动 ChatGPT") +
    row("冷启动时", group("landing", { resume: "上次页面", new: "新聊天" })) +
    actions(
      btn("shortcut", "创建桌面入口"),
      btn("removeShortcut", "移除入口"),
    ) +
    tip("新聊天仅在由叶脉启动已退出的 ChatGPT 时生效。");
  tone.innerHTML =
    h("外观") +
    group("appearance", {
      follow: "跟随 Codex",
      light: "浅色",
      dark: "深色",
      sun: "日出日落",
    }) +
    toggle("sync", "同步 Codex 明暗偏好") +
    tip(
      "同步会改动客户端外观设置。关闭后恢复此前选择。客户端未即时刷新时，需重开 ChatGPT。",
    ) +
    '<section id="sun">' +
    h("日照位置") +
    row(
      "城市搜索",
      '<input id="search" type="search" placeholder="城市名或拼音">',
    ) +
    row("选择城市", '<select id="cities"></select>') +
    row(
      "纬度 / 经度",
      field("lat", "number", 'min="-90" max="90" step="0.01"') +
        field("lon", "number", 'min="-180" max="180" step="0.01"'),
    ) +
    actions(btn("locate", "单次定位"), btn("clear", "清除位置")) +
    '<p id="forecast"></p></section>' +
    h("排版与壁纸") +
    range("bar", "数据底板") +
    actions(btn("import", "导入工坊 PNG"), btn("default", "内置明暗壁纸")) +
    '<p id="artInfo"></p>' +
    tip(
      "使用工坊导出的 16:9 PNG。导入时读取图片中保存的布局，恢复内置壁纸会找回原布局。",
    ) +
    h("Codex 字体") +
    tip("请先在菜单栏叶子里应用 Codex 配色。") +
    row(
      "界面字体",
      '<select data-k="uiFont"><option value="keep">保持原样</option><option>PingFang SC</option><option>Songti SC</option><option>Hiragino Sans GB</option></select>',
    ) +
    row(
      "代码字体",
      '<select data-k="codeFont"><option value="keep">保持原样</option><option>SFMono-Regular</option><option>Menlo</option><option>Monaco</option></select>',
    ) +
    row("界面字号", field("uiSize", "number", 'min="11" max="16"')) +
    row("代码字号", field("codeSize", "number", 'min="8" max="24"')) +
    actions(btn("font", "应用字体和字号"), btn("undoFont", "恢复原设置")) +
    tip("仅点击应用时写入 Codex。其余字体偏好保持不变。");
  alerts.innerHTML =
    row("配音语言", group("voice", { zh: "中配", ja: "日配", en: "英配" })) +
    tip("开屏、休息、任务完成和审批共用一种配音。") +
    h("提醒") +
    toggle("dnd", "免打扰时段", btn("pause", "延后 15 分")) +
    row("本地时间", field("start", "time") + field("end", "time")) +
    toggle("remind", "缪缪的悄悄话", btn("try", "▷ 试听")) +
    "<details><summary>休息设置与八段语音</summary>" +
    row("间隔（分钟）", field("interval", "number", 'min="15" max="180"')) +
    toggle("spoken", "播放休息语音") +
    range("whisperVolume", "音量") +
    row(
      "邀约",
      '<select data-k="chosen">' +
        voices.ja
          .map((i, n) => '<option value="' + n + '">' + i.name + "</option>")
          .join("") +
        "</select>",
    ) +
    actions(btn("next", "换一句"), btn("walk", "窗内播放")) +
    '<p id="remaining"></p></details>' +
    toggle("task", "任务完成提醒", btn("complete", "▷ 试听")) +
    "<details><summary>完成与审批语音</summary>" +
    toggle("bg", "完成语音仅在后台播放") +
    row("最小耗时（秒）", field("threshold", "number", 'min="0" max="3600"')) +
    range("taskVolume", "音量") +
    actions(btn("approval", "试听审批"), btn("complete", "试听完成")) +
    tip(
      "仅在本机日志产生相应事件时提醒。未提供审批事件的客户端不会自动播放审批语音。",
    ) +
    "</details>" +
    h("开屏动效") +
    group("mode", {
      off: "关闭",
      trace: "双环",
      short: "6 秒",
      full: "14 秒",
    }) +
    row(
      "画幅",
      group("frame", { auto: "自适应", contain: "完整", cover: "铺满" }),
    ) +
    toggle("wave", "水波展开当前工作区") +
    toggle("sound", "播放开屏声音") +
    range("volume", "音量") +
    actions(btn("play", "▷　预览开屏")) +
    tip("按 M 临时切换声音，Esc 跳过。");
  $("#search").oninput = search;
  $("#cities").onchange = (e) => {
    let v = cities[Number(e.target.value)];
    if (v) loc(v[0], v[3], v[4]);
  };
  search();
  all("nav button").forEach((n, i) => (n.onclick = () => selectTab(i)));
  shade.onclick = (e) => {
    let b = e.target.closest("button");
    if (e.target === shade || b?.id === "exit" || b?.id === "done") closeMenu();
    else if (b?.dataset.opt) set(b.dataset.opt, b.dataset.v);
    else if (b?.dataset.action) act(b.dataset.action);
  };
  shade.oninput = (e) => {
    let k = e.target.dataset.k;
    if (k && e.target.type === "range") {
      p[k] = +e.target.value;
      render();
    }
  };
  shade.onchange = (e) => {
    let n = e.target,
      k = n.dataset.k;
    if (!k) return;
    let v =
      n.type === "checkbox"
        ? n.checked
        : n.type === "number" || n.type === "range" || k === "chosen"
          ? +n.value
          : n.value;
    if (n.type === "number") {
      if (!n.value) return render();
      v = Math.max(+n.min, Math.min(+n.max, v));
      if (k !== "lat" && k !== "lon") v = Math.round(v);
    }
    if (k === "lat" || k === "lon") p.city = "坐标";
    set(k, v);
  };
}
function loc(name, lat, lon) {
  p.city = name;
  p.lat = lat;
  p.lon = lon;
  set("appearance", "sun");
}
function search() {
  let q = $("#search").value.trim().toLowerCase();
  $("#cities").replaceChildren(
    new Option("请选择…", "-1"),
    ...cities.flatMap(([n, s, a], i) =>
      (n + s + a).includes(q) ? [new Option(n + " · " + s, i)] : [],
    ),
  );
}
function save() {
  post("save", p);
  note("偏好已保存在本机");
}
function set(k, v) {
  p[k] = v;
  if (k === "interval" || k === "remind") left = p.interval * 60;
  if (k === "appearance" && v === "follow") p.sync = false;
  if (k === "sync" && v && p.appearance === "follow") {
    p.sync = false;
    note("请先选择浅色、深色或日出日落");
    render();
    return;
  }
  if (k === "voice") post("stop");
  if (k === "quota" && !v) p.online = false;
  if (k === "online" && v) p.quota = true;
  save();
  render();
}
function render() {
  for (let n of all("[data-k]")) {
    let k = n.dataset.k;
    if (n.type === "checkbox") n.checked = p[k];
    else n.value = p[k];
    if (n.type === "range")
      $("#" + k + "Value").innerText = p[k] + (k === "side" ? " px" : "%");
  }
  all("[data-opt]").forEach((n) =>
    n.classList.toggle("active", p[n.dataset.opt] === n.dataset.v),
  );
  $("#sun").hidden = p.appearance !== "sun";
  $("#artInfo").innerText = p.custom
    ? "正在使用工坊 PNG"
    : "内置 · 缪尔赛思　/　叶脉 42%";
  root.style.setProperty(
    "--sidebar",
    Math.min(p.side, Math.max(0, innerWidth - 500)) + "px",
  );
  root.style.setProperty("--paperAlpha", p.bar + "%");
  document.body.classList.toggle("focus", p.hide && !dial.open);
  $("#shade").style.justifyContent = p.left ? "flex-start" : "flex-end";
  appearance();
  stats();
  ed.refresh();
}
function appearance() {
  let key = [p.lat, p.lon, Math.floor(Date.now() / 60000)].join();
  if (key !== solarKey) {
    solarKey = key;
    forecast = leafSolar(Date.now(), p.lat, p.lon);
  }
  $("#forecast").textContent =
    p.city +
    "　" +
    forecast.today
      .map((x) => (x.tone === "light" ? "日出 " : "日落 ") + time(x.at))
      .join("　") +
    "（设备时区）";
  let tone =
    p.appearance === "follow"
      ? clientMode
      : p.appearance === "sun"
        ? forecast.tone
        : p.appearance;
  if (!["light", "dark"].includes(tone))
    tone = matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light";
  if (p.sync && p.appearance !== "follow") {
    if (lastSync !== tone) {
      lastSync = tone;
      post("mode", tone);
    }
  } else if (lastSync) {
    lastSync = "";
    post("mode", "restore");
  }
  night = tone === "dark";
  root.dataset.dreamShell = tone;
  root.dataset.dreamAppearance = tone;
  src =
    p.custom && customURL
      ? customURL
      : "themes/" + (night ? "dark/" : "") + "background.png";
  root.style.setProperty("--dream-skin-art", 'url("' + src + '")');
  ed.syncAppearance();
  post("tone", night);
}
function selectTab(i) {
  tab = i;
  all("nav button").forEach((n, j) => n.classList.toggle("active", i === j));
  all("article").forEach((n, j) => (n.hidden = i !== j));
  $("#panes").scrollTop = 0;
}
function menu(i = tab) {
  if (!box.hidden || dial.open) return;
  shade.hidden = false;
  selectTab(i);
  render();
  post("input", true);
}
function closeMenu() {
  shade.hidden = true;
  post("input", false);
}
function layout() {
  shade.hidden = true;
  document.body.classList.remove("focus");
  document.body.classList.add("edit");
  clearAway();
  post("input", true);
  ed.open();
}
function act(a) {
  switch (a) {
    case "layout":
      layout();
      break;
    case "studio":
      closeMenu();
      post("studio");
      break;
    case "shortcut":
    case "removeShortcut":
    case "locate":
    case "import":
      post(a);
      break;
    case "font":
      post("font", [p.uiSize, p.codeSize, p.uiFont, p.codeFont]);
      break;
    case "undoFont":
      p.uiFont = p.codeFont = "keep";
      post("font", []);
      save();
      render();
      break;
    case "clear":
      Object.assign(p, { lat: 0, lon: 0, city: "" });
      set("appearance", "follow");
      break;
    case "default":
      if (p.custom) {
        p.custom = false;
        ed.load(p.originalLayout);
        p.layout = ed.snapshot();
        save();
        render();
      }
      break;
    case "sweep":
      sweep();
      break;
    case "pause":
      p.pause = p.pause > Date.now() ? 0 : Date.now() + 900000;
      save();
      updateTimes();
      break;
    case "reset":
      total = 0;
      left = p.interval * 60;
      stats();
      break;
    case "next":
      set("chosen", (p.chosen + 1) % 8);
      break;
    case "walk":
      shade.hidden = true;
      post("input", false);
      whisper(p.chosen, false);
      break;
    case "try":
      whisper(p.chosen, true);
      break;
    case "complete":
    case "approval":
      task(a);
      note("正在试听 · " + (a === "complete" ? "任务完成" : "等待审批"));
      break;
    case "play":
      if (p.mode === "off") {
        note("先选择双环或短片");
        return;
      }
      shade.hidden = true;
      play(true);
      break;
  }
}
function custom(data, restore = false) {
  const bytes = Uint8Array.from(atob(data), (x) => x.charCodeAt(0)),
    layout = leafLayoutModel().parse(leafReadPng(bytes));
  if (customURL) URL.revokeObjectURL(customURL);
  customURL = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
  if (!restore) {
    if (!p.custom) p.originalLayout = ed.snapshot();
    if (layout) ed.load(layout);
    p.layout = ed.snapshot();
    p.custom = true;
    save();
  }
  render();
}
function sweep() {
  if (!p.hide && !matchMedia("(prefers-reduced-motion:reduce)").matches)
    $("#line").animate(
      [
        { opacity: 0, transform: "translateX(-80%)" },
        { opacity: 1, offset: 0.5 },
        { opacity: 0, transform: "translateX(80%)" },
      ],
      560,
    );
}
function updateTimes() {
  $("#elapsed").innerText = clock(total);
  $("#remaining").textContent = p.remind
    ? "下次提醒　" + clock(left)
    : "休息提醒已关闭";
  $("[data-action=pause]").textContent =
    p.pause > Date.now() ? "取消延后" : "延后 15 分";
}
function stats() {
  updateTimes();
  let data = measurements,
    q = "";
  if (p.quota)
    for (const [k, n, abbr] of [
      ["300", "5 小时剩余", "5H"],
      ["10080", "每周剩余", "7D"],
    ]) {
      let v = data[k],
        reset = (v?.[1] || 0) * 1000;
      if (reset && reset < Date.now()) v = null;
      let pace =
        v && p.pacing
          ? computeQuotaPacing({
              remainingPercent: v[0],
              resetsAt: reset,
              windowMs: +k * 60000,
              nowMs: Date.now(),
            }).status
          : "unavailable";
      q +=
        '<div class="rl09-row" data-tone="' +
        (!v ? "none" : v[0] <= 20 ? "low" : "") +
        '" data-alert="' +
        classifyQuotaAlert(v?.[0]) +
        '" data-pacing="' +
        pace +
        '">' +
        metric(n, abbr, v ? v[0] + "%" : "—") +
        '<div class="rl09-track"><div class="rl09-fill" style="width:' +
        (v?.[0] || 0) +
        '%"></div></div><div class="rl09-reset">' +
        (v && reset
          ? (k === "10080"
              ? new Date(reset).toLocaleDateString("zh-CN", {
                  month: "numeric",
                  day: "numeric",
                }) + " "
              : "") +
            time(reset) +
            " 重置"
          : "暂无可用记录") +
        "</div></div>";
    }
  let speed =
    data.speed != null && Date.now() - data.at * 1000 < 45000
      ? data.speed
      : null;
  let html =
    '<div class="rl09-quota" ' +
    (q ? "" : "hidden") +
    ">" +
    q +
    (q && data.stamp
      ? '<div class="rl09-time">' +
        (data.cli ? "CLI " : "快照 ") +
        time(data.stamp * 1000) +
        "</div>"
      : "") +
    "</div>" +
    '<div class="rl09-speed" ' +
    (p.speed ? "" : "hidden") +
    ">" +
    metric(
      "输出速度",
      "≈",
      speed == null
        ? "—"
        : "≈" + speed + '<small class="rl09-unit">t/s</small>',
    ) +
    (data.average
      ? '<div class="rl09-reset">分段均速　' + data.average + " t/s</div>"
      : "") +
    "</div>" +
    '<div class="rl09-clock" ' +
    (p.timer ? "" : "hidden") +
    ">" +
    metric("前台累计", "◷", clock(total)) +
    '<div class="rl09-line rl09-reset"><span>下次提醒</span><span>' +
    (p.remind ? clock(left) : "已关闭") +
    "</span></div></div>";
  let node = pr.querySelector(".rl09-usage");
  node.hidden = !p.timer && !p.quota && !p.speed;
  if (html !== mark) {
    mark = html;
    node.firstChild.innerHTML = html;
    ed.refresh();
  }
}
function metric(name, abbr, value) {
  return (
    '<div class="rl09-line"><span class="rl09-caption">' +
    name +
    '</span><span class="rl09-abbr">' +
    abbr +
    '</span><span class="rl09-number">' +
    value +
    "</span></div>"
  );
}
function quiet() {
  let t = time(Date.now());
  return (
    p.pause > Date.now() ||
    (p.dnd &&
      (p.start <= p.end
        ? t >= p.start && t < p.end
        : t >= p.start || t < p.end))
  );
}
function task(type) {
  let count = type === "complete" ? 2 : p.voice === "zh" ? 3 : 1;
  post("audio", [
    "completion/" +
      (p.voice === "ja" ? "" : p.voice + "/") +
      type +
      "-0" +
      (1 + Math.floor(Math.random() * count)),
    p.taskVolume,
  ]);
}
function updateData(d) {
  if (d.changed && p.sweep && active) sweep();
  if (p.task && !quiet() && !p.hide)
    for (let ev of d.events || []) {
      if (ev === "approval") task(ev);
      else if (ev >= p.threshold && (!active || !p.bg)) task("complete");
    }
  measurements = d;
  stats();
}
let c1, c2;
function whisper(n, preview) {
  let a = voices[p.voice][n];
  clearTimeout(c1);
  clearTimeout(c2);
  post("stop");
  if (p.spoken) post("audio", [p.voice + "-" + n, p.whisperVolume]);
  if (preview) {
    note(a.first + (a.second || ""));
    return;
  }
  let speak = (s) => {
    caption.hidden = false;
    $("#caption div").textContent = s;
  };
  speak(a.first);
  if (a.second) c1 = setTimeout(() => speak(a.second), a.cue || 2600);
  c2 = setTimeout(
    () => (caption.hidden = true),
    Math.max(5500, (a.cue || 0) + 3700),
  );
}
function clearAway() {
  pr.classList.remove("awayP", "awayM", "awayL");
}
function tick(fg, idle, x, y, mode) {
  active = fg;
  if (p.sync && lastSync && clientMode === lastSync && mode !== clientMode) {
    p.sync = false;
    lastSync = "";
    post("mode", "restore");
    save();
  }
  if (
    clientMode !== mode ||
    solarKey !== [p.lat, p.lon, Math.floor(Date.now() / 60000)].join()
  ) {
    clientMode = mode;
    appearance();
  }
  if (
    active &&
    p.hover &&
    box.hidden &&
    shade.hidden &&
    !dial.open &&
    window.boxes
  ) {
    for (let [k, c] of [
      ["portrait", "awayP"],
      ["logo", "awayL"],
      ["meter", "awayM"],
    ]) {
      let b = window.boxes[k],
        px = x - pr.getBoundingClientRect().left;
      pr.classList.toggle(
        c,
        px > b.left - 10 &&
          px < b.left + b.width + 10 &&
          y > b.top - 8 &&
          y < b.top + b.height + 8,
      );
    }
  } else clearAway();
  let now = Date.now(),
    dt = (now - lastTick) / 1000;
  lastTick = now;
  if (!active || p.hide || !box.hidden) return;
  if (idle >= 600) left = p.interval * 60;
  if ((p.timer || p.remind) && idle < 180 && dt > 0 && dt < 1.8) {
    total += dt;
    if (p.remind) left = Math.max(0, left - dt);
  }
  if (
    p.remind &&
    left <= 0 &&
    !quiet() &&
    shade.hidden &&
    !dial.open &&
    idle > 1.4 &&
    idle < 180
  ) {
    if (!bag.length) {
      bag = Array.from({ length: 8 }, (_, i) => i);
      for (let j = 7; j > 0; j--) {
        let r = Math.floor(Math.random() * (j + 1));
        [bag[r], bag[j]] = [bag[j], bag[r]];
      }
    }
    whisper(bag.pop());
    left = p.interval * 60;
  }
  if (now - entered > 1000) {
    stats();
    entered = now;
  }
}

let anim,
  guard,
  previewing,
  frame,
  playing = false;
function trace() {
  entry?.finish();
  entry = rhineEntry(src, true);
  entry?.start();
}
function finish(skipped = false) {
  if (!playing) return;
  playing = false;
  cancelAnimationFrame(anim);
  clearTimeout(guard);
  box.hidden = true;
  video.pause();
  video.removeAttribute("src");
  video.load();
  box.style.maskImage = "";
  box.style.opacity = 1;
  if (!skipped) trace();
  if (previewing && active) menu(2);
  else post("input", false);
}
function resizeFilm() {
  frame = leafFrame(innerWidth, innerHeight, p.frame, p.mode, 3840, 2160);
  for (let k of ["width", "height", "left", "top"])
    video.style[k] = frame[k] + "px";
}
function ripple() {
  if (!playing) return;
  let f = frame,
    t = video.currentTime;
  if (p.wave && t >= f.start) {
    let u = Math.min(1, (t - f.start) / (f.end - f.start)),
      radius = (f.diameter / 2) * (u * u * (3 - 2 * u));
    box.style.maskImage =
      "radial-gradient(circle at " +
      f.x +
      "px " +
      f.y +
      "px,transparent " +
      radius * f.core +
      "px,black " +
      (radius + 1) +
      "px)";
    if (u === 1) box.style.opacity = 0;
  } else if (!p.wave && video.duration - t < 0.28)
    box.style.opacity = Math.max(0, (video.duration - t) / 0.28);
  anim = requestAnimationFrame(ripple);
}
function mute() {
  video.muted = !video.muted;
  $("#mute").textContent = video.muted ? "开启声音　M" : "静音　M";
}
function play(preview = false) {
  if (playing) return;
  if (
    p.mode === "off" ||
    (!preview &&
      (p.hide || matchMedia("(prefers-reduced-motion:reduce)").matches))
  )
    return;
  if (p.mode === "trace") {
    post("input", false);
    trace();
    return;
  }
  post("stop");
  post("input", true);
  playing = true;
  previewing = preview;
  box.hidden = false;
  $("#loader").hidden = false;
  video.style.visibility = "hidden";
  video.volume = p.volume / 100;
  video.muted = p.sound;
  mute();
  resizeFilm();
  video.src =
    "cinema/" + p.mode + (p.voice === "ja" ? "" : "-" + p.voice) + ".mp4";
  video.onplaying = () => {
    if (!playing) return;
    $("#loader").hidden = true;
    video.style.visibility = "visible";
    cancelAnimationFrame(anim);
    ripple();
  };
  video.onended = () => finish();
  guard = setTimeout(() => finish(true), p.mode === "short" ? 13000 : 21500);
  video.play().catch((e) => {
    if (playing) {
      post("error", String(e));
      finish(true);
      note("短片无法播放，请检查本地资源");
    }
  });
}
$("#skip").onclick = () => finish(true);
$("#mute").onclick = mute;
window.addEventListener(
  "keydown",
  (e) => {
    if (playing) {
      if (e.code === "KeyM") mute();
      if (e.key === "Escape") finish(true);
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" && !dial.open) closeMenu();
    if (
      !dial.open &&
      e.altKey &&
      e.code === "KeyL" &&
      (e.ctrlKey || e.metaKey)
    ) {
      e.preventDefault();
      layout();
    }
  },
  true,
);
window.onresize = () => {
  if (p) {
    render();
    if (playing) resizeFilm();
  }
};
function init(config, mode, sizes) {
  p = Object.assign({}, opts, { uiSize: sizes[0], codeSize: sizes[1] }, config);
  left = p.interval * 60;
  clientMode = mode;
  let seed = p.layout || leafLayoutModel().defaults();
  if (!p.layout && p.alpha) {
    seed.portrait.opacity = p.alpha;
    seed.portrait.show = !p.noart;
  }
  ed = leafWindowLayout({
    css: editorCSS,
    seed: JSON.stringify(seed),
    onSave: () => {
      p.layout = ed.snapshot();
      save();
    },
  });
  pr = ed.print;
  pr.innerHTML = '<div class="rl09-usage"><div class="rl09-stats"></div></div>';
  ed.mount();
  layoutRoot = $("#leafvein-layout").shadowRoot;
  dial = layoutRoot.querySelector("dialog");
  dial.addEventListener("close", () => {
    document.body.classList.remove("edit");
    render();
    post("input", false);
  });
  settings();
  render();
  post("ready");
}
function suspend() {
  active = false;
  post("stop");
  if (playing) finish(true);
  if (!shade.hidden) closeMenu();
  if (dial.open) layoutRoot.getElementById("lv-cancel").click();
  caption.hidden = true;
}
function result(ok, msg) {
  if (!ok && p.sync) {
    p.sync = false;
    lastSync = "";
    save();
    render();
  }
  note(msg);
}
