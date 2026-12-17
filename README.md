# Campus room booking

Plain HTML, CSS and JavaScript, with Supabase for the database, sign-in and live updates.
Hosted as a static site on GitHub Pages.

## Run it locally
    python3 -m http.server 8000
Open http://localhost:8000. (Opening index.html directly from disk will not work for sign-in.)

## Put it online
1. Push this folder to a GitHub repository, on the `main` branch.
2. In the repository: Settings > Pages > Source: **GitHub Actions**.
3. The included workflow publishes the site on every push.

## Required Supabase settings (do this before real users)
In the Supabase dashboard, under Authentication:
1. **URL Configuration.** Set Site URL to your Pages address, e.g. `https://USER.github.io/REPO/`.
   Under Redirect URLs add `https://USER.github.io/REPO/**` and `http://localhost:8000/**`.
2. **Email (SMTP).** Add your own SMTP provider (e.g. Resend, Brevo, SendGrid). The built-in
   mailer only delivers to members of your Supabase organisation and is heavily rate limited,
   so students will not receive confirmation or reset emails without this.
3. Keep **Confirm email** on. Without it anyone could register an address they do not own.

Confirmation and reset links work best opened in the same browser that requested them.

## Booking rules (enforced by the database)
- No overlapping bookings for a room.
- Within room hours, on the hour or half hour, up to the room's maximum length.
- Up to 14 days ahead, and 5 upcoming bookings per person.
- Only @accesscreative.ac.uk accounts. Everyone sees when a room is taken, never by whom.

## Editing rooms
Use the Table Editor in Supabase, table `rooms`. Put an https photo link in `image_url` to show a picture.

## Files
- `index.html`, `css/`, `js/` : the app (`js/config.js` holds the project address and public key)
- `supabase/` : SQL for the tables, rules and rooms (already applied to your project)

## Not included
Staff admin screen, QR check-in that confirms attendance, and release of no-show bookings.
