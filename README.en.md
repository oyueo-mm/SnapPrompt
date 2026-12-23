<p align="center"><img src="public/icons/icon-192.png" width="88" alt=""></p>
<h1 align="center">SnapPrompt</h1>
<p align="center">Mark what to change on a screenshot, write a note for each number, and paste both into an AI chat in one go</p>
<p align="center">
  <a href="https://oyueo-mm.github.io/SnapPrompt/?lang=en"><b>Open the web app</b></a>
  &nbsp;·&nbsp;
  <a href="https://apps.microsoft.com/detail/9PNMVMKM6XL7"><b>Get the Windows app (Microsoft Store)</b></a>
  &nbsp;·&nbsp;
  <a href="README.md">한국어</a>
</p>

![Marking two places on a screenshot, writing instructions, pressing Copy all and pasting into an AI chat](docs/images/demo.en.gif)

Instead of describing a spot in words ("not the top right button, the one below it"), put a number on it and write what should happen. The AI gets the numbered image together with instructions like these:

```text
Please fix the numbered parts in the attached screenshot as described below.

1. This button is too small. Make it 48px high (position: 91~98% from left, 7~14% from top)
2. The status text is too faint to read. Make it darker (position: 83~92% from left, 48~88% from top)

Note: I added the numbered circles and shapes. They are not part of the actual screen.
Note: please do not change anything I did not mark.
```

It is free and needs no account. Your images and work are never sent to a server. They stay on your device.

## How to use it

1. Paste a screenshot with `Ctrl+V`, drop it in, or open a file.
2. Mark what to change with a box (`R`), circle (`O`), arrow (`A`) or pen (`P`), and type an instruction next to its number on the right.
3. Press `Ctrl+Enter` to copy everything, then `Ctrl+V` in your AI chat.

Pick the service you paste into at the bottom and SnapPrompt copies in the way that works there: image and text together for Claude, or a single image that includes the instructions for ChatGPT. Press `?` in the editor for all shortcuts.

## Features

- **Marks:** box, circle, arrow, line, pen, text and highlighter. Numbers update by themselves when you reorder or delete.
- **Redaction:** areas covered with `X` are overwritten pixel by pixel in the copied image. Mosaic and blur can sometimes be reversed, so use redaction for anything sensitive. "Find and redact sensitive info" in the menu looks for emails, phone numbers and card numbers. It can miss things, so check before you copy.
- **Measuring:** measure gaps and sizes in px and use the value as an instruction. There is also a color picker and alignment tools.
- **Several screenshots, before and after:** numbering continues across images, and you can compare two versions with a slider.
- **Pick up where you left off:** check off finished instructions to leave them out of the next copy, and reopen earlier work from the recent list.
- **Text recognition:** reads Korean and English text in an image, on your device.
- **Original resolution:** zooming the editor never changes the size of the copied image.

![Comparing before and after with a slider](desktop/store/screenshots/en/4-compare.png)

## Windows app

It stays in the system tray and captures the screen with a shortcut. Editing works the same as on the web. The Store name is **SnapPrompt Studio**, and it runs on Windows 10 1809 or later (x64). The English interface arrives in version 0.1.3.

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+1` | Open the SnapPrompt window |
| `Ctrl+Shift+2` | Capture an area |
| `Ctrl+Shift+3` | Capture the full screen |

You can change them in the capture settings.

## Feedback

Tell us what is missing or annoying in the [issues](https://github.com/oyueo-mm/SnapPrompt/issues/new/choose). See also the [privacy policy](https://oyueo-mm.github.io/SnapPrompt/privacy.html).

## Development

Built with React, TypeScript and Fabric.js, with Tauri for the Windows app. Node.js 22 is required. Project documents are in Korean.

```bash
npm ci
npm run dev       # dev server
npm run check     # types, lint, unit tests, build
npm run e2e       # Playwright (after a build)
```
