# SNAP IT! Christmas Photo Bingo — Setup and Guides

Dceno Innovations · Ideas Beyond Expectations · Stage 1 · version 1.1

---

## 1. One-time setup (about 15 minutes)

Your site files already contain your Supabase project URL and publishable key (in `config.js`).

### A. Create the database (Supabase)

1. Open your **snap-it** project at supabase.com.
2. Go to **SQL Editor → New query**.
3. Open `supabase/snapit_setup.sql`, copy all of it, paste it in, and press **Run**. It should say "Success. No rows returned".
   It is safe to run again later. Each new version of the file updates the database without losing games.

This one file creates everything: the tables, the private photo storage, the security rules and the live updates.

### B. Turn on sign-ins (Supabase → Authentication)

1. **Sign In / Providers**:
   - Turn on **Allow anonymous sign-ins**. This lets players join without an account.
   - Leave **Email** turned on. Hosts use it.
2. **Emails → Templates → Magic Link**. Add the code to the email so hosts can type it in:
   `<p>Your SNAP IT! sign-in code is <b>{{ .Token }}</b></p>`
   Keep the link that's already there as well. Tapping the link also signs the host in.
3. **Emails → SMTP Settings**. Supabase's built-in email only sends a few emails per hour. Before you sell, set up your own sender, the same way as your other apps. For Gmail:
   - Host `smtp.gmail.com`, port `465`.
   - Username `dcenoinnovations@gmail.com`.
   - Password: a Google **app password**, not your normal password.
4. **URL Configuration**:
   - Set **Site URL** to your SNAP IT! web address, for example `https://snap-it.netlify.app`.
   - Add that same address under **Redirect URLs**.

### C. Put the site online (Netlify, through GitHub)

The Terms email and the daily photo cleanup run on Netlify's servers, and Netlify only sets those up when the site comes from GitHub (a drag-and-drop upload skips them). Use the same steps as your other sign-in sites:

1. Make a new GitHub repository, for example `snap-it-christmas`, and upload everything inside the **SNAP IT site** folder.
2. In Netlify, open your **snap-it-christmas** site and go to **Site configuration → Build & deploy → Link repository**. Choose the new repository. You can leave the build command empty.
3. Go to **Site configuration → Environment variables** and add these:

| Name | Value |
|---|---|
| `SUPABASE_URL` | `https://gtrbqpmdxiqallibcspe.supabase.co` |
| `SUPABASE_ANON_KEY` | your publishable key (the same one as in `config.js`) |
| `RESEND_API_KEY` | the same one your other sites use |
| `TERMS_FROM_EMAIL` | the same sender your other sites use, e.g. `SNAP IT! <terms@yourdomain.com>` |
| `OWNER_EMAIL` | `dcenoinnovations@gmail.com` |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API keys → **Secret key** (`sb_secret_…`). Paste it **only here** in Netlify. Never put it in a file, a chat or an email |

4. Go to **Deploys → Trigger deploy** so Netlify picks up the settings.
5. Check it worked: **Logs → Functions** should list `accept-terms` and `cleanup`. The cleanup runs once a day.

### D. Make yourself the owner

Run this once in the SQL Editor, using the email you'll sign in with:

```sql
insert into public.sn_owners (email) values ('dcenoinnovations@gmail.com');
```

Then sign in on the site and open **/#/owner** (for example `https://snap-it-christmas.netlify.app/#/owner`). You'll also see an **Open the owner page** button on your host screen. The owner page lets you:

- **Who can host.** Turn on "Only licensed emails can host" before you sell, then add each buyer's email with a note such as their order number. Removing an email stops new events but keeps their existing ones.
- **All events.** Every host's events, with the host's email, the number of players and photos, the storage used, and when the photos will be deleted. You can delete an event's photos, or the whole event.
- **Photo cleanup.** This shows what is due, and **Run cleanup now** does it straight away.
- **Host Terms accepted.** The latest acceptances, and a CSV download.

### E. Before you sell

- Upgrade Supabase to **Pro**. Free projects pause after a week with no activity, and photos fill the free 1 GB after about three parties.
- Turn on **Only licensed emails can host** on the owner page.

### Security notes

- `config.js` holds only the **publishable** key. That key is safe to publish, because the database rules decide what each person can do.
- The secret key lives only in Netlify's environment variables, and only the daily cleanup uses it.
- **Never** put the `sb_secret_…` or `service_role` key in any file.
- Official bingo times come from the database clock, never from a phone.
- Photos are in a **private** bucket:
  - Each player can only add photos to their own folder.
  - Other players and the TV see a photo only if its owner allowed sharing and the host's settings allow it.

---

## 2. Host guide

1. Go to **Host a Game**, then sign in with your email and the code you're sent.
2. The first time, read and accept the **Host Terms and Conditions**. A copy is emailed to you.
3. **Create event**. Choose a name or type your own.
3. **Players** tab:
   - Show the **QR code** or the 6-letter **game code**.
   - You can also type names in yourself. People pick their name when they join.
   - Add teams or profile pictures if you like.
4. **TV screen**:
   - Copy the TV link and open it in the TV's web browser, or on a laptop connected to the TV.
   - Tap the TV screen once to make it full-screen.
   - Keep the TV link private. **Make a new TV link** cancels the old one.
5. **New round** tab:
   - **Title and prize.**
   - **Card size**: 3×3 Quick, 4×4 Standard, 5×5 Classic or 6×6 Ultimate.
   - **Winning pattern**: 21 patterns, plus Surprise me and a custom pattern you draw yourself.
   - **Free space**: on or off.
   - **Challenges**: filter by who's playing, difficulty, category, individual or group, and seated-friendly. Untick things you don't have (Santa, grandparents, pets…). Remove any challenge, or add your own.
   - **Cards**: different for everyone, the same challenges in a different order, identical cards, or a card you design yourself.
   - **Play options**: game mode, time limit, the 3-2-1 countdown, whether one or several people can win, and automatic approval.
   - **Preview a card**, then **Release new bingo cards**. Every phone updates by itself.
6. **Live** tab:
   - **Start** opens photos. You can also **Pause**, **Resume**, add **+5 min** or **End round**.
   - The bar chart shows each player's progress toward the pattern, with these colours:
     - Gray: not started
     - Blue: in progress
     - Gold: one photo away
     - Green: bingo waiting for you
     - Purple: winner
     - Red: needs a fix
7. **Review** tab:
   - Claims are listed in the order the server received them, with times to the thousandth of a second. The first one is outlined in gold.
   - Open a claim and check each photo against its challenge. Mark a photo ✓ or **Redo**, and star the funny ones.
   - Then choose **Approve and declare winner**, **Ask for a fix**, or **Reject claim**.
   - Approving shows the winner celebration on every screen.
8. **Winners** tab:
   - Show a winner again on every screen.
   - Give special awards: Funniest, Most creative, Best group, Best pose, Most entertaining, Best card, or your own.
9. **Settings**:
   - Choose who sees the leaderboard and shared photos.
   - Hide photos or rankings on the TV.
   - Photo quality, duplicate photos, snow and sounds.
   - **Download results** as CSV or JSON.
   - Close the event, or delete it and every photo.

Players who join after the cards went out get a card automatically, made the same way as everyone else's.

---

## 3. Player guide (to share)

1. Scan the QR code, or open the link and type the game code.
2. Pick or type your name, and tick the photo agreement. Players under 18 need a parent or guardian to agree.
3. Your card appears when the host releases it. **Gold squares** are the ones you need.
4. Tap a square, then **Take Photo** or **Upload From Gallery**, then **Confirm Photo**. A green tick means it's saved.
5. When **BINGO!** glows, tap it. Your card picture, with the official time and a reference number, goes to the host. You can download, share or print it.
6. **☁ Waiting to sync** means you're offline. The photo is kept on your phone and uploads by itself later.

Ask before photographing anyone. Prefer not to be in photos? Photograph decorations, food and willing friends instead.

---

## 4. Troubleshooting

| What you see | What to do |
|---|---|
| "Guest sign-in is turned off" | Supabase → Authentication → turn on **Allow anonymous sign-ins** |
| Host gets no email | Check spam. Set up your own SMTP (step B3). The built-in sender allows only a few emails per hour |
| Email has a link but no code | Add `{{ .Token }}` to the Magic Link template (step B2) |
| Sign-in link opens the wrong site | Fix **Site URL** and **Redirect URLs** (step B4) |
| "Could not find a game with that code" | Check the letters. The event may be closed (Settings → Reopen) |
| Screens don't update by themselves | They still refresh every 15 seconds. Run the SQL file again, which turns live updates on |
| Photo says "Not saved" | Read the message: the round may be paused or over, or it may be the same photo as another square |
| Camera preview missing | The site must be opened over **https** (Netlify does this). **Take Photo** always works |
| TV says the link isn't valid | Open TV mode again from Players → TV screen. The host may have made a new TV link |

---

## 5. Testing checklist

- [ ] Open **Try the Demo**, then **Be the host** in one tab and **Be a player** in another. Play a round all the way to the winner screen.
- [ ] Real game:
  - [ ] Host on a laptop.
  - [ ] Two phones join by QR.
  - [ ] TV link open on a third screen.
- [ ] Release a round. Both phones update without reloading, and the 3-2-1 countdown shows when you press Start.
- [ ] On a phone, try:
  - [ ] Take Photo
  - [ ] Upload From Gallery
  - [ ] Camera preview
  - [ ] Replace and Remove
- [ ] Turn Wi-Fi off on a phone and take a photo. It shows "Waiting to sync". Turn Wi-Fi on and it uploads.
- [ ] Both phones press BINGO within a second of each other. The Review tab lists them in server-time order.
- [ ] Ask for a fix on one claim, then approve the other. The winner shows on all screens.
- [ ] Settings: hide TV photos. The TV stops showing them.
- [ ] Download results (CSV).

The database rules were tested before delivery with 58 automated checks, and the whole app was tested end to end with a host, two phones, a TV and the owner page.
The database checks cover joining, consent, name clashes, who can see what, photo folder rules, duplicate photos, pattern checks, two people pressing BINGO at the same moment, a second winner being refused, the TV key, export, Terms, licences, the owner page and photo cleanup.

---

## 6. Making other editions (Halloween, Wedding, Baby Shower…)

The game is separate from the theme:

- `core/` holds the rules, patterns, cards, data and photos. It stays the same for every edition.
- `themes/christmas/` holds the look and content:
  - `theme.js`: name, logo, sounds, prize ideas, award names, categories
  - `challenges-en.txt`: the challenge list

To make a new edition:

1. Copy the theme folder, for example to `themes/halloween/`.
2. Edit its `theme.js` and `challenges-en.txt`.
3. Change the colours at the top of `app.css` (`--red`, `--green`, `--gold`…).
4. Point `index.html` at the new theme folder.
5. Run `python3 build.py`.

Each challenge line is:

```
category | difficulty (e/m/c) | audiences (F K T A S O) | type (I or G, plus X if seated-friendly) | needs | icon | challenge text
```

All fonts are under the SIL Open Font License, the libraries are MIT-licensed, and all artwork and sounds are original. Everything can be used commercially.

---

## 7. Coming in Stage 2

- Team Bingo (a shared card)
- Mystery Bingo (challenges revealed one at a time)
- Christmas Showdown
- Funny Photo Contest voting
- Spanish and Filipino
- Individual player memory cards and printable album pages

© 2026 rldomondon · Dceno Innovations. All rights reserved.
