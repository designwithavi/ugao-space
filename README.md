# UGAO SPACE — Web AR

A website that shows a plant (with planter and stand) in your real room through the phone camera, at true size, **inside the page** — no separate AR app.

Rebuilt on 2026-12-06 from the exported Claude session (the original Unity project folder was not in the export):

- `data.js` – catalogue, Grow-Ahead and Jagah Check (unchanged from the earlier version).
- `models.js` – plants, planters, soil and stand built in the browser with three.js (replaces the `.glb` files the Unity exporter made).
- `app.js` – 3D stage, controls and the in-page camera view.
- `index.html`, `style.css` – the page.

## How the camera view works

| Device | What happens |
|---|---|
| Android Chrome (ARCore phones) | WebXR camera AR inside the page; finds the floor, true scale, you can walk around it. Controls float over the camera. |
| iPhone / iPad Safari | Live camera + motion sensors inside the page. The plant stands on the floor at true size, worked out from how high you hold the phone (Sitting / Standing). It stays put when you turn the phone; if you walk, tap **Move plant**. An optional link opens Apple's AR viewer for walk-around tracking. |
| Laptop | 3D view + QR code to open it on a phone. |

Camera access needs **HTTPS** (or `localhost`). To try it on a phone, host the `WebAR` folder on any HTTPS static host, or run a tunnel to a local server.

## Run locally

```bash
cd WebAR && python3 -m http.server 8765
```
