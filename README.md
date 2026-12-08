# Light Switch

Remember Original, Light or Dark for each website.

## Install

1. If you downloaded `light-switch.zip`, unzip it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Pin the extension: click the puzzle icon, then the pin next to Light Switch.
6. Reload any tabs that were open before you installed it.

## Use

- Click the icon and pick **Original**, **Light** or **Dark** for the current site.
- Or press **Alt+Shift+L** to cycle the modes. Change the key at `chrome://extensions/shortcuts`.
- The icon shows **L** or **D** on sites with a saved mode.
- Open **Saved sites** in the popup to see or forget a site.

The extension saves one mode per host name. `www.` is ignored, so `www.example.com` and `example.com` share a mode. Other subdomains, such as `docs.example.com`, get their own. The port is ignored, so `localhost:3000` and `localhost:8080` share a mode.

If Chrome sync is on, saved modes sync to Chrome on your other computers where you're signed in with the same Google Account.

## How it works

1. If the page already matches the mode, the extension does nothing. It judges the page by its main background, so a dark banner on a light site doesn't count.
2. Otherwise it tries the site's own theme switch: it flips `dark`/`light` classes, `data-theme`-style attributes and `color-scheme` on `<html>` and `<body>`. It keeps the result only if the page then matches the mode and its text is still readable.
3. If the site has no theme to switch to, it inverts the page colors and flips images and videos back to normal. Dialogs, popovers and fullscreen views are inverted too, and a fullscreen video plays normally.

On the next visit it applies the last result before the page paints, so you see less flash.

## Limits

- Inverted mode does not flip CSS background images. Photos in page headers can look like negatives.
- Inverted mode shows `<canvas>` content as it is, so apps that draw on a canvas, such as Google Docs, keep their own colors.
- Inverted mode only changes the top page. Embedded frames keep their own colors.
- Chrome's own pages (`chrome://`, the Web Store) can't be changed.
- Chrome sync storage holds up to 512 saved sites. When it's full, the popup says so: forget a site to make room.
