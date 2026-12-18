# Słownik · Kto czyta, nie błądzi

A Polish → Ukrainian vocabulary app for B2 learners, built around the reading textbook *Kto czyta, nie błądzi*.
Words and idioms are collected chapter by chapter in a Telegram channel and show up automatically on the website,
where every learner practises with flashcards and exams and keeps their own progress.

**Live:** https://yunayana.github.io/slownik/

| Alphabet book | Flashcards |
|---|---|
| ![Alphabet book with letter index](docs/book.png) | ![Flashcard with Polish word](docs/cards.png) |
| **Exam** | **Self-test mode (translations hidden)** |
| ![Exam settings](docs/exam.png) | ![Alphabet book with blurred translations](docs/self-test.png) |

## Features

**Website**
- **Alphabet book** — all words from every chapter, sorted by the Polish alphabet, with a letter index, search (works without Polish diacritics) and filters by chapter, topic and type.
- **Flashcards** — PL → UA or UA → PL; words you still learn come first.
- **Exam** — multiple choice in both directions, or typing the Polish word; mistakes can be sent back to flashcards.
- **Personal progress** — email + password login; progress is saved per account and synced between phone and computer.
- **Pronunciation** — Polish text-to-speech through the browser.
- **Live updates** — new words appear without reloading the page.
- **Admin tools** — add, edit and delete words, or paste Telegram posts to import them.

**Telegram bot**
- Send the bot a plain list of words (typos and missing diacritics are fine).
- Gemini prepares a ready post: corrected form, grammar, translation, literal meaning for idioms and an example sentence.
- Buttons: **Publish** / **Regenerate** / **Cancel**. A published post goes to the channel and its words go to the website.
- Posts written by hand in the channel are synced too, including edits.

## How it works

```mermaid
flowchart LR
  A[Admin in Telegram] -- word list --> B[Edge Function<br/>telegram-webhook]
  B -- prompt --> C[Gemini API]
  C -- cards --> B
  B -- draft with buttons --> A
  B -- publish --> D[Telegram channel]
  D -- channel posts --> B
  B -- upsert --> E[(Supabase Postgres)]
  E -- realtime --> F[Website<br/>GitHub Pages]
  F -- login, progress --> E
```

## Tech stack

| Part | Technology |
|---|---|
| Frontend | Vanilla HTML, CSS and JavaScript, no build step |
| Hosting | GitHub Pages |
| Database and auth | Supabase (Postgres, Row Level Security, Auth, Realtime) |
| Bot backend | Supabase Edge Function (Deno, TypeScript) |
| AI | Google Gemini API (structured JSON output) |
| Messaging | Telegram Bot API (webhook) |

## Project structure

```
.
├── index.html                      # page layout and styles
├── app.js                          # website logic (Supabase client, views, import parser)
├── supabase/
│   ├── migrations/
│   │   ├── 0001_init.sql           # words, admins, progress, exams, RLS, import function
│   │   └── 0002_bot.sql            # bot settings and drafts
│   └── functions/
│       └── telegram-webhook/
│           └── index.ts            # Telegram webhook + Gemini assistant
└── README.md
```

## Post format

The bot writes posts in this format, and the parser reads the same format from posts written by hand:

```
📚 Rozdział 2 · Слова

1️⃣ percepcja (ż)
= сприйняття
💬 Zmęczenie wpływa na percepcję czasu.
→ Втома впливає на сприйняття часу.

2️⃣ robić z igły widły
дослівно: робити з голки вила
= робити з мухи слона
💬 Nie rób z igły wideł.
→ Не роби з мухи слона.

#rozdział2 #słowa #idiomy #B2
```

## Run your own copy

1. **Supabase** — create a project and run the two files from `supabase/migrations` in the SQL editor, in order.
2. **Edge Function** — deploy `supabase/functions/telegram-webhook` with JWT verification **off** (Telegram cannot send a JWT; the function checks its own secret).
3. **Secrets** — in *Edge Functions → Secrets* add:

   | Name | Value |
   |---|---|
   | `TG_BOT_TOKEN` | token from [@BotFather](https://t.me/BotFather) |
   | `GEMINI_API_KEY` | key from [Google AI Studio](https://aistudio.google.com/apikey) |
   | `TG_WEBHOOK_SECRET` | any long random string |
   | `GEMINI_MODEL` | optional, overrides the first model to try |

4. **Telegram** — add the bot as an admin of your channel, then open in a browser:
   ```
   https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<PROJECT>.supabase.co/functions/v1/telegram-webhook&secret_token=<TG_WEBHOOK_SECRET>&allowed_updates=["channel_post","edited_channel_post","message","callback_query"]
   ```
   Send `/start` to the bot (the first person to do it becomes its owner) and edit any channel post once, so the bot learns the channel.
5. **Website** — put your project URL and anon key into `SB_URL` and `SB_KEY` at the top of `app.js`, enable GitHub Pages for the repository, and set the Pages address as *Site URL* in *Supabase → Authentication → URL Configuration*.
6. **First account** — the first user who signs up on the website becomes the admin.

## Security notes

- The anon key in `app.js` is public by design. Access is controlled by Row Level Security: everyone can read words, only admins can change them, and each user can read and write only their own progress.
- Bot tables have RLS enabled with no policies, so only the Edge Function (service role) can use them.
- The bot answers only its owner, and the webhook rejects requests without the secret header.
- All tokens and keys live in Supabase secrets, never in the repository.

## License

[MIT](LICENSE)
