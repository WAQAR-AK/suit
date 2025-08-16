# Smart Profile Photo (Client-side)

A static web tool you can host on GitHub Pages. It:

- Keeps the face the same
- Swaps the background to LinkedIn blue or white
- Adds a clean, vector business suit overlay aligned to your shoulders using pose keypoints
- Lets you export a square PNG/JPG at 1024–2048px

All processing happens **in the browser** using [Human.js](https://github.com/vladmandic/human).
No servers, no uploads.

## Local dev

Open `index.html` directly or serve the folder with any static server.

## Deploy to GitHub Pages

1. Create a new repo and upload the three files: `index.html`, `style.css`, `app.js`.
2. In the repo settings, enable GitHub Pages (branch: `main`, folder: `/root`).
3. Open the published URL.
