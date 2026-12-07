# Korean Skills static catalog and tool lab

Open index.html for the 74-skill catalog and tools.html for 16 offline calculation and review tools with a structured row editor and seven curated work packs. All runtime CSS and JavaScript are local. The tool engine is generated from approved repository helpers and schemas; do not edit tools-engine.js manually. From the checkout run `npm run generate`, `npm test`, and `npm run test:browser` with Chrome/Chromium available. Static hosting may serve this directory without a build step or backend. Actual hosting and all-client/browser compatibility are not claimed.

The expanded static build (`node scripts/build-site.mjs --out site-dist`) includes `workflow.html`, its generated shared planner engine, and local workflow editing UI. Open `site-dist/workflow.html`, not the unbuilt source template. No helper execution, storage or network request is performed by the editor.

The workflow map is a bounded SVG structural preview with keyboard-selectable nodes, typed edges and scrollable responsive layout. No input values appear in the map.
