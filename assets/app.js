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
function gameNote(g) { return g.bowl || (g.po ? "CFP" : "") || (g.ot ? "OT" : ""); }
function pillLink(label, href, on) { return h("a", { href, class: on ? "on" : "" }, label); }
function yearsOptions() { return meta.seasons.length ? meta.seasons : [meta.season]; }

// sortable table: cols = [{h, v(row)->sort value, r(row)->node, l:left-align}]
function dataTable(cols, rows, sortIdx, desc) {
  let si = sortIdx == null ? -1 : sortIdx, sd = !!desc, data = rows.slice();
  const wrap = h("div", { class: "scroll" });
  function draw() {
    if (si >= 0) {
      const c = cols[si];
      data.sort((a, b) => { const x = c.v(a), y = c.v(b); const r = (x == null) - (y == null) || (x > y) - (x < y); return sd ? -r : r; });
    }
    const head = h("tr", null, cols.map((c, i) => h("th", { class: (c.l ? "l " : "") + (c.v ? "" : "nosort"), onclick: c.v ? () => { if (si === i) sd = !sd; else { si = i; sd = !c.l; } draw(); } : null }, c.h + (i === si ? (sd ? " \u25BC" : " \u25B2") : ""))));
    wrap.replaceChildren(h("table", null, h("thead", null, head), h("tbody", null, data.map(r => h("tr", null, cols.map(c => h("td", { class: c.l ? "l" : "" }, c.r ? c.r(r) : fmt(c.v(r)))))))));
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

// ---------- pages ----------
async function pageHome() {
  const sd = await getSeason(season);
  const out = [h("h1", null, meta.name), h("p", { class: "muted" }, "Season " + season + (season === meta.season && meta.week_label ? " \u00b7 " + meta.week_label : ""))];
  const left = h("div"), right = h("div");
  const stand = Object.entries(sd.standings);
  if (!stand.length) left.append(h("div", { class: "panel" }, "No games have been played in " + season + " yet."));
  for (const [conf, rows] of stand) {
    left.append(h("div", { class: "panel" }, h("h2", null, conf), dataTable([
      { h: "Team", l: true, r: r => teamCell(r.team_id) },
      { h: "Conf", r: r => rec(r.cw, r.cl) }, { h: "Overall", r: r => rec(r.w, r.l) },
      { h: "PF", v: r => r.pf }, { h: "PA", v: r => r.pa }, { h: "Streak", r: r => r.streak },
    ], rows)));
  }
  const rk = rankings.seasons[String(season)];
  if (rk) {
    const weeks = Object.keys(rk).sort((a, b) => (rankings.weeks[a] ? rankings.weeks[a].o : 99) - (rankings.weeks[b] ? rankings.weeks[b].o : 99));
    const wk = weeks[weeks.length - 1];
    right.append(h("div", { class: "panel" }, h("h2", null, "DNN " + rankings.label), h("p", { class: "muted" }, (rankings.weeks[wk] ? rankings.weeks[wk].l : wk) + ", " + season),
      h("ol", { class: "ranklist" }, rk[wk].map((id, i) => h("li", null, h("b", null, i + 1), teamCell(id))))));
  }
  const played = sd.games; const wks = weekChoices(played);
  if (wks.length) {
    const last = wks[wks.length - 1];
    right.append(h("div", { class: "panel" }, h("h2", null, "Latest results"), h("p", { class: "muted" }, last.wl),
      played.filter(g => g.wk === last.wk).map(g => gameLine(g))));
  }
  out.push(h("div", { class: "cols" }, left, right));
  return out;
}
function gameLine(g) {
  return h("div", { class: "gl" }, teamCell(g.a, { short: true, rank: g.ar }), h("b", null, g.as), h("span", { class: "muted" }, "at"),
    teamCell(g.h, { short: true, rank: g.hr }), h("b", null, g.hs), h("a", { href: "#/game/" + season + "/" + g.id }, "box score"));
}

async function pageTeams() {
  const sd = await getSeason(season);
  const recs = new Map(); for (const rows of Object.values(sd.standings)) for (const r of rows) recs.set(r.team_id, r);
  const list = [...teams.values()].filter(t => t.human).sort((a, b) => (a.vacant - b.vacant) || a.school.localeCompare(b.school));
  return [h("h1", null, "Teams"), h("div", { class: "grid" }, list.map(t => {
    const r = recs.get(t.id);
    return h("a", { class: "card", href: "#/team/" + t.id }, t.logo ? h("img", { class: "logo", src: t.logo, alt: "" }) : null,
      h("div", null, h("strong", null, t.school), h("div", { class: "muted" }, (sd.coaches[t.id] || t.coach || "No coach") + (r ? " \u00b7 " + rec(r.w, r.l) : ""))));
  }))];
}

async function pageTeam(id) {
  const t = tm(id); if (!t || !t.human) return h("p", null, "Team not found.");
  const sd = await getSeason(season);
  const [st, ros] = await Promise.all([getStats(season), getRoster(season)]);
  let r = null; for (const rows of Object.values(sd.standings)) for (const x of rows) if (x.team_id === id) r = x;
  const head = h("div", { class: "head" }, t.logo ? h("img", { class: "logo lg", src: t.logo, alt: "" }) : null,
    h("div", null, h("h1", null, t.school), h("div", { class: "muted" }, [sd.conf[id] || t.conf || "", sd.coaches[id] || t.coach ? " \u00b7 Coach " + (sd.coaches[id] || t.coach) : "", r ? " \u00b7 " + rec(r.w, r.l) + (r.cw + r.cl ? " (" + rec(r.cw, r.cl) + " conf)" : "") : "", season === meta.season && t.rank ? " \u00b7 Ranked #" + t.rank : ""].join(""))));
  const games = sd.games.filter(g => g.h === id || g.a === id);
  const sched = h("div", { class: "panel" }, h("h2", null, season + " schedule"), games.length ? dataTable([
    { h: "Week", l: true, r: g => g.wl }, { h: "Opponent", l: true, r: g => { const s = sideOf(g, id); return [s.home ? "vs " : "at ", teamCell(s.opp, { rank: s.oppRank })]; } },
    { h: "Result", l: true, r: g => { const s = sideOf(g, id); const w = s.mine > s.theirs; return h("a", { href: "#/game/" + season + "/" + g.id }, h("span", { class: w ? "W" : "L" }, w ? "W " : "L "), s.mine + "-" + s.theirs); } },
    { h: "", l: true, r: g => gameNote(g) },
  ], games) : h("p", { class: "muted" }, "No games yet."));
  const pl = ros.filter(p => p.t === id);
  const roster = h("div", { class: "panel" }, h("h2", null, season + " roster"), pl.length ? dataTable([
    { h: "Player", l: true, v: p => p.name, r: p => h("a", { href: "#/player/" + encodeURIComponent(p.pk) }, p.name) },
    { h: "Pos", l: true, v: p => p.pos || "" }, { h: "Class", l: true, v: p => p.cls || "" },
    { h: "Ht", v: p => p.h, r: p => (p.h ? Math.floor(p.h / 12) + "'" + (p.h % 12) + '"' : "\u2013") }, { h: "Wt", v: p => p.w },
    { h: "State", l: true, v: p => p.st || "" },
  ], pl) : h("p", { class: "muted" }, "No roster on file."));
  const leaders = h("div", { class: "panel" }, h("h2", null, "Team leaders"));
  for (const [cat, label] of CATS) {
    const rows = st.entries.filter(e => e.cat === cat && e.team_id === id);
    if (!rows.length) continue;
    const key = DEFSORT[cat]; const cols = statCols(cat, rows, e => e.t, true);
    const si = cols.findIndex(c => c.h === key);
    leaders.append(h("h3", null, label), dataTable([{ h: "Player", l: true, v: e => e.name, r: e => h("a", { href: "#/player/" + encodeURIComponent(e.pk) }, e.name) }, { h: "GP", v: e => e.games }, ...cols], rows, si + 2, true));
  }
  // history across seasons
  const hist = [];
  for (const y of yearsOptions()) {
    const d = await getSeason(y); let x = null;
    for (const rows of Object.values(d.standings)) for (const q of rows) if (q.team_id === id) x = q;
    if (x) hist.push({ y, x, c: d.coaches[id] || "", conf: d.conf[id] || "" });
  }
  const history = h("div", { class: "panel" }, h("h2", null, "Season by season"), hist.length ? dataTable([
    { h: "Season", l: true, v: q => q.y, r: q => h("a", { href: "#/team/" + id, onclick: e => { e.preventDefault(); setSeason(q.y); route(); } }, q.y) },
    { h: "Record", r: q => rec(q.x.w, q.x.l) }, { h: "Conf", r: q => rec(q.x.cw, q.x.cl) }, { h: "Conference", l: true, r: q => q.conf }, { h: "Coach", l: true, r: q => q.c },
  ], hist, 0, true) : h("p", { class: "muted" }, "No games on record."));
  return [head, h("div", { class: "cols" }, h("div", null, sched, leaders.children.length > 1 ? leaders : null), h("div", null, roster, history))];
}

async function pageSchedule(params) {
  const sd = await getSeason(season);
  const wk = params.get("week") || "all", tid = params.get("team") || "all";
  const wks = weekChoices(sd.games);
  const upd = (k, v) => { const p = new URLSearchParams(location.hash.split("?")[1] || ""); p.set(k, v); location.hash = "#/schedule?" + p; };
  const hs = [...teams.values()].filter(t => t.human).sort((a, b) => a.school.localeCompare(b.school));
  const filters = h("div", { class: "filters" }, select([["all", "All weeks"], ...wks.map(w => [w.wk, w.wl])], wk, v => upd("week", v)),
    select([["all", "All teams"], ...hs.map(t => [t.id, t.school])], tid, v => upd("team", v)));
  const games = sd.games.filter(g => (wk === "all" || g.wk === wk) && (tid === "all" || String(g.h) === tid || String(g.a) === tid));
  return [h("h1", null, season + " schedule"), filters, games.length ? h("div", { class: "panel" }, dataTable([
    { h: "Week", l: true, v: g => g.o, r: g => g.wl }, { h: "Away", l: true, r: g => teamCell(g.a, { rank: g.ar }) }, { h: "", v: g => g.as, r: g => h("b", null, g.as) },
    { h: "Home", l: true, r: g => teamCell(g.h, { rank: g.hr }) }, { h: "", v: g => g.hs, r: g => h("b", null, g.hs) },
    { h: "", l: true, r: g => gameNote(g) }, { h: "", l: true, r: g => h("a", { href: "#/game/" + season + "/" + g.id }, "box score") },
  ], games, 0)) : h("p", { class: "muted" }, "No games match.")];
}

async function pageGame(s, gid) {
  const sd = await getSeason(+s); const g = sd.games.find(x => x.id === +gid);
  if (!g) return h("p", null, "Game not found.");
  const st = await getStats(+s);
  const out = [h("p", { class: "muted" }, g.wl + ", " + s + (gameNote(g) ? " \u00b7 " + gameNote(g) : ""))];
  out.push(h("div", { class: "panel score" }, h("div", null, teamCell(g.a, { rank: g.ar })), h("div", { class: "big" }, g.as + " \u2013 " + g.hs), h("div", null, teamCell(g.h, { rank: g.hr }))));
  if (g.ls) {
    const n = g.ls.home.length; const cols = ["1", "2", "3", "4"]; for (let i = 4; i < n; i++) cols.push(n === 5 ? "OT" : "OT" + (i - 3));
    const row = (id, arr, tot) => h("tr", null, h("td", { class: "l" }, teamCell(id, { short: true })), arr.map(x => h("td", null, x)), h("td", null, h("b", null, tot)));
    out.push(h("div", { class: "panel scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", { class: "l nosort" }, ""), cols.map(c => h("th", { class: "nosort" }, c)), h("th", { class: "nosort" }, "T"))),
      h("tbody", null, row(g.a, g.ls.away, g.as), row(g.h, g.ls.home, g.hs)))));
  }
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
  return out;
}

async function pageStats(params) {
  const cat = params.get("cat") || "passing", scope = params.get("scope") || "season", tid = params.get("team") || "all", wk = params.get("week") || "all";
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
    h("div", { class: "pills" }, CATS.map(([c, l]) => pillLink(l, "#/stats?" + new URLSearchParams({ cat: c, scope, team: tid, week: wk }), c === cat))),
    h("div", { class: "filters" }, select([["season", season + " season"], ["career", "Career (all seasons)"]], scope, v => upd("scope", v)),
      select([["all", "All teams"], ...hs.map(t => [t.id, t.school])], tid, v => upd("team", v)),
      scope === "season" ? select([["all", "Whole season"], ...wks.map(w => [w.wk, w.wl])], wk, v => upd("week", v)) : null)];
  if (!rows.length) return [...head, h("p", { class: "muted" }, "No stats recorded for this selection.")];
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

// ---------- shell ----------
function setSeason(y) { season = +y; try { localStorage.setItem("season-" + SLUG, String(season)); } catch (e) {} const sel = document.getElementById("season"); if (sel) sel.value = String(season); }
async function route() {
  const [path, query] = (location.hash.slice(1) || "/").split("?"); const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query || "");
  const page = parts[0] || "home";
  for (const a of document.querySelectorAll("#nav a")) a.classList.toggle("on", a.dataset.r === (page === "team" ? "teams" : page === "game" ? "schedule" : page === "player" ? "stats" : page));
  try {
    let out;
    if (page === "home") out = await pageHome();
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
async function init() {
  try {
    meta = await (await fetch("data/meta.json", { cache: "no-cache" })).json();
    const [tl, rk] = await Promise.all([getJSON("teams.json"), getJSON("rankings.json", true)]);
    for (const t of tl) teams.set(t.id, t);
    rankings = rk || { label: "Power Rankings", seasons: {}, weeks: {} };
    const years = yearsOptions(); let saved = null; try { saved = +localStorage.getItem("season-" + SLUG); } catch (e) {}
    season = years.includes(saved) ? saved : (years.includes(meta.season) ? meta.season : years[0]);
    const sel = document.getElementById("season");
    sel.replaceChildren(...years.map(y => h("option", { value: y }, y)));
    sel.value = String(season);
    sel.addEventListener("change", () => { setSeason(sel.value); route(); });
    document.getElementById("foot").textContent = "Updated " + new Date(meta.updated).toLocaleString();
    searchBox();
    window.addEventListener("hashchange", route);
    route();
  } catch (e) { console.error(e); app.textContent = "This site has not been published yet."; }
}
init();
})();
