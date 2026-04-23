# Life RNG

> It's like rolling a random quest in a video game — but it levels up your real life.

A visually engaging, single-page web app that gamifies real-world action:
tap **Roll My Day** to get 1 main quest, 2 side quests, and 1 wildcard. Verify
them IRL to earn XP, build streaks, climb levels, and fill out skill trees
(Social · Fitness · Creative · Mind · Chaos).

## Run it

No build step. Open `index.html` in a browser, or:

```bash
python3 -m http.server 8080
# then visit http://localhost:8080
```

## Files

- `index.html` — layout, hero, roll panel, progress, skill trees, feed, CTA
- `styles.css` — dark gamified UI: neon gradients, 3D die, level ring, confetti
- `challenges.js` — quest pool (main / side / wildcard) + seed feed posts
- `app.js` — RNG engine, XP/level math, streak logic, feed, level-up modal,
  confetti, keyboard shortcuts (**R** roll · **Space** verify · **X** remix),
  localStorage persistence

State persists across reloads. Reset by clearing site data.
