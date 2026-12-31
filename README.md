![Riptide: looking down a turquoise tunnel slide between palm trees](public/assets/img/og-image.jpg)

# Riptide

> **Ride four waterslides above a tropical lagoon.**

[![Play Riptide](play-the-game.svg)](https://riptide.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/riptide/)

Choose Tidal Twist for alternating tunnels and open curves, Flash Flood for speed, Free Fall for a straight plunge, or Lagoon Drift for a gentle ride. Press **Start ride** and drag to look around. Release to centre the view. Space pauses or resumes, M toggles sound, and the arrow keys select a slide from the menu.

## Development

Use Node 24 or newer. Run `npm ci`, then `npm run dev`. Run `npm test` for the ride tests and `npm run build` to type-check and bundle. Serve the contents of `dist/` over HTTPS to enable the offline cache. The game requires WebGL 2.

The rider follows a distance-sampled centreline. Gravity, water flow, quadratic drag and pool braking determine speed. The camera follows the flume tangent, with a bank offset and optional reduced motion.

The water uses animated wave normals, foam, procedural caustics and a planar reflection at the current slope. The plastic uses approximate scattering, ambient occlusion at joints and the trough, and Fresnel highlights. A static directional depth map supplies soft shadows and light shafts. Spray particles and a separate lens refraction pass respond to speed, bends and splashdown.

## Artwork

The coast, palm textures and slide selection art are generated assets stored locally under `public/assets/img/`. Run `npm run artwork` with librsvg and ImageMagick to rebuild the icons and social image from the brand vector and first slide artwork. Run `npm run startup` with Pillow installed to generate iOS launch screens.
