# Light Switch

Remember Original, Light or Dark for each website.

## Install

1. Unzip `light-switch.zip`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `light-switch` folder.
5. Pin the extension: click the puzzle icon, then the pin next to Light Switch.
6. Reload any tabs that were open before you installed it.

## Use

- Click the icon and pick **Original**, **Light** or **Dark** for the current site.
- Or press **Alt+Shift+L** to cycle the modes. Change the key at `chrome://extensions/shortcuts`.
- The icon shows **L** or **D** on sites with a saved mode.
- Open **Saved sites** in the popup to see or forget a site.

The extension saves modes per site (`www.` is ignored). Modes sync across your Chrome profiles if Chrome sync is on.

## How it works

1. If the page already matches the mode, the extension does nothing.
2. Otherwise it tries the site's own theme switch: it flips `dark`/`light` classes, `data-theme`-style attributes and `color-scheme` on `<html>` and `<body>`.
3. If the site has no light theme, it inverts the page colors and flips images and videos back to normal.

On the next visit it applies the last result before the page paints, so you see less flash.

## Limits

- Inverted mode does not flip CSS background images. Photos in page headers can look like negatives.
- Chrome's own pages (`chrome://`, the Web Store) can't be changed.
- Inverted mode only changes the top page. Embedded frames keep their own colors.
