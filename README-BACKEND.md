# Phlexi~News backend setup

This upgrades the existing website; it does not replace its design. The frontend is ready for Supabase, but it will not connect until you create a project and add its public project URL and anon key.

## What is included
- Private admin sign-in at `admin.html`
- Create, edit, publish, unpublish and delete articles
- Upload article images to Supabase Storage
- Newsletter subscriber collection
- Contact message collection and read/unread status
- Supabase Row Level Security policies in `supabase-setup.sql`

## Step 1 — Create Supabase project
1. Visit https://supabase.com and create/sign in to an account.
2. Create a new project named `Phlexi-News` and save the database password somewhere safe.
3. In the project dashboard, open **Project Settings → API**.
4. Copy the **Project URL** and the **anon/public key**.
5. Open `supabase-config.js` and replace the two placeholder values.
   - Use the anon/public key only.
   - Never paste a `service_role`, secret, or database password into website JavaScript.

## Step 2 — Create the database
1. In Supabase, open **SQL Editor → New query**.
2. Paste all the contents of `supabase-setup.sql`.
3. Click **Run** and confirm it completes without errors.

## Step 3 — Create your admin login
1. Open **Authentication → Users** in Supabase.
2. Choose **Add user** / **Create new user**.
3. Enter your own email and a strong password.
4. Confirm the user if the dashboard asks you to.
5. Do not add a public sign-up form. Only create accounts yourself for trusted admins.

The current dashboard is intended for a single owner/admin. Anyone you create as an authenticated Supabase user will have the dashboard permissions, so keep account access private and use a strong password.

## Step 4 — Test locally
1. Keep all website files in one folder.
2. Run a local web server (for example, VS Code Live Server). Opening the HTML file directly may cause browser module/network restrictions.
3. Visit `admin.html`, sign in and publish a test story.
4. Visit `index.html` and check that the story appears.
5. Submit a test newsletter subscription and contact message, then check both lists in the admin dashboard.

## Step 5 — Put it online
You can deploy the folder to Netlify by connecting a GitHub repository or uploading the site folder using Netlify's manual deploy. Add your custom domain after registering `phlexinews.com` and following Netlify's DNS instructions.

## Important notes before launch
- The website uses the Supabase anon/public key in the browser. This is expected; database access is restricted by the Row Level Security policies in the SQL file. Never expose a service-role key.
- Public visitors can submit newsletter and contact records but cannot read those records. Signed-in dashboard users can read and manage them.
- Supabase stores subscriber addresses; this starter does **not** yet send newsletter campaigns or email alerts. To send email, connect an email provider (such as Brevo or Resend) through a secure server-side/Edge Function. Do not put private email API keys in frontend JavaScript.
- Add spam protection/rate limiting (for example, Cloudflare Turnstile plus server-side validation) before public launch.
- Replace all demo copy/sample stories with original, fact-checked reporting. Add privacy policy, terms, editorial policy and a real contact mailbox before launch.
- This starter does not include multi-factor authentication, audit logs or role separation. Enable MFA for your admin account in Supabase before relying on the dashboard for production publishing.
