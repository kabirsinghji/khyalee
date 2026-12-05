# Khyal

The Sikh side of Kabir Singh's work: essays, readings, research, music and teaching.
Live at https://kabirsinghji.github.io/khyalee/ and a sister site to https://kabirsinghji.github.io/.

## How it works

- `data/khyal.json` holds everything on the site: its name and opening text, the sections, and every piece.
- `index.html` with `site.js` and `style.css` draws the contents page from that file, and one piece at `?p=<id>`.
- `admin.html` edits that file in the browser and saves it to this repository through the GitHub API.
  It needs a fine-grained access token with Contents: Read and write on this repository. It reuses the
  token the main site's admin page keeps on the same device.

There is no build step. GitHub Pages serves the files as they are, and a saved change shows in about a minute.

## Substack

Every hour a GitHub Action (`.github/workflows/substack.yml`, running `tools/substack.py`) tries to read the feed of
the Substack named in `data/khyal.json` and add any post the site does not list yet, under Essays, as a piece that
links to the post. As of 5 December 2026 Substack answers GitHub's servers with 403 Forbidden, so the run adds
nothing and says so in its log; until that changes, add a new post in the admin page (Add a piece, its title, its link). A post already listed is left as it is, so it can be moved to another section, reworded or given its own
text in the admin page. A deleted one comes back at the next run; hide it instead. To add a post at once, run the
workflow by hand from the Actions tab. GitHub pauses scheduled workflows after 60 days without any change to the
repository; it says so by email, and the Actions tab has the button to turn it back on.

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
