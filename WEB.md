# fomo web app

The phone web version of the fomo design.

- `public/` the screens and the app (no build step)
- `netlify/functions/events.mjs` live London events through Parallel

Netlify: connect this repository, leave build settings empty, and set the
environment variable `PARALLEL_API_KEY`. Never commit the key.

Real: map, live events (sample events if none are found), camera, photo cards saved on the phone, sharing.
Staged: sign up, group matching, chat, badges, calendar, notifications.
Demo sign-in: tap email and password and they fill with demo values.
