# Setting up Qarvia

The site is https://qarvia.keshavbansal.in and the admin is
https://adminqarvia.keshavbansal.in. Vercel deploys the `main` branch.

Add every value below in Vercel under **Settings > Environment Variables**, then
**redeploy**. Never put a real value in the code, a commit or a chat.

## 1. Database (nothing is saved without it)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor > New query**, paste all of `supabase/schema.sql` and press
   **Run**. It only adds what is missing, so running it again is safe.
3. From **Project Settings > API**, copy the project URL into `SUPABASE_URL` and
   the service role key into `SUPABASE_SERVICE_ROLE_KEY`.

`regions` in `vercel.json` must be the Vercel region closest to the Supabase
project. It is `sin1` because the database is in Singapore. A far region adds a
long wait to every click.

The URL looks like `https://abcd.supabase.co`. Newer projects call the service
role key a **secret key** (`sb_secret_…`). The publishable or anon key does not
work here.

The service role key can read everything. It belongs only in Vercel. Row level
security is on for every table and has no public policies, so the public key
cannot read or write anything.

## 2. Login secret

Set `OTP_SECRET` to 32 or more random characters. Changing it later logs
everybody out, staff links included.

## 3. Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com) create a project.
2. Open **Google Auth Platform**, choose **External**, and fill in the app name,
   support email and contact email. Keep the default scopes: only `openid`,
   `email` and `profile` are used. Under **Branding** use:
   - Home page: `https://qarvia.keshavbansal.in`
   - Privacy policy: `https://qarvia.keshavbansal.in/privacy`
   - Terms of service: `https://qarvia.keshavbansal.in/terms`
   - Authorised domain: `keshavbansal.in`
3. Under **Clients**, create an **OAuth client ID** of type **Web application**.
4. Add these **Authorised redirect URIs** exactly:
   - `https://qarvia.keshavbansal.in/api/auth/google`
   - `https://adminqarvia.keshavbansal.in/api/auth/google`
5. Copy the values into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Under **Audience**, press **Publish app**. Until then only test users can sign in.

## 4. Super admin

Set `SUPER_ADMIN_EMAILS` to your own email. Several can be separated by commas.
Sign in at the admin address with Google. `SUPER_ADMIN_PASSWORD` is only needed
if you also want to sign in with a password.

## 5. Email codes

Set `RESEND_API_KEY` and `MAIL_FROM` after verifying your domain at Resend, or
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS`. Owners who sign up with an
email, or forget their password, need this. Google sign-in works without it.

`MAIL_FROM` looks like `Qarvia <noreply@your-domain.in>` (`EMAIL_FROM` works too).
Without it Resend refuses every address except your own, so no code is sent.
When a code fails, the Vercel log shows Resend's reason in a line with `[mail]`.

## 6. Plan payments

Leave `BILLING_ENABLED` empty. The server then refuses to start any plan
checkout and **Upgrade** opens the contact dialog. When Razorpay is active, set
it to `true` and add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.

## A restaurant's own domain

Add the domain in Vercel under **Settings > Domains**, check the restaurant's DNS
records, then press **Switch on** in the admin.

## Working on it

```powershell
npm install
npm run dev
```

To try everything without a real database, set `QARVIA_LOCAL_DB` to `1` first. The
data lives in memory, and "Google" is a local page with test accounts.

```powershell
$env:QARVIA_LOCAL_DB = '1'; npm run dev
```

Before pushing, run `npm run lint`, `npm test` and `npm run build`.
