// nodes.js - your nodes (#111, unseenet#518).
//
// Part of the page, split from app.js by area (#152): plain scripts in static/,
// loaded in index.html's order, sharing one scope - no build step, the same in the local
// GUI, the portable and bootable builds and the browser build. Uses core.js's
// helpers (h, api, S, render, toast ...).
"use strict";

// ---- your nodes (#111, unseenet#518) -------------------------------------------------
// As the terminal client's "Your nodes": you are the same on every node - your key is in
// the vault. Each group is read from one node; new groups and your inbox go to the
// default. Names come from the core: the known-node list's, else the node's own, marked.
function nodeSource(n) {
  return n.source === "known" ? h("span", { class: "chip", title: "On the signed list of known nodes", text: "listed" })
    : n.source === "self" ? h("span", { class: "chip warn", title: "The node's own name: anyone can give a node any name", text: "unlisted" })
    : null;
}
// Your nodes (#111): which is used, how each is doing, add one, remove one, make one the
// first.
function openNodes() {
  let list = null, err = "", info = {}, asked = false, busy = false, open = null, adding = "";
  let announced = null, looking = false;               // nodes that announced themselves (unseenet#863)
  const loadAnnounced = async (q = "") => {
    looking = true; if (S.dialog && S.dialog.nodes) render();
    try { announced = (await api("GET", "/api/nodes/announced" + q)).nodes; }
    catch (e) { announced = announced || []; if (e.status !== 404) toast(e.message); }
    looking = false;
    if (S.dialog && S.dialog.nodes) render();
  };
  const load = async (withInfo) => {
    try {
      const r = await api("GET", "/api/nodes" + (withInfo ? "?info=1" : ""));
      list = r;
      if (withInfo) { info = Object.fromEntries(r.nodes.map(n => [n.address, n])); asked = true; }
    } catch (e) { err = e.message; }
    if (S.dialog && S.dialog.nodes) render();
  };
  const change = async (action, address, done) => {
    if (busy) return;
    busy = true; render();
    try {
      const r = await api("POST", "/api/nodes", { action, address });
      list = r; adding = "";
      if (done) toast(done(r));
      await loadState(); await loadSidebar();
      load(true);                                    // ask the new one too
      if (announced !== null) loadAnnounced();       // "one of your nodes" now
    } catch (e) { toast(e.message); }
    busy = false;
    if (S.dialog && S.dialog.nodes) render();
  };
  const remove = (n) => confirmDialog({ title: "Stop using this node?", danger: true, button: "Remove",
    text: `${n.label}\n\n${n.address}\n\nGroups you read from it move to your default node (if it carries them). Nothing is deleted on the node itself.`,
    ok: () => { S.dialog = dialog; change("remove", n.address, r => r.moved && r.moved.length
      ? `${n.label} removed - ${r.moved.length} ${r.moved.length === 1 ? "group" : "groups"} now read from ${nodeLabel(S.state.node)}.`
      : `${n.label} removed.`); } });
  const state = (n) => {
    const live = (S.nodes || {})[n.address];
    if (asked) return info[n.address] && info[n.address].reachable
      ? h("span", { class: "state ok", text: "answers" }) : h("span", { class: "state bad", text: "does not answer" });
    if (live) return h("span", { class: "state " + (live.up ? "ok" : "bad"), text: live.up ? "connected" : "not reachable" });
    return h("span", { class: "muted", text: "asking …" });
  };
  const details = (n) => {
    const i = info[n.address] && info[n.address].info;
    if (!asked) return h("p", { class: "hint", text: "Asking the node over Tor …" });
    if (!i) return h("p", { class: "hint", text: i === null ? "The node does not answer right now." : "The node gives no information." });
    const p = i.policy || {};
    const row = (k, v) => v === undefined || v === null || v === "" ? null : [h("dt", { text: k }), h("dd", { class: "mono", text: String(v) })];
    return h("div", { class: "node-info" },
      i.description ? h("p", { style: "margin:0 0 6px", text: i.description }) : null,
      h("dl", { class: "kv" },
        row("Carries", i.carries === undefined ? null : `${i.carries} ${i.carries === 1 ? "group" : "groups"}`),
        row("Says it carries", i.carried_text),           // its own word (UN-RFC 0055 3.1, unseenet#863)
        row("Its own name", i.name), row("Software", i.software), row("Node key", i.node_key),
        row("Operator", i.operator), row("Contact", i.contact),
        row("New groups", p.new_groups), row("Keeps posts", p.retention_days ? p.retention_days + " days" : null),
        row("Postage", p.min_pow), row("Key level", p.min_ripe),
        row("Files", p.files === undefined ? null : (p.files ? "carried" : "not carried")), row("Logs", p.logging)));
  };
  const nodeRow = (n) => h("div", { class: "node-row" + (n.default ? " default" : ""), "data-k": "node:" + n.address },
    h("div", { class: "node-head" },
      h("span", { class: "ic", title: n.default ? "Default: new groups and your inbox go here" : "", text: n.default ? "♦" : "" }),
      h("span", { class: "nm" }, h("strong", { text: n.name || shortNode(n.address) }), " ", nodeSource(n)),
      state(n),
      // how many of YOUR groups are read from it - not what it carries, which Details says (#153)
      h("span", { class: "muted", title: "Followed groups you read from this node. If it stops answering, they move to another of your nodes.",
        text: n.groups ? `${n.groups} ${n.groups === 1 ? "group" : "groups"} read here` : "none read here" })),
    n.description ? h("div", { class: "hint", text: n.description }) : null,
    h("div", { class: "node-addr" },
      h("code", { class: "mono", text: n.address }),
      h("button", { class: "btn small", onclick: () => copy(n.address, "The address is copied.") }, "Copy")),
    h("div", { class: "btns" },
      h("button", { class: "btn small", "aria-expanded": String(open === n.address), onclick: () => { open = open === n.address ? null : n.address; render(); } }, open === n.address ? "Hide details" : "Details"),
      n.default ? null : h("button", { class: "btn small", disabled: busy, onclick: () => change("default", n.address,
        () => `New groups and your inbox now go to ${n.label}.`) }, "Make default"),
      list.nodes.length > 1 ? h("button", { class: "btn small danger", disabled: busy, onclick: () => remove(n) }, "Remove") : null),
    open === n.address ? details(n) : null);
  const addPart = () => h("div", { class: "node-add" },
    h("h3", { text: "Add a node" }),
    h("p", { class: "hint", style: "margin:0", text: "You keep your key and your groups; the node's groups can then be found with G." }),
    (list.known || []).map(k => h("div", { class: "cmd" },
      h("span", { class: "nm" }, h("span", { class: "mono", text: k.name || shortNode(k.address) }), " ",
        h("small", { text: k.description || "" }), h("small", { class: "mono addr", text: k.address })),
      h("button", { class: "btn primary", disabled: busy, "data-k": "add:" + k.address,
        onclick: () => change("add", k.address, () => `Added ${k.label}.`) }, "Add"))),
    h("form", { class: "node-other", onsubmit: (e) => { e.preventDefault(); const v = adding.trim(); if (v) change("add", v, r => {
        const n = r.nodes.find(x => x.address === v); return `Added ${n ? n.label : v}.`; }); } },
      h("label", { for: "naddr", class: "sr", text: "A node's address" }),
      h("input", { id: "naddr", class: "field mono", "data-k": "naddr", placeholder: "or an address: xyz….onion or host:port", value: adding,
        oninput: (e) => { adding = e.target.value; } }),
      h("button", { class: "btn", type: "submit", disabled: busy }, "Add")));
  // Announced nodes (UN-RFC 0055 section 5): each in its own words, checked before it is
  // offered - a node that is not the one that announced itself is never added.
  const announcedPart = () => announced === null ? null : h("div", { class: "node-add announced" },
    h("h3", { text: "Nodes that announced themselves" }),
    h("p", { class: "hint", style: "margin:0", text: "Nodes say themselves who they are and what they carry. Their names are their own claim: check one before you use it." }),
    announced.length ? announced.map(a => h("div", { class: "node-row announced-row", "data-k": "announced:" + a.key },
      h("div", { class: "node-head" },
        h("span", { class: "nm" }, h("strong", { text: a.name || shortNode(a.address) }), " ",
          h("span", { class: "chip warn", title: "The node's own name: anyone can give a node any name", text: "its own name" })),
        h("span", { class: "state " + (a.checked === true ? "ok" : a.checked === false ? "bad" : ""), text:
          a.checked === true ? "checked" : a.checked === false ? "wrong key" : "not checked" })),
      h("div", { class: "hint", text: a.carries_text }),
      h("div", { class: "hint" + (a.checked === false ? " warn-line" : ""), text: a.checked_text }),
      h("div", { class: "node-addr" }, h("code", { class: "mono", text: a.address })),
      h("div", { class: "btns" },
        a.checked === true ? null : h("button", { class: "btn small", disabled: looking, "data-k": "check:" + a.key,
          onclick: () => loadAnnounced("?check=" + encodeURIComponent(a.key)) }, "Check"),
        a.checked === true && !a.yours ? h("button", { class: "btn small primary", disabled: busy, "data-k": "add-announced:" + a.key,
          onclick: () => change("add", a.address, () => `Added ${a.name || shortNode(a.address)}.`) }, "Add") : null,
        a.yours ? h("span", { class: "muted", text: "one of your nodes" }) : null))) :
      h("p", { class: "muted", text: "None known yet." }),
    h("button", { class: "btn small", disabled: looking, "data-k": "announced-refresh", onclick: () => loadAnnounced("?refresh=1") },
      looking ? "Looking …" : "Look again"));
  const dialog = { nodes: true, render: () => dialogShell({ label: "Your nodes", wide: true },
    h("div", { class: "dh" }, h("h2", { text: "Your nodes" }), h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    h("div", { class: "db", "data-scroll": "nodes" },
      h("p", { class: "hint", style: "margin:0", text: "You are the same on every node - your key lives in your vault. Each group is read from one node; new groups and your inbox go to the default node (♦)." }),
      err ? h("p", { class: "error", text: err }) : null,
      list === null && !err ? h("p", { class: "muted", text: "Loading …" }) : null,
      list ? [list.nodes.map(nodeRow), addPart(), announcedPart()] : null),
    h("div", { class: "df" }, h("span", { text: list ? `${list.nodes.length} ${list.nodes.length === 1 ? "node" : "nodes"}` : "" }), h("span", { text: "Esc close" }))) };
  S.dialog = dialog;
  render();
  load(false).then(() => load(true));            // the list at once, what the nodes say after
  loadAnnounced();                                 // what this client knows of announced nodes
}

// A form in a dialog. Built once and kept on screen while the page behind it redraws
// (#85), as the compose window is (#47): rebuilding it on every redraw lost a resized
// text area, the scroll and undo in a field, and text typed in between. The dialog is
// built again only when it says so - ``refresh()`` on what this returns, for fields that
// change (a list that arrives, a choice that shows more) - and an error is written into
// it, not drawn anew.
// A choice in a form dialog shows as chosen: the dialog is built again with what was
// typed kept (render() alone keeps the node it has, so the choices did not change).
function redrawDialog() {
  if (S.dialog && S.dialog.refresh) S.dialog.refresh(); else render();
}

// A dialog with fields and a submit button, that keeps what was typed across redraws and
// shows the error.
// ``cls``, ``headButtons`` and ``aside`` (#178): a class on the dialog, buttons in its head
// and a panel beside the form - a help panel, say.
function formDialog({ label, title, focus, fields, submit, button, note, values, cls, headButtons, aside }) {
  let err = "";
  const vals = { ...(values || {}) };       // what you entered, also across a refresh()
  const keep = (e) => {
    if (!e.target.name || (e.target.type === "radio" && !e.target.checked)) return;   // the chosen radio only
    vals[e.target.name] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
  };
  const dialog = { focus };
  const showError = (msg) => {
    err = msg || "";
    const el = dialog.node && dialog.node.querySelector(".error");
    if (el) el.textContent = err;
  };
  const go = async (e) => {
    e && e.preventDefault();
    const f = dialog.node.querySelector("form");
    f.querySelectorAll("[name]").forEach(el => keep({ target: el }));
    showError("");
    try { await submit(vals, f); }
    catch (x) { showError(x.message); }
  };
  const form = () => h("form", { class: "db", onsubmit: go, oninput: keep, onchange: keep }, fields(vals),
    note ? h("p", { class: "hint", style: "margin:0", text: note }) : null,
    h("div", { class: "error", role: "alert", text: err }));
  const build = () => dialogShell({ label, cls: typeof cls === "function" ? cls() : cls },
    h("div", { class: "dh" }, h("h2", {}, title), headButtons ? headButtons() : null,
      h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
    aside ? h("div", { class: "fd-main" }, form(), aside()) : form(),
    h("div", { class: "df btns" }, h("button", { class: "btn", onclick: closeDialog }, "Cancel"),
      h("button", { class: "btn primary", onclick: go }, button)));
  dialog.refresh = () => {
    if (S.dialog !== dialog) return;          // closed, or another dialog came instead
    const old = dialog.node;
    old.querySelectorAll("form [name]").forEach(el => keep({ target: el }));
    dialog.node = build();
    if (old.parentNode) old.replaceWith(dialog.node);
  };
  dialog.node = build();
  dialog.render = () => dialog.node;
  S.dialog = dialog;
  render();
  return dialog;
}

// Add a key as a contact with a name of your own, never seen by others.
function openAddContact(key, name) {
  formDialog({ values: { key, name }, label: "Contact", title: key ? "Add contact" : "Add a contact", focus: key ? "#cname" : "#ckey", button: "Save",
    note: "The name is yours alone: others never see it, and nobody can fake it - it is tied to their key.",
    fields: (vals) => [
      h("label", { for: "ckey", text: "Their key" }),
      h("input", { id: "ckey", name: "key", class: "in mono", value: vals.key, "data-k": "ckey", placeholder: "ed25519:…", autocomplete: "off" }),
      h("label", { for: "cname", text: "Your name for them" }),
      h("input", { id: "cname", name: "name", class: "in", value: vals.name, "data-k": "cname", autocomplete: "off" })],
    submit: async (v) => {
      await api("POST", "/api/contacts", { key: v.key.trim(), name: v.name });
      closeDialog(); toast("Contact saved."); await loadSidebar(); if (S.gid && S.gid.startsWith("contact:")) { await loadGroup(); render(); }
    } });
}

// Your contacts, from the sidebar's chats (contacts are always among them).
function contactList() {
  return (S.sidebar && S.sidebar.contacts) || [];
}

// Close a chat (UN-RFC 0044 section 4.2): off the list on all your devices; the messages
// stay, and it comes back when one of you writes.
async function closeChat(key, label) {
  try { await api("POST", "/api/chats/close", { key, on: true }); } catch (x) { toast(x.message); return; }
  if (S.gid === "contact:" + key) { S.gid = CHATS; await loadGroup(); }   // back to the list (gui#172)
  closeDialog(); await loadSidebar(); render();
  toast(`Closed the chat with ${label}. It comes back when one of you writes.`);
}

// Remove a contact; the chat stays.
async function removeContact(key, label) {
  try { await api("POST", "/api/contacts", { key, remove: true }); } catch (x) { toast(x.message); return; }
  await loadSidebar(); render();
  toast(label + " is no longer a contact. The chat stays while you have one - close it with ⋯.");
}

// Who "To" means: a key, or a contact by name or the start of one (as the TUI's m).
function recipient(typed) {
  const t = (typed || "").trim();
  if (!t) throw new Error("Who to? A contact's name, or their key.");
  if (t.startsWith("ed25519:")) return t;
  const low = t.toLowerCase(), all = contactList();
  const exact = all.filter(c => c.label.toLowerCase() === low);
  const found = exact.length ? exact : all.filter(c => c.label.toLowerCase().startsWith(low));
  if (found.length === 1) return found[0].key;
  throw new Error(found.length ? "Several contacts start like that: " + found.map(c => c.label).join(", ") :
    "No contact by that name. Paste their key instead.");
}

// The address book (C), as the TUI's c: chat, write a post, rename, remove.
// Type to find someone (#118, unseenet#523): any part of the name you gave them, their
// key or a name they hold (sonia@lorensen). Up/Down choose, Enter chats, Esc clears the
// filter first and closes on the second press.
function contactMatches(c, q) {
  if (!q) return true;
  const words = [c.label, c.key, (c.key || "").replace(/^ed25519:/, ""), ...(c.names || [])];
  return words.some(w => (w || "").toLowerCase().includes(q));
}

// Your contacts (C): their list in the main pane (gui#209), no dialog any more.
function openContacts() {
  closeDialog();
  openGroup(CONTACTS);
}

// Write to someone by their key: a post (a subject, read on its own) or a chat
// (a line in a running conversation). UN-RFC 0028; the same choice as in the TUI.
function openWrite(key = "", kind = "post") {
  if (key) { pickedPerson(key, "", kind); return; }       // from a person: already chosen
  openPersonPicker(kind);
}

// What a chosen person opens: the chat itself, with the cursor in its input - or the
// compose window for a post (gui#209).
async function pickedPerson(key, label, kind) {
  closeDialog();
  if (kind === "post") { openPost(key, label); return; }
  await openGroup("contact:" + key);
  setTimeout(() => { const i = document.querySelector('[data-k="chat"]'); if (i) i.focus(); });
}

// The person picker (gui#209), in place of a To field: Chat | Post, a search that also
// takes a pasted key, recent people first, then contacts; arrows choose, Enter opens.
function openPersonPicker(kind = "chat", { title = null, onPick = null } = {}) {
  let query = "", at = 0;
  const looksLikeKey = (t) => /^ed25519:[a-z2-7]{20,}$/i.test(t.trim());
  const people = () => {
    const sb = S.sidebar || { people: [], contacts: [] };
    const recent = sb.people.map(p => ({ key: p.key, label: p.label, colour: p.colour, names: p.names, recent: true }));
    const seen = new Set(recent.map(p => p.key));
    const rest = contactList().filter(c => !seen.has(c.key))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
    const q = query.trim().toLowerCase();
    return [...recent, ...rest].filter(c => contactMatches(c, q));
  };
  // onPick: someone to send something to (Send to…, UN-RFC 0060 7.4) - a post, no Chat | Post
  const choose = (p) => { if (onPick) { closeDialog(); onPick(p); } else pickedPerson(p.key, p.label, kind); };
  const heading = () => title || (kind === "chat" ? "New private chat" : "New private post");
  S.dialog = { focus: "#pfind", render: () => {
    const list = people();
    if (at >= list.length) at = Math.max(0, list.length - 1);
    const firstRest = list.findIndex(p => !p.recent);
    return dialogShell({ label: heading(), cls: "picker" },
      h("div", { class: "dh" }, h("h2", { text: heading() }),
        onPick ? null : h("div", { class: "seg", role: "group", "aria-label": "Chat or post" },
          ["chat", "post"].map(k => h("button", { type: "button", class: "segbtn" + (kind === k ? " on" : ""),
            "aria-pressed": String(kind === k), onclick: () => { kind = k; render(); } }, k === "chat" ? "Chat" : "Post"))),
        h("button", { class: "btn icon", "aria-label": "Close", onclick: closeDialog }, svg(ICON.x))),
      h("div", { class: "side-filter cfind" }, svg(ICON.search, 16),
        h("label", { for: "pfind", class: "sr", text: "Find a contact, or paste a key" }),
        h("input", { id: "pfind", type: "search", "data-k": "pfind", autocomplete: "off", value: query,
          placeholder: "Find a contact, or paste a key", "aria-controls": "plist",
          "aria-activedescendant": list.length ? "p-" + at : null,
          oninput: (e) => { query = e.target.value; at = 0; render(); },
          onkeydown: (e) => {
            if (e.key === "Tab" && !e.shiftKey && !onPick) { e.preventDefault(); kind = kind === "chat" ? "post" : "chat"; render(); }
            else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault(); at = Math.max(0, Math.min(list.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); render();
              const row = document.getElementById("p-" + at); if (row) row.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (looksLikeKey(query)) choose({ key: query.trim(), label: "" });
              else if (list[at]) choose(list[at]);
            } else if (e.key === "Escape" && query) { e.preventDefault(); e.stopPropagation(); query = ""; at = 0; render(); }
          } })),
      h("div", { class: "db list", id: "plist", role: "listbox", "aria-label": "People" },
        looksLikeKey(query) ? h("div", { class: "cmd on", role: "option", "aria-selected": "true", onclick: () => choose({ key: query.trim(), label: "" }) },
          h("span", { class: "nm", text: (kind === "chat" ? "Chat with " : "Write to ") + query.trim().slice(0, 28) + "…" })) :
        list.length ? list.map((p, i) => [
          i === 0 && p.recent ? h("div", { class: "msect", text: "Recent" }) : null,
          i === firstRest && firstRest >= 0 ? h("div", { class: "msect", text: "Contacts" }) : null,
          h("div", { class: "cmd" + (i === at ? " on" : ""), id: "p-" + i, role: "option", "aria-selected": String(i === at),
            onmouseenter: () => { if (at !== i) { at = i; render(); } }, onclick: () => choose(p) },
            h("span", { class: `av xs c${p.colour}`, "aria-hidden": "true", text: initials(p.label) }),
            h("span", { class: "nm", text: p.label }))]) :
        h("p", { class: "muted", style: "padding:12px", text: query ? "Nobody matches - paste their key (they find it with K)." :
          "Nobody yet - paste someone's key (they find it with K)." })),
      h("div", { class: "df" }, h("span", { text: kind === "chat" ? "Sealed to their key: only the two of you can read it" :
        "A post with a subject, sealed to them" }), h("span", { text: onPick ? "↑↓ choose · Enter write" : "↑↓ choose · Enter open · Tab chat/post" })));
  } };
  render();
}

// The compose window for a post: subject, text, your signature; sent to their inbox.
// ``share``: sending a post on to them (Send to…, UN-RFC 0060 7.4), shown as a card.
async function openPost(key, who = "", subject = "", replyTo = null, quote = "", share = null) {
  const sig = await signatureText();
  const top = quote;
  const inbox = S.sidebar && S.sidebar.inbox.id;
  const to = who || key.slice(0, 20) + "…";
  openComposeWindow({ g: null, title: (share ? "Send to " : "Post to ") + to, subject, private: true, share,
    body: top + "\n" + (sig ? "-- \n" + sig + "\n" : ""), cursor: top.length,
    send: (subject, text, _notify, files, _tags, _languages, _days, card) => doSend("/api/private", inbox,
      { key, subject, body: text, ...(replyTo ? { reply_to: replyTo } : {}),
        ...(share ? { share: { group: share.group, id: share.id } } : {}),
        ...(files && files.length ? { files } : {}), ...(card ? { card } : {}) }, { text }) });
  if (!subject && !share) setTimeout(() => { const s = document.getElementById("subject"); if (s) s.focus(); });
}

// Create a group: name, type, view (threads, chat, feed, site), kinds, files and comments.
function openCreateGroup() {
  let gtype = "open", view = "threads", kinds = "both", files = "none", comments = "open";
  // a site is a channel (UN-RFC 0035 section 3): choosing Site makes it one, and
  // another type takes the group back to threads
  const choose = (name, value) => {
    if (name === "type") { gtype = value; if (value !== "channel" && view === "pages") view = "threads"; }
    else if (name === "kinds") kinds = value;
    else if (name === "files") files = value;
    else if (name === "comments") comments = value;
    else { view = value; if (value === "pages") gtype = "channel"; }
    redrawDialog();
  };
  const pick = (name, value, current, label, small) => h("button", { type: "button", class: "choice", "aria-pressed": String(current === value),
    onclick: () => choose(name, value) },
    h("span", {}, h("span", { text: label }), h("small", { text: small })));
  // how long threads take comments or replies (UN-RFC 0030 3.3): not for chat or sites,
  // nor a channel whose readers do not comment
  const daysAsked = () => view !== "chat" && view !== "pages" && !(gtype === "channel" && (view !== "feed" || comments === "none"));
  const about = () => view === "pages" ? "A site is a channel: you, and the people you add as posters, write its pages. The first page you write, index, is its home page."
    : view === "feed" ? (gtype === "channel" ? "A feed: entries newest first, comments under each. Only you (and your posters) post entries."
      : "A feed: entries newest first, comments under each. As an open group anyone posts entries; a channel is for one voice.")
    : null;
  formDialog({ label: "Create a group", title: "Create a group", focus: "#gname", button: "Create",
    note: "The group belongs to your key. Creating it costs some proof-of-work, and it is sent to your node now.",
    fields: (vals) => [
      h("label", { for: "gname", text: "Name" }),
      h("input", { id: "gname", name: "name", class: "in mono", "data-k": "gname", value: vals.name || "", placeholder: "e.g. dk.snak.marsvin or alt.test", autocomplete: "off" }),
      h("label", { text: "Who may write" }),
      h("div", { class: "choices row" },
        pick("type", "open", gtype, "Open", "anyone"),
        pick("type", "moderated", gtype, "Moderated", "posts need approval"),
        pick("type", "channel", gtype, "Channel", "only chosen people"),
        pick("type", "closed", gtype, "Closed", "members only, encrypted")),
      h("label", { text: "Shown as" }),
      h("div", { class: "choices row" },
        pick("view", "threads", view, "≡ Threads", "posts and replies"),
        pick("view", "chat", view, "» Chat", "messages in order"),
        pick("view", "feed", view, "☰ Feed", "entries with comments"),
        gtype !== "closed" ? pick("view", "pages", view, "⌂ Site", "pages that stay") : null),
      about() ? h("p", { class: "hint", style: "margin:0", text: about() }) : null,
      view === "feed" && gtype === "channel" ? [h("label", { text: "Comments" }),
        h("div", { class: "choices row" },
          pick("comments", "open", comments, "Anyone may comment", "under each entry"),
          pick("comments", "none", comments, "No comments", "announcements"))] : null,
      view !== "pages" ? [h("label", { text: "Takes" }),
        h("div", { class: "choices row" },
          pick("kinds", "both", kinds, "Both", "posts and chat lines"),
          pick("kinds", "post", kinds, "≡ Posts only", "a discussion group"),
          pick("kinds", "chat", kinds, "» Chat lines only", "a chat group"))] : null,
      h("label", { text: "Files" }),
      h("div", { class: "choices row" }, FILE_PICKS.map(([v, l, s]) => pick("files", v, files, l, s))),
      view === "chat" ? h("label", { class: "check" }, h("input", { type: "checkbox", name: "fast", checked: !!vals.fast }), " Fast delivery: nodes pass messages on at once (less hiding of where they came from)") : null,
      daysAsked() ? [h("label", { for: "gdays", text: view === "feed" ? "Comments close after … days" : "Replies close after … days" }),
        h("input", { id: "gdays", name: "comment_days", type: "number", min: 1, class: "in", "data-k": "gdays",
          value: vals.comment_days || "", placeholder: "empty: never" }),
        h("p", { class: "hint", style: "margin:0", text: "Days after a thread is started during which it takes " +
          (view === "feed" ? "comments" : "replies") + ". Each writer can choose shorter for their own." })] : null,
      h("label", { for: "gtitle", text: "Title" }),
      h("input", { id: "gtitle", name: "title", class: "in", "data-k": "gtitle", value: vals.title || "", placeholder: "One line about the group" })],
    submit: async (v) => {
      toast("Creating the group - proof-of-work takes a moment …");
      const { id } = await api("POST", "/api/groups", { name: v.name, type: gtype, view,
        kinds, fast: view === "chat" && !!v.fast, title: v.title,
        ...(gtype === "channel" && view === "feed" ? { comments } : {}),
        ...(daysAsked() && Number(v.comment_days) > 0 ? { comment_days: Math.floor(Number(v.comment_days)) } : {}),
        ...(files !== "none" ? { files } : {}) });
      closeDialog(); await loadSidebar(); await openGroup(id); toast("The group is created.");
    } });
}

// Invite a key to a closed group you own.
function openInvite() {
  const g = S.data && S.data.group;
  if (!g || !g.owner || g.type !== "closed") return;
  formDialog({ label: "Invite", title: "Invite to " + g.label, focus: "#ikey", button: "Invite",
    note: "They get the group's key, sealed to them. They find their own key with K.",
    fields: (vals) => [h("label", { for: "ikey", text: "Their key" }),
      h("input", { id: "ikey", name: "key", class: "in mono", "data-k": "ikey", value: vals.key || "", placeholder: "ed25519:…", autocomplete: "off" })],
    submit: async (v) => {
      await api("POST", `/api/groups/${encodeURIComponent(g.id)}/invite`, { key: v.key.trim() });
      closeDialog(); toast("Invited."); await loadGroup(); render();
    } });
}

// Your signature: the template, and a preview of it as it will be signed.
async function openSignature() {
  const cur = await api("GET", "/api/settings");
  formDialog({ values: { template: cur.signature }, label: "Signature", title: "Your signature", focus: "#sig", button: "Save",
    note: "Added below your posts (not chat). {name}, {key} and {fp} are filled in. Empty: no signature. At most 4 lines.",
    fields: (vals) => [h("label", { for: "sig", class: "sr", text: "Signature" }),
      h("textarea", { id: "sig", name: "template", class: "in mono", value: vals.template, "data-k": "sig", style: "min-height:100px" })],
    submit: async (v) => { await api("POST", "/api/settings", { signature: v.template }); closeDialog(); toast("Signature saved."); } });
}
