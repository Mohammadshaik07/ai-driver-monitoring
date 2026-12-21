# Optional Background Driving Video

To play a real stock highway video behind the Sign In (`/login`) and Registration (`/register`) pages:

1. Download any short royalty-free night/highway driving `.mp4` (e.g. from Pexels or Pixabay).
2. Save it right here as:
   `highway.mp4` (or `highway.webm`)

`HighwayBackground.jsx` automatically detects it, loops it muted in the background, and adds a dark readability scrim — no code changes needed!

When no `highway.mp4` file is present, the built-in 60 FPS animated highway driving & passing-vehicles canvas runs automatically.
