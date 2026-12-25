# Mallikarjun S — 3D Interactive Portfolio

An interactive Three.js 3D point-cloud portrait portfolio with a circular preloader, particle vortex intro, cursor-tracking 3D depth rotation, and one-click `REVEAL` / `BACK TO DOTS` shader transition.

## Project Structure

```text
├── index.html                 # Main portfolio page (Hero + Resume sections)
├── style.css                  # Dark studio styling, typography, and responsive layout
├── main.js                    # Three.js point-cloud & depth-displaced portrait shaders
└── assets/
    ├── portrait_cutout.png    # Transparent foreground portrait cutout
    └── depth_cutout.png       # Matching depth map for 3D point & mesh displacement
```

## Run Locally

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Deploy on GitHub Pages

1. Push the repository to GitHub (`index.html`, `style.css`, `main.js`, `assets/portrait_cutout.png`, `assets/depth_cutout.png`, `README.md`, `.gitignore`).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
