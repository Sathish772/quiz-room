# Quiz Room 🎯

A clean, mobile-first quiz platform. Paste your own questions, name the set, and it's saved right in the browser — ready to retake any time, or exported as a plain `.txt` file you can commit to this repo as a backup. Pure HTML/CSS/JS, no build step, no dependencies.

![status](https://img.shields.io/badge/build-static-1F6F63) ![license](https://img.shields.io/badge/license-MIT-E0A33D)

## ✨ Features

- **Paste-your-own questions** — a small, forgiving text format, parsed and validated live before you save
- **Named, saved quizzes** — stored in the browser (`localStorage`) under whatever name you give them, so you can build a personal library
- **Reattempt any time** — every quiz keeps its attempt history (score, accuracy, date) so you can retake it and track improvement
- **.txt export / import** — download any quiz as a portable `.txt` file (handy for committing to your GitHub repo as a backup), and re-import it later on any device
- **Mobile-first, touch-friendly UI** — large tap targets, sticky app bar with back navigation, bottom sheets, haptic feedback on supported phones
- **Per-question timer** — a circular "clock ring" that shifts teal → amber → coral as time runs low
- **Live scoring** — base points per correct answer plus a speed bonus for faster answers
- **Two accuracy metrics**, calculated separately:
  - **Accuracy %** = correct answers ÷ questions *attempted* (skipped questions excluded)
  - **Correct rate %** = correct answers ÷ *total* questions
- **Interactive results** — animated score count-up, emoji rating tied to performance, confetti on a top-tier score, full question-by-question review

## 🚀 Run it

No build tools needed.

**Locally**
```bash
git clone https://github.com/<your-username>/quiz-room.git
cd quiz-room
python3 -m http.server 8000
```
Then visit `http://localhost:8000` on your phone or computer.

**On GitHub Pages**
1. Push this repo to GitHub.
2. Go to **Settings → Pages**.
3. Under **Source**, choose the `main` branch and `/ (root)` folder.
4. Save — your quiz platform will be live at `https://<your-username>.github.io/quiz-room/`, and every visitor's browser will save their own quizzes locally.

## ✍️ Adding your own questions

From the home screen, tap **Create a quiz**, give it a name, and paste questions in this format:

```
Q: Your question here?
A) First option
B) Second option*
C) Third option
D) Fourth option
Category: Optional label
```

- Mark the correct option with a trailing `*`, **or** add a line like `Answer: B`
- 2–6 options per question are fine
- `Category:` is optional
- Separate each question with a blank line

Tap **Preview questions** to validate before saving — any formatting issues are listed with the exact question they affect.

## 💾 Where quizzes are stored

Quizzes save automatically to the browser's `localStorage` — nothing leaves the device, no account needed. That also means:

- Clearing browser data removes them, so **use "Export .txt" on any quiz card** to download a backup
- To move a quiz to another device or browser, export it, then use **Import a .txt quiz** on the new device
- Committing exported `.txt` files to this GitHub repo (e.g. in a `/quizzes` folder) is a simple way to version and back them up alongside the code

The exported format is the same as the input format above, with a small header comment block, so files are easy to read, edit, and re-import.

## 📁 Project structure

```
quiz-room/
├── index.html   # home / create / library / quiz / results screens
├── style.css    # mobile-first design system + animations
├── script.js    # parsing, storage, quiz engine, scoring, results
└── README.md
```

## 📐 Scoring logic

For each correct answer:

```
points = BASE_POINTS + round((timeLeft / secondsPerQuestion) * MAX_TIME_BONUS)
```

Answering instantly earns the full speed bonus; answering right as the timer hits zero earns none. Skipped and incorrect answers earn 0 points and never subtract from your score. `BASE_POINTS` (10) and `MAX_TIME_BONUS` (5) are constants near the top of `script.js`.

## License

MIT — use it, fork it, restyle it for your own quiz.
