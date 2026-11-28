# Phlexi~News static website

A hand-coded static website starter for Phlexi~News. No backend or database.

## Included
- Responsive homepage, sample story cards, category filtering and search
- Article template pages
- About and Contact pages
- Newsletter form UI (not connected to a mailing-list service)
- Black, gold and white premium-news visual style

## Preview locally
Open `index.html` in a browser. For a better local preview, use a simple static server (for example VS Code Live Server).

## Add / edit stories
Edit the `posts` array in `script.js` to change homepage cards. The demo article template in `article.html` has sample content. For production, use a real article page for each story or improve this setup to generate pages from data.

## Publishing
1. Buy/register your domain at a registrar (domain ownership is separate from this website code).
2. Upload this folder to a static host such as GitHub Pages, Netlify, or Cloudflare Pages.
3. Connect your domain `phlexinews.com` in the host dashboard and follow its DNS instructions.
4. Add a working email address, privacy policy, editorial policy, and connect newsletter/contact forms before launch.

## Important
Sample headlines and article text are placeholders, not real news. Replace them with sourced, fact-checked reporting. This project has no backend and does not save newsletter subscribers or contact messages.


## Backend upgrade
See `README-BACKEND.md` for Supabase setup, and run `supabase-setup.sql` in the Supabase SQL Editor. Configure `supabase-config.js` before testing `admin.html`, newsletter subscriptions, or the contact form.
