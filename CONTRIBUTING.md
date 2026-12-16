# Working on FindIt

Each team member works on their own branch, from their own GitHub account, and merges into
`main` with a pull request. `main` is what Render and Vercel deploy, so only working code goes there.

## One-time setup (each member)

1. Accept the collaborator invitation from the repository owner (GitHub email or notification).
2. Install Git (or GitHub Desktop) and sign in with **your own** GitHub account.
3. Make Git use your name and your GitHub "noreply" email (GitHub > Settings > Emails), so your
   real email is not published in the history:

   ```
   git config --global user.name "Your Name"
   git config --global user.email "ID+username@users.noreply.github.com"
   ```

4. Clone and switch to your branch:

   ```
   git clone https://github.com/<owner>/<repo>.git
   cd <repo>
   git switch -c <your-branch>        # e.g. ali-adel (see the Team table in README.md)
   git push -u origin <your-branch>
   ```

## Day to day

```
git switch <your-branch>
git pull origin main                 # get the latest main into your branch
# ... work on your services (backend/modules/<service>/ and their pages) ...
git add <the files you changed>
git commit -m "desk: show shelf history on the inventory page"
git push
```

Then open a **pull request** from your branch into `main` on GitHub and ask a teammate to review it.

## Rules

- Work mostly in the folders you own: `backend/modules/<your services>/` and their pages in `frontend/src/pages/`.
  To change another member's service, tell them first.
- Services talk to each other only through `require("../../<service>")` (the exports in `index.js`).
- Never commit `.env` files or passwords. `.gitignore` already blocks `.env`.
- A database change goes in a new `backend/db/migrations/00N_*.sql` that is safe to run twice,
  and is also added to `backend/db/schema.sql`.
- Write commit messages that say what changed: `claim: expire QR codes after 60 seconds`.
