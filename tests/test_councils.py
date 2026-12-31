"""Councils in the GUI (gui#297, unseenet#928) against a synthetic local API: Councils in
the sidebar with the open hearings counted, the list, one council in people's words - what
it keeps, its summary, a hearing with its objections, the log once per entry, the members
- objecting to a proposal (said first to be public), a key not ripened enough, and Show
raw for the articles themselves.

Run with: pip install -e '.[dev]' playwright; playwright install chromium;
python -m pytest -q tests/test_councils.py
"""

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from unseenet_gui.server import STATIC

playwright = pytest.importorskip("playwright.async_api")
expect = playwright.expect

TOKEN = "t" * 43
INBOX = "inbox@me"
LISTS = "unseenet.lists@727td54rrn4glwoh"
NAMES = "unseenet.names@xvchjwehdhfptpza"
TALK = "unseenet.council.talk@727td54rrn4glwoh"
M1, M2, M3 = "ed25519:aaaaaaaaaaaaaaaaaaaaaaaa", "ed25519:bbbbbbbbbbbbbbbbbbbbbbbb", "ed25519:cccccccccccccccccccc"
OUT = "ed25519:outsiderxxxxxxxxxxxxxxx"


def hearing(pid, state, objectors=(), can=True):
    return {"id": pid, "kind": "manifest", "seq": 3, "change": {}, "urgent": False, "state": state,
            "reason": "So that no single key holds it (UN-RFC 0038).", "objections": len(objectors),
            "active": 3, "closes": "2027-01-14T17:10:00+00:00", "applies": None,
            "text": "The council keeps the gateway directory, where gateways announce themselves.",
            "state_text": ("Open until 14 Jan 2027, 17:10 UTC. 1 objection so far; 2 would extend the "
                           "hearing, 4 would stop it.") if state == "open" else
                          "Passed on 1 Dec 2026 with 0 objections. It applies from 2 Dec 2026.",
            "extend_at": 2, "stop_at": 4, "objectors": list(objectors), "you_objected": False,
            "can_object": can and state == "open",
            "why_not": "" if can or state != "open" else
                       "Your key is ripened to level 2; objections count from level 3. Let it ripen first."}


class CouncilAPI:
    def __init__(self, ripe=True, member=False):
        self.requests, self.ripe, self.member = [], ripe, member

    def councils(self):
        return [{"group": NAMES, "name": "unseenet.names", "project": True, "counts": True, "title": "",
                 "keeps": "Gives out names by public rules: who gets which name, and for how long.",
                 "members": 3, "full": 3, "you": None, "open_hearings": 0, "disputed": False, "talk": None},
                {"group": LISTS, "name": "unseenet.lists", "project": True, "counts": True, "title": "",
                 "keeps": "Keeps the network's shared lists: the node list, the root list and the gateway directory.",
                 "members": 3, "full": 3, "you": None, "open_hearings": 1, "disputed": False, "talk": TALK}]

    def council(self):
        members = [{"key": k, "full": True, "joined": "2026-11-02T00:00:00+00:00", "by_founder": False,
                    "you": self.member and i == 1, "name": "you" if self.member and i == 1 else f"member {i + 1}"}
                   for i, k in enumerate((M1, M2, M3))]
        return {"group": LISTS, "counts": True, "name": "unseenet.lists", "type": "channel", "title": "",
                "seq": 4, "members": members, "full": 3, "disputed": False, "talk": TALK,
                "you": "full member" if self.member else None,
                "founding": {"founder": M1, "name": "member 1", "you": False, "until": "2029-11-02T00:00:00+00:00",
                             "size": 9, "renounced": False, "lasts": True},
                "keeps": self.councils()[1]["keeps"],
                "summary": ["A council of 3: all full members.",
                            "In its founding period until 2 Nov 2029, or until it has 9 full members (6 to go). Founder: member 1.",
                            "Until others join, every seat may be run by the founder."]}

    def log(self):
        return [{"subject": "hearing p2 closed", "kind": "hearing-closed", "date": "2026-12-02T20:50:00+00:00",
                 "text": "A proposal passed with 0 objections: The council takes on the sources list.",
                 "by": [M1, M2, M3], "by_names": ["member 1", "member 2", "member 3"],
                 "message_ids": ["<a@x>", "<b@x>", "<c@x>"]},
                {"subject": "founding 4", "kind": "founding", "date": "2026-12-02T20:50:00+00:00",
                 "text": "The council is in its founding period until 2 Nov 2029, or until it has 9 full members (6 to go).",
                 "by": [M1], "by_names": ["member 1"], "message_ids": ["<d@x>"]}]

    def groups(self):
        return [{"id": "dk.snak@x", "label": "dk.snak", "type": "open", "view": "threads", "hierarchy": "dk",
                 "unread": 0, "kinds": ["post"], "may_post": True},
                {"id": INBOX, "label": "Private posts", "type": "inbox", "view": "threads", "hierarchy": "inbox",
                 "unread": 0, "kinds": ["post"], "owner": True},
                {"id": TALK, "label": "unseenet.council.talk", "type": "open", "view": "threads",
                 "hierarchy": "unseenet", "unread": 0, "kinds": ["post"], "may_post": True}]

    async def events(self, request):
        ws = web.WebSocketResponse(protocols=["unseenet"])
        await ws.prepare(request)
        async for _ in ws:
            pass
        return ws

    async def handle(self, request):
        path = request.path
        body = await request.json() if request.method == "POST" and request.can_read_body else {}
        if request.method == "POST":
            self.requests.append((path, body))
        if path == "/api/state":
            data = {"unlocked": True, "connected": True, "status": "Connected",
                    "identity": {"display": "Me", "label": "Me", "key": "ed25519:me"}}
        elif path == "/x/gui/state":
            data = {"bootable": False, "web": False}
        elif path == "/api/settings":
            data = {"notices": {"send": True}}
        elif path == "/api/groups":
            data = {"groups": self.groups(), "people": [], "inbox": {"id": INBOX},
                    "hierarchies": [{"name": n, "tree": None} for n in ("dk", "unseenet", "inbox")]}
        elif path == "/api/teams":
            data = {"teams": []}
        elif path == "/api/councils":
            data = {"councils": self.councils()}
        elif path == "/api/council" and request.method == "GET":
            data = self.council()
        elif path == "/api/council" and body.get("action") == "preview":
            data = {"posted": None, "ok": True, "why": "", "council": self.council(),
                    "text": "Read it before you sign: your copy counts towards it."}
        elif path == "/api/council":
            data = {"posted": "<o@x>", "text": "Your objection is posted. Everybody can see it.",
                    "council": self.council()}
        elif path == "/api/council/hearings":
            objector = {"key": OUT, "name": "ed25519:outsider…", "reason": "Too soon", "counts": False,
                        "date": "2026-12-30T10:00:00+00:00"}
            data = {"group": LISTS, "hearings": [hearing("p2", "passed"),
                                                 hearing("p1", "open", [objector], self.ripe)]}
        elif path == "/api/council/log":
            data = {"group": LISTS, "entries": self.log()}
        elif path == "/api/council/reports":
            data = {"group": LISTS, "days": [{"date": "2026-12-30", "text": "30 Dec 2026: all 3 members reached the same 4 entries.",
                                              "members": [{"key": M1, "name": "member 1", "reached": 4, "missed": [],
                                                           "text": "member 1 reached 4 of 4."}]}]}
        elif path == "/api/council/claims":
            data = {"group": LISTS, "claims": [{"id": "<c@x>", "date": "2026-12-30T10:00:00+00:00", "state": "waiting",
                                                "sender": OUT, "action": "claim", "name": "dk", "expires": None,
                                                "text": "ed25519:outsider… claims the top-level hierarchy dk. The result shows in the root list."}]}
        elif path == "/api/council/candidates":
            data = {"group": LISTS, "members": {M3: [{"key": OUT, "name": "ed25519:outsider…", "reason": "Silent",
                                                     "date": "2026-12-29T10:00:00+00:00"}]},
                    "candidates": [{"key": "ed25519:shadowxxxx", "name": "ed25519:shadowxx…", "reported": 41,
                                    "window": 60, "need": 55, "level": 4, "sponsors": [], "founder_asked": False,
                                    "objections": [], "text": ["ed25519:shadowxx… runs a shadow: it reported on 41 of the last 60 settled days; 55 are needed."]}]}
        elif request.method == "GET" and path.startswith("/api/groups/"):
            gid = path[len("/api/groups/"):]
            g = next((g for g in self.groups() if g["id"] == gid), None) or \
                {"id": gid, "label": gid.split("@")[0], "type": "channel", "view": "threads",
                 "hierarchy": "unseenet", "unread": 0, "kinds": ["post"]}
            data = {"group": g, "rows": []}
        elif path == "/api/pictures":
            data = {"pictures": {}}
        else:
            data = {}
        return web.json_response(data)


@pytest.fixture
async def council_page(request):
    api = CouncilAPI(**getattr(request, "param", {}))
    app = web.Application()

    async def index(_request):
        return web.FileResponse(STATIC / "index.html")

    app.router.add_get("/", index)
    app.router.add_static("/static/", STATIC)
    app.router.add_get("/api/events", api.events)
    app.router.add_route("*", "/api/{path:.*}", api.handle)
    app.router.add_route("*", "/x/gui/{path:.*}", api.handle)
    async with TestServer(app, host="127.0.0.1") as server, playwright.async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            await page.goto(str(server.make_url("/")) + "#t=" + TOKEN)
            await page.wait_for_load_state("networkidle")
            yield page, api
        finally:
            await browser.close()
        assert errors == []


async def open_lists(page):
    await page.locator('[data-k="councils"]').click()
    await expect(page.locator(".ghead h1")).to_have_text("Councils")
    await page.locator('[data-k="council:unseenet.lists"]').click()
    await expect(page.locator(".ghead h1")).to_have_text("unseenet.lists")


async def test_councils_in_the_sidebar_and_the_list(council_page):
    page, _ = council_page
    item = page.locator('[data-k="councils"]')
    await expect(item).to_have_count(1)
    await expect(item.locator(".count")).to_have_text("1")            # one open hearing
    await item.click()
    await expect(page.locator(".council-row")).to_have_count(2)
    await expect(page.locator('[data-k="council:unseenet.lists"]')).to_contain_text("the gateway directory")


async def test_a_council_in_peoples_words(council_page):
    page, _ = council_page
    await open_lists(page)
    await expect(page.locator(".ghead .chip").first).to_have_text("council of 3")
    about = page.locator(".council-about")
    await expect(about).to_contain_text("Keeps the network's shared lists")
    await expect(about).to_contain_text("every seat may be run by the founder")
    open_card = page.locator('[data-k="hearing:p1"]')
    await expect(open_card).to_contain_text("The council keeps the gateway directory")
    await expect(open_card).to_contain_text("2 would extend the hearing")
    await expect(open_card.locator(".objections")).to_contain_text("Too soon")
    await expect(open_card.locator(".objections")).to_contain_text("does not count")
    await expect(page.locator('[data-k="hearing:p2"]')).to_contain_text("Passed on 1 Dec 2026")
    log = page.locator("ul.council-log:not(.council-days):not(.council-claims) > li")
    await expect(log).to_have_count(2)                                 # each entry once
    await expect(log.first).to_contain_text("all 3 members' replicas")
    await expect(page.locator(".council-members .member")).to_have_count(3)
    # no raw JSON anywhere a person reads
    assert "{" not in await page.locator(".content.council").inner_text()


async def test_objecting_says_it_is_public(council_page):
    page, api = council_page
    await open_lists(page)
    await page.locator('[data-k="object:p1"]').click()
    dlg = page.locator(".dialog")
    await expect(dlg).to_contain_text("Your objection is public")
    await expect(dlg).to_contain_text("With 4 objections the proposal stops")
    await dlg.locator("#obj-reason").fill("Not before the gateways have announced")
    await dlg.locator('[data-k="obj-send"]').click()
    await expect(dlg).to_have_count(0)
    assert api.requests[-1] == ("/api/council", {"group": LISTS, "action": "object", "key": "p1",
                                                 "reason": "Not before the gateways have announced",
                                                 "withdraw": False})


@pytest.mark.parametrize("council_page", [{"ripe": False}], indirect=True)
async def test_an_unripe_key_is_told_why(council_page):
    page, api = council_page
    await open_lists(page)
    button = page.locator('[data-k="object:p1"]')
    await expect(button).to_have_attribute("aria-disabled", "true")
    await button.click(force=True)                                    # it says why, not nothing
    await expect(page.locator(".toast")).to_contain_text("ripened to level 2")
    await expect(page.locator(".dialog")).to_have_count(0)
    assert not [r for r in api.requests if r[0] == "/api/council"]


async def test_talk_and_show_raw(council_page):
    page, _ = council_page
    await open_lists(page)
    await page.locator('[data-k="council-raw"]').click()
    await expect(page.locator(".ghead h1")).to_have_text("unseenet.lists")
    await expect(page.locator(".content.council")).to_have_count(0)    # the articles themselves
    await page.locator('[data-k="councils"]').click()
    await page.locator('[data-k="council:unseenet.lists"]').click()
    await page.locator('[data-k="council-talk"]').click()
    await expect(page.locator(".ghead h1")).to_have_text("unseenet.council.talk")


async def test_reports_candidates_and_objections_to_members(council_page):
    page, api = council_page
    await open_lists(page)
    await expect(page.locator(".council-days")).to_contain_text("all 3 members reached the same 4 entries")
    await expect(page.locator(".council-claims")).to_contain_text("claims the top-level hierarchy dk")
    await expect(page.locator('[data-k="candidate:ed25519:shadowxxxx"]')).to_contain_text("41 of the last 60")
    await expect(page.locator('[data-k="sponsor:ed25519:shadowxxxx"]')).to_have_count(0)   # not a member
    await expect(page.locator('[data-k="member:member 3"] .objections')).to_contain_text("Silent")
    await expect(page.locator('[data-k="council-resign"]')).to_have_count(0)
    await page.locator('[data-k="object-candidate:ed25519:shadowxxxx"]').click()
    dlg = page.locator(".dialog")
    await expect(dlg).to_contain_text("Your objection is public")
    await dlg.locator('[data-k="kobj-send"]').click()                   # no reason: said, not sent
    await expect(page.locator(".toast")).to_contain_text("Say why")
    await dlg.locator("#kobj-reason").fill("Unknown operator")
    await dlg.locator('[data-k="kobj-send"]').click()
    await expect(dlg).to_have_count(0)
    assert api.requests[-1] == ("/api/council", {"group": LISTS, "action": "object",
                                                 "key": "ed25519:shadowxxxx", "reason": "Unknown operator"})


@pytest.mark.parametrize("council_page", [{"member": True}], indirect=True)
async def test_a_member_sponsors_and_is_warned_before_stepping_down(council_page):
    page, api = council_page
    await open_lists(page)
    await page.locator('[data-k="sponsor:ed25519:shadowxxxx"]').click()
    await expect(page.locator(".dialog")).to_contain_text("a promise, not a vote")
    await page.locator('[data-k="act-send"]').click()
    assert api.requests[-1] == ("/api/council", {"group": LISTS, "action": "sponsor", "key": "ed25519:shadowxxxx"})
    await page.locator('[data-k="council-resign"]').click()
    await expect(page.locator(".dialog")).to_contain_text("This cannot be undone")
    await page.locator(".dialog").get_by_role("button", name="Cancel").click()
    assert not [r for r in api.requests if r[1].get("action") == "resign"]


async def test_a_draft_is_shown_in_words_before_it_is_signed(council_page, tmp_path):
    page, api = council_page
    draft = tmp_path / "unseenet.lists.council.json"
    draft.write_text('{"v": 1, "group": "%s", "body": "{}"}' % LISTS)
    await page.locator('[data-k="councils"]').click()
    async with page.expect_file_chooser() as chooser:
        await page.locator('[data-k="sign-draft"]').click()
    await (await chooser.value).set_files(str(draft))
    dlg = page.locator(".dialog")
    await expect(dlg).to_contain_text("Keeps the network's shared lists")
    await expect(dlg).to_contain_text("Read it before you sign")
    assert api.requests[-1][1]["action"] == "preview"
    await dlg.locator('[data-k="sign-send"]').click()
    await expect(dlg).to_have_count(0)
    assert api.requests[-1] == ("/api/council", {"group": LISTS, "action": "sign", "body": "{}", "also": []})
