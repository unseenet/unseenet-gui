"""Files where they were forgotten (#102, unseenet#496/#497) against a synthetic local
API: the Files choice when creating and editing a group, pictures on a chat line, and
pictures in a private post.

Run with: pip install -e '.[dev]' playwright; playwright install chromium;
python -m pytest -q tests/test_files_choice.py
"""

import base64
import re

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

from unseenet_gui.server import STATIC

playwright = pytest.importorskip("playwright.async_api")
expect = playwright.expect

TOKEN = "t" * 43
CHAT = "dk.foto.chat@abcd"
INBOX = "inbox:test"
PICTURES = {"max_size": 4194304, "types": ["image/*"]}
SONIA = "ed25519:sonia"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==")


def group(gid=CHAT):
    return {"id": gid, "label": "dk.foto.chat@abcd", "type": "open", "view": "chat",
            "owner_view": "chat", "hierarchy": "dk", "may_post": True, "owner": True,
            "kinds": ["chat", "post"], "unread": 0, "files": PICTURES, "node_files": True,
            "subscribed": True, "charter": "Vær søde.", "charter_type": None,
            "charter_tree": []}


class LocalAPI:
    """Synthetic answers only: no vault, Tor or outgoing messages."""

    def __init__(self):
        self.sent, self.created, self.settings, self.unexpected = [], [], [], []
        self.closed, self.contact_changes = [], []
        self.people = [{"id": "contact:" + SONIA, "key": SONIA, "name": "Sonia", "contact": True, "unread": 0}]

    async def events(self, request):
        ws = web.WebSocketResponse(protocols=["unseenet"])
        await ws.prepare(request)
        async for _ in ws:
            pass
        return ws

    async def handle(self, request):
        assert request.headers["X-Unseenet-Token"] == TOKEN
        path = request.path
        if path == "/api/state":
            data = {"unlocked": True, "connected": True, "status": "Connected",
                    "identity": {"display": "Me", "label": "Me", "key": "ed25519:me"}}
        elif path == "/x/gui/state":
            data = {"bootable": False, "web": False}
        elif path == "/api/languages":                  # the core's list (unseenet#694)
            data = {"languages": [{"code": "da", "name": "Dansk", "english": "Danish", "recognised": True}]}
        elif path == "/api/settings":
            data = {"signature_preview": "", "notices": {"send": True}}
        elif path == "/api/teams":                 # no team inboxes (gui#299)
            data = {"teams": []}
        elif path == "/api/councils":              # no councils (gui#297)
            data = {"councils": []}
        elif path == "/api/settings/clients/gui":
            data = {"client": "gui", "settings": {}}
        elif path == "/api/groups" and request.method == "POST":
            self.created.append(await request.json())
            data = {"id": "dk.ny@abcd"}
        elif path == "/api/groups":
            data = {"groups": [group()], "people": self.people, "inbox": {"id": INBOX},
                    "contacts": [{"id": "contact:" + SONIA, "key": SONIA, "name": "Sonia",
                                  "closed": not self.people}],
                    "hierarchies": [{"name": "dk", "tree": None}]}
        elif path == "/api/chats/close":
            self.closed.append(await request.json())
            self.people = []
            data = {"ok": True}
        elif path == "/api/contacts":
            self.contact_changes.append(await request.json())
            data = {"ok": True}
        elif path == "/api/profile":
            data = {"key": SONIA, "label": "Sonia", "mine": False, "hidden": False, "profile": None,
                    "address": "unseenet:" + "s" * 16, "feed": None, "following": False,
                    "theirs": {"feed": None, "site": None}}
        elif path == "/api/help/group-settings":       # the core's help (#178)
            data = {"intro": "Every save is a new version.", "settings": [
                {"key": k, "label": k.title(), "what": "What " + k + " does.",
                 "affects": "Readers.", "later": "Any time."}
                for k in ("title", "view", "files", "team_name", "low_latency")]}
        elif path.startswith("/x/gui/write/"):
            data = {"post": {"allowed": True}, "chat": {"allowed": True}}
        elif path.endswith("/settings"):
            self.settings.append(await request.json())
            data = {"ok": True}
        elif path.endswith("/post") or path == "/api/private":
            self.sent.append((path, await request.json()))
            data = {"job": "job-" + str(len(self.sent))}
        elif request.method == "GET" and path.startswith("/api/groups/"):
            gid = path.removeprefix("/api/groups/")
            data = {"group": group(gid), "rows": []}
            if gid.startswith("contact:"):            # a chat with a person
                data["group"] = {"id": gid, "label": "Sonia √", "type": "contact", "key": SONIA,
                                 "contact": True, "view": "chat", "hierarchy": "", "may_post": True,
                                 "kinds": ["chat", "post"], "unread": 0}
        elif path.endswith("/read"):
            data = {}
        elif path == "/api/pictures":
            data = {"pictures": {}}
        elif path == "/api/notifications":          # asked now and then (#126): nothing new
            data = {"settings": {"on": False, "content": False}, "count": 0, "items": []}
        elif path.startswith("/api/jobs/"):
            data = {"state": "sending"}
        else:
            self.unexpected.append((request.method, path))
            raise web.HTTPNotFound()
        return web.json_response(data)


@pytest.fixture
async def files_page(tmp_path):
    api = LocalAPI()
    app = web.Application()

    async def index(_request):
        return web.FileResponse(STATIC / "index.html")

    app.router.add_get("/", index)
    app.router.add_static("/static/", STATIC)
    app.router.add_get("/api/events", api.events)
    app.router.add_route("*", "/api/{path:.*}", api.handle)
    app.router.add_route("*", "/x/gui/{path:.*}", api.handle)
    picture = tmp_path / "have.png"
    picture.write_bytes(PNG)
    async with TestServer(app, host="127.0.0.1") as server, playwright.async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 1280, "height": 800})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            await page.goto(str(server.make_url("/")) + "#t=" + TOKEN)
            await page.wait_for_load_state("networkidle")
            yield page, api, picture
        finally:
            await browser.close()
        assert errors == []
        assert api.unexpected == []


async def palette(page, command):
    await page.keyboard.press("Control+k")
    await page.keyboard.type(command)
    await page.keyboard.press("Enter")


async def test_create_a_group_that_takes_pictures(files_page):
    page, api, _ = files_page
    await palette(page, "Create a group")
    dialog = page.locator(".dialog")
    await dialog.locator("#gname").fill("dk.ny")
    await dialog.get_by_role("button", name=re.compile("^Pictures up to")).click()
    await dialog.get_by_role("button", name="Create", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("created")
    assert api.created and api.created[0]["files"] == "pictures"


async def test_edit_a_group_files(files_page):
    page, api, _ = files_page
    await page.get_by_role("button", name=re.compile("dk.foto.chat")).first.click()
    await page.evaluate("openEditGroup()")
    dialog = page.locator(".dialog")
    await expect(dialog.get_by_role("button", name=re.compile("^Pictures up to"))).to_have_attribute("aria-pressed", "true")
    pdf = dialog.get_by_role("button", name=re.compile("^Pictures and PDFs"))
    await pdf.scroll_into_view_if_needed()
    await pdf.click()
    await expect(pdf).to_have_attribute("aria-pressed", "true")
    await dialog.get_by_role("button", name="Save", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("updated")
    assert api.settings[-1]["files"] == "pictures+pdf"


async def test_edit_group_has_help(files_page):
    """#178: Help beside Edit group - the core's words for the settings shown here, and
    what you typed stays when it opens."""
    page, api, _ = files_page
    await page.get_by_role("button", name=re.compile("dk.foto.chat")).first.click()
    await page.evaluate("openEditGroup()")
    dialog = page.locator(".dialog.edit-group")
    panel = dialog.locator("#settings-help")
    await expect(panel).to_be_hidden()
    await dialog.locator("#etitle").fill("Nyt navn")
    await dialog.get_by_role("button", name="Help", exact=True).click()
    await expect(panel).to_be_visible()
    await expect(panel).to_contain_text("Every save is a new version.")
    await expect(panel.locator("h3")).to_have_text(["Title", "View", "Files"])   # shown here, in order
    await expect(dialog.locator("#etitle")).to_have_value("Nyt navn")
    await dialog.get_by_role("button", name="Hide help").click()
    await expect(panel).to_be_hidden()


async def test_a_picture_on_a_chat_line(files_page):
    page, api, picture = files_page
    await page.get_by_role("button", name=re.compile("dk.foto.chat")).first.click()
    await expect(page.locator('[data-k="chat"]')).to_be_visible()
    await page.set_input_files("#chatfiles", str(picture))
    await expect(page.locator(".chatfiles")).to_contain_text("have.png")
    await page.locator('[data-k="chat"]').fill("Min have")
    await page.keyboard.press("Enter")
    await expect(page.locator(".chatfiles")).to_have_count(0)
    path, body = api.sent[-1]
    assert path.endswith("/post") and body.get("kind", "chat" if body.get("chat") else None) == "chat"
    assert body["body"] == "Min have"
    assert [f["name"] for f in body["files"]] == ["have.png"]
    assert base64.b64decode(body["files"][0]["data"]) == PNG


async def test_a_private_post_takes_pictures(files_page):
    page, api, _ = files_page
    await page.evaluate("openWrite('ed25519:someone', 'post')")
    await expect(page.locator("#body")).to_be_visible()
    await expect(page.locator(".toolbar label[for=cfiles]")).to_be_visible()   # the paperclip (gui#203)


async def test_create_a_site_makes_it_a_channel(files_page):
    """unseenet#515: Site under Shown as - a site is a channel (UN-RFC 0035 section 3)."""
    page, api, _ = files_page
    await palette(page, "Create a group")
    dialog = page.locator(".dialog")
    await dialog.locator("#gname").fill("dk.side")
    await dialog.get_by_role("button", name=re.compile("Site")).click()
    await expect(dialog.get_by_role("button", name=re.compile("^Channel"))).to_have_attribute("aria-pressed", "true")
    await expect(dialog).to_contain_text("A site is a channel")
    await dialog.get_by_role("button", name="Create", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("created")
    assert api.created[-1]["view"] == "pages" and api.created[-1]["type"] == "channel"


async def test_create_a_feed_with_comments(files_page):
    page, api, _ = files_page
    await palette(page, "Create a group")
    dialog = page.locator(".dialog")
    await dialog.locator("#gname").fill("dk.nyt")
    await dialog.get_by_role("button", name=re.compile("^Channel")).click()
    await dialog.get_by_role("button", name=re.compile("Feed")).click()
    await dialog.get_by_role("button", name=re.compile("^No comments")).click()
    await dialog.get_by_role("button", name="Create", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("created")
    body = api.created[-1]
    assert body["view"] == "feed" and body["type"] == "channel" and body["comments"] == "none"


async def test_close_a_chat_from_the_list(files_page):
    """A chat leaves the list with its Close button (UN-RFC 0044 4.2, gui#217); the contact stays."""
    page, api, _ = files_page
    await page.locator(".chats-item").click()                 # the full list (gui#172)
    row = page.locator(".chats-list .listrow").filter(has_text="Sonia")
    await expect(row.get_by_role("button", name="Post", exact=True)).to_be_visible()
    await expect(row.locator(".more")).to_have_count(0)        # buttons, not a ⋯ menu (gui#217)
    await row.get_by_role("button", name="Close", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("Closed the chat with Sonia")
    assert api.closed == [{"key": SONIA, "on": True}]
    await expect(page.locator(".chats-list")).to_contain_text("Closed - back when one of you writes")
    closed = page.locator(".chats-list .listrow.closed").filter(has_text="Sonia")
    await expect(closed.get_by_role("button", name="Chat", exact=True)).to_be_visible()
    await expect(closed.get_by_role("button", name="Close", exact=True)).to_have_count(0)
    await page.get_by_role("button", name="Your contacts").click()   # still a contact (gui#209)
    await expect(page.locator(".contacts-list")).to_contain_text("Sonia")


async def test_a_chat_has_close_chat_not_unsubscribe(files_page):
    page, api, _ = files_page
    await page.locator(".chats-item").click()
    await page.locator(".chats-list .listrow .item").filter(has_text="Sonia").click()
    await expect(page.get_by_role("button", name="Close chat")).to_be_visible()
    await page.get_by_role("button", name="About this group").click()
    dialog = page.locator(".dialog")
    await expect(dialog.get_by_role("button", name="Close chat")).to_be_visible()
    assert await dialog.get_by_role("button", name="Leave").count() == 0


async def test_contacts_from_the_profile_and_private_chats_at_the_top(files_page):
    page, api, _ = files_page
    await page.evaluate("openProfile('ed25519:sonia', 'Sonia')")
    await page.locator(".dialog").get_by_role("button", name="Remove contact").click()
    await expect(page.locator(".toast")).to_contain_text("no longer a contact")
    assert api.contact_changes == [{"key": SONIA, "remove": True}]
    # gui#172: a fixed item, no foldable chats heading among the groups
    await expect(page.locator(".fold-chats")).to_have_count(0)
    item = page.locator(".chats-item")
    await expect(item).to_have_text("Private chats")
    await expect(page.locator("nav.side .personrow")).to_have_count(0)     # nothing unread
    api.people[0]["unread"] = 2
    await page.evaluate("loadSidebar()")
    await expect(item.locator(".count")).to_have_text("2")
    await expect(page.locator(".chats-sub .personrow")).to_contain_text("Sonia")
    await item.click()
    await expect(page.locator(".ghead h1")).to_have_text("Private chats")
    await expect(page.locator(".chats-list")).to_contain_text("Sonia")
    await page.locator("#chatfilter").fill("zz")
    await expect(page.locator(".chats-list")).to_contain_text("No chat matches")


async def test_the_sidebar_filter_and_the_palette_button(files_page):
    """gui#114: the box filters the sidebar; the palette opens from the small button."""
    page, api, _ = files_page
    await page.locator("nav.side .cmd-btn").click()
    await expect(page.locator("#palette")).to_be_visible()
    await page.keyboard.press("Escape")
    box = page.locator("#sidefilter")
    await box.fill("foto")
    results = page.locator("nav.side .side-results")
    await expect(results.locator(".item")).to_have_count(1)
    await expect(results).to_contain_text("dk.foto.chat")
    await expect(page.locator(".personrow")).to_have_count(0)      # the rest is hidden
    await box.fill("sonia")
    await expect(results).to_contain_text("Sonia")
    await box.press("Escape")
    await expect(page.locator("nav.side .side-results")).to_have_count(0)
    await expect(page.locator(".chats-item")).to_be_visible()      # chats: the item, not a list
    await box.fill("foto")
    await box.press("Enter")                                        # opens the first
    await expect(page.locator(".ghead h1")).to_contain_text("dk.foto.chat")


async def test_the_post_composer_has_room_and_a_toolbar(files_page):
    """gui#203: bigger, ⤢ makes it nearly the whole window and is remembered; a toolbar
    with bold and quote; the footer short."""
    page, api, _ = files_page
    await page.evaluate("openWrite('ed25519:someone', 'post')")
    win = page.locator(".dialog.compose-win")
    await expect(win).to_be_visible()
    await expect(win).not_to_have_class(re.compile(r"\bbig\b"))
    await page.locator('[data-k="cgrow"]').click()
    await expect(win).to_have_class(re.compile(r"\bbig\b"))
    assert await page.evaluate("localStorage.getItem('unseenet.composeBig')") == "1"
    body = page.locator("#body")
    await body.fill("hej")
    await body.evaluate("el => el.setSelectionRange(0, 3)")
    await page.get_by_role("button", name="Bold").click()
    await expect(body).to_have_value("**hej**")
    await expect(page.locator(".dialog .df")).to_contain_text("Sealed to them")
    await page.keyboard.press("Escape")
    await page.evaluate("openWrite('ed25519:someone', 'post')")
    await expect(page.locator(".dialog.compose-win.big")).to_be_visible()   # remembered


async def test_a_groups_charter_not_rules(files_page):
    """unseenet#726, #231: the owner's text about the group is its charter - in About this
    group and in Edit group, sent as charter and charter_type; "rules" is only your own."""
    page, api, _ = files_page
    await page.get_by_role("button", name=re.compile("dk.foto.chat")).first.click()
    await page.evaluate("openInfo()")
    info = page.locator(".dialog")
    await expect(info.locator("h3").first).to_have_text("Charter")
    await expect(info).to_contain_text("Vær søde.")
    await expect(info).not_to_contain_text("Rules")
    await page.keyboard.press("Escape")
    await page.evaluate("openEditGroup()")
    dialog = page.locator(".dialog.edit-group")
    box = dialog.locator("#echarter")
    await expect(box).to_have_value("Vær søde.")
    await expect(dialog.locator("label[for=echarter]")).to_contain_text("never enforced by machines")
    await box.fill("# Velkommen\n\n- vær søde")
    await dialog.locator("input[name=markdown]").check()     # was plain text: ticked here
    await dialog.get_by_role("button", name="Save", exact=True).click()
    await expect(page.locator(".toast")).to_contain_text("updated")
    sent = api.settings[-1]
    assert sent["charter"] == "# Velkommen\n\n- vær søde" and "rules" not in sent
    assert sent["charter_type"].startswith("text/markdown")
