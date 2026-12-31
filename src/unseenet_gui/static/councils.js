// councils.js - councils in people's words (gui#297, unseenet#928, UN-RFC 0054, 0061).
//
// A council keeps the network's names or lists by public rules. Its own groups carry JSON
// for its replicas and are hidden from the group tree (unseenet#930); here they are shown
// as a person reads them: what the council keeps, who is in it, what is being decided and
// what happened. The sentences are the core's (GET /api/council, /hearings, /log), so the
// terminal client says the same. The articles themselves stay one step away (Show raw).
//
// Part of the page, split from app.js by area (#152): plain scripts in static/,
// loaded in index.html's order, sharing one scope - no build step, the same in the local
// GUI, the portable and bootable builds and the browser build. Uses core.js's
// helpers (h, api, S, render, toast ...).
"use strict";

const COUNCILS = "councils:";                       // the list of councils, drawn here
const COUNCIL = "council:";                         // one council: "council:<group id>"
const COUNCILS_EVERY = 10 * 60 * 1000;              // how often the list is asked again
let councilsAsked = 0;

// The councils the core knows (GET /api/councils), asked at most every ten minutes:
// each costs the core a few reads from your node. A core without the call shows none.
async function loadCouncils(force = false) {
  if (!force && Date.now() - councilsAsked < COUNCILS_EVERY) return;
  councilsAsked = Date.now();
  try { S.councils = (await api("GET", "/api/councils")).councils; }
  catch (err) { S.councils = err.status === 404 ? [] : (S.councils || []); }
  const side = document.querySelector("[data-k='councils']");
  if (side && !S.dialog) render();
}

// Whether a group ID is a council's own group (the council itself), from the list.
function isCouncil(gid) {
  return (S.councils || []).some(c => c.group === gid);
}

// Where opening a group goes: a council opens as a council, unless you asked for its raw
// articles (Show raw).
function councilRoute(gid) {
  if (gid && isCouncil(gid) && !(S.rawCouncil && S.rawCouncil === gid)) return COUNCIL + gid;
  return gid;
}

// How many hearings wait for people in all your councils: the mark on Councils.
function openHearings() {
  return (S.councils || []).reduce((n, c) => n + (c.open_hearings || 0), 0);
}

// The Councils row in the sidebar, under the groups: shown once the core has councils.
function councilsItem() {
  if (!(S.councils || []).length) return null;
  const n = openHearings(), on = S.gid === COUNCILS || String(S.gid).startsWith(COUNCIL);
  return h("div", { class: "nav councils-nav" }, h("button", {
    class: `item${on ? " on" : ""}${n ? " unread" : ""}`, "data-k": "councils", "aria-current": on ? "page" : null,
    title: "The councils that keep the network's names and lists, by public rules",
    onclick: () => openGroup(COUNCILS) },
    h("span", { class: "ic", text: "⚖" }), h("span", { class: "nm", text: "Councils" }),
    n ? h("span", { class: "count", title: n === 1 ? "1 open hearing" : `${n} open hearings`, text: n }) : null));
}

// The head of the council pages: back, the title, a line, and the palette as everywhere.
function councilHead(title, about, chips = [], back = null, action = null) {
  return h("header", { class: "ghead" },
    h("button", { class: "btn icon back-groups", "aria-label": back ? "Back to the councils" : "Back to your groups",
      onclick: () => { if (back) openGroup(COUNCILS); else { S.pane = "groups"; render(); } } }, svg(ICON.back)),
    h("div", { class: "t" }, h("div", { class: "row" }, h("h1", { text: title }), chips), about ? h("p", { text: about }) : null),
    h("div", { class: "actions" }, action, paletteButton("btn icon pal-btn")));
}

// The list of councils: what each keeps, its members, and what waits for people.
function councilsView() {
  const list = S.councils || [];
  const head = councilHead("Councils", "Councils keep the network's names and lists. They decide by public rules " +
    "that anybody can check, and anybody may object to what they propose.", [],
    false, h("button", { class: "btn", "data-k": "sign-draft", title: "For members: a council draft file you were given", onclick: pickDraft }, "Sign a draft …"));
  const rows = list.map(c => h("button", { class: "item council-row", "data-k": "council:" + c.name, onclick: () => openGroup(COUNCIL + c.group) },
    h("span", { class: "ic", text: "⚖" }),
    h("span", { class: "nm" }, h("b", { text: c.title || c.name }), " ",
      h("small", { class: "muted", text: c.keeps || "" }),
      c.counts ? h("small", { class: "muted", style: "display:block",
        text: `${c.members} members, ${c.full} full` + (c.you ? ` · you are a ${c.you}` : "") + (c.disputed ? " · disputed" : "") }) : null),
    c.open_hearings ? h("span", { class: "count", title: "Open hearings", text: c.open_hearings }) : null));
  return [head, h("div", { class: "content councils" }, rows.length ? h("div", { class: "nav" }, rows) :
    h("div", { class: "empty" }, h("h2", { text: "No councils yet" }), h("p", { text: "Your node has not shown any council yet." })))];
}

// One council, read from the core: its manifest, hearings and log, in people's words.
async function loadCouncil(gid) {
  const q = "?group=" + encodeURIComponent(gid);
  const opt = (path, empty) => api("GET", path + q, null, { signal: viewSignal() }).catch(() => empty);
  const [council, hearings, log, reports, candidates, claims] = await Promise.all([
    api("GET", "/api/council" + q, null, { signal: viewSignal() }),
    opt("/api/council/hearings", { hearings: [] }), opt("/api/council/log", { entries: [] }),
    opt("/api/council/reports", { days: [] }), opt("/api/council/candidates", { candidates: [], members: {} }),
    opt("/api/council/claims", { claims: [] })]);
  return { council, hearings: hearings.hearings || [], log: log.entries || [], days: reports.days || [],
    candidates: candidates.candidates || [], objected: candidates.members || {}, claims: claims.claims || [] };
}

const LOG_SHOWN = 12;                               // log entries before Show more

// One council's page: what it is, what waits for people, what was decided, what happened,
// who is in it, and where to talk.
function councilView() {
  const gid = S.gid.slice(COUNCIL.length);
  const d = S.data && S.data.council;
  const listed = (S.councils || []).find(c => c.group === gid) || {};
  if (!d) {
    return [councilHead(listed.title || listed.name || gid.split("@")[0], S.data && S.data.error ? S.data.error : "Reading the council …", [], true)];
  }
  const c = d.council;
  const chips = [h("span", { class: "chip", text: `council of ${c.members.length}` }),
    c.disputed ? h("span", { class: "chip warn", text: "disputed" }) : null,
    c.counts === false ? h("span", { class: "chip warn", text: "not counting yet" }) : null];
  const open = d.hearings.filter(x => x.state === "open" || x.state === "extended");
  const done = d.hearings.filter(x => !(x.state === "open" || x.state === "extended")).reverse();
  const shown = S.councilLogAll === gid ? d.log : d.log.slice(0, LOG_SHOWN);
  const body = h("div", { class: "content council" },
    h("div", { class: "council-about" }, h("p", { class: "keeps", text: c.keeps }),
      c.summary.map(s => h("p", { class: s.startsWith("Disputed") ? "warn-line" : "", text: s }))),
    h("h3", { class: "list-h", text: "Open now" }),
    open.length ? open.map(x => hearingCard(gid, x)) :
      h("p", { class: "muted", text: "Nothing is being decided right now." }),
    done.length ? [h("h3", { class: "list-h", text: "Decided" }), done.map(x => hearingCard(gid, x))] : null,
    h("h3", { class: "list-h", text: "What happened" }),
    d.log.length ? h("ul", { class: "council-log" }, shown.map(e => h("li", {},
      h("span", { class: "muted when", title: e.date, text: ago(e.date) }), " ", h("span", { text: e.text }),
      e.by_names && e.by_names.length ? h("small", { class: "muted", title: e.by.join("\n"),
        text: " · " + (e.by_names.length === c.full && c.full > 1 ? `all ${c.full} members' replicas` : "by " + e.by_names.join(", ")) }) : null))) :
      h("p", { class: "muted", text: "Nothing in the log yet." }),
    d.log.length > shown.length ? h("button", { class: "link", "data-k": "log-all", onclick: () => { S.councilLogAll = gid; render(); } },
      `Show all ${d.log.length}`) : null,
    d.claims.length ? [h("h3", { class: "list-h", text: c.kind === "list council" ? "Hierarchy claims" : "Name claims" }),
      h("ul", { class: "council-log council-claims" }, d.claims.slice(0, LOG_SHOWN).map(x => h("li", { class: "claim " + x.state },
        h("span", { class: "muted when", title: x.date, text: ago(x.date) }), " ", h("span", { text: x.text }))))] : null,
    d.days.length ? [h("h3", { class: "list-h", text: "Is it working?" }),
      h("ul", { class: "council-log council-days" }, d.days.map((day, i) => h("li", {},
        h("details", { open: i === 0 }, h("summary", { text: day.text }),
          h("ul", {}, day.members.map(m => h("li", { class: "muted", text: m.text }))))))) ] : null,
    h("h3", { class: "list-h", text: "Wants to join" }),
    d.candidates.length ? d.candidates.map(x => candidateCard(gid, c, x)) :
      h("p", { class: "muted", text: "Nobody is running a shadow to join right now. Anybody may: " +
        "a shadow repeats the council's work in public, and the replicas admit one that agrees with them." }),
    h("h3", { class: "list-h", text: "Members" }),
    h("div", { class: "nav council-members" }, c.members.map(m => h("div", { class: "item member", "data-k": "member:" + m.name },
      h("span", { class: "nm" }, h("span", { text: m.name }), " ",
        h("small", { class: "mono muted", title: m.key, text: m.key.slice(0, 16) + "…" })),
      h("small", { class: "muted", text: (m.full ? "full member" : "on probation") + (m.joined ? ", joined " + ago(m.joined) : "") +
        (m.by_founder ? ", admitted by the founder" : "") }),
      objectionList(d.objected[m.key]),
      m.you ? null : h("button", { class: "link", "data-k": "object-member:" + m.name,
        onclick: () => openKeyObjection(gid, m.key, m.name) }, "Object …")))),
    memberActions(gid, c),
    h("div", { class: "row council-links" },
      c.talk || listed.talk ? h("button", { class: "btn", "data-k": "council-talk", title: "An ordinary group: anybody may write there",
        onclick: () => openGroup(c.talk || listed.talk) }, "Talk with the council") : null,
      h("button", { class: "btn", "data-k": "council-raw", title: "The council's own articles, as its replicas wrote them",
        onclick: () => { S.rawCouncil = gid; openGroup(gid); } }, "Show raw")));
  return [councilHead(c.title || c.name, null, chips, true), body];
}

// A hearing: what the proposal changes, why, where it stands, who objected and why, and
// the button to object (or why you cannot yet).
function hearingCard(gid, x) {
  const open = x.state === "open" || x.state === "extended";
  return h("div", { class: "card hearing " + x.state, "data-k": "hearing:" + x.id },
    h("p", { class: "what" }, h("b", { text: x.text })),
    h("p", { class: "why" }, h("span", { class: "muted", text: "Reason: " }), linkGroups(x.reason)),
    h("p", { class: "state" + (x.urgent ? " warn-line" : ""), text: x.state_text }),
    x.objectors && x.objectors.length ? h("ul", { class: "objections" }, x.objectors.map(o => h("li", {},
      h("span", { title: o.key, text: o.name }), o.reason ? ": " + o.reason : "",
      o.counts ? null : h("small", { class: "muted", text: " (does not count: the key is not ripened enough)" })))) : null,
    open ? h("div", { class: "row btns" },
      x.you_objected
        ? h("button", { class: "btn", "data-k": "withdraw:" + x.id, onclick: () => openObjection(gid, x, true) }, "Take back my objection")
        : h("button", offProps({ allowed: x.can_object, reason: x.why_not }, { class: "btn", "data-k": "object:" + x.id,
            onclick: () => openObjection(gid, x, false) }), "Object …"),
      h("small", { class: "mono muted", text: x.id })) : h("small", { class: "mono muted", text: x.id }));
}

// Object to a proposal, or take your objection back: said first that it is public.
function openObjection(gid, x, withdraw) {
  const send = async () => {
    const reason = withdraw ? "" : (document.getElementById("obj-reason").value || "").trim();
    try {
      const got = await api("POST", "/api/council", { group: gid, action: "object", key: x.id, reason, withdraw });
      closeDialog(); toast(withdraw ? "Your objection is taken back." : got.text);
    } catch (err) { toast(err.message); return; }
    await reloadCouncil(gid);
  };
  S.dialog = { focus: withdraw ? ".dialog .btn.primary" : "#obj-reason", render: () => dialogShell({ label: "Object", wide: true },
    h("div", { class: "dh" }, h("h2", { text: withdraw ? "Take back your objection?" : "Object to this proposal" }),
      h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db" },
      h("p", { style: "margin:0" }, h("b", { text: x.text })),
      withdraw ? null : [
        h("label", { for: "obj-reason", text: "Why (optional, at most 1000 characters)" }),
        h("textarea", { id: "obj-reason", rows: 4, maxlength: 1000 })],
      h("p", { class: "hint warn-line", text: withdraw ? "Taking it back is public too." :
        "Your objection is public: everybody can see which key objected, and why. " +
        `With ${x.stop_at} objections the proposal stops` + (x.extend_at ? `; with ${x.extend_at} its hearing is extended.` : ".") })),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      h("button", { class: "btn primary", "data-k": "obj-send", onclick: send }, withdraw ? "Take it back" : "Object in public"))) };
  render();
}

// Read the council shown again (after you acted), and the list's counts with it.
async function reloadCouncil(gid) {
  try { if (S.gid === COUNCIL + gid) S.data.council = await loadCouncil(gid); }
  catch (err) { if (!aborted(err)) toast(err.message); }
  await loadCouncils(true);
  render();
}

// The objections to a shadow or member (UN-RFC 0054 section 13.1): who and why, shown
// next to it so that members who might hold their replica have the reasons in front of them.
function objectionList(list) {
  if (!list || !list.length) return null;
  return h("ul", { class: "objections" }, list.map(o => h("li", {},
    h("span", { title: o.key, text: o.name }), o.reason ? ": " + o.reason : "",
    o.date ? h("small", { class: "muted", text: " · " + ago(o.date) }) : null)));
}

// A shadow that wants to join: how far it is, its sponsors and the objections to it; a full
// member may sponsor it, anybody may object.
function candidateCard(gid, c, x) {
  const full = c.you === "full member";
  const mine = full && (x.sponsors || []).includes((c.members.find(m => m.you) || {}).key);
  return h("div", { class: "card hearing candidate", "data-k": "candidate:" + x.key },
    h("p", { class: "what" }, h("b", { title: x.key, text: x.name })),
    x.text.map(s => h("p", { text: s })),
    objectionList(x.objections),
    h("div", { class: "row btns" },
      full ? h("button", { class: "btn", "data-k": (mine ? "unsponsor:" : "sponsor:") + x.key,
        onclick: () => councilAct(gid, mine ? "unsponsor" : "sponsor", x.key,
          mine ? "Take back your sponsorship?" : "Sponsor " + x.name + "?",
          mine ? "It no longer counts towards its admission." :
            "Sponsoring is a promise, not a vote: it is public, and you can sponsor one shadow in 180 days.") },
        mine ? "Take back my sponsorship" : "Sponsor …") : null,
      h("button", { class: "btn", "data-k": "object-candidate:" + x.key, onclick: () => openKeyObjection(gid, x.key, x.name) }, "Object …")));
}

// What only members and the founder can do, at the foot of a council's page: shown only to
// them. Each says first what follows; resigning and renouncing cannot be undone.
function memberActions(gid, c) {
  const founder = c.founding && c.founding.you && !c.founding.renounced;
  if (!c.you && !founder) return null;
  return [h("h3", { class: "list-h", text: c.you ? "You are a " + c.you : "You are the founder" }),
    h("div", { class: "row council-links" },
      founder ? h("button", { class: "btn", "data-k": "council-admit", onclick: () => openAdmit(gid) }, "Ask to admit a key …") : null,
      founder ? h("button", { class: "btn", "data-k": "council-renounce", onclick: () => councilAct(gid, "renounce", null,
        "Give up the founding period?", "Then only the shadow route admits members. This cannot be undone.", true) }, "Give up the founding period …") : null,
      c.you ? h("button", { class: "btn", "data-k": "council-resign", onclick: () => councilAct(gid, "resign", null,
        "Step down from the council?", "The other members' replicas remove your key, and your replica stops counting. This cannot be undone.", true) },
        "Step down …") : null)];
}

// Ask the founder's question once more, then post the act through the core (POST /api/council)
// and read the council again. ``final``: it cannot be undone, said in red.
function councilAct(gid, action, key, title, about, final = false) {
  const send = async () => {
    try { const got = await api("POST", "/api/council", { group: gid, action, key }); closeDialog(); toast(got.text); }
    catch (err) { toast(err.message); return; }
    await reloadCouncil(gid);
  };
  S.dialog = { focus: ".dialog .btn.primary", render: () => dialogShell({ label: title },
    h("div", { class: "dh" }, h("h2", { text: title }), h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db" }, h("p", { class: final ? "warn-line" : "", style: "margin:0", text: about })),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      h("button", { class: "btn primary" + (final ? " danger" : ""), "data-k": "act-send", onclick: send }, final ? "Yes, " + action : "Post it"))) };
  render();
}

// The founder asks the replicas to admit a key (UN-RFC 0054 section 19): they do it once it
// has run as a shadow for 7 days, agreeing with the council.
function openAdmit(gid) {
  const send = async () => {
    const key = (document.getElementById("admit-key").value || "").trim();
    try { const got = await api("POST", "/api/council", { group: gid, action: "admit", key }); closeDialog(); toast(got.text); }
    catch (err) { toast(err.message); return; }
    await reloadCouncil(gid);
  };
  S.dialog = { focus: "#admit-key", render: () => dialogShell({ label: "Ask to admit a key", wide: true },
    h("div", { class: "dh" }, h("h2", { text: "Ask to admit a key" }), h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db" },
      h("label", { for: "admit-key", text: "The key of the shadow (ed25519:…)" }), h("input", { id: "admit-key", class: "mono", autocomplete: "off" }),
      h("p", { class: "hint", text: "The replicas admit it once it has run as a shadow for 7 days, agreeing with the council. " +
        "Your request is public, as a sponsorship is." })),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      h("button", { class: "btn primary", "data-k": "admit-send", onclick: send }, "Ask"))) };
  render();
}

// Object to a shadow or a member (UN-RFC 0054 section 13.1): a reason is needed, and it is
// public. It changes nothing the replicas compute; operators read it before they hold.
function openKeyObjection(gid, key, name) {
  const send = async () => {
    const reason = (document.getElementById("kobj-reason").value || "").trim();
    if (!reason) { toast("Say why: the reason is what the operators read."); return; }
    try { const got = await api("POST", "/api/council", { group: gid, action: "object", key, reason }); closeDialog(); toast(got.text); }
    catch (err) { toast(err.message); return; }
    await reloadCouncil(gid);
  };
  S.dialog = { focus: "#kobj-reason", render: () => dialogShell({ label: "Object to " + name, wide: true },
    h("div", { class: "dh" }, h("h2", { text: "Object to " + name }), h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db" },
      h("label", { for: "kobj-reason", text: "Why" }), h("textarea", { id: "kobj-reason", rows: 4, maxlength: 2000 }),
      h("p", { class: "hint warn-line", text: "Your objection is public: everybody can see which key objected, and why. " +
        "It stops nobody by itself; the members' operators read it before they decide to hold their replica." })),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      h("button", { class: "btn primary", "data-k": "kobj-send", onclick: send }, "Object in public"))) };
  render();
}

// Sign a draft you were given (a .council.json file): its manifest in plain words first, from
// the core (action "preview"), then your copy is posted - or why it would not count.
async function openSignDraft(file) {
  let draft;
  try { draft = JSON.parse(await file.text()); }
  catch (_) { toast("That is not a council draft."); return; }
  if (!draft || !draft.group || !draft.body) { toast("That is not a council draft."); return; }
  let seen;
  try { seen = await api("POST", "/api/council", { group: draft.group, action: "preview", body: draft.body }); }
  catch (err) { toast(err.message); return; }
  const c = seen.council;
  const send = async () => {
    try {
      const got = await api("POST", "/api/council", { group: draft.group, action: "sign", body: draft.body, also: draft.also || [] });
      closeDialog(); toast(got.text);
    } catch (err) { toast(err.message); return; }
    await loadCouncils(true);
  };
  S.dialog = { focus: ".dialog .btn.primary", render: () => dialogShell({ label: "Sign a council draft", wide: true },
    h("div", { class: "dh" }, h("h2", { text: "Sign " + (c.title || c.name) + "?" }), h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db council-about" }, h("p", { class: "keeps", text: c.keeps }), c.summary.map(s => h("p", { text: s })),
      h("p", { class: "muted", text: "Members: " + c.members.map(m => m.name).join(", ") }),
      h("p", { class: seen.ok ? "hint" : "hint warn-line", text: seen.text }),
      h("p", { class: "mono muted", text: draft.group })),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      seen.ok ? h("button", { class: "btn primary", "data-k": "sign-send", onclick: send }, "Sign") : null)) };
  render();
}

// Pick a draft file to sign (from the list of councils).
function pickDraft() {
  const input = h("input", { type: "file", accept: ".json,application/json", style: "display:none",
    onchange: (e) => { const f = e.target.files[0]; input.remove(); if (f) openSignDraft(f); } });
  document.body.append(input);
  input.click();
}
