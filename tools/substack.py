#!/usr/bin/env python3
"""Adds new Substack posts to data/khyal.json.

Run by .github/workflows/substack.yml every hour. It reads the feed of the Substack named in
data/khyal.json and adds each post the site does not list yet, as a piece that links to the post:
its title, its date and its subtitle. A post is known by its link, so one already on the site is
left exactly as it is, whatever has been changed about it in the admin page (its section, its
wording, text added to it, hidden). Deleting such a piece brings it back at the next run; to keep
a post off the site, tick "Keep it off the site for now" instead.

New posts go into the section whose id is "essays", or the first section if there is none.
A feed that cannot be read is reported and never fails the run.
"""
import email.utils
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "khyal.json")


def key(url):
    """A post's link without its query or closing slash, so the same post always compares equal."""
    return re.sub(r"[?#].*$", "", url or "").rstrip("/").lower()


def main():
    with open(DATA, encoding="utf-8") as f:
        data = json.load(f)
    base = (data.get("site", {}).get("substack") or "").rstrip("/")
    feed = os.environ.get("KHYAL_FEED") or (base + "/feed" if base else "")
    if not feed:
        print("No Substack address in data/khyal.json; nothing to do.")
        return 0
    try:
        req = urllib.request.Request(feed, headers={"User-Agent": "Mozilla/5.0 (compatible; khyalee-site-sync)"})
        with urllib.request.urlopen(req, timeout=30) as r:
            root = ET.fromstring(r.read())
    except Exception as e:  # the next run tries again
        print("::warning::Could not read %s: %s" % (feed, e))
        return 0

    pieces = data.setdefault("pieces", [])
    have = {key(p.get("link")) for p in pieces if p.get("link")}
    ids = {p.get("id") for p in pieces}
    sections = [s.get("id") for s in data.get("sections", [])]
    section = "essays" if "essays" in sections else (sections[0] if sections else "essays")
    added = []
    for item in root.iter("item"):
        link = (item.findtext("link") or "").strip()
        title = (item.findtext("title") or "").strip()
        if not link or not title or key(link) in have:
            continue
        piece = {"id": "", "section": section, "title": title}
        when = email.utils.parsedate_to_datetime(item.findtext("pubDate")) if item.findtext("pubDate") else None
        if when:
            piece["date"] = when.strftime("%Y-%m-%d")
        subtitle = re.sub(r"<[^>]+>", "", item.findtext("description") or "").strip()
        if subtitle:
            piece["summary"] = subtitle
        piece["link"] = link
        slug = re.sub(r"[^a-z0-9]+", "-", key(link).rsplit("/", 1)[-1]).strip("-")[:60] or "post"
        piece["id"], n = slug, 2
        while piece["id"] in ids:
            piece["id"], n = "%s-%d" % (slug, n), n + 1
        ids.add(piece["id"])
        have.add(key(link))
        added.append(piece)
    if not added:
        print("Nothing new on Substack.")
        return 0
    pieces[:0] = added
    with open(DATA, "w", encoding="utf-8") as f:   # the same layout the admin page writes
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    for p in added:
        print("Added:", p["title"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
