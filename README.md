![Riptide: looking down a turquoise tunnel slide between palm trees](public/assets/img/og-image.jpg)

# Riptide

> **Ride eight waterslides above a tropical lagoon.**

[![Play Riptide](play-the-game.svg)](https://riptide.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/riptide/)

Pick a slide and press **Start ride**. Drag to look around and release to face forwards. Space pauses or resumes, M toggles sound and the left and right arrows select a slide from the menu.

- **Tidal Twist** alternates between glowing tunnels and open curves.
- **Flash Flood** has two steep drops and two tunnels.
- **Free Fall** plunges straight towards the lagoon.
- **Lagoon Drift** takes the slow route through the palms.
- **Black Hole** starts in darkness, then breaks into daylight between neon rings, rails and spirals.
- **Whirlpool** follows blue and yellow bends into a bowl and spirals down the drain.
- **Triple Dip** has three identical lanes. Choose a colour or press 1, 2 or 3 before starting.
- **Trapdoor** starts inside a glass capsule. After a three-second countdown, the floor opens into a vertical shaft.

## Development

Use Node 24 or newer. Run `npm ci`, then `npm run dev`. Run `npm test` for the ride tests and `npm run build` to type-check and bundle. Serve the contents of `dist/` over HTTPS to enable the offline cache. The game requires WebGL 2.

The rider follows a distance-sampled centreline. Displayed dimensions, progress and speeds use 0.65 metres per world unit. This keeps the original ride times and motion intact. The Trapdoor countdown is excluded from ride time. Gravity, water flow, quadratic drag and pool braking determine speed. The camera follows the flume tangent, with a bank offset and optional reduced motion.

The water uses animated wave normals, foam, procedural caustics and a planar reflection at the current slope. The plastic uses approximate scattering, ambient occlusion at joints and the trough, and Fresnel highlights. A static directional depth map supplies soft shadows and light shafts. Spray particles and a separate lens refraction pass respond to speed, bends and splashdown.

## Artwork

The coast, palm textures and slide selection art are generated assets stored locally under `public/assets/img/`. Run `npm run artwork` with librsvg and ImageMagick to rebuild the icons and social image from the brand vector and first slide artwork. Run `npm run startup` with Pillow installed to generate iOS launch screens.
