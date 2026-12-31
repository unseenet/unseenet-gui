"""A group's coverage (unseenet#863, UN-RFC 0055 section 7) against a synthetic local API:
a group none of your nodes carries says so in its head, with how many announced nodes do,
and About this group says how many announced nodes carry it.

Run with: pip install -e '.[dev]' playwright; playwright install chromium;
python -m pytest -q tests/test_coverage.py
"""

import pytest

from test_councils import CouncilAPI, council_page  # noqa: F401 - the same page and API

playwright = pytest.importorskip("playwright.async_api")
expect = playwright.expect


ORIGINAL = CouncilAPI.groups


def groups(self):
    out = ORIGINAL(self)
    out[0] = {**out[0], "listed": False,
              "coverage": {"nodes": 2, "checked": 1, "addresses": [], "text": "Carried by 2 announced nodes, 1 of them checked."}}
    return out


@pytest.fixture(autouse=True)
def not_carried(monkeypatch):
    monkeypatch.setattr(CouncilAPI, "groups", groups)


async def test_a_group_your_nodes_do_not_carry(council_page):
    page, _ = council_page
    await page.evaluate("openGroup('dk.snak@x')")
    await expect(page.locator(".ghead h1")).to_have_text("dk.snak")
    line = page.locator("[data-k='not-carried']")
    await expect(line).to_contain_text("None of your nodes carries this group.")
    await expect(line).to_contain_text("Carried by 2 announced nodes, 1 of them checked.")
    await expect(line).to_contain_text("Add one of them under Your nodes.")
    await page.evaluate("openInfo()")                 # About this group
    await expect(page.locator("[data-k='coverage']")).to_contain_text("Not by your nodes. Carried by 2 announced nodes")
