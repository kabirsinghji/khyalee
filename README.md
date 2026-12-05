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
