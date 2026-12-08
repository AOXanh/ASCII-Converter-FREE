# ASCII Converter

**Runs on your browser for free.**

Turn photos, GIFs, and videos into text art. Compare the original with the conversion, tweak the characters and colors, and save the result. The app processes your media on your device and runs without a build step.

## Run locally

Open [index.html](index.html) in a modern browser. A moving sample lets you try the converter before opening a file.

To use the background conversion worker or test browser permissions on localhost, run this from the project folder with Python installed:

```sh
python -m http.server 8717 --bind 127.0.0.1
```

Open [http://127.0.0.1:8717](http://127.0.0.1:8717). Press **Ctrl+C** in the terminal to stop the server.

or

Access it online through: https://ascii-conv.netlify.app/

## Make text art

1. Select **Open a file** or drop a photo, GIF, or video into the workspace. **More options** includes pasting an image, restoring the sample, and opening saved settings. Camera and screen capture appear where the browser supports them.
2. Use **Characters**, **Light & color**, or **Paint** to edit the result. Drag the divider, or focus it and use its arrow keys, to compare it with the original.
3. Select **Save artwork** to download a PNG or copy the characters. **More file types** includes plain text, SVG, HTML, transparent PNG, and settings. Animated sources can also be saved as GIF, a ZIP of PNG frames, or WebM/MP4 when available.

For GIFs and videos, use the timeline to move through the clip and **Playback** to trim it. Video downloads contain the artwork without source audio. Animation exports support a long edge of up to 1,280 pixels, 60 seconds, and 1,440 frames per job. Large GIFs and PNG sequences can hit their size limits earlier.

SVG import supports vector shapes and local definitions. Save an SVG as a PNG first if it relies on external assets or unsupported elements.

## Privacy

Conversion runs locally. The app uses no accounts, cookies, or analytics code. Camera and screen capture require browser permission. See the [About page](about.html) for credits, privacy details, terms of use, and support.

## Contribute or fork

Open `index.html` or use the local server above to test changes. The workspace lives in `studio.js` and `controls.js`. Media and conversion are handled by `media.js` and `engine.js`, and file output starts in `export.js`. See [AGENTS.md](AGENTS.md) for project conventions, verification, and how to carry credits forward in AI-assisted edits.

## Deploy a public copy

Use [Netlify Drop](https://app.netlify.com/drop) with a clean checkout or the extracted GitHub source ZIP. The upload folder should contain `index.html` at its root. Use a clean copy so private notes and local files stay out of the deployment. The project needs no build command.

To help people find a public deployment, add its full HTTPS URL as a URL-prefix property in [Google Search Console](https://search.google.com/search-console/). Place Google's HTML verification file beside `index.html` and redeploy. After verification, request indexing using URL Inspection. The site includes a search description and `robots.txt`. Search engines decide when and whether to list the site. [Netlify setup](https://docs.netlify.com/start/quickstarts/netlify-drop-quickstart/) · [Verify ownership](https://support.google.com/webmasters/answer/9008080?hl=en) · [Request indexing](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)

If you deploy your own fork, review the About page and update the portfolio and support destinations where appropriate. The support address in the HTML is visible on a public site and in public source.

## License and credits

Copyright © 2026 **eloiyavh**. See the [MIT License](LICENSE).

You can use, modify, and redistribute the software, including for commercial projects, with the copyright and permission notices included in all copies or substantial portions. A visible credit in your app is appreciated.

[More projects by eloiyavh](https://eloiyavh.netlify.app/)
