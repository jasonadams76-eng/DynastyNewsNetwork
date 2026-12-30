(() => {
"use strict";
const SLUG = document.body.dataset.dynasty;
const app = document.getElementById("app");
const cache = new Map();
let meta = null, rankings = null, season = null;
const teams = new Map();

// ---------- helpers ----------
function add(el, kids) { for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.append(k.nodeType ? k : document.createTextNode(String(k))); } }
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  add(el, kids);
  return el;
}
function getJSON(path, optional) {
  if (!cache.has(path)) {
    const v = meta ? "?v=" + encodeURIComponent(meta.updated) : "";
    cache.set(path, fetch("data/" + path + v).then(r => { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); })
      .catch(e => { if (optional) return null; throw e; }));
  }
  return cache.get(path);
}
const getSeason = s => getJSON("seasons/" + s + ".json", true).then(d => d || { season: s, games: [], standings: {}, coaches: {}, conf: {} });
const getStats = s => getJSON("stats/" + s + ".json", true).then(d => d || { entries: [], box: {} });
const getNews = s => getJSON("news/" + s + ".json", true).then(d => d || { season: s, items: [] });
const getRoster = s => getJSON("rosters/" + s + ".json", true).then(d => d || []);
const fmt = v => v == null || Number.isNaN(v) ? "\u2013" : (typeof v === "string" ? v : (Number.isInteger(v) ? String(v) : v.toFixed(1)));
const rec = (w, l) => w + "-" + l;
const tm = id => teams.get(id);
function teamCell(id, opts) {
  opts = opts || {};
  const t = tm(id); if (!t) return "?";
  const logo = t.logo ? h("img", { class: "logo sm", src: t.logo, alt: "", loading: "lazy" }) : null;
  const rk = opts.rank ? h("span", { class: "rk" }, "#" + opts.rank) : null;
  const name = opts.short ? t.short : t.school;
  return t.human ? h("a", { class: "tm", href: "#/team/" + id }, logo, rk, name) : h("span", { class: "tm cpu" }, logo, rk, name);
}
function sideOf(g, tid) {
  const home = g.h === tid;
  return { home, opp: home ? g.a : g.h, mine: home ? g.hs : g.as, theirs: home ? g.as : g.hs, oppRank: home ? g.ar : g.hr, myRank: home ? g.hr : g.ar };
}
function isHvH(g) { const a = teams.get(g.a), b = teams.get(g.h); return !!(a && b && a.human && b.human && !a.vacant && !b.vacant); }
const hvhCls = g => (isHvH(g) ? "hvh" : "");
function gameNote(g) { let n = g.bowl || (g.po ? "CFP" : "") || (g.ot ? "OT" : ""); if (isHvH(g)) n = "\uD83E\uDD1D Human vs Human" + (n ? " \u00b7 " + n : ""); return gotwIds.has(g.id) ? "\u2B50 Game of the Week" + (n ? " \u00b7 " + n : "") : n; }
function pillLink(label, href, on) { return h("a", { href, class: on ? "on" : "" }, label); }
// friendly note for pages that would be blank because the current season has no games or schedule yet
function offMsg(sd, what) {
  return season === meta.season && !sd.games.length && !(sd.up || []).length
    ? "\uD83C\uDFC8 It's still the offseason \u2014 " + (what || "games") + " will show up here once the " + season + " schedule is loaded." : null;
}
function yearsOptions() { return meta.seasons.length ? meta.seasons : [meta.season]; }

// sortable table: cols = [{h, v(row)->sort value, r(row)->node, l:left-align}]
function dataTable(cols, rows, sortIdx, desc, rowCls) {
  let si = sortIdx == null ? -1 : sortIdx, sd = !!desc, data = rows.slice();
  const wrap = h("div", { class: "scroll" });
  function draw() {
    if (si >= 0) {
      const c = cols[si];
      data.sort((a, b) => { const x = c.v(a), y = c.v(b), nx = x == null || Number.isNaN(x), ny = y == null || Number.isNaN(y); if (nx || ny) return nx - ny; const r = (x > y) - (x < y); return sd ? -r : r; });  // blanks always last
    }
    const head = h("tr", null, cols.map((c, i) => h("th", { class: (c.l ? "l " : "") + (c.v ? "" : "nosort"), onclick: c.v ? () => { if (si === i) sd = !sd; else { si = i; sd = !c.l; } draw(); } : null }, c.h + (i === si ? (sd ? " \u25BC" : " \u25B2") : ""))));
    wrap.replaceChildren(h("table", null, h("thead", null, head), h("tbody", null, data.map(r => h("tr", rowCls ? { class: rowCls(r) || "" } : null, cols.map(c => h("td", { class: c.l ? "l" : "" }, c.r ? c.r(r) : fmt(c.v(r)))))))));
  }
  draw();
  return wrap;
}

// ---------- stat columns ----------
const pct = (a, b) => (b ? a / b * 100 : null);
const S = (k) => s => (s[k] == null ? null : s[k]);
const SPECS = {
  passing: [["Cmp", S("comp")], ["Att", S("att")], ["Pct", s => pct(s.comp, s.att)], ["Yds", S("yds")], ["TD", S("td")], ["INT", S("int")], ["Lng", S("long"), 1], ["Sck", S("sacks"), 1], ["Rtg", S("rating"), 2]],
  rushing: [["Car", S("att")], ["Yds", S("yds")], ["Avg", s => (s.att ? s.yds / s.att : null)], ["TD", S("td")], ["Fum", S("fumb"), 1], ["BTK", S("btk"), 1], ["YAC", S("yac"), 1], ["Lng", S("long"), 1], ["20+", S("twenty"), 1]],
  receiving: [["Rec", S("rec")], ["Yds", S("yds")], ["Avg", s => (s.rec ? s.yds / s.rec : null)], ["TD", S("td")], ["RAC", S("rac"), 1], ["Drp", S("drops"), 1], ["Lng", S("long"), 1]],
  defense: [["Solo", S("solo")], ["Ast", S("ast")], ["Tkl", S("tkl")], ["TFL", S("tfl")], ["Sck", S("sack")], ["Int", S("int")], ["IntYd", S("int_yds"), 1], ["Defl", S("defl"), 1]],
};
const CATS = [["passing", "Passing"], ["rushing", "Rushing"], ["receiving", "Receiving"], ["defense", "Defense"]];
const DEFSORT = { passing: "Yds", rushing: "Yds", receiving: "Yds", defense: "Tkl" };
// spec flags: 1 = hide when every value is 0/missing, 2 = per-game only (not in totals)
function statCols(cat, rows, getStats, totals) {
  return SPECS[cat].filter(([, , f]) => !(f === 2 && totals)).filter(([, fn, f]) => !f || rows.some(r => { const v = fn(getStats(r) || {}); return v; }))
    .map(([name, fn]) => {
      const col = { h: name, v: r => fn(getStats(r) || {}) };
      if (name === "Pct" || name === "Avg" || name === "Rtg") col.r = r => { const v = col.v(r); return v == null ? "\u2013" : v.toFixed(1); };
      return col;
    });
}
function sumStats(list) {
  const t = {};
  for (const s of list) for (const [k, v] of Object.entries(s)) { if (k === "rating" || typeof v !== "number") continue; t[k] = k === "long" ? Math.max(t[k] || 0, v) : (t[k] || 0) + v; }
  return t;
}

// ---------- week helpers ----------
function weekChoices(games) {
  const m = new Map(); for (const g of games) if (g.wk != null && !m.has(g.wk)) m.set(g.wk, { wk: g.wk, wl: g.wl, o: g.o });
  return [...m.values()].sort((a, b) => a.o - b.o);
}
function select(opts, value, onchange) {
  const el = h("select", { onchange: e => onchange(e.target.value) }, opts.map(([v, l]) => h("option", { value: v, selected: String(v) === String(value) }, l)));
  return el;
}

// ---------- news ----------
const KIND_LABEL = { recap: "Game Recap", prediction: "Prediction", preview: "Preview", wrap_up: "Wrap-Up", power_rankings: "Power Rankings", playoff_recap: "Playoffs", signing_day: "Signing Day", recruiting_update: "Recruiting Update", featured: "DNN Featured", coles_corner: "Cole's Corner", season_preview: "Season Preview", game_highlights: "Game Highlights", podcast: "Podcast" };
const KIND_PILL = { recap: "Recaps", prediction: "Predictions", preview: "Previews", wrap_up: "Wrap-Ups", power_rankings: "Power Rankings", playoff_recap: "Playoffs", signing_day: "Signing Day", recruiting_update: "Recruiting Update", featured: "DNN Featured", coles_corner: "Cole's Corner", season_preview: "Season Previews", game_highlights: "Game Highlights", podcast: "Podcast" };
function inlineMd(text) {
  const out = []; const re = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\s][^*\n]*\*|(?<![\w])_[^_\s][^_\n]*_(?![\w])|`[^`\n]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(...linkify(text.slice(last, m.index)));
    const s = m[0];
    if (s.startsWith("**") || s.startsWith("__")) out.push(h("strong", null, inlineMd(s.slice(2, -2))));
    else if (s[0] === "`") out.push(h("code", null, s.slice(1, -1)));
    else out.push(h("em", null, inlineMd(s.slice(1, -1))));
    last = m.index + s.length;
  }
  if (last < text.length) out.push(...linkify(text.slice(last)));
  return out;
}
// names in a story that link to a player's or coach's page (the export lists the exact spellings; see webexport/news.py)
let LINKS = null, LINKRE = null;
function setLinks(map) {
  LINKS = null; LINKRE = null;
  const keys = Object.keys(map || {}); if (!keys.length) return;
  LINKS = map; keys.sort((a, b) => b.length - a.length);
  LINKRE = new RegExp("(?<![\\w])(?:" + keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\w])", "g");
}
function linkify(str) {
  if (!LINKRE || !str) return [str];
  const out = []; let last = 0, m; LINKRE.lastIndex = 0;
  while ((m = LINKRE.exec(str))) {
    if (m.index > last) out.push(str.slice(last, m.index));
    out.push(LINKS[m[0]] ? h("a", { href: LINKS[m[0]], class: "nl" }, m[0]) : m[0]);
    last = m.index + m[0].length;
  }
  if (last < str.length) out.push(str.slice(last));
  return out;
}
// DNN Power Rankings post: rank, linked team, record, blurb
function renderPR(it) {
  return h("div", { class: "body" }, it.pr.map(r => h("p", { class: "pri" },
    h("strong", null, r.r + ". ", r.t ? h("a", { href: "#/team/" + r.t, class: "tl" }, r.s) : r.s),
    r.rec ? " (" + r.rec + ")" : "", " \u2014 ", inlineMd(r.b))));
}
function renderStory(it) {
  const map = {};
  for (const [k, v] of Object.entries(it.pl || {})) map[k] = "#/player/" + encodeURIComponent(v);
  for (const [k, v] of Object.entries(it.co || {})) map[k] = "#/coach/" + encodeURIComponent(v);
  for (const [k, v] of Object.entries(it.tl || {})) if (!(k in map)) map[k] = "#/team/" + v;
  setLinks(map);
  try { return it.pr && it.pr.length ? renderPR(it) : renderMd(it.b); } finally { setLinks(null); }
}
function renderMd(body) {
  const out = []; let para = [], list = null, listKind = "", quote = null;
  const endPara = () => { if (para.length) { const p = h("p"); para.forEach((ln, i) => { if (i) p.append(h("br")); add(p, [inlineMd(ln)]); }); out.push(p); para = []; } };
  const endAll = () => { endPara(); list = null; listKind = ""; quote = null; };
  for (const raw of body.split("\n")) {
    const line = raw.replace(/\s+$/, ""); let m;
    if (!line.trim()) { endAll(); continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { endAll(); out.push(h("hr")); continue; }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { endAll(); out.push(h(m[1].length === 1 ? "h3" : "h4", null, inlineMd(m[2]))); continue; }
    if ((m = /^\s*[-*\u2022]\s+(.*)$/.exec(line))) { endPara(); quote = null; if (listKind !== "ul") { list = h("ul"); listKind = "ul"; out.push(list); } list.append(h("li", null, inlineMd(m[1]))); continue; }
    if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(line))) { endPara(); quote = null; if (listKind !== "ol") { list = h("ol", { start: m[1] }); listKind = "ol"; out.push(list); } list.append(h("li", null, inlineMd(m[2]))); continue; }
    if ((m = /^>\s?(.*)$/.exec(line))) { endPara(); list = null; listKind = ""; if (!quote) { quote = h("blockquote"); out.push(quote); } quote.append(h("p", null, inlineMd(m[1]))); continue; }
    list = null; listKind = ""; quote = null; para.push(line);
  }
  endAll();
  return h("div", { class: "body" }, out);
}
function excerpt(body) {
  const t = body.replace(/[#*_>`]/g, "").replace(/\s+/g, " ").trim();
  return t.length > 190 ? t.slice(0, 190).replace(/\s+\S*$/, "") + "\u2026" : t;
}
function storyDate(it) { if (!it.at) return ""; const d = new Date(it.at); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
function storyRow(it, s) {
  const teamsEl = it.tm.length ? h("span", { class: "tl" }, it.tm.filter(id => tm(id)).slice(0, 2).map(id => teamCell(id, { short: true }))) : null;
  const kt = !it.cb && !it.tm.some(id => tm(id)) && KBN[it.k];
  return h("div", { class: "story" },
    it.cb ? h("img", { class: "sthumb", src: it.cb, alt: it.cn || "" }) : kt ? h("img", { class: "sthumb kth", src: kt, alt: "" }) : null,
    h("div", { class: "meta" }, h("span", { class: "badge" }, KIND_LABEL[it.k] || "Story"), it.wl ? h("span", null, it.wl + ", " + s) : h("span", null, String(s)), teamsEl),
    h("h3", null, h("a", { href: "#/news/" + s + "/" + it.id }, it.t)),
    h("p", { class: "ex" }, excerpt(it.b)));
}
async function pageNews(params) {
  const nd = await getNews(season); const items = nd.items; await getKindBanners();
  const kind = params.get("type") || "all", tid = params.get("team") || "all", wk = params.get("week") || "all";
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/news?" + p; };
  const kinds = Object.keys(KIND_PILL).filter(k => items.some(i => i.k === k));
  const weeks = new Map(); for (const i of items) if (i.wk && !weeks.has(i.wk)) weeks.set(i.wk, { wk: i.wk, wl: i.wl, o: i.o });
  const wlist = [...weeks.values()].sort((a, b) => a.o - b.o);
  const tlist = [...teams.values()].filter(t => t.human && items.some(i => i.tm.includes(t.id))).sort((a, b) => a.school.localeCompare(b.school));
  const head = [h("h1", null, season + " news")];
  if (!items.length) return [...head, h("p", { class: "muted" }, offMsg(await getSeason(season), "game stories") || "No stories have been saved for " + season + " yet.")];
  head.push(h("div", { class: "pills" }, pillLink("All", "#/news?" + new URLSearchParams({ type: "all", team: tid, week: wk }), kind === "all"),
    kinds.map(k => pillLink(KIND_PILL[k], "#/news?" + new URLSearchParams({ type: k, team: tid, week: wk }), kind === k))));
  head.push(h("div", { class: "filters" }, select([["all", "All weeks"], ...wlist.map(w => [w.wk, w.wl])], wk, v => upd("week", v)),
    select([["all", "All teams"], ...tlist.map(t => [t.id, t.school])], tid, v => upd("team", v))));
  const rows = items.filter(i => (kind === "all" || i.k === kind) && (wk === "all" || i.wk === wk) && (tid === "all" || i.tm.includes(+tid)));
  const box = h("div", { class: "panel" });
  let shown = 0;
  const more = h("button", { class: "more", onclick: () => draw() }, "Show more");
  function draw() {
    for (const it of rows.slice(shown, shown + 25)) box.append(storyRow(it, season));
    shown = Math.min(rows.length, shown + 25);
    more.hidden = shown >= rows.length;
  }
  if (!rows.length) return [...head, h("p", { class: "muted" }, "No stories match.")];
  draw();
  return [...head, box, more];
}
async function pageArticle(s, id) {
  const nd = await getNews(+s); const it = nd.items.find(x => x.id === id); const kb = await getKindBanners();
  if (!it) return h("p", null, "Story not found.");
  const out = [h("div", { class: "article" },
    kb[it.k] ? h("img", { class: "kbanner", src: kb[it.k], alt: KIND_LABEL[it.k] || "" }) : null,
    h("div", { class: "meta muted" }, h("span", { class: "badge" }, KIND_LABEL[it.k] || "Story"), [it.wl ? it.wl + ", " + s : String(s), storyDate(it)].filter(Boolean).join(" \u00b7 ")),
    h("h1", null, it.t),
    it.by ? h("div", { class: "muted" }, "By " + it.by) : null,
    it.tm.length ? h("div", { class: "pills" }, it.tm.filter(x => tm(x)).map(x => h("span", null, teamCell(x)))) : null,
    renderStory(it),
    it.au ? h("audio", { controls: true, preload: "none", src: it.au, style: "width:100%;margin:10px 0" }) : null,
    it.rv ? h("video", { controls: true, preload: "metadata", playsinline: true, src: it.rv, style: "width:100%;max-width:100%;border-radius:8px;margin:10px 0" }) : null,
    it.cl && it.cl.length ? h("div", { class: "clips" }, it.cl.map(c => h("div", { class: "clip" },
      h("div", null, h("strong", null, (c.tm && tm(c.tm) ? tm(c.tm).school + " " : "") + c.x), c.s ? " \u2014 " + c.s : ""),
      c.v ? h("video", { controls: true, preload: "none", playsinline: true, src: c.v, style: "max-width:100%;border-radius:8px;margin:6px 0" }) : null,
      c.w ? h("div", null, h("a", { href: c.w, target: "_blank", rel: "noopener" }, "Watch in the full video \u2192")) : null))) : null,
    it.cb ? h("img", { class: "cbanner small", src: it.cb, alt: it.cn || "" }) : null,
    it.g ? h("p", null, h("a", { href: "#/game/" + s + "/" + it.g }, "View the box score \u2192")) : null,
    h("p", null, h("a", { href: "#/news" }, "\u2190 All stories")))];
  return out;
}
function relatedPanel(title, list, s) {
  return list.length ? h("div", { class: "panel" }, h("h2", null, title), list.map(it => storyRow(it, s))) : null;
}

// ---------- records + rivalries ----------
const getRecords = () => getJSON("records.json", true).then(d => d || { league: [], teams: {} });
const RECORD_KINDS = [["game", "Single game"], ["season", "Season"], ["career", "Career"], ["classics", "Classics"]];
const getRivals = () => getJSON("rivalries.json", true).then(d => d || { items: [] });
function holderCell(r) {
  const t = tm(r.tid);
  return [r.who ? h("div", null, r.who) : null, t ? teamCell(r.tid, { short: true }) : r.team];
}
function recordTable(rows) {
  return h("div", { class: "panel" }, dataTable([
    { h: "Record", l: true, r: r => r.label },
    { h: "Mark", v: r => parseFloat(r.v), r: r => h("span", { class: "rec-v" }, r.v + " ", h("span", { class: "muted", style: "font-weight:400;font-size:12px" }, r.unit)) },
    { h: "Held by", l: true, r: r => holderCell(r) },
    { h: "Against", l: true, r: r => r.opp || "" },
    { h: "Set", l: true, r: r => r.g ? h("a", { href: "#/game/" + r.s + "/" + r.g }, r.wl) : r.wl },
  ], rows, null, false, recNew));
}
const recNew = r => (Number(r.s) >= 2026 ? "rec-new" : "");   // records set in 2026 or later are bold
function compactRecords(rows) {
  return dataTable([
    { h: "Record", l: true, r: r => r.label },
    { h: "Mark", v: r => parseFloat(r.v), r: r => h("span", { class: "rec-v" }, r.v) },
    { h: "By", l: true, r: r => r.who || "" },
    { h: "Set", l: true, r: r => r.g ? h("a", { href: "#/game/" + r.s + "/" + r.g }, r.s) : String(r.s || "") },
  ], rows, null, false, recNew);
}
function classicsTable(rows) {
  const side = (r, k) => {
    const id = k === "a" ? r.a : r.h, sc = k === "a" ? r.as : r.hs, win = k === "a" ? r.as > r.hs : r.hs > r.as;
    return h("div", { class: "cl-t" + (win ? " cl-w" : " cl-l") }, teamCell(id, { short: true, rank: k === "a" ? r.ar : r.hr }), h("b", { class: "cl-s" }, sc));
  };
  return h("div", { class: "panel" }, dataTable([
    { h: "#", r: r => String(rows.indexOf(r) + 1) },
    { h: "Game", l: true, r: r => h("div", null, side(r, "a"), side(r, "h")) },
    { h: "When", l: true, r: r => h("div", null,
        h("div", { class: "cl-when" }, r.s + " \u00b7 " + r.wl + (r.bowl ? " \u00b7 " + r.bowl : "") + (r.ot ? " \u00b7 OT" : "")),
        h("div", { class: "cl-lk" }, h("a", { href: "#/game/" + r.s + "/" + r.g }, "box score"), ...watchLinks(r.g))) },
  ], rows));
}
// ---------- NIL spend (admin-entered; human teams only) ----------
const getNil = () => getJSON("nil.json", true).then(d => d || { items: [] });
async function pageNil(params) {
  const d = await getNil();
  const items = d.items.filter(r => teams.get(r.t));
  const head = [h("h1", null, "NIL Spend"),
    h("div", { class: "pills" }, [...CATS.map(([c, l]) => pillLink(l, "#/stats?" + new URLSearchParams({ cat: c, scope: "season" }), false)), pillLink("Team", "#/stats?cat=team", false), pillLink("Records", "#/records", false), pillLink("NIL", "#/nil", true)])];
  if (!items.length) return [...head, h("p", { class: "muted" }, "No NIL numbers have been entered yet.")];
  const yrs = [...new Set(items.map(r => Number(r.s)))].sort((a, b) => b - a);
  const want = Number(params.get("season")) || (yrs.includes(Number(season)) ? Number(season) : yrs[0]);
  const yr = yrs.includes(want) ? want : yrs[0];
  const rows = items.filter(r => Number(r.s) === yr);
  const GRP = [["qb", "QB"], ["rb", "RB"], ["wr", "WR"], ["te", "TE"], ["ol", "OL"], ["dl", "DL"], ["lb", "LB"], ["db", "DB"], ["kp", "K/P"]];
  const num = v => (v == null ? "" : Number(v).toLocaleString());
  const cols = [{ h: "Team", l: true, v: r => teams.get(r.t).school, r: r => h("a", { href: "#/team/" + r.t }, teams.get(r.t).school) },
    { h: "NIL", v: r => r.n, r: r => num(r.n) }, ...GRP.map(([k, l]) => ({ h: l, v: r => r[k], r: r => num(r[k]) }))];
  return [...head,
    h("div", { class: "filters" }, select(yrs.map(y => [String(y), y + " season"]), String(yr), v => { location.hash = "#/nil?season=" + v; })),
    dataTable(cols, rows, 1, true),
    h("p", { class: "muted" }, "NIL spent by human-controlled teams, in total and by position group.")];
}

async function pageRecords(params) {
  const rc = await getRecords(); const tid = params.get("team") || "league";
  const kind = ["season", "career", "classics"].includes(params.get("kind")) ? params.get("kind") : "game";
  const book = kind === "game" ? rc : (rc[kind] || { league: [], teams: {} });  // classics has the same {league, teams} shape
  const go = (t, k) => "#/records?" + new URLSearchParams({ team: t, ...(k === "game" ? {} : { kind: k }) });
  const hs = [...teams.values()].filter(t => t.human && ((rc.teams[String(t.id)] || []).length || ((rc.season || { teams: {} }).teams[String(t.id)] || []).length || ((rc.career || { teams: {} }).teams[String(t.id)] || []).length || ((rc.classics || { teams: {} }).teams[String(t.id)] || []).length)).sort((a, b) => a.school.localeCompare(b.school));
  const out = [h("h1", null, "Record Book"),
    h("div", { class: "pills" }, [...CATS.map(([c, l]) => pillLink(l, "#/stats?" + new URLSearchParams({ cat: c, scope: "season" }), false)), pillLink("Team", "#/stats?cat=team", false), pillLink("Records", "#/records", true), pillLink("NIL", "#/nil", false)]),
    h("div", { class: "pills" }, RECORD_KINDS.map(([k, l]) => pillLink(l, go(tid, k), k === kind))),
    h("div", { class: "filters" }, select([["league", "League records"], ...hs.map(t => [t.id, t.school + " records"])], tid, v => { location.hash = go(v, kind); }))];
  const rows = tid === "league" ? book.league : (book.teams[tid] || []);
  if (kind === "classics") {
    if (!rows.length) { out.push(h("p", { class: "muted" }, "No classic games yet. A classic is a game decided by 8 points or fewer.")); return out; }
    out.push(h("p", { class: "muted" }, "The closest and biggest games, best first: decided by 8 points or fewer, with extra weight for overtime, playoff and bowl games and games between two human teams."), classicsTable(rows));
    return out;
  }
  if (!rows.length) { out.push(h("p", { class: "muted" }, "No records have been set yet.")); return out; }
  const what = kind === "game" ? "Single-game" : kind === "season" ? "Season" : "Career";
  out.push(h("p", { class: "muted" }, tid === "league" ? what + (kind === "game" ? " and streak" : "") + " records for human-controlled teams." : what + " records set by this school."), recordTable(rows));
  return out;
}
function seriesLine(r) {
  const A = tm(r.a), B = tm(r.b); if (!A || !B) return "";
  const lead = r.aw > r.bw ? A : (r.bw > r.aw ? B : null);
  const rec = r.aw === r.bw ? "Series tied " + r.aw + "-" + r.bw : lead.short + " leads " + Math.max(r.aw, r.bw) + "-" + Math.min(r.aw, r.bw);
  return rec + (r.ties ? "-" + r.ties : "") + " \u00b7 " + r.n + (r.n === 1 ? " meeting" : " meetings");
}
function rivalryCard(r, open) {
  const A = tm(r.a), B = tm(r.b); if (!A || !B) return null;
  const extra = [];
  if (r.streak && tm(r.streak.t)) extra.push(tm(r.streak.t).short + " on a " + r.streak.n + "-game win streak");
  if (r.post) extra.push(r.post + " postseason");
  if (r.close) extra.push(r.close + " decided by 8 or fewer");
  const ml = r.meetings.slice().reverse();
  const trophy = r.trophy ? h("div", { class: "sr trow" }, r.trophy.img ? h("img", { class: "timg", src: r.trophy.img, alt: r.trophy.name, loading: "lazy" }) : null, h("div", null, "\uD83C\uDFC6 " + r.trophy.name + (r.trophy.holder && tm(r.trophy.holder) ? " \u00b7 held by " : ""), r.trophy.holder && tm(r.trophy.holder) ? teamCell(r.trophy.holder, { short: true }) : null)) : null;
  const sum = h("summary", { class: "rh" }, h("div", { class: "rt" },
    r.label ? h("span", { class: "badge " + (r.label === "rivalry" ? "rv" : "dv") }, r.label) : null,
    teamCell(r.a), h("span", { class: "vs" }, "vs"), teamCell(r.b)),
    h("div", { class: "sr" }, seriesLine(r) + (extra.length ? " \u00b7 " + extra.join(" \u00b7 ") : "")), trophy);
  const tbl = h("div", { class: "mt" }, dataTable([
    { h: "Season", l: true, r: m => m.s }, { h: "Week", l: true, r: m => m.wl },
    { h: "Result", l: true, r: m => { const w = m.w === r.a ? A : (m.w === r.b ? B : null); return m.g ? h("a", { href: "#/game/" + m.s + "/" + m.g }, (w ? w.short + " " : "Tie ") + Math.max(m.as, m.bs) + "-" + Math.min(m.as, m.bs)) : (w ? w.short + " " : "Tie ") + Math.max(m.as, m.bs) + "-" + Math.min(m.as, m.bs); } },
    { h: "", l: true, r: m => m.post ? "Postseason" : "" },
  ], ml));
  return h("details", Object.assign({ class: "panel riv" }, open ? { open: true } : {}), sum, tbl);
}
const getTop25 = () => getJSON("top25.json", true);
// the latest DNN power rankings week for the selected season, with movement; null if there are none
function powerPanel(withLink, sd) {
  const recOf = id => { if (!sd || !sd.standings) return null; for (const rows of Object.values(sd.standings)) for (const x of rows) if (x.team_id === id) return x; return null; };
  const recText = id => { const r = recOf(id); if (!r) return ""; const cn = sd.conf && sd.conf[String(id)]; return rec(r.w, r.l) + (r.cw + r.cl ? " \u00b7 " + (cn ? cn + " " : "Conf ") + rec(r.cw, r.cl) : ""); };
  const rk = rankings.seasons[String(season)];
  if (!rk) return null;
  const weeks = Object.keys(rk).sort((a, b) => (rankings.weeks[a] ? rankings.weeks[a].o : 99) - (rankings.weeks[b] ? rankings.weeks[b].o : 99));
  const cur = rk[weeks[weeks.length - 1]], prev = weeks.length > 1 ? rk[weeks[weeks.length - 2]] : null;
  const wlab = rankings.weeks[weeks[weeks.length - 1]] ? rankings.weeks[weeks[weeks.length - 1]].l : weeks[weeks.length - 1];
  return h("div", { class: "panel" }, h("h2", { class: "hm" }, "DNN " + rankings.label), h("p", { class: "muted", style: "margin:0 0 6px" }, wlab + ", " + season),
    cur.map((id, i) => { const pi = prev ? prev.indexOf(id) : -1, d = pi < 0 ? 0 : pi - i;
      return h("div", { class: "rank" }, h("span", { class: "no" }, i + 1), h("span", { class: "nm" }, teamCell(id, { short: true }), recText(id) ? h("div", { class: "rec" }, recText(id)) : null),
        h("span", { class: "mv " + (d > 0 ? "up" : d < 0 ? "dn" : "eq") }, d > 0 ? "\u25B2 " + d : d < 0 ? "\u25BC " + -d : "\u2013")); }),
    withLink ? h("p", { style: "margin:8px 0 0" }, h("a", { href: "#/rankings" }, "Full rankings \u2192")) : null);
}
async function pageRankings() {
  const out = [h("h1", null, "Rankings")];
  const t25 = await getTop25();
  const items = ((t25 && t25.items) || []).filter(i => tm(i.t));
  let top;
  if (Number(season) !== Number(meta.season)) {
    top = h("div", { class: "panel" }, h("h2", { class: "hm" }, "Top 25"), h("p", { class: "muted" }, "The national Top 25 is only kept for the current season (" + meta.season + ")."));
  } else if (!items.length) {
    top = h("div", { class: "panel" }, h("h2", { class: "hm" }, "Top 25"), h("p", { class: "muted" }, "No Top 25 has been loaded yet."));
  } else {
    const sd = await getSeason(meta.season);
    const recOf = id => { for (const rows of Object.values(sd.standings)) for (const x of rows) if (x.team_id === id) return x; return null; };
    top = h("div", { class: "panel" }, h("h2", { class: "hm" }, "Top 25"), h("p", { class: "muted", style: "margin:0 0 6px" }, meta.season + " season \u00b7 dynasty teams highlighted"),
      items.map(i => { const t = tm(i.t), r = t.human ? recOf(i.t) : null;
        return h("div", { class: "rank" + (t.human ? " hl" : "") }, h("span", { class: "no" }, i.r), h("span", { class: "nm" }, teamCell(i.t)), r ? h("span", { class: "rec" }, rec(r.w, r.l)) : null); }));
  }
  const pw = powerPanel(false, await getSeason(season)) || h("div", { class: "panel" }, h("h2", { class: "hm" }, "DNN " + rankings.label), h("p", { class: "muted" }, "No DNN rankings yet for the " + season + " season."));
  out.push(h("div", { class: "cols rg" }, top, pw));
  return out;
}
// who has held a series trophy, worked out from the meetings (first decided game claims it, a tie leaves it where it was)
function trophyHistory(r) {
  let holder = null, since = null, changes = 0; const taken = {}, ev = [];
  taken[r.a] = 0; taken[r.b] = 0;
  for (const m of r.meetings) {
    let kind;
    if (m.w == null) kind = "tied";
    else if (holder == null) { holder = m.w; since = m; kind = "claimed"; taken[m.w]++; }
    else if (m.w === holder) kind = "kept";
    else { holder = m.w; since = m; kind = "took"; taken[m.w]++; changes++; }
    ev.push({ m, kind, holder });
  }
  return { holder, since, changes, taken, ev };
}
function trophyCard(r) {
  const A = tm(r.a), B = tm(r.b); if (!A || !B || !r.trophy) return null;
  const hist = trophyHistory(r), hid = hist.holder, H = hid != null ? tm(hid) : null;
  const sinceTxt = hist.since ? " since " + (hist.since.wl ? hist.since.wl + ", " : "") + hist.since.s : "";
  const bits = [seriesLine(r)];
  if (r.streak && tm(r.streak.t)) bits.push(tm(r.streak.t).short + " on a " + r.streak.n + "-game win streak");
  const t = hist.taken;
  const takenTxt = (t[r.a] + t[r.b]) ? "Won by " + A.short + " " + t[r.a] + "\u00d7, " + B.short + " " + t[r.b] + "\u00d7 \u00b7 changed hands " + hist.changes + (hist.changes === 1 ? " time" : " times") : "Nobody has won it yet";
  const sum = h("summary", { class: "rh" }, h("div", { class: "rt" },
    h("span", { class: "badge " + (r.label === "rivalry" ? "rv" : "dv") }, r.label || "other series"),
    teamCell(r.a), h("span", { class: "vs" }, "vs"), teamCell(r.b)),
    h("div", { class: "sr trow" }, r.trophy.img ? h("img", { class: "timg", src: r.trophy.img, alt: r.trophy.name, loading: "lazy" }) : null,
      h("div", null, h("div", null, h("b", null, "\uD83C\uDFC6 " + r.trophy.name)),
        h("div", null, H ? ["Held by ", teamCell(hid, { short: true }), sinceTxt] : "Not yet won"),
        h("div", { class: "muted" }, takenTxt), h("div", { class: "muted" }, bits.join(" \u00b7 ")))));
  const what = e => { const nm = e.m.w === r.a ? A.short : (e.m.w === r.b ? B.short : "");
    return e.kind === "claimed" ? nm + " won it" : e.kind === "took" ? nm + " took it" : e.kind === "kept" ? nm + " kept it" : "Tie \u2013 stays with " + (tm(e.holder) ? tm(e.holder).short : "the holder"); };
  const tbl = h("div", { class: "mt" }, dataTable([
    { h: "Season", l: true, r: x => x.m.s }, { h: "Week", l: true, r: x => x.m.wl },
    { h: "Result", l: true, r: x => { const m = x.m, w = m.w === r.a ? A : (m.w === r.b ? B : null), txt = (w ? w.short + " " : "Tie ") + Math.max(m.as, m.bs) + "-" + Math.min(m.as, m.bs); return m.g ? h("a", { href: "#/game/" + m.s + "/" + m.g }, txt) : txt; } },
    { h: "Trophy", l: true, r: x => what(x) },
  ], hist.ev.slice().reverse()));
  return h("details", { class: "panel riv" }, sum, tbl);
}
async function pageRivalries(params) {
  const view = params && params.get("view") === "trophies" ? "trophies" : "rivalries";
  const rv = await getRivals(); const items = rv.items;
  const out = [h("h1", null, "Rivalries"),
    h("div", { class: "pills" }, pillLink("Rivalries", "#/rivalries", view === "rivalries"), pillLink("Trophies", "#/rivalries?view=trophies", view === "trophies"))];
  if (view === "trophies") {
    out.push(h("p", { class: "muted" }, "Named series trophies between human-controlled teams. Tap a trophy for every meeting and who held it."));
    const rank = r => r.label === "rivalry" ? 0 : (r.label ? 1 : 2);
    const tl = items.filter(r => r.trophy && tm(r.a) && tm(r.b)).sort((x, y) => rank(x) - rank(y) || y.n - x.n || tm(x.a).school.localeCompare(tm(y.a).school));
    if (!tl.length) { out.push(h("p", { class: "muted" }, "No series trophies have been set up yet.")); return out; }
    out.push(...tl.map(r => trophyCard(r)));
    return out;
  }
  out.push(h("p", { class: "muted" }, "Series between human-controlled teams. Tap a series for every meeting."));
  if (!items.length) { out.push(h("p", { class: "muted" }, "No series on record yet.")); return out; }
  const hot = items.filter(i => i.label), rest = items.filter(i => !i.label);
  if (hot.length) out.push(h("h2", null, "Rivalries"), ...hot.map(r => rivalryCard(r)));
  if (rest.length) out.push(h("h2", null, "Other series"), ...rest.map(r => rivalryCard(r)));
  return out;
}

// ---------- recruiting, coaches, Game of the Week ----------
let gotwIds = new Set();
const streamsByGame = new Map();
const SVC_NAME = { youtube: "YouTube", twitch: "Twitch", kick: "Kick" };
const getRecruit = s => getJSON("recruiting/" + s + ".json", true);
const getRatings = () => getJSON("ratings.json", true);
const getCoaches = () => getJSON("coaches.json", true).then(d => d || { items: [] });
let KBN = {};
const getKindBanners = () => getJSON("kindbanners.json", true).then(d => (KBN = d || {}));
const getCoachFeuds = () => getJSON("coachfeuds.json", true).then(d => d || {});
const getCoachPhotos = () => getJSON("coachphotos.json", true).then(d => d || {});
const cAvatar = (map, name, cls) => (map[name] && map[name].p ? h("img", { class: "cph " + (cls || ""), src: map[name].p, alt: "" }) : null);
const getHistory = () => getJSON("history.json", true).then(d => d || {});
const getGotw = () => getJSON("gotw.json", true).then(d => d || { items: [] });
const starsText = n => (n ? "\u2605".repeat(n) : "\u2013");
const TYPE_NAME = { overall: "Overall", hs: "High School", tr: "Transfer" };
const KIND_NAME = { HS: "High school", TR: "Transfer", JC: "JUCO" };
const feet = n => (n ? Math.floor(n / 12) + "'" + (n % 12) + '"' : "\u2013");
const winPct = c => { const g = c.w + c.l + c.t; return g ? c.w / g : 0; };
const recStr = (w, l, t) => w + "-" + l + (t ? "-" + t : "");
function schoolCell(id, name) { return id != null && tm(id) ? teamCell(id) : (name || "?"); }

const UPD_LABEL = { W5: "Week 5", W10: "Week 10", CC: "Conference Championships" };
async function pageRecruiting(params) {
  const rd = await getRecruit(season), nd = await getNews(season);
  const hasNsd = !!(rd && rd.classes && Object.keys(rd.classes).length);
  const ups = rd && rd.updates ? ["W5", "W10", "CC"].filter(k => rd.updates[k]) : [];
  const out = [h("h1", null, season + " recruiting")];
  if (!hasNsd && !ups.length) return [...out, h("p", { class: "muted" }, "No Signing Day classes or Recruiting Updates have been recorded for " + season + " yet.")];
  const views = [...ups.map(k => [k, UPD_LABEL[k] + " Recruiting Update"]), ...(hasNsd ? [["nsd", "National Signing Day"]] : [])];
  let view = params.get("view"); if (!views.some(v => v[0] === view)) view = views[views.length - 1][0];   // default: the most recent
  const type = params.get("type") || "overall", tid = params.get("team") || "";
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/recruiting?" + p; };
  const filt = [select(views, view, v => upd("view", v))];
  const left = [];
  if (view !== "nsd") {
    const u = rd.updates[view];
    const withTeams = [...new Set(u.items.map(r => r.t))].filter(id => tm(id)).sort((a, b) => tm(a).school.localeCompare(tm(b).school));
    filt.push(select([["", "All teams"], ...withTeams.map(id => [id, tm(id).school])], tid, v => upd("team", v)));
    const rows = u.items.filter(r => !tid || String(r.t) === tid);
    left.push(h("div", { class: "panel" }, h("h2", null, "Commitments \u2013 as of the " + UPD_LABEL[view] + " Recruiting Update"),
      h("p", { class: "muted" }, rows.length + " commitment" + (rows.length === 1 ? "" : "s") + (tid ? "" : " across " + withTeams.length + " team" + (withTeams.length === 1 ? "" : "s"))),
      rows.length ? dataTable([
        { h: "Team", l: true, v: r => (tm(r.t) ? tm(r.t).school : ""), r: r => teamCell(r.t) },
        { h: "Name", l: true, v: r => r.n, r: r => r.n },
        { h: "Pos", l: true, v: r => posKey(r.pos), r: r => r.pos }, { h: "Stars", v: r => r.st || 0, r: r => h("span", { class: "stars" }, starsText(r.st)) },
        { h: "NAT", v: r => r.nr, r: r => (r.nr ? "#" + r.nr : "\u2013") }, { h: "Pos", v: r => r.pr, r: r => (r.pr ? "#" + r.pr : "\u2013") },
        { h: "State", v: r => r.sr, r: r => (r.sr ? "#" + r.sr : "\u2013") },
        { h: "Type", l: true, v: r => r.k, r: r => (KIND_NAME[r.k] || r.k) + (r.k === "TR" && r.lab ? " (" + r.lab + ")" : "") },
        { h: "Ht", v: r => r.h, r: r => feet(r.h) }, { h: "Wt", v: r => r.w }, { h: "Home", l: true, v: r => r.hs },
      ], rows, 4) : h("p", { class: "muted" }, "No commitments for this team yet."),
      !tid && u.none.filter(id => tm(id)).length ? h("p", { class: "muted" }, "No commitments yet: ", u.none.filter(id => tm(id)).map((id, i) => [i ? ", " : "", tm(id).school])) : null));
  } else {
    const list = rd.rankings[type] || [];
    left.push(h("div", { class: "pills" }, Object.entries(TYPE_NAME).map(([k, l]) => pillLink(l, "#/recruiting?" + new URLSearchParams({ view: "nsd", type: k, team: tid }), k === type))));
    left.push(h("div", { class: "panel" }, h("h2", null, "DNN Recruiting Rankings: " + TYPE_NAME[type]), dataTable([
      { h: "#", v: r => r.rank, r: r => h("b", null, r.rank) },
      { h: "Team", l: true, v: r => (tm(r.t) ? tm(r.t).school : ""), r: r => teamCell(r.t) },
      { h: "Points", v: r => r.pts }, { h: "Signees", v: r => r.n }, { h: "Avg", v: r => r.avg },
      { h: "Best NAT", v: r => r.best, r: r => (r.best ? "#" + r.best : "\u2013") },
      { h: "", l: true, r: r => (rd.classes[String(r.t)] ? h("a", { href: "#/recruiting?" + new URLSearchParams({ view: "nsd", type, team: r.t }) }, "View class") : "") },
    ], list, 0)));
    left.push(h("p", { class: "muted" }, "Rankings compare this dynasty's teams only. NAT is a player's national rank in the game; high school/JUCO recruits and transfers are ranked in separate pools."));
    const cl = tid && rd.classes[tid];
    if (cl) {
      const sb = [5, 4, 3, 2, 1].filter(k => cl.stars[String(k)]).map(k => cl.stars[String(k)] + " \u00d7 " + k + "\u2605").join(" \u00b7 ");
      left.push(h("div", { class: "panel" }, h("h2", null, teamCell(+tid), " \u2013 class of " + season),
        h("p", { class: "muted" }, [cl.total + " signees", sb, cl.hs + " HS, " + cl.jc + " JUCO, " + cl.tr + " transfers"].filter(Boolean).join(" \u00b7 ")),
        dataTable([
          { h: "Name", l: true, v: s => s.n, r: s => s.n },
          { h: "Pos", l: true, v: s => posKey(s.pos), r: s => s.pos }, { h: "Stars", v: s => s.st || 0, r: s => h("span", { class: "stars" }, starsText(s.st)) },
          { h: "NAT", v: s => s.nr, r: s => (s.nr ? "#" + s.nr : "\u2013") }, { h: "Pos", v: s => s.pr, r: s => (s.pr ? "#" + s.pr : "\u2013") },
          { h: "State", v: s => s.sr, r: s => (s.sr ? "#" + s.sr : "\u2013") },
          { h: "Type", l: true, v: s => s.k, r: s => (KIND_NAME[s.k] || s.k) + (s.k === "TR" && s.lab ? " (" + s.lab + ")" : "") },
          { h: "Ht", v: s => s.h, r: s => feet(s.h) }, { h: "Wt", v: s => s.w }, { h: "Home", l: true, v: s => s.hs },
        ], cl.signees, 3)));
    }
  }
  const arts = nd.items.filter(i => i.k === "recruiting_update");
  const side = h("div", { class: "panel" }, h("h2", null, "Recruiting Updates"),
    arts.length ? h("ul", { class: "rul" }, arts.map(a => h("li", null, h("a", { href: "#/news/" + season + "/" + a.id }, a.t), h("div", { class: "muted" }, [a.wl, storyDate(a)].filter(Boolean).join(" \u00b7 ")))))
      : h("p", { class: "muted" }, "No Recruiting Update articles for " + season + " yet."));
  return [...out, h("div", { class: "filters" }, filt), h("div", { class: "cols" }, h("div", null, left), h("div", null, side))];
}

async function pageCoaches() {
  const cd = await getCoaches(), cph = await getCoachPhotos();
  if (!cd.items.length) return [h("h1", null, "Coaches"), h("p", { class: "muted" }, "No coaching records yet.")];
  const teamsOf = c => { const seen = new Map(); for (const s of c.seasons) if (!seen.has(s.sc)) seen.set(s.sc, s); return [...seen.values()]; };
  return [h("h1", null, "Coaches"), h("div", { class: "panel" }, dataTable([
    { h: "Coach", l: true, v: c => c.n, r: c => [cAvatar(cph, c.n, "sm"), h("a", { href: "#/coach/" + encodeURIComponent(c.n) }, c.n), c.cur.length ? " " : "", c.cur.length ? h("span", { class: "badge" }, "active") : null] },
    { h: "Teams", l: true, r: c => teamsOf(c).map(s => h("span", { class: "tl", style: "margin-right:10px" }, schoolCell(s.t, s.sc))) },
    { h: "W-L", v: c => c.w, r: c => recStr(c.w, c.l, c.t) }, { h: "Pct", v: c => winPct(c), r: c => winPct(c).toFixed(3).replace(/^0/, "") },
    { h: "Conf titles", v: c => c.conf.length }, { h: "Natl titles", v: c => c.nat.length },
  ], cd.items, 2, true))];
}
async function pageCoach(name) {
  const cd = await getCoaches(); const c = cd.items.find(x => x.n === name); const cph = await getCoachPhotos();
  if (!c) return h("p", null, "Coach not found.");
  const out = [h("div", { class: "head" }, cAvatar(cph, c.n, "lg"), h("div", null, h("h1", null, c.n), h("div", { class: "muted" }, recStr(c.w, c.l, c.t) + " (" + winPct(c).toFixed(3).replace(/^0/, "") + ")" + (c.cur.length ? " \u00b7 Currently coaching " : ""), c.cur.map(id => teamCell(id)))))];
  const confSeasons = await Promise.all(c.conf.map(x => getSeason(x.s)));  // the conference each title team was in that year
  const confLabel = (x, i) => { const cn = x.t != null && confSeasons[i] && confSeasons[i].conf ? confSeasons[i].conf[String(x.t)] : null; return x.s + " " + x.sc + (cn ? " (" + cn + ")" : ""); };
  const rows = [["Career record", recStr(c.w, c.l, c.t)],
    ["Conference titles", c.conf.length ? c.conf.map(confLabel).join(", ") : "None"],
    ["National titles", c.nat.length ? c.nat.map(x => x.s + " " + x.sc).join(", ") : "None"],
    ["Bowl record", c.bowl[0] + "-" + c.bowl[1]], ["CFP record", c.cfp[0] + "-" + c.cfp[1]],
    ["Best season", c.best ? c.best.s + " " + c.best.sc + " (" + c.best.w + "-" + c.best.l + ")" : "\u2013"],
    ["Worst season", c.worst ? c.worst.s + " " + c.worst.sc + " (" + c.worst.w + "-" + c.worst.l + ")" : "\u2013"]];
  const left = h("div"), right = h("div");
  left.append(h("div", { class: "panel" }, h("h2", null, "Career"), h("dl", { class: "kv" }, rows.map(([k, v]) => [h("dt", null, k), h("dd", null, v)]))));
  left.append(h("div", { class: "panel" }, h("h2", null, "Season by season"), dataTable([
    { h: "Season", l: true, v: s => s.s, r: s => s.s }, { h: "Team", l: true, r: s => schoolCell(s.t, s.sc) }, { h: "Record", v: s => s.w, r: s => s.w + "-" + s.l },
  ], c.seasons, 0, true)));
  if (c.vs.length) right.append(h("div", { class: "panel" }, h("h2", null, "Against other coaches"), dataTable([
    { h: "Coach", l: true, v: x => x.c, r: x => h("a", { href: "#/coach/" + encodeURIComponent(x.c) }, x.c) }, { h: "W", v: x => x.w }, { h: "L", v: x => x.l },
  ], c.vs, 1, true)));
  const feuds = (await getCoachFeuds())[c.n] || [];
  if (feuds.length) right.append(h("div", { class: "panel" }, h("h2", null, "Media feuds"), feuds.map(f => h("div", { class: "feud" },
    h("span", { class: "badge" + (f.x ? " cal" : "") }, f.l), " ", f.s + " \u00b7 ", h("a", { href: "#/coach/" + encodeURIComponent(f.o) }, f.o), tm(f.t) ? [" \u00b7 ", teamCell(f.t)] : null,
    f.a ? [" \u00b7 ", h("a", { href: "#/news/" + f.as + "/" + f.a }, "Read the column")] : null))));
  out.push(h("div", { class: "cols" }, left, right));
  return out;
}

// ---------- pages ----------
// ---------- team colours (taken from the logo, so no extra data needs publishing) ----------
const colorCache = new Map();
function teamColor(id) {
  if (colorCache.has(id)) return colorCache.get(id);
  const t = tm(id);
  const p = new Promise(res => {
    if (!t || !t.logo) return res(null);
    const im = new Image();
    im.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 40;
        const x = c.getContext("2d"); x.drawImage(im, 0, 0, 40, 40);
        const d = x.getImageData(0, 0, 40, 40).data, buckets = new Map();
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 200) continue;
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
          if (!mx || dl / mx < 0.35 || mx < 0.25 || mx > 0.97) continue;
          let hue = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; hue *= 60; if (hue < 0) hue += 360;
          const k = Math.round(hue / 20) % 18, e = buckets.get(k) || { n: 0, h: 0, s: 0 };
          let dd = hue - k * 20; if (dd > 180) dd -= 360; if (dd < -180) dd += 360; e.n++; e.h += dd; e.s += dl / mx; e.k = k; buckets.set(k, e);
        }
        let best = null; for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
        if (!best) return res(null);
        res("hsl(" + ((Math.round(best.k * 20 + best.h / best.n) + 360) % 360) + " " + Math.max(55, Math.min(80, best.s / best.n * 100)).toFixed(0) + "% 36%)");
      } catch (e) { res(null); }
    };
    im.onerror = () => res(null);
    im.src = t.logo;
  });
  colorCache.set(id, p);
  return p;
}
function logoOrInitials(id, cls) {
  const t = tm(id);
  if (t && t.logo) return h("img", { class: cls, src: t.logo, alt: "", loading: "lazy" });
  return h("span", { class: "ph " + cls }, (t ? t.school : "?").split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase());
}

// unplayed slots from an EARLIER week than the latest played game were skipped over, so they are not "upcoming"
function upcomingOf(sd) {
  const mx = sd.games.reduce((m, g) => Math.max(m, g.o), -Infinity);
  return (sd.up || []).filter(g => g.o >= mx);  // same week as the latest played game still counts
}
// ---------- scoreboard strip (top of every page) ----------
let stripKey = null;
// custom position order for sorting: offense, defense, special teams (aliases sort together)
const POS_ORDER = ["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "OL", "LE", "DT", "RE", "DL", "SAM", "MIKE", "WILL", "LB", "CB", "FS", "SS", "S", "K", "P", "LS"];
const POS_ALIAS = { RB: "HB", LEDGE: "LE", REDGE: "RE", MLB: "MIKE", MLBM: "MIKE", OLB: "LB", ROLB: "SAM", LOLB: "WILL", HALFBACK: "HB" };
function posKey(p) {
  const u = String(p || "").trim().toUpperCase(); if (!u) return null;
  const i = POS_ORDER.indexOf(POS_ALIAS[u] || u);
  return i >= 0 ? String(i).padStart(2, "0") : "99" + u;
}
// class order for rosters, oldest first (redshirt years sort with their base year); unknown last
function classRank(c) {
  const u = String(c || "").toLowerCase();
  if (!u) return 9;
  if (/grad/.test(u)) return 0;
  if (/senior|\bsr\b/.test(u)) return 1;
  if (/junior|\bjr\b/.test(u)) return 2;
  if (/sophomore|\bso\b|\bsoph\b/.test(u)) return 3;
  if (/freshman|\bfr\b/.test(u)) return 4;
  return 9;
}
function sbRow(id, score, rank, lose) {
  const t = tm(id);
  return h("div", { class: "tr" + (lose ? " lose" : "") }, logoOrInitials(id, "lg"),
    h("span", { class: "n" }, rank ? h("span", { class: "rk" }, rank) : null, t ? t.short : "TBD"), h("span", { class: "sc" }, score == null ? "" : score));
}
// small print for postseason games: the bowl, the playoff round, or both
function postNote(g) {
  const wk = String(g.wk || ""), round = { CFP1: "CFP First Round", CFPQ: "CFP Quarterfinal", CFPS: "CFP Semifinal", NC: "National Championship", CC: "Conference Championship" }[wk]
    || ((g.po || wk.startsWith("CFP")) ? String(g.wl || "").replace(/\s*\/\s*Bowl Game/i, "") : "");
  if (g.bowl) return round && wk !== "CFP1" ? g.bowl + " \u00b7 " + round.replace(/^CFP /, "") : g.bowl;
  return round;
}
function sbCard(g, up) {
  const sl = streamsByGame.get(g.id);
  const chip = sl && sl.length ? h("a", { class: "w", href: sl[0].u, target: "_blank", rel: "noopener noreferrer", title: "Watch", onclick: e => e.stopPropagation() }, "\u25B6 Watch") : null;
  return h("div", { class: "gc", onclick: () => { location.hash = "#/game/" + season + "/" + g.id; } },
    h("div", { class: "st" }, h("span", null, up ? "Upcoming" : "Final" + (g.ot ? " / OT" : "")), chip),
    sbRow(g.a, up ? null : g.as, g.ar, !up && g.as < g.hs), sbRow(g.h, up ? null : g.hs, g.hr, !up && g.hs < g.as),
    postNote(g) ? h("div", { class: "pn", title: postNote(g) }, postNote(g)) : null);
}
async function renderStrip() {
  const el = document.getElementById("sb"); if (!el) return;
  const sd = await getSeason(season);
  const all = [...sd.games.map(g => [g, false]), ...upcomingOf(sd).map(g => [g, true])].sort((a, b) => a[0].o - b[0].o);
  if (!all.length) { el.hidden = true; return; }
  el.hidden = false;
  const old = el.querySelector(".strip"), keep = old ? old.scrollLeft : 0;
  const strip = h("div", { class: "strip" }); let last = null; const upWl = (all.find(([, u]) => u) || [{}])[0].wl;
  for (const [g, up] of all) {
    if (g.wl !== last) { last = g.wl; strip.append(h("div", { class: "wk" + (g.wl === upWl ? " cur" : "") }, h("small", null, String(season)), h("b", null, g.wl))); }
    strip.append(sbCard(g, up));
  }
  el.replaceChildren(h("div", { class: "wrap sbin" }, h("div", { class: "sbl" }, h("small", null, "Scoreboard"), h("b", null, season === meta.season && meta.week_label ? meta.week_label : String(season))), strip));
  const key = SLUG + ":" + season;
  if (stripKey !== key) { stripKey = key; requestAnimationFrame(() => { const m = strip.querySelector(".wk.cur"); strip.scrollLeft = m ? m.offsetLeft : strip.scrollWidth; }); }
  else requestAnimationFrame(() => { strip.scrollLeft = keep; });
}

// ---------- home page ----------
async function pageHome() {
  const sd = await getSeason(season);
  const news = (await getNews(season)).items.slice().sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  const off = offMsg(sd);
  const out = [];
  const kbn = await getKindBanners();
  // lead story + headlines
  const top = h("div", { class: "hm-top" });
  if (news.length) {
    const lead = news.find(n => n.k === "recap" && n.tm.filter(id => tm(id)).length >= 2) || news[0];
    const lt = lead.tm.filter(id => tm(id)), t1 = lt[0], t2 = lt.length > 1 ? lt[1] : null;
    // card colour: one human team (vs a CPU team) = the whole card in that team's colour with its logo centred;
    // two human teams = the card split down the middle, each half its own colour and logo
    const humans = lt.filter(id => tm(id).human);
    const shown = lead.cb ? [t1] : humans.length >= 2 ? [humans[0], humans[1]] : humans.length === 1 ? [humans[0]] : [t1];
    const split = shown.length === 2;
    const bg = h("div", { class: "bg" });
    // a story tied to no human team uses the banner made for its story type, when there is one
    const kimg = !lead.cb && (humans.length === 0 || lead.k === "coles_corner" || lead.k === "featured") && kbn[lead.k] ? kbn[lead.k] : null;
    if (kimg) bg.style.backgroundImage = "url('" + kimg + "')";
    const wm = (id, pos) => id != null && tm(id).logo ? h("img", { class: "wm " + pos, src: tm(id).logo, alt: "" }) : null;
    top.append(h("a", { class: "lead" + (kimg ? " kb" : ""), href: "#/news/" + season + "/" + lead.id }, bg, lead.cb ? h("img", { class: "cbn", src: lead.cb, alt: lead.cn || "" }) : kimg ? null : wm(shown[0], split ? "hl" : "c"), split && !kimg ? wm(shown[1], "hr") : null, h("div", { class: "shade" }),
      h("div", { class: "in" }, h("span", { class: "pill" }, KIND_LABEL[lead.k] || "Story"), h("div", { class: "ttl" }, lead.t), h("p", null, excerpt(lead.b)),
        h("div", { class: "meta" }, (lead.wl ? lead.wl + ", " : "") + season + "  \u00b7  Read the full story \u2192"))));
    if (!kimg) Promise.all(shown.map(id => teamColor(id))).then(([c1, c2]) => {
      if (split && (c1 || c2)) bg.style.background = "linear-gradient(90deg," + (c1 || c2) + " 0%," + (c1 || c2) + " 50%," + (c2 || c1) + " 50%," + (c2 || c1) + " 100%)";
      else if (c1) bg.style.background = c1;
    });
    const rest = news.filter(n => n !== lead).slice(0, 5);
    top.append(h("div", { class: "panel hm-heads" }, h("h2", { class: "hm" }, "Top headlines", h("a", { href: "#/news" }, "All news \u2192")),
      rest.map(n => { const tt = (n.pt != null && tm(n.pt)) ? n.pt : n.tm.find(id => tm(id)); return h("a", { class: "li", href: "#/news/" + season + "/" + n.id },
        h("span", { class: "dot" }, tt != null ? logoOrInitials(tt, "lg") : kbn[n.k] ? h("img", { class: "kdot", src: kbn[n.k], alt: "" }) : null),
        h("div", null, h("div", { class: "k" }, KIND_LABEL[n.k] || "Story"), h("div", { class: "t" }, n.t), h("div", { class: "m" }, n.wl || ""))); })));
  } else if (off) out.push(h("div", { class: "panel" }, off));
  if (top.children.length) out.push(top);

  const row = h("div", { class: "hm-row" });
  // game to watch: the featured upcoming game, else this season's Game of the Week
  const upc = upcomingOf(sd);
  let wg = null, wkU = [];
  if (upc.length) {
    const o0 = Math.min(...upc.map(g => g.o)); wkU = upc.filter(g => g.o === o0);
    wg = wkU.find(g => tm(g.a) && tm(g.h) && tm(g.a).human && tm(g.h).human) || wkU.find(g => g.ar || g.hr) || wkU[0];
  }
  if (wg) {
    const mkt = id => h("div", { class: "tm2" }, logoOrInitials(id, "big"), tm(id) ? tm(id).short : "TBD");
    const sl = streamsByGame.get(wg.id);
    const also = wkU.filter(g => g !== wg).slice(0, 5);
    row.append(h("div", { class: "panel" }, h("h2", { class: "hm" }, "\u2B50 Game to watch", h("a", { href: "#/schedule" }, "Schedule \u2192")),
      h("div", { class: "vs2" }, mkt(wg.a), h("span", { class: "muted" }, "at"), mkt(wg.h)),
      h("div", { class: "ctr muted" }, wg.wl + ", " + season),
      h("div", { class: "ctr" }, sl && sl.length ? h("a", { class: "btn alt", href: sl[0].u, target: "_blank", rel: "noopener noreferrer" }, "\u25B6 Watch live") : h("a", { class: "btn", href: "#/game/" + season + "/" + wg.id }, "Matchup details")),
      also.length ? h("div", { class: "sub" }, "Also this week") : null,
      also.map(g => h("a", { class: "li sm", href: "#/game/" + season + "/" + g.id }, h("span", { class: "dot" }, logoOrInitials((tm(g.h) && tm(g.h).human && !(tm(g.a) && tm(g.a).human)) ? g.h : g.a, "lg")),
        h("div", { class: "t" }, tm(g.a) ? tm(g.a).short : "TBD", " ", h("span", { class: "muted" }, "at"), " ", tm(g.h) ? tm(g.h).short : "TBD"),
        streamsByGame.has(g.id) ? h("span", { class: "pill live" }, "\u25B6 Watch") : null))));
  } else {
    const gt = (await getGotw()).items.filter(x => x.s === season && tm(x.h) && tm(x.a)).sort((a, b) => a.o - b.o).pop();
    if (gt) {
      const gg = gt.g ? sd.games.find(x => x.id === gt.g) : null;
      row.append(h("div", { class: "panel" }, h("h2", { class: "hm" }, "\u2B50 Game of the Week"), h("p", { class: "muted" }, gt.wl + ", " + season),
        gg ? gameLine(gg) : h("div", { class: "gl" }, teamCell(gt.a, { short: true }), h("span", { class: "muted" }, "at"), teamCell(gt.h, { short: true }))));
    }
  }
  // power rankings with movement
  const pp = powerPanel(true, sd); if (pp) row.append(pp);
  // latest results
  const wks = weekChoices(sd.games);
  if (wks.length) {
    const last = wks[wks.length - 1];
    row.append(h("div", { class: "panel" }, h("h2", { class: "hm" }, "Latest results"), h("p", { class: "muted", style: "margin:0 0 6px" }, last.wl),
      sd.games.filter(g => g.wk === last.wk).map(g => gameLine(g))));
  }
  if (row.children.length) out.push(row);

  // standings: overall record first, then conference record
  const srows = Object.entries(sd.standings).flatMap(([c, rows]) => rows.map(r => ({ ...r, c })));
  if (srows.length) {
    const wp = r => (r.w + r.l ? r.w / (r.w + r.l) : 0);
    out.push(h("div", { class: "panel" }, h("h2", { class: "hm" }, "Standings"), dataTable([
      { h: "Team", l: true, v: r => tm(r.team_id) ? tm(r.team_id).school : "", r: r => teamCell(r.team_id) },
      { h: "Overall", v: r => wp(r) * 1000 + r.w, r: r => h("b", null, rec(r.w, r.l)) },
      { h: "Conf", v: r => (r.cw + r.cl ? r.cw / (r.cw + r.cl) : 0), r: r => rec(r.cw, r.cl) },
      { h: "PF", v: r => r.pf }, { h: "PA", v: r => r.pa }, { h: "Streak", r: r => r.streak },
      { h: "Conference", l: true, v: r => r.c, r: r => h("span", { class: "muted" }, r.c) },
    ], srows, 1, true)));
  } else if (!news.length && off) { /* offseason message already shown */ }
  else if (!news.length) out.push(h("div", { class: "panel" }, "No games have been played in " + season + " yet."));
  if (!out.length) out.push(h("div", { class: "panel" }, off || "Nothing to show for " + season + " yet."));
  return out;
}
const WATCH_STYLE = "margin-left:8px";
function watchLinks(gid) {
  const sl = streamsByGame.get(gid) || []; if (!sl.length) return [];
  const seen = new Set(), dup = new Set(); for (const x of sl) { if (seen.has(x.svc)) dup.add(x.svc); seen.add(x.svc); }
  return sl.map(x => h("a", { href: x.u, target: "_blank", rel: "noopener noreferrer", style: WATCH_STYLE, title: "Watch" + (x.by ? " \u00b7 " + x.by : "") },
    "\u25B6 " + (sl.length === 1 ? "Watch" : (SVC_NAME[x.svc] || "Watch") + (dup.has(x.svc) && x.by ? " (" + x.by + ")" : ""))));
}
function watchPanel(sl) {
  return h("div", { class: "panel" }, h("h2", null, "\u25B6 Watch"), sl.map(x => h("div", { class: "gl rl" },
    h("a", { href: x.u, target: "_blank", rel: "noopener noreferrer" }, "Watch on " + (SVC_NAME[x.svc] || "stream")),
    x.d > 0 ? h("span", { class: "muted" }, Math.floor(x.d / 3600) + ":" + String(Math.floor(x.d % 3600 / 60)).padStart(2, "0") + " long") : null,
    x.by ? h("span", { class: "muted" }, x.by) : null, x.t && tm(x.t) ? teamCell(x.t, { short: true }) : null)));
}
function upLine(g) {
  return h("div", { class: "gl rl" }, teamCell(g.a, { short: true }), h("span", { class: "muted" }, "at"), teamCell(g.h, { short: true }),
    ...watchLinks(g.id), h("a", { href: "#/game/" + season + "/" + g.id, style: WATCH_STYLE }, "matchup"));
}
function gameLine(g) {
  return h("div", { class: "gl" }, teamCell(g.a, { short: true, rank: g.ar }), h("b", null, g.as), h("span", { class: "muted" }, "at"),
    teamCell(g.h, { short: true, rank: g.hr }), h("b", null, g.hs), streamsByGame.has(g.id) ? h("span", { class: "muted" }, "\u25B6") : null, h("a", { href: "#/game/" + season + "/" + g.id }, "box score"));
}

// Team page: a panel whose table is too wide for its column (so it would scroll sideways) moves to a full-width row below.
function fitPanels(cols, wide) {
  if (!cols.isConnected || window.innerWidth <= 820) return;
  const over = [...cols.querySelectorAll(".panel[data-ord]")].filter(p => { const s = p.querySelector(".scroll"); return s && s.scrollWidth > s.clientWidth + 1; });
  over.sort((a, b) => a.dataset.ord - b.dataset.ord);
  for (const p of over) wide.append(p);
}
async function pageTeams() {
  const sd = await getSeason(season); const cph = await getCoachPhotos();
  const recs = new Map(); for (const rows of Object.values(sd.standings)) for (const r of rows) recs.set(r.team_id, r);
  const list = [...teams.values()].filter(t => t.human).sort((a, b) => (a.vacant - b.vacant) || a.school.localeCompare(b.school));
  return [h("h1", null, "Teams"), h("div", { class: "grid" }, list.map(t => {
    const r = recs.get(t.id);
    return h("a", { class: "card", href: "#/team/" + t.id }, t.logo ? h("img", { class: "logo", src: t.logo, alt: "" }) : null,
      h("div", null, h("strong", null, t.school), h("div", { class: "muted" }, cAvatar(cph, sd.coaches[t.id] || t.coach, "sm"), (sd.coaches[t.id] || t.coach || "No coach") + (r ? " \u00b7 " + rec(r.w, r.l) : ""))));
  })), await ratingsPanel()].filter(Boolean);
}

async function ratingsPanel() {
  const rd = await getRatings(); if (!rd || !rd.items.length) return null;
  const rows = rd.items.filter(r => teams.get(r.t) && Number(r.s) === Number(season));
  if (!rows.length) return null;
  return h("div", { class: "panel" }, h("h2", null, season + " team ratings"), dataTable([
    { h: "Team", l: true, v: r => teams.get(r.t).school, r: r => h("a", { href: "#/team/" + r.t }, teams.get(r.t).school) },
    { h: "OVR", v: r => r.o, r: r => String(r.o) }, { h: "OFF", v: r => r.f, r: r => String(r.f) }, { h: "DEF", v: r => r.d, r: r => String(r.d) }], rows, 1, true));
}

async function pageTeam(id) {
  const t = tm(id); if (!t || !t.human) return h("p", null, "Team not found.");
  const sd = await getSeason(season);
  const [st, ros] = await Promise.all([getStats(season), getRoster(season)]); const cph = await getCoachPhotos();
  let r = null; for (const rows of Object.values(sd.standings)) for (const x of rows) if (x.team_id === id) r = x;
  const rtd = await getRatings(); const rtm = rtd && rtd.items.find(x => x.t === id && Number(x.s) === Number(season));
  const head = h("div", { class: "head" }, t.logo ? h("img", { class: "logo lg", src: t.logo, alt: "" }) : null,
    h("div", null, h("h1", null, t.school, rtm ? h("span", { class: "trt", title: "Team ratings for the " + season + " season" }, "Ovr " + rtm.o + " Off " + rtm.f + " Def " + rtm.d) : null), h("div", { class: "muted" }, [sd.conf[id] || t.conf || "", sd.coaches[id] || t.coach ? " \u00b7 Coach " + (sd.coaches[id] || t.coach) : "", r ? " \u00b7 " + rec(r.w, r.l) + (r.cw + r.cl ? " (" + rec(r.cw, r.cl) + " conf)" : "") : "", season === meta.season && t.rank ? " \u00b7 Ranked #" + t.rank : ""].join(""))),
    cAvatar(cph, sd.coaches[id] || t.coach, "lg r"));
  const games = sd.games.filter(g => g.h === id || g.a === id);
  const schedRows = [...sd.games, ...(sd.up || [])].filter(g => g.h === id || g.a === id).sort((a, b) => a.o - b.o);
  const sched = h("div", { class: "panel" }, h("h2", null, season + " schedule"), schedRows.length ? dataTable([
    { h: "Week", l: true, r: g => g.wl }, { h: "Opponent", l: true, r: g => { const s = sideOf(g, id); return [s.home ? "vs " : "at ", teamCell(s.opp, { rank: s.oppRank })]; } },
    { h: "Result", l: true, r: g => { if (g.up) return [h("a", { href: "#/game/" + season + "/" + g.id }, "Upcoming"), ...watchLinks(g.id)]; const s = sideOf(g, id); const w = s.mine > s.theirs; return [h("a", { href: "#/game/" + season + "/" + g.id }, h("span", { class: w ? "W" : "L" }, w ? "W " : "L "), s.mine + "-" + s.theirs), ...watchLinks(g.id)]; } },
    { h: "", l: true, r: g => gameNote(g) },
  ], schedRows, undefined, undefined, hvhCls) : h("p", { class: "muted" }, offMsg(sd) || "No games yet."));
  const pl = ros.filter(p => p.t === id).sort((a, b) => (posKey(a.pos) || "zz").localeCompare(posKey(b.pos) || "zz") || classRank(a.cls) - classRank(b.cls) || String(a.name || "").localeCompare(String(b.name || "")));
  const roster = h("div", { class: "panel" }, h("h2", null, season + " roster"), pl.length ? dataTable([
    { h: "Player", l: true, v: p => p.name, r: p => h("a", { href: "#/player/" + encodeURIComponent(p.pk) }, p.name) },
    { h: "Pos", l: true, v: p => posKey(p.pos), r: p => p.pos || "" }, { h: "Class", l: true, v: p => p.cls || "" },
    { h: "Ht", v: p => p.h, r: p => (p.h ? Math.floor(p.h / 12) + "'" + (p.h % 12) + '"' : "\u2013") }, { h: "Wt", v: p => p.w },
    { h: "State", l: true, v: p => p.st || "" },
  ], pl) : h("p", { class: "muted" }, offMsg(sd, "the roster") || "No roster on file."));
  const leaders = h("div", { class: "panel" }, h("h2", null, "Team leaders"));
  for (const [cat, label] of CATS) {
    const rows = st.entries.filter(e => e.cat === cat && e.team_id === id);
    if (!rows.length) continue;
    const key = DEFSORT[cat]; const cols = statCols(cat, rows, e => e.t, true);
    const si = cols.findIndex(c => c.h === key);
    leaders.append(h("h3", null, label), dataTable([{ h: "Player", l: true, v: e => e.name, r: e => h("a", { href: "#/player/" + encodeURIComponent(e.pk) }, e.name) }, { h: "GP", v: e => e.games }, ...cols], rows, si + 2, true));
  }
  if (leaders.children.length === 1) leaders.append(h("p", { class: "muted" }, offMsg(sd, "stats") || "No stats recorded yet."));
  // history across seasons
  const hist = [];
  for (const y of yearsOptions()) {
    const d = await getSeason(y); let x = null;
    for (const rows of Object.values(d.standings)) for (const q of rows) if (q.team_id === id) x = q;
    if (x) hist.push({ y, x, c: d.coaches[id] || "", conf: d.conf[id] || "" });
  }
  const hlines = ((await getHistory())[String(id)] || []);
  const history = h("div", { class: "panel" }, h("h2", null, "Season by season"), hist.length ? dataTable([
    { h: "Season", l: true, v: q => q.y, r: q => h("a", { href: "#/team/" + id, onclick: e => { e.preventDefault(); setSeason(q.y); route(); } }, q.y) },
    { h: "Record", r: q => rec(q.x.w, q.x.l) }, { h: "Conf", r: q => rec(q.x.cw, q.x.cl) }, { h: "Conference", l: true, r: q => q.conf }, { h: "Coach", l: true, r: q => (q.c ? h("a", { href: "#/coach/" + encodeURIComponent(q.c) }, q.c) : "") },
    { h: "Postseason", l: true, r: q => { const z = hlines.find(x => x.s === q.y); return z ? (z.ps || z.cf || "") : ""; } },
  ], hist, 0, true) : h("p", { class: "muted" }, "No games on record."));
  const [recAll, rivAll] = await Promise.all([getRecords(), getRivals()]);
  const rcd = await getRecruit(season); const rcl = rcd && rcd.classes[String(id)];
  const rcrow = rcl && rcd.rankings.overall.find(x => x.t === id);
  const trecr = rcl ? h("div", { class: "panel" }, h("h2", null, season + " recruiting class"), h("p", null, (rcrow ? "#" + rcrow.rank + " of " + rcd.rankings.overall.length + " in the DNN Recruiting Rankings \u00b7 " : "") + rcl.total + " signees"), h("p", { class: "muted" }, [5, 4, 3, 2, 1].filter(k => rcl.stars[String(k)]).map(k => rcl.stars[String(k)] + " \u00d7 " + k + "\u2605").join(" \u00b7 ")), h("p", null, h("a", { href: "#/recruiting?team=" + id }, "Full class \u2192"))) : null;
  const trec = (recAll.teams[String(id)] || []);
  const trecs = trec.length ? h("div", { class: "panel" }, h("h2", null, "School records"), compactRecords(trec), h("p", null, h("a", { href: "#/records?team=" + id }, "Full record book \u2192"))) : null;
  const trivs = rivAll.items.filter(r => (r.a === id || r.b === id) && tm(r.a) && tm(r.b));
  const trivP = trivs.length ? h("div", { class: "panel" }, h("h2", null, "Rivalries"), trivs.map(r => { const o = r.a === id ? r.b : r.a; const mine = r.a === id ? r.aw : r.bw, theirs = r.a === id ? r.bw : r.aw; return h("div", { class: "gl rl" }, teamCell(o, { short: true }), h("b", null, mine + "-" + theirs + (r.ties ? "-" + r.ties : "")), r.label ? h("span", { class: "badge " + (r.label === "rivalry" ? "rv" : "dv") }, r.label) : null, r.trophy ? h("span", { class: "muted" }, "\uD83C\uDFC6 " + r.trophy.name) : null); }), h("p", null, h("a", { href: "#/rivalries" }, "All rivalries \u2192"))) : null;
  const tstories = (await getNews(season)).items.filter(i => i.tm.includes(id));
  const tnews = h("div", { class: "panel" }, h("h2", null, "Team news"));
  if (!tstories.length) tnews.append(h("p", { class: "muted" }, "No stories about " + t.school + " yet for " + season + "."));
  else {
    let shown = 0;
    const more = h("button", { class: "more", onclick: () => drawNews() }, "Show more");
    const drawNews = () => { for (const it of tstories.slice(shown, shown + 10)) tnews.insertBefore(storyRow(it, season), more); shown = Math.min(tstories.length, shown + 10); more.hidden = shown >= tstories.length; };
    tnews.append(more); drawNews();
  }
  for (const [p, o] of [[roster, 1], [leaders, 2], [sched, 3], [trecs, 4], [history, 5]]) if (p) p.dataset.ord = o;
  const taAll = await taCombine([season]); const taMine = taAll.get(id);
  const taPanel = taMine ? h("div", { class: "panel" }, h("h2", null, season + " team averages"), dataTable([
    { h: "Per game (" + taMine.gp + " game" + (taMine.gp === 1 ? "" : "s") + ")", l: true, r: x => x.label },
    { h: "Avg", r: x => fmt(x.v) }, { h: "Rank", r: x => (x.rk ? "#" + x.rk[0] + " of " + x.rk[1] : "\u2013") }],
    TA_KEYS.map(([k, label]) => ({ label: label.replace("Opp ", "Allowed: "), v: taMine.v[k], rk: taRank(taAll, id, k) }))),
    h("p", { class: "muted" }, "Ranks are among the dynasty's human teams; for the Allowed lines lower is better. Yard averages use only the games with a saved box score.")) : null;
  const lead = leaders.children.length > 1 ? leaders : null;
  [sched, tnews, taPanel, roster, lead, trecr, trivP, trecs, history].forEach((p, i) => { if (p) p.style.order = i + 1; });   // phone: one column, news right after the schedule
  const cols = h("div", { class: "cols tp" }, h("div", null, sched, taPanel, roster, lead), h("div", null, tnews, trecr, trivP, trecs, history));
  const wide = h("div", { class: "wide" });
  setTimeout(() => fitPanels(cols, wide), 0);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitPanels(cols, wide));
  return [head, cols, wide];
}

async function pageSchedule(params) {
  const sd = await getSeason(season);
  const wk = params.get("week") || "all", tid = params.get("team") || "all", hv = params.get("hvh") === "1";
  const allG = [...sd.games, ...(sd.up || [])].sort((a, b) => a.o - b.o);
  const wks = weekChoices(allG);
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/schedule?" + p; };
  const hs = [...teams.values()].filter(t => t.human).sort((a, b) => a.school.localeCompare(b.school));
  const filters = h("div", { class: "filters" }, select([["all", "All weeks"], ...wks.map(w => [w.wk, w.wl])], wk, v => upd("week", v)),
    select([["all", "All teams"], ...hs.map(t => [t.id, t.school])], tid, v => upd("team", v)),
    h("label", { class: "hvhf" }, h("input", { type: "checkbox", checked: hv, onchange: e => upd("hvh", e.target.checked ? "1" : "0") }), " Human vs Human only"));
  const games = allG.filter(g => (wk === "all" || g.wk === wk) && (tid === "all" || String(g.h) === tid || String(g.a) === tid) && (!hv || isHvH(g)));
  return [h("h1", null, season + " schedule"), filters, games.length ? h("div", { class: "panel" }, dataTable([
    { h: "Week", l: true, v: g => g.o, r: g => g.wl }, { h: "Away", l: true, r: g => teamCell(g.a, { rank: g.ar }) }, { h: "", v: g => g.as, r: g => g.up ? h("span", { class: "muted" }, "\u2013") : h("b", null, g.as) },
    { h: "Home", l: true, r: g => teamCell(g.h, { rank: g.hr }) }, { h: "", v: g => g.hs, r: g => g.up ? h("span", { class: "muted" }, "\u2013") : h("b", null, g.hs) },
    { h: "", l: true, r: g => g.up ? ["Upcoming", gameNote(g) ? " \u00b7 " + gameNote(g) : ""] : gameNote(g) }, { h: "", l: true, r: g => [h("a", { href: "#/game/" + season + "/" + g.id }, g.up ? "matchup" : "box score"), ...watchLinks(g.id)] },
  ], games, 0, undefined, hvhCls)) : h("p", { class: "muted" }, offMsg(sd) || "No games match.")];
}

async function pageGame(s, gid) {
  const sd = await getSeason(+s); const g = String(gid).startsWith("u") ? (sd.up || []).find(x => x.id === String(gid)) : sd.games.find(x => x.id === +gid);
  if (!g) return h("p", null, "Game not found.");
  if (g.up) {
    const o = [h("p", { class: "muted" }, g.wl + ", " + s + " \u00b7 Not played yet" + (gameNote(g) ? " \u00b7 " + gameNote(g) : "")),
      h("div", { class: "panel score" }, h("div", null, teamCell(g.a)), h("div", { class: "big" }, "at"), h("div", null, teamCell(g.h)))];
    const slu = streamsByGame.get(g.id) || []; if (slu.length) o.push(watchPanel(slu));
    // the bot's preview (and prediction) for this matchup, if it has written one
    const same = i => (i.k === "preview" || i.k === "prediction") && String(i.wk) === String(g.wk) && i.tm.length === 2 && i.tm.includes(g.a) && i.tm.includes(g.h);
    for (const it of (await getNews(+s)).items.filter(same).sort((a, b) => (a.k === "preview" ? 0 : 1) - (b.k === "preview" ? 0 : 1))) {
      o.push(h("div", { class: "panel article" }, h("div", { class: "meta" }, h("span", { class: "badge" }, KIND_LABEL[it.k] || "Preview")),
        h("h2", null, it.t), renderStory(it), h("p", null, h("a", { href: "#/news/" + s + "/" + it.id }, "Open in News \u2192"))));
    }
    return o;
  }
  const st = await getStats(+s);
  const out = [h("p", { class: "muted" }, g.wl + ", " + s + (gameNote(g) ? " \u00b7 " + gameNote(g) : ""))];
  out.push(h("div", { class: "panel score" }, h("div", null, teamCell(g.a, { rank: g.ar })), h("div", { class: "big" }, g.as + " \u2013 " + g.hs), h("div", null, teamCell(g.h, { rank: g.hr }))));
  if (g.ls) {
    const n = g.ls.home.length; const cols = ["1", "2", "3", "4"]; for (let i = 4; i < n; i++) cols.push(n === 5 ? "OT" : "OT" + (i - 3));
    const row = (id, arr, tot) => h("tr", null, h("td", { class: "l" }, teamCell(id, { short: true })), arr.map(x => h("td", null, x)), h("td", null, h("b", null, tot)));
    out.push(h("div", { class: "panel scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", { class: "l nosort" }, ""), cols.map(c => h("th", { class: "nosort" }, c)), h("th", { class: "nosort" }, "T"))),
      h("tbody", null, row(g.a, g.ls.away, g.as), row(g.h, g.ls.home, g.hs)))));
  }
  try {
    const pk = (await getPreds()).items.find(x => x.g === g.id);
    if (pk && pk.ok != null) out.push(h("div", { class: "panel" }, "Cole Bratcher picked ", teamCell(pk.p, { short: true }), ": ",
      h("span", { class: pk.ok ? "W" : "L" }, pk.ok ? "\u2713 Right" : "\u2717 Wrong"), " \u00b7 ", h("a", { href: "#/news/" + pk.s + "/r" + pk.i }, "Read the pick"), " \u00b7 ", h("a", { href: "#/predictions" }, "All picks")));
  } catch (e) { console.error(e); }
  const box = st.box[g.id] || [];
  if (!box.length) out.push(h("p", { class: "muted" }, "No player stats for this game."));
  for (const tid of [g.a, g.h]) {
    const rows = box.filter(b => b.t === tid); if (!rows.length) continue;
    const p = h("div", { class: "panel" }, h("h2", null, teamCell(tid)));
    for (const [cat, label] of CATS) {
      const cr = rows.filter(b => b.c === cat); if (!cr.length) continue;
      p.append(h("h3", null, label), dataTable([{ h: "Player", l: true, v: b => b.n, r: b => h("a", { href: "#/player/" + encodeURIComponent(b.pk) }, b.n) }, ...statCols(cat, cr, b => b.s, false)], cr));
    }
    out.push(p);
  }
  const sl = streamsByGame.get(g.id) || [];
  if (sl.length) out.push(watchPanel(sl));
  const rel = relatedPanel("Related stories", (await getNews(+s)).items.filter(i => i.g === g.id), +s);
  if (rel) out.push(rel);
  return out;
}

// ---------- team averages (per game) ----------
const TA_KEYS = [["ppg", "Pts/G"], ["ypg", "Yds/G"], ["pass_ypg", "Pass Yds/G"], ["rush_ypg", "Rush Yds/G"],
  ["opp_ppg", "Opp Pts/G"], ["opp_ypg", "Opp Yds/G"], ["opp_pass_ypg", "Opp Pass Yds/G"], ["opp_rush_ypg", "Opp Rush Yds/G"]];
const TA_LOW = new Set(["opp_ppg", "opp_ypg", "opp_pass_ypg", "opp_rush_ypg"]);
// {team id: {gp, v: {key: average|null}}} for the given seasons; several seasons are weighted by the games each average used
async function taCombine(years) {
  const acc = new Map();
  for (const y of years) {
    const sd = await getSeason(y);
    for (const [tid, e] of Object.entries(sd.ta || {})) {
      const a = acc.get(+tid) || { gp: 0, sum: {}, n: {} }; acc.set(+tid, a); a.gp += e.gp;
      for (const [k] of TA_KEYS) if (e.v[k] != null && e.n[k]) { a.sum[k] = (a.sum[k] || 0) + e.v[k] * e.n[k]; a.n[k] = (a.n[k] || 0) + e.n[k]; }
    }
  }
  const out = new Map();
  for (const [tid, a] of acc) { const v = {}; for (const [k] of TA_KEYS) v[k] = a.n[k] ? a.sum[k] / a.n[k] : null; out.set(tid, { gp: a.gp, v, n: a.n }); }
  return out;
}
function taRank(all, tid, k) {
  const have = [...all.entries()].filter(([, e]) => e.v[k] != null); if (!have.length || !all.get(tid) || all.get(tid).v[k] == null) return null;
  const mine = all.get(tid).v[k];
  const better = have.filter(([, e]) => (TA_LOW.has(k) ? e.v[k] < mine : e.v[k] > mine)).length;
  return [better + 1, have.length];
}
async function pageTeamAverages(params) {
  const scope = params.get("scope") || "season";
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/stats?" + p; };
  const all = await taCombine(scope === "career" ? yearsOptions() : [season]);
  const head = [h("h1", null, "Team stats"),
    h("div", { class: "pills" }, [...CATS.map(([c, l]) => pillLink(l, "#/stats?" + new URLSearchParams({ cat: c, scope }), false)), pillLink("Team", "#/stats?" + new URLSearchParams({ cat: "team", scope }), true), pillLink("Records", "#/records", false), pillLink("NIL", "#/nil", false)]),
    h("div", { class: "filters" }, select([["season", season + " season"], ["career", "Career (all seasons)"]], scope, v => upd("scope", v)))];
  const rows = [...all.entries()].filter(([id]) => tm(id)).map(([id, e]) => ({ id, ...e }));
  if (!rows.length) return [...head, h("p", { class: "muted" }, offMsg(await getSeason(season)) || "No team stats recorded for this selection.")];
  const cols = [{ h: "Team", l: true, v: r => tm(r.id).short, r: r => teamCell(r.id, { short: true }) }, { h: "GP", v: r => r.gp },
    ...TA_KEYS.map(([k, label]) => ({ h: label, v: r => r.v[k] }))];
  return [...head, h("div", { class: "panel" }, dataTable(cols, rows, 2, true)),
    h("p", { class: "muted" }, "Points come from every game. Yard averages use only the games with a saved box score (an FCS opponent's is never saved). Opp = allowed by the defense.")];
}

async function pageStats(params) {
  const cat = params.get("cat") || "passing", scope = params.get("scope") || "season", tid = params.get("team") || "all", wk = params.get("week") || "all";
  if (cat === "team") return pageTeamAverages(params);
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/stats?" + p; };
  const seasonsList = scope === "career" ? yearsOptions() : [season];
  const sd0 = await getSeason(season);
  const map = new Map();
  for (const y of seasonsList) {
    const [st, sd] = await Promise.all([getStats(y), getSeason(y)]);
    const weekOf = new Map(sd.games.map(g => [g.id, g.wk]));
    for (const e of st.entries) {
      if (e.cat !== cat || (tid !== "all" && String(e.team_id) !== tid)) continue;
      let t = e.t, gp = e.games;
      if (scope === "season" && wk !== "all") {
        const logs = e.log.filter(l => weekOf.get(l[0]) === wk); if (!logs.length) continue;
        t = sumStats(logs.map(l => l[1])); gp = new Set(logs.map(l => l[0])).size;
      }
      const key = e.pk + "|" + e.team_id; let a = map.get(key);
      if (!a) { a = { pk: e.pk, name: e.name, team_id: e.team_id, gp: 0, parts: [], season: y }; map.set(key, a); }
      a.parts.push(t); a.gp += gp; if (y >= a.season) { a.name = e.name; a.season = y; }
    }
  }
  const rows = [...map.values()].map(a => ({ ...a, t: sumStats(a.parts) }));
  const hs = [...teams.values()].filter(t => t.human).sort((a, b) => a.school.localeCompare(b.school));
  const wks = weekChoices(sd0.games);
  const head = [h("h1", null, "Stat leaders"),
    h("div", { class: "pills" }, [...CATS.map(([c, l]) => pillLink(l, "#/stats?" + new URLSearchParams({ cat: c, scope, team: tid, week: wk }), c === cat)), pillLink("Team", "#/stats?" + new URLSearchParams({ cat: "team", scope }), false), pillLink("Records", "#/records", false), pillLink("NIL", "#/nil", false)]),
    h("div", { class: "filters" }, select([["season", season + " season"], ["career", "Career (all seasons)"]], scope, v => upd("scope", v)),
      select([["all", "All teams"], ...hs.map(t => [t.id, t.school])], tid, v => upd("team", v)),
      scope === "season" ? select([["all", "Whole season"], ...wks.map(w => [w.wk, w.wl])], wk, v => upd("week", v)) : null)];
  if (!rows.length) return [...head, h("p", { class: "muted" }, offMsg(sd0, "stats") || "No stats recorded for this selection.")];
  const cols = statCols(cat, rows, r => r.t, true);
  const si = cols.findIndex(c => c.h === DEFSORT[cat]);
  return [...head, h("div", { class: "panel" }, dataTable([
    { h: "Player", l: true, v: r => r.name, r: r => h("a", { href: "#/player/" + encodeURIComponent(r.pk) }, r.name) },
    { h: "Team", l: true, v: r => tm(r.team_id) ? tm(r.team_id).short : "", r: r => teamCell(r.team_id, { short: true }) }, { h: "GP", v: r => r.gp }, ...cols,
  ], rows, si + 3, true))];
}

async function pagePlayer(pk) {
  const per = [];
  for (const y of yearsOptions()) { const st = await getStats(y); per.push([y, st.entries.filter(e => e.pk === pk)]); }
  let info = null, infoYear = 0;
  for (const y of yearsOptions()) { const ros = await getRoster(y); const p = ros.find(x => x.pk === pk); if (p && y >= infoYear) { info = p; infoYear = y; } }
  const all = per.flatMap(([, e]) => e);
  if (!info && !all.length) return h("p", null, "Player not found.");
  const latest = all.length ? all.slice().sort((a, b) => b.season - a.season)[0] : null;
  const name = info ? info.name : latest.name, teamId = info ? info.t : latest.team_id;
  const bits = info ? [info.pos, info.cls, info.h ? Math.floor(info.h / 12) + "'" + (info.h % 12) + '"' : "", info.w ? info.w + " lbs" : "", info.st].filter(Boolean).join(" \u00b7 ") : "";
  const out = [h("div", { class: "head" }, tm(teamId) && tm(teamId).logo ? h("img", { class: "logo lg", src: tm(teamId).logo, alt: "" }) : null,
    h("div", null, h("h1", null, name), h("div", { class: "muted" }, teamCell(teamId), bits ? " \u00b7 " + bits : "")))];
  if (!all.length) out.push(h("p", { class: "muted" }, "No game stats yet."));
  for (const [cat, label] of CATS) {
    const rows = []; let any = false;
    for (const [y, es] of per) { const e = es.find(x => x.cat === cat); if (e) { rows.push({ y, gp: e.games, t: e.t, log: e.log }); any = true; } }
    if (!any) continue;
    const career = { y: "Career", gp: rows.reduce((s, r) => s + r.gp, 0), t: sumStats(rows.map(r => r.t)) };
    const cols = statCols(cat, [...rows, career], r => r.t, true);
    const panel = h("div", { class: "panel" }, h("h2", null, label), dataTable([{ h: "Season", l: true, r: r => r.y }, { h: "GP", v: r => r.gp }, ...cols], [...rows, career]));
    const cur = rows.find(r => r.y === season) || rows[rows.length - 1];
    if (cur && cur.log) {
      const sd = await getSeason(cur.y); const gm = new Map(sd.games.map(g => [g.id, g]));
      const lg = cur.log.map(([gid, s]) => ({ g: gm.get(gid), s })).filter(x => x.g);
      panel.append(h("h3", null, cur.y + " game log"), dataTable([
        { h: "Week", l: true, v: x => x.g.o, r: x => x.g.wl },
        { h: "Opponent", l: true, r: x => { const sd2 = sideOf(x.g, teamId); return [sd2.home ? "vs " : "at ", teamCell(sd2.opp, { short: true })]; } },
        { h: "Result", l: true, r: x => { const sd2 = sideOf(x.g, teamId); const w = sd2.mine > sd2.theirs; return h("a", { href: "#/game/" + cur.y + "/" + x.g.id }, h("span", { class: w ? "W" : "L" }, w ? "W " : "L "), sd2.mine + "-" + sd2.theirs); } },
        ...statCols(cat, lg, x => x.s, false),
      ], lg, 0));
    }
    out.push(panel);
  }
  return out;
}

// ---------- Cole Bratcher's picks ----------
const getPreds = () => getJSON("predictions.json", true).then(d => d || { items: [] });
const predPct = (w, l) => (w + l) ? (100 * w / (w + l)).toFixed(1) + "%" : "\u2013";
function predStreak(done) {
  if (!done.length) return "\u2013";
  const last = done[done.length - 1].ok; let n = 0;
  for (let i = done.length - 1; i >= 0 && done[i].ok === last; i--) n++;
  return (last ? "Won " : "Lost ") + n + " straight";
}
function predMiss(x) {   // how far the predicted margin was from the real one, from the picked team's side
  if (x.ok == null) return null;
  const pickHome = x.p === x.h;
  const pm = pickHome ? x.ph - x.pa : x.pa - x.ph, am = pickHome ? x.hs - x.as : x.as - x.hs;
  return Math.abs(pm - am);
}
async function pagePredictions(params) {
  const all = (await getPreds()).items;
  const out = [h("h1", null, "Cole Bratcher's picks")];
  if (!all.length) { out.push(h("p", { class: "muted" }, "Cole hasn't made a prediction yet.")); return out; }
  out.push(h("p", { class: "muted" }, "Every pick Cole has made on a human-vs-human game, scored once the game is played. A pick is right when the team he picked won."));
  const seasons = [...new Set(all.map(x => x.s))].sort((a, b) => b - a);
  const sel = params.get("season") || "all";
  const items = sel === "all" ? all : all.filter(x => String(x.s) === sel);
  const doneAll = all.filter(x => x.ok != null), done = items.filter(x => x.ok != null);
  const W = a => a.filter(x => x.ok === 1).length, Lc = a => a.filter(x => x.ok === 0).length;
  out.push(h("div", { class: "filters" }, select([["all", "All seasons"], ...seasons.map(y => [String(y), y + " season"])], sel, v => { location.hash = "#/predictions?season=" + v; })));
  const misses = done.map(predMiss).filter(v => v != null);
  const bySeason = seasons.map(y => { const a = all.filter(x => x.s === y && x.ok != null); return { y, w: W(a), l: Lc(a) }; }).filter(r => r.w + r.l);
  const best = bySeason.slice().sort((a, b) => (b.w / (b.w + b.l)) - (a.w / (a.w + a.l)) || (b.w + b.l) - (a.w + a.l))[0];
  const rows = [
    ["Record", W(done) + "-" + Lc(done) + " (" + predPct(W(done), Lc(done)) + ")"],
    ["Current streak", predStreak(doneAll)],
    ["Average miss on the margin", misses.length ? (misses.reduce((p, c) => p + c, 0) / misses.length).toFixed(1) + " points" : "\u2013"],
    ["Waiting on a result", String(items.filter(x => x.ok == null).length)],
    ["Best season", best ? best.y + " (" + best.w + "-" + best.l + ")" : "\u2013"]];
  out.push(h("div", { class: "panel" }, h("h2", null, sel === "all" ? "Career" : sel + " season"), h("dl", { class: "kv" }, rows.map(([k, v]) => [h("dt", null, k), h("dd", null, v)]))));
  if (sel === "all" && bySeason.length > 1) out.push(h("div", { class: "panel" }, h("h2", null, "Season by season"), dataTable([
    { h: "Season", l: true, v: r => r.y, r: r => h("a", { href: "#/predictions?season=" + r.y }, String(r.y)) },
    { h: "Record", v: r => r.w, r: r => r.w + "-" + r.l }, { h: "Pct", v: r => r.w / (r.w + r.l), r: r => predPct(r.w, r.l) }], bySeason, 0, true)));
  const split = new Map();
  for (const x of done) for (const id of [x.h, x.a]) {
    const r = split.get(id) || { id, fw: 0, fl: 0, aw: 0, al: 0 };
    if (x.p === id) { x.ok ? r.fw++ : r.fl++; } else { x.ok ? r.aw++ : r.al++; }
    split.set(id, r);
  }
  const trows = [...split.values()].filter(r => tm(r.id));
  if (trows.length) out.push(h("div", { class: "panel" }, h("h2", null, "By team"), h("p", { class: "muted" }, "Cole's record when he picks a team, and when he picks against it."), dataTable([
    { h: "Team", l: true, v: r => tm(r.id).school, r: r => teamCell(r.id) },
    { h: "Picking them", v: r => r.fw - r.fl, r: r => r.fw + "-" + r.fl }, { h: "Picking against", v: r => r.aw - r.al, r: r => r.aw + "-" + r.al }], trows, 0, false)));
  const games = items.slice().reverse();
  out.push(h("div", { class: "panel" }, h("h2", null, "Every pick"), dataTable([
    { h: "Week", l: true, v: x => x.s * 1000 + x.i, r: x => x.s + " \u00b7 " + x.wl },
    { h: "Game", l: true, r: x => h("span", null, teamCell(x.a, { short: true }), " at ", teamCell(x.h, { short: true })) },
    { h: "Cole's pick", l: true, v: x => (tm(x.p) || {}).school || "", r: x => teamCell(x.p, { short: true }) },
    { h: "Predicted", r: x => x.pa + " \u2013 " + x.ph }, { h: "Final", r: x => x.ok == null ? "\u2013" : x.as + " \u2013 " + x.hs },
    { h: "Result", v: x => x.ok == null ? -1 : x.ok, r: x => x.ok == null ? h("span", { class: "muted" }, "Pending") : h("span", { class: x.ok ? "W" : "L" }, x.ok ? "\u2713 Right" : "\u2717 Wrong") },
    { h: "", r: x => h("span", null, h("a", { href: "#/news/" + x.s + "/r" + x.i }, "Pick"), x.g ? [" \u00b7 ", h("a", { href: "#/game/" + x.s + "/" + x.g }, "Game")] : null) },
  ], games, 0, true)));
  out.push(h("p", { class: "muted" }, "Scores read away \u2013 home."));
  return out;
}

// ---------- shell ----------
function setSeason(y) { season = +y; try { localStorage.setItem("season-" + SLUG, String(season)); } catch (e) {} const sel = document.getElementById("season"); if (sel) sel.value = String(season); }
async function route() {
  const [path, query] = (location.hash.slice(1) || "/").split("?"); const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query || "");
  const page = parts[0] || "home";
  for (const a of document.querySelectorAll("#nav a")) a.classList.toggle("on", a.dataset.r === (page === "team" ? "teams" : page === "game" ? "schedule" : page === "player" || page === "records" || page === "nil" ? "stats" : page === "coach" ? "coaches" : page));
  renderStrip().catch(console.error);
  try {
    let out;
    if (page === "home") out = await pageHome();
    else if (page === "news") out = parts[1] ? await pageArticle(parts[1], parts[2]) : await pageNews(params);
    else if (page === "recruiting") out = await pageRecruiting(params);
    else if (page === "coaches") out = await pageCoaches();
    else if (page === "coach") out = await pageCoach(decodeURIComponent(parts[1] || ""));
    else if (page === "records") out = await pageRecords(params);
    else if (page === "nil") out = await pageNil(params);
    else if (page === "rankings") out = await pageRankings();
    else if (page === "predictions") out = await pagePredictions(params);
    else if (page === "rivalries") out = await pageRivalries(params);
    else if (page === "teams") out = await pageTeams();
    else if (page === "team") out = await pageTeam(+parts[1]);
    else if (page === "schedule") out = await pageSchedule(params);
    else if (page === "game") out = await pageGame(parts[1], parts[2]);
    else if (page === "stats") out = await pageStats(params);
    else if (page === "player") out = await pagePlayer(decodeURIComponent(parts[1] || ""));
    else out = h("p", null, "Page not found.");
    app.replaceChildren(...[].concat(out));
    window.scrollTo(0, 0);
  } catch (e) { console.error(e); app.replaceChildren(h("p", null, "Sorry, that page could not be loaded."), h("p", { class: "muted" }, String(e.message || e))); }
}
async function searchBox() {
  const q = document.getElementById("q"), box = document.getElementById("results");
  let people = null;
  q.addEventListener("input", async () => {
    const term = q.value.trim().toLowerCase(); if (term.length < 2) { box.hidden = true; return; }
    if (!people) { const ros = await getRoster(season); people = ros.map(p => ({ pk: p.pk, name: p.name, t: p.t })); }
    const hitsT = [...teams.values()].filter(t => t.human && t.school.toLowerCase().includes(term)).slice(0, 5);
    const hitsP = people.filter(p => p.name.toLowerCase().includes(term)).slice(0, 8);
    box.replaceChildren(...hitsT.map(t => h("a", { href: "#/team/" + t.id, onclick: () => { box.hidden = true; q.value = ""; } }, t.school)),
      ...hitsP.map(p => h("a", { href: "#/player/" + encodeURIComponent(p.pk), onclick: () => { box.hidden = true; q.value = ""; } }, p.name, " ", h("small", null, tm(p.t) ? tm(p.t).short : ""))));
    box.hidden = !box.children.length;
  });
  document.addEventListener("click", e => { if (!box.contains(e.target) && e.target !== q) box.hidden = true; });
}
// ---------- "advance to Week N in ..." clock (top right of the banner) ----------
const ADV_GRACE_MS = 12 * 3600 * 1000;      // "Advance due" shows this long after the time, then the countdown hides
async function advanceClock() {
  const el = document.getElementById("adv"); if (!el || !meta) return;
  let a = null; try { const r = await fetch("data/advance.json", { cache: "no-cache" }); if (r.ok) a = await r.json(); } catch (e) {}
  a = a || { season: meta.season, week_label: meta.week_label, next_advance: meta.next_advance, next_label: meta.next_label };
  if (!a.week_label) return;
  const when = a.next_advance ? Date.parse(a.next_advance) : NaN;
  const cur = h("div", { class: "adv-cur" }, a.season + " \u00b7 " + a.week_label);
  const line = h("div", { class: "adv-to" }), tick = h("div", { class: "adv-t" });
  el.replaceChildren(cur);
  if (!isNaN(when)) { el.append(line, tick); el.title = "Planned for " + new Date(when).toLocaleString([], { dateStyle: "full", timeStyle: "short" }); }
  el.hidden = false;
  const draw = () => {
    const left = when - Date.now();
    if (isNaN(when) || left < -ADV_GRACE_MS) { line.textContent = ""; tick.textContent = ""; line.hidden = tick.hidden = true; el.removeAttribute("title"); return; }
    line.hidden = tick.hidden = false;
    if (left <= 0) { line.textContent = "Advance to " + a.next_label; tick.textContent = "Advance due"; return; }
    line.textContent = "Advance to " + a.next_label + " in:";
    const s = Math.floor(left / 1000), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    tick.textContent = (d ? d + "d " : "") + hh + "h " + String(m).padStart(2, "0") + "m " + String(ss).padStart(2, "0") + "s";
  };
  draw(); if (!isNaN(when)) setInterval(draw, 1000);
}
async function init() {
  const heroLink = document.querySelector("a.hero"); if (heroLink) heroLink.setAttribute("href", "../");  // the banner goes back to the dynasty picker
  try {
    meta = await (await fetch("data/meta.json", { cache: "no-cache" })).json();
    const [tl, rk] = await Promise.all([getJSON("teams.json"), getJSON("rankings.json", true)]);
    for (const t of tl) teams.set(t.id, t);
    rankings = rk || { label: "Power Rankings", seasons: {}, weeks: {} };
    for (const x of (await getGotw()).items) if (x.g) gotwIds.add(x.g);
    for (const x of ((await getJSON("streams.json", true)) || { items: [] }).items) { if (!/^https:\/\//.test(x.u)) continue; if (!streamsByGame.has(x.g)) streamsByGame.set(x.g, []); streamsByGame.get(x.g).push(x); }
    const years = yearsOptions(); let saved = null; try { saved = +localStorage.getItem("season-" + SLUG); } catch (e) {}
    const def = years.includes(meta.default_season) ? meta.default_season : (years.includes(meta.season) ? meta.season : years[0]);
    season = years.includes(saved) ? saved : def;
    const sel = document.getElementById("season");
    sel.replaceChildren(...years.map(y => h("option", { value: y }, y)));
    sel.value = String(season);
    sel.addEventListener("change", () => { setSeason(sel.value); route(); });
    try {
      const u = document.getElementById("upd"), d = new Date(meta.updated);
      if (u && !isNaN(d)) { u.textContent = "Updated " + d.toLocaleString(); u.hidden = false; }
    } catch (e) { /* no updated time */ }
    searchBox();
    advanceClock();
    window.addEventListener("hashchange", route);
    route();
  } catch (e) { console.error(e); app.textContent = "This site has not been published yet."; }
}
init();
})();
