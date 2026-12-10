# Numbered Studio

A client-side paint-by-number sheet maker. Run locally with `npm install` and `npm run dev`; build with `npm run build`.

Images are generated on load. After adjusting controls, select **Generate** to apply them. **Max number size** searches around each region's interior points for a larger fit, ignoring the percentage slider; very thin regions may still need tiny labels. Use **Filled PNG** to download the colored reference with its legend, or **PNG** and **SVG** for the puzzle sheet. PNG downloads are rendered at a minimum 8192-pixel image long edge on supported desktop devices; iOS uses a smaller canvas to stay within its memory limit. SVG downloads remain vector and scale without pixelation.

Run the browser regression with `npx playwright install chromium` and `npm test`. Alternatively, set `CHROME_PATH` to an existing Chrome executable before running the test.

For GitHub Pages, push to `main`, then open **Settings → Pages** and set **Source** to **GitHub Actions**. The workflow publishes the site at the repository's Pages URL.
