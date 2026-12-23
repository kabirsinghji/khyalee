# Khyal

The Sikh side of Kabir Singh's work: essays, readings, research, music and teaching.
Live at https://kabirsinghji.github.io/khyalee/ and a sister site to https://kabirsinghji.github.io/.

## How it works

- `data/khyal.json` holds everything on the site: its name and opening text, the sections, and every piece.
- `index.html` with `site.js` and `style.css` draws the contents page from that file, and one piece at `?p=<id>`.
  `?s=<section id>` is the contents page with that section open. A section with nothing in it is not shown.
- Beside the page, `site.js` draws the panel: a search of every piece, the sections with their pieces, and the
  switch between day and night.
- `graph.js` draws the graph: a dot for the contents page, each section and each piece, and a line wherever one links
  to another. A piece links to another piece by `[words](?p=its-id)` in its text. Beside a page it shows that page
  and the pages joined to it; the button above it opens the whole graph.
- A piece can carry tags (`"tags": ["…"]`, typed in the admin page's Tags box or picked from the buttons under it,
  which show every tag in use). Tags are not shown on the site. Two pieces that share a tag are joined by a line in
  the graph, as if each linked to the other, and the search finds a piece by its tags. The same word in any capitals
  is the same tag.
- `admin.html` edits that file in the browser and saves it to this repository through the GitHub API.
  In its list of pieces, a piece can be dragged onto another section to file it there.
  It needs a fine-grained access token with Contents: Read and write on this repository. It reuses the
  token the main site's admin page keeps on the same device.
  It asks for a password first, the same one as the CV tab of the main site's admin page (the `LOCK` line in
  `admin.html`). That only keeps casual visitors out; the page is public, and what protects the site is the token.

There is no build step. GitHub Pages serves the files as they are, and a saved change shows in about a minute.

## Substack

Substack refuses requests from GitHub's servers and from pages on other sites, so posts are carried over by hand,
from Kabir's own browser. The admin page has three steps under From Substack: a link that opens the Substack's own
list of posts (`/api/v1/posts`) as one page of text, select all and copy on that page, and paste into the box.
Any public post the site does not list yet (a post is known by its link) is added under Essays as a piece with its
text, ready to check and save. A post already listed gets the text if it has none and is otherwise left as it is, so
it can be moved to another section or reworded. A deleted one comes back the next time posts are pasted in; hide it
instead. Posts for paying readers, and posts not out yet, are left on Substack.

A piece with text opens on its own page here, with its link ("Read it on Substack") under the text.

## Writing a piece

In the Text box of the admin page:

- a blank line ends a paragraph
- `## Name` starts a section that folds
- `> ` starts a quotation
- `*italic*`, `**bold**`, `[words](https://address)`
- a margin note: `[^1]` in the text, and `[^1]: the note` on a line of its own
- a picture, recording or other file: press Upload a file; it is saved to `files/` and added as `![caption](files/name)`
- the first letter of the text is set large by itself

A piece with a link and no text sends the reader straight to the link.

## Writing

Notes and drafts are kept in the [Zibaldone](https://kabirsinghji.github.io/zibaldone/), a site of its own
(`kabirsinghji/zibaldone`). It can publish a finished piece here.
