# Working on ASCII Converter

These instructions apply throughout this repository, including AI-assisted edits.

## License and credits

- Keep [LICENSE](LICENSE) and the upstream copyright notice, `Copyright (c) 2026 eloiyavh`. Carry the MIT copyright and permission notices with copies or substantial portions of the software, including code reused in another project.
- Add credit for new contributions alongside the upstream notice when appropriate. Preserve applicable notices for any third-party code or assets and check that their terms permit redistribution.
- Preserve the author credit, portfolio link, and support link when contributing to this repository. An independent fork can use its own contact details and branding while carrying the required license notices. Refer to `LICENSE` for the terms of reuse.

## Product constraints

- Keep the main workflow simple. Open media, adjust the text art, then save or copy it.
- Preserve the build-free, browser-only workflow. Decode, render, and export media on the device. Keep camera and screen capture behind a user action and the browser's permission prompt.
- Keep analytics, media uploads, accounts, and external processing out of ordinary changes. Avoid introducing dependencies when the existing browser APIs and project code are sufficient.
- Use plain labels and preserve keyboard access, mobile layout, and reduced-motion behavior when editing the interface.

## Find and verify the relevant code

- `index.html`, `studio.css`, `studio.js`, and `controls.js` define the workspace and controls.
- `engine.js`, `media.js`, and `sculpture.js` handle conversion, decoding and capture, and the sample artwork.
- `export.js`, `video.js`, and `mp4.js` handle file exports and video encoding. Keep older settings files importable when changing the format.
- Run `node --check` on changed scripts. When changing behavior, exercise the affected import, edit, or export path with a sample or synthetic file. Serve on localhost for worker and media permission checks. Report what you actually checked.
- Keep local project notes, credentials, and private media out of commits and deploy bundles.
