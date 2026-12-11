# Qarvia — GitHub, Vercel, Database, Email OTP & Domain Setup Guide

Follow these steps to push this project to GitHub, deploy it to Vercel, connect your database & email OTP, and map **`resturant.keshavbansal.in`**.

---

## 1. Push to a New GitHub Repository

Open PowerShell inside `qr-restaurant-system`:

```powershell
cd "c:\Users\kesha\Downloads\New folder (3)\qr-restaurant-system"
git init
git add .
git commit -m "Initial Qarvia SaaS platform"
git branch -M main
```

Create a new empty repository on GitHub (e.g. `https://github.com/<your-username>/qarvia.git`), then push:

```powershell
git remote add origin https://github.com/<your-username>/qarvia.git
git push -u origin main
```

*(`.env.local` and `node_modules` are ignored via `.gitignore` so secrets are never pushed.)*

---

## 2. Create Free Supabase PostgreSQL Database

1. Go to [supabase.com](https://supabase.com/) and create a new project.
2. Open **SQL Editor -> New query**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Project Settings -> API** and copy:
   - `Project URL` -> **`SUPABASE_URL`**
   - `service_role` secret key -> **`SUPABASE_SERVICE_ROLE_KEY`**

---

## 3. Set Up Email OTP (Choose Resend OR Gmail SMTP)

### Option A: Gmail SMTP (Quickest for testing)
1. Enable **2-Step Verification** on your Google account.
2. Create an **App Password** under Google Account -> Security -> App Passwords.
3. Use:
   - `SMTP_HOST=smtp.gmail.com`
   - `SMTP_PORT=465`
   - `SMTP_USER=yourgmail@gmail.com`
   - `SMTP_PASS=your-16-char-app-password`

### Option B: Resend (Recommended for production)
1. Create a free account at [resend.com](https://resend.com/) and verify your domain (`keshavbansal.in`) or use `onboarding@resend.dev` for testing.
2. Copy your API key -> `RESEND_API_KEY`.

---

## 4. Deploy to Vercel & Configure Environment Variables

1. Go to [vercel.com/new](https://vercel.com/new) -> **Import Git Repository** -> select `qarvia`.
2. Framework Preset: **Vite** (`vercel.json` is already configured with `/api/*` and SPA routing).
3. Under **Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPER_ADMIN_EMAIL` (your admin login email, e.g. `admin@keshavbansal.in`)
   - `SUPER_ADMIN_PASSWORD` (your strong admin password)
   - `OTP_SECRET` (any random 32+ character string)
   - `RESEND_API_KEY` *(or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`)*
   - `MAIL_FROM` (e.g. `Qarvia <noreply@keshavbansal.in>`)
   - `VITE_PLATFORM_DOMAIN` = `resturant.keshavbansal.in`
   - `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` *(optional platform fallback so diners can pay by card before an owner connects their own Razorpay keys)*
4. Click **Deploy**.

---

## 5. Connect `resturant.keshavbansal.in`

1. In your Vercel project, go to **Settings -> Domains -> Add Domain**.
2. Enter `resturant.keshavbansal.in` and click **Add**.
3. Vercel will show a DNS record (usually):
   - **Type:** `CNAME`
   - **Name:** `resturant`
   - **Value:** `cname.vercel-dns.com`
4. Add that CNAME record in your `keshavbansal.in` DNS provider (Cloudflare / GoDaddy / Namecheap / Hostinger).
5. Once SSL is issued (~1–5 minutes), your live platform is ready at `https://resturant.keshavbansal.in`!

---

## 6. Connect the Admin Console Subdomain (`adminqarvia.keshavbansal.in`)

The admin panel is a dedicated, sidebar-based console. It detects the admin hostname automatically and opens the login screen at its root.

1. In the same Vercel project, go to **Settings -> Domains -> Add Domain**.
2. Enter `adminqarvia.keshavbansal.in` and click **Add**.
3. Vercel will show a DNS record (usually):
   - **Type:** `CNAME`
   - **Name:** `adminqarvia`
   - **Value:** `cname.vercel-dns.com`
4. Add that CNAME record in your `keshavbansal.in` DNS provider (Cloudflare / GoDaddy / Namecheap / Hostinger).
5. Wait for SSL to be issued, then open **`https://adminqarvia.keshavbansal.in`**.
6. Sign in with `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` from the Vercel **Production** environment variables.

**Admin routes:**
- `https://adminqarvia.keshavbansal.in` → Admin login / dashboard (automatic hostname detection)
- `https://adminqarvia.keshavbansal.in/restaurants` → Restaurants section
- `https://resturant.keshavbansal.in/admin` → Same admin console (fallback on the main domain)
- `https://resturant.keshavbansal.in/super-admin` → Backward-compatible alias

> Important: After changing `SUPER_ADMIN_EMAIL` or `SUPER_ADMIN_PASSWORD` in Vercel, redeploy the project so the new environment values are picked up.

---

## 7. Testing Checklist on Live Domain

1. **Short Signup + Email OTP**: Visit `https://resturant.keshavbansal.in/signup`, enter your name, email, password, restaurant name, pick a business type and plan, then verify the 6-digit email OTP. No slug, UPI ID or domain is requested up front — the slug is generated automatically and you land on `/dashboard/<slug>` with a matching sample menu.
2. **Menu Import & Live Updates**:
   - Open **Menu** and click **Import PDF menu**, or paste text if the PDF is image-only.
   - Review the parsed dishes in the preview, remove incorrect rows, and import.
   - Edit a price or toggle an item sold out — every table QR reflects the change immediately.
3. **Payment Gateways (Self-Serve per Restaurant)**:
   - Open **Payment Gateways** in the restaurant dashboard.
   - Add your **Merchant UPI ID** and click **Verify UPI ID** (bank-level validation runs when platform Razorpay keys are configured; the VPA format is always checked).
   - Optionally add your own **Razorpay Key ID & Secret** (test mode `rzp_test_...`). If platform `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are set in Vercel, card payments are available even before per-restaurant keys are added.
4. **Table QR Scan -> Order -> Waiter Call -> Payment**:
   - Open **Tables & QRs**, scan a table QR with your phone, place an order, call the waiter, and pay via UPI (submit UTR -> confirm in **Sales & UTR Verify**) or Razorpay.
   - Starter includes **5 table QR codes**; adding a sixth prompts an upgrade to Pro Growth (₹499/mo).
5. **Demo Experience**: Click **Live Demo** on the marketing site. A randomized `qarvia-demo` workspace opens with 6 tables, 10 dishes, live orders, a waiter call and a verified payment. Demo data is local-only, excluded from the platform admin, and can be removed with **Exit demo**.
6. **Platform Super Admin**: Visit `https://adminqarvia.keshavbansal.in` (or the footer `Platform Admin` link), sign in with `SUPER_ADMIN_EMAIL` & `SUPER_ADMIN_PASSWORD`, and manage restaurants, GMV sales, payments, waiter calls, and custom domains from the sidebar dashboard. Demo and legacy sample workspaces never appear there.
