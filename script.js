/* ==========================================================================
   Quiz Room — app logic
   Screens: home → create / library / import  →  quiz  →  results
   Quizzes are parsed from user-pasted text, saved to localStorage, and can
   be exported/imported as portable .txt files (handy for committing to a
   GitHub repo alongside this site).
   ========================================================================== */

const LS_KEY = "quizroom:library:v1";
const SEED_FLAG = "quizroom:seeded:v1";
const BASE_POINTS = 10;
const MAX_TIME_BONUS = 5;
const RING_CIRCUMFERENCE = 2 * Math.PI * 28;

/* ---------------- storage layer (with in-memory fallback) ---------------- */
let memoryLibrary = {};
let memorySeeded = false;

function testStorage(){
  try{
    const k = "__qr_test__";
    localStorage.setItem(k, "1");
    localStorage.removeItem(k);
    return true;
  }catch(e){ return false; }
}
const storageAvailable = testStorage();

function loadLibrary(){
  if (!storageAvailable) return memoryLibrary;
  try{ return JSON.parse(localStorage.getItem(LS_KEY)) || {}; }
  catch(e){ return {}; }
}
function saveLibrary(lib){
  if (!storageAvailable){ memoryLibrary = lib; return true; }
  try{ localStorage.setItem(LS_KEY, JSON.stringify(lib)); return true; }
  catch(e){ return false; }
}
function isSeeded(){
  if (!storageAvailable) return memorySeeded;
  try{ return !!localStorage.getItem(SEED_FLAG); }catch(e){ return false; }
}
function markSeeded(){
  if (!storageAvailable){ memorySeeded = true; return; }
  try{ localStorage.setItem(SEED_FLAG, "1"); }catch(e){}
}

/* ---------------- demo content ---------------- */
const DEMO_QUESTIONS = [
  { category: "Geography", question: "Which country has the most natural lakes in the world?", options: ["Russia", "Canada", "Finland", "United States"], correct: 1 },
  { category: "Science", question: "What is the powerhouse of the cell?", options: ["Nucleus", "Ribosome", "Mitochondrion", "Golgi apparatus"], correct: 2 },
  { category: "History", question: "The Berlin Wall fell in which year?", options: ["1987", "1989", "1991", "1993"], correct: 1 },
  { category: "Technology", question: "What does 'HTTP' stand for?", options: ["HyperText Transfer Protocol", "High Transfer Text Program", "Hyperlink Text Transport Process", "Home Tool Transfer Protocol"], correct: 0 },
  { category: "Mathematics", question: "What is the value of π (pi) rounded to two decimal places?", options: ["3.12", "3.14", "3.16", "3.18"], correct: 1 },
  { category: "Literature", question: "Who wrote the novel '1984'?", options: ["Aldous Huxley", "Ray Bradbury", "George Orwell", "Franz Kafka"], correct: 2 },
  { category: "Science", question: "Which gas do plants primarily absorb from the atmosphere for photosynthesis?", options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], correct: 2 },
  { category: "Geography", question: "Mount Kilimanjaro is located in which country?", options: ["Kenya", "Tanzania", "Uganda", "Ethiopia"], correct: 1 },
  { category: "Technology", question: "Who is credited as a co-founder of Apple alongside Steve Jobs?", options: ["Bill Gates", "Steve Wozniak", "Elon Musk", "Jeff Bezos"], correct: 1 },
  { category: "General Knowledge", question: "How many continents are there on Earth?", options: ["5", "6", "7", "8"], correct: 2 }
];

const SAMPLE_TEXT =
`Q: What is the capital of Japan?
A) Seoul
B) Tokyo*
C) Beijing
D) Bangkok
Category: Geography

Q: 5 + 7 = ?
A) 10
B) 11
C) 12
D) 13
Answer: C

Q: Which planet is known as the Red Planet?
A) Venus
B) Mars*
C) Jupiter
D) Saturn`;

function seedDemoIfNeeded(){
  if (isSeeded()) return;
  const lib = loadLibrary();
  if (Object.keys(lib).length === 0){
    lib["demo_general_knowledge"] = {
      id: "demo_general_knowledge",
      name: "Demo: General Knowledge",
      createdAt: new Date().toISOString(),
      timePerQuestion: 20,
      questions: DEMO_QUESTIONS,
      attempts: []
    };
    saveLibrary(lib);
  }
  markSeeded();
}

/* ---------------- helpers ---------------- */
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, s => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[s]));
}
function truncate(s, n = 44){ return s.length > n ? s.slice(0, n) + "…" : s; }
function clamp(n, min, max){ return Math.max(min, Math.min(max, n)); }
function genId(){ return "q_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function slugify(s){
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "quiz";
}
function timeAgo(iso){
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
function vibrate(ms){
  if (navigator.vibrate){ try{ navigator.vibrate(ms); }catch(e){} }
}

/* ---------------- question parser ----------------
   Q: question text
   A) option one
   B) option two*        <- trailing * marks the correct option
   Answer: B              <- or specify the letter here instead
   Category: optional

   Robust to real-world pasted text:
   - blank lines anywhere (between Q and its options, between questions,
     doubled-up, whatever) — a new question starts whenever a "Q:" line
     appears, not at blank lines
   - Markdown formatting: bold, italic, inline code, leading headings,
     and leading bullet/number markers are all stripped, keeping the
     underlying words intact
--------------------------------------------------- */
function stripFormatting(line){
  let t = line.replace(/\r/g, "").trim();
  if (!t) return "";
  t = t.replace(/^#{1,6}\s+/, "");           // heading markers
  t = t.replace(/^[*\-•]\s+(?=\S)/, "");     // leading bullet markers
  t = t.replace(/^\d+[.)]\s+(?=\S)/, "");    // leading numbered-list markers
  t = t.replace(/\*\*(.+?)\*\*/g, "$1");     // **bold**
  t = t.replace(/__(.+?)__/g, "$1");         // __bold__
  t = t.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "$1"); // *italic* (leaves a lone trailing * alone)
  t = t.replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, "$1");       // _italic_
  t = t.replace(/`([^`]+)`/g, "$1");         // `code`
  return t.trim();
}

function extractInlineOptions(line){
  // Detects a line where several options got squashed together on one line,
  // e.g. "A) Speaker B) Mouse* C) Monitor D) Printer" — common when pasting
  // from documents that collapse line breaks. Limited to A–F, and letters
  // must appear in increasing order, so normal single-option lines and
  // ordinary sentences are left alone.
  const re = /(^|\s)([A-F])[).]\s+/g;
  const hits = [];
  let m;
  while ((m = re.exec(line)) !== null){
    hits.push({ letter: m[2], markerStart: m.index + m[1].length, contentStart: re.lastIndex });
  }
  if (hits.length < 2) return null;
  for (let i = 1; i < hits.length; i++){
    if (hits[i].letter.charCodeAt(0) <= hits[i - 1].letter.charCodeAt(0)) return null;
  }
  const results = [];
  for (let i = 0; i < hits.length; i++){
    const start = hits[i].contentStart;
    const end = i + 1 < hits.length ? hits[i + 1].markerStart : line.length;
    const text = line.slice(start, end).trim();
    if (!text) return null;
    results.push({ letter: hits[i].letter, text });
  }
  return results;
}

function parseQuestions(raw){
  const lines = (raw || "").split("\n").map(stripFormatting);
  const qLineRegex = /^Q[:.)]\s*(.+)$/i;

  const starts = [];
  lines.forEach((l, i) => { if (qLineRegex.test(l)) starts.push(i); });

  const questions = [];
  const errors = [];

  if (starts.length === 0){
    if (raw && raw.trim()) errors.push('No question lines found — start each question with "Q:".');
    return { questions, errors };
  }

  starts.forEach((startIdx, si) => {
    const endIdx = si + 1 < starts.length ? starts[si + 1] : lines.length;
    const blockLines = lines.slice(startIdx, endIdx).filter(Boolean);

    let questionText = null;
    let category = "";
    let answerLetter = null;
    const options = [];

    blockLines.forEach(line => {
      let m;
      if (!questionText && (m = line.match(qLineRegex))){
        questionText = m[1].trim();
        return;
      }
      const inline = extractInlineOptions(line);
      if (inline){
        inline.forEach(opt => {
          let text = opt.text;
          let isCorrect = false;
          if (/\*\s*$/.test(text)){ isCorrect = true; text = text.replace(/\*\s*$/, "").trim(); }
          options.push({ letter: opt.letter, text, isCorrect });
        });
        return;
      }
      if ((m = line.match(/^([A-Za-z])[).]\s*(.+)$/))){
        let text = m[2].trim();
        const letter = m[1].toUpperCase();
        let isCorrect = false;
        if (/\*\s*$/.test(text)){ isCorrect = true; text = text.replace(/\*\s*$/, "").trim(); }
        options.push({ letter, text, isCorrect });
        return;
      }
      if ((m = line.match(/^(answer|ans|correct)[:.]\s*([A-Za-z])/i))){
        answerLetter = m[2].toUpperCase();
        return;
      }
      if ((m = line.match(/^(category|cat|topic)[:.]\s*(.+)$/i))){
        category = m[2].trim();
        return;
      }
    });

    const qNum = si + 1;
    if (!questionText){
      errors.push(`Question ${qNum}: couldn't read the question text.`);
      return;
    }
    if (options.length < 2){
      errors.push(`"${truncate(questionText)}" needs at least 2 options.`);
      return;
    }
    let correctIndex = options.findIndex(o => o.isCorrect);
    if (correctIndex === -1 && answerLetter){
      correctIndex = options.findIndex(o => o.letter === answerLetter);
    }
    if (correctIndex === -1){
      errors.push(`"${truncate(questionText)}" has no correct answer marked (use * or Answer:).`);
      return;
    }
    questions.push({
      category: category || "General",
      question: questionText,
      options: options.map(o => o.text),
      correct: correctIndex
    });
  });

  return { questions, errors };
}

/* ---------------- import / export as .txt ---------------- */
function buildExportText(quiz){
  const letters = ["A","B","C","D","E","F"];
  const lines = [
    "# Quiz Room export",
    `# Name: ${quiz.name}`,
    `# Questions: ${quiz.questions.length}`,
    `# Seconds per question: ${quiz.timePerQuestion || 20}`,
    `# Exported: ${new Date().toISOString()}`,
    "# ---",
    ""
  ];
  quiz.questions.forEach(q => {
    lines.push(`Q: ${q.question}`);
    q.options.forEach((opt, i) => {
      lines.push(`${letters[i]}) ${opt}${i === q.correct ? "*" : ""}`);
    });
    if (q.category) lines.push(`Category: ${q.category}`);
    lines.push("");
  });
  return lines.join("\n").trim() + "\n";
}
function downloadTextFile(filename, content){
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportQuizAsTxt(quiz){
  downloadTextFile(slugify(quiz.name) + ".txt", buildExportText(quiz));
  showToast("Downloaded — commit this .txt to your GitHub repo to back it up");
}
function importQuizFromText(text, filename){
  let name = filename.replace(/\.txt$/i, "");
  let timePerQuestion = 20;
  const bodyLines = [];
  text.split("\n").forEach(line => {
    const nameMatch = line.match(/^#\s*Name:\s*(.+)$/i);
    const timeMatch = line.match(/^#\s*Seconds per question:\s*(\d+)/i);
    if (nameMatch){ name = nameMatch[1].trim(); return; }
    if (timeMatch){ timePerQuestion = clamp(parseInt(timeMatch[1], 10) || 20, 5, 120); return; }
    if (line.trim().startsWith("#")) return;
    bodyLines.push(line);
  });
  const result = parseQuestions(bodyLines.join("\n"));
  return { name, timePerQuestion, result };
}

/* ---------------- element refs ---------------- */
const el = {
  appbar: document.getElementById("appbar"),
  appbarTitle: document.getElementById("appbar-title"),
  btnBack: document.getElementById("btn-back"),

  libraryCountLabel: document.getElementById("library-count-label"),
  storageNote: document.getElementById("storage-note"),
  btnGotoCreate: document.getElementById("btn-goto-create"),
  btnGotoLibrary: document.getElementById("btn-goto-library"),
  importFileInput: document.getElementById("import-file-input"),
  btnEmptyCreate: document.getElementById("btn-empty-create"),

  quizNameInput: document.getElementById("quiz-name-input"),
  quizTimeInput: document.getElementById("quiz-time-input"),
  questionsInput: document.getElementById("questions-input"),
  btnShowFormat: document.getElementById("btn-show-format"),
  formatSheet: document.getElementById("format-sheet"),
  btnCloseSheet: document.getElementById("btn-close-sheet"),
  btnCopyPrompt: document.getElementById("btn-copy-prompt"),
  aiPromptText: document.getElementById("ai-prompt-text"),
  btnLoadSample: document.getElementById("btn-load-sample"),
  btnParse: document.getElementById("btn-parse"),
  parseFeedback: document.getElementById("parse-feedback"),
  btnSaveQuiz: document.getElementById("btn-save-quiz"),

  libraryList: document.getElementById("library-list"),
  libraryEmpty: document.getElementById("library-empty"),

  progressFill: document.getElementById("progress-fill"),
  qIndex: document.getElementById("q-index"),
  liveScore: document.getElementById("live-score"),
  qCategory: document.getElementById("q-category"),
  qText: document.getElementById("q-text"),
  options: document.getElementById("options"),
  timer: document.getElementById("timer"),
  timerProgress: document.getElementById("timer-progress"),
  timerNum: document.getElementById("timer-num"),
  btnSkip: document.getElementById("btn-skip"),
  feedback: document.getElementById("feedback"),

  confetti: document.getElementById("confetti"),
  resultsEmoji: document.getElementById("results-emoji"),
  resultsTier: document.getElementById("results-tier"),
  resultsScore: document.getElementById("results-score"),
  resultsSub: document.getElementById("results-sub"),
  statAccuracy: document.getElementById("stat-accuracy"),
  barAccuracy: document.getElementById("bar-accuracy"),
  statCorrectRate: document.getElementById("stat-correctrate"),
  barCorrectRate: document.getElementById("bar-correctrate"),
  statCorrect: document.getElementById("stat-correct"),
  statAttemptsNote: document.getElementById("stat-attempts-note"),
  statAvgTime: document.getElementById("stat-avgtime"),
  statTotalTime: document.getElementById("stat-totaltime"),
  reviewList: document.getElementById("review-list"),
  btnRetry: document.getElementById("btn-retry"),
  btnExportResults: document.getElementById("btn-export-results"),
  btnBackLibrary: document.getElementById("btn-back-library")
};

/* ---------------- navigation ---------------- */
let backTarget = null;

function setScreen(name, title, back){
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("is-active"));
  document.getElementById("screen-" + name).classList.add("is-active");
  if (name === "home"){
    el.appbar.classList.remove("is-visible");
  } else {
    el.appbar.classList.add("is-visible");
    el.appbarTitle.textContent = title || "Quiz Room";
  }
  backTarget = back;
  window.scrollTo(0, 0);
}

function goHome(){ updateLibraryCountLabel(); setScreen("home", null, null); }
function goCreate(){ resetCreateForm(); setScreen("create", "Create quiz", goHome); }
function goLibrary(){ renderLibrary(); setScreen("library", "My quizzes", goHome); }
function goQuiz(id){
  const lib = loadLibrary();
  const quiz = lib[id];
  if (!quiz) return;
  activeQuiz = quiz;
  setScreen("quiz", quiz.name, () => {
    if (confirm("Leave this quiz? Your progress will be lost.")) goLibrary();
  });
  startQuiz();
}
function goResults(){ setScreen("results", "Results", goLibrary); }

el.btnBack.addEventListener("click", () => { if (backTarget) backTarget(); });
el.btnGotoCreate.addEventListener("click", goCreate);
el.btnGotoLibrary.addEventListener("click", goLibrary);
el.btnEmptyCreate.addEventListener("click", goCreate);

function updateLibraryCountLabel(){
  const count = Object.keys(loadLibrary()).length;
  el.libraryCountLabel.textContent = count ? `${count} saved quiz${count === 1 ? "" : "es"}` : "Start with a demo quiz";
}

function updateStorageNote(){
  el.storageNote.textContent = storageAvailable
    ? "Quizzes save automatically in this browser. Export a .txt backup any time to keep them safe or move them to another device / GitHub repo."
    : "Browser storage isn't available in this preview, so quizzes only last for this session. Open the downloaded site in a regular browser (or host it on GitHub Pages) to save permanently — export a .txt backup any time in the meantime.";
}

/* ---------------- toast ---------------- */
let toastTimer = null;
function showToast(msg){
  let t = document.getElementById("toast");
  if (!t){
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add("is-visible"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("is-visible"), 2600);
}

/* ---------------- create screen ---------------- */
let lastParsed = null;

function resetCreateForm(){
  el.quizNameInput.value = "";
  el.quizTimeInput.value = 20;
  el.questionsInput.value = "";
  el.parseFeedback.className = "parse-feedback";
  el.parseFeedback.textContent = "";
  el.btnSaveQuiz.disabled = true;
  lastParsed = null;
}

el.btnShowFormat.addEventListener("click", () => el.formatSheet.classList.add("is-open"));
el.btnCloseSheet.addEventListener("click", () => el.formatSheet.classList.remove("is-open"));
el.formatSheet.addEventListener("click", e => { if (e.target === el.formatSheet) el.formatSheet.classList.remove("is-open"); });

el.btnCopyPrompt.addEventListener("click", async () => {
  const text = el.aiPromptText.textContent;
  let copied = false;
  try{
    if (navigator.clipboard && window.isSecureContext){
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  }catch(e){ copied = false; }

  if (!copied){
    try{
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      copied = document.execCommand("copy");
      document.body.removeChild(ta);
    }catch(e){ copied = false; }
  }

  if (copied){
    const original = el.btnCopyPrompt.textContent;
    el.btnCopyPrompt.textContent = "Copied ✓";
    el.btnCopyPrompt.classList.add("is-copied");
    showToast("Prompt copied — paste it into your AI of choice");
    setTimeout(() => {
      el.btnCopyPrompt.textContent = original;
      el.btnCopyPrompt.classList.remove("is-copied");
    }, 1800);
  } else {
    showToast("Couldn't copy automatically — select the text above and copy manually");
  }
});

el.btnLoadSample.addEventListener("click", () => {
  if (!el.quizNameInput.value.trim()) el.quizNameInput.value = "Sample Quiz";
  el.questionsInput.value = SAMPLE_TEXT;
  runParse();
});

function runParse(){
  const result = parseQuestions(el.questionsInput.value);
  lastParsed = result;
  renderParseFeedback(result);
  refreshSaveButtonState();
  return result;
}

function renderParseFeedback(result){
  const okCount = result.questions.length;
  const errCount = result.errors.length;

  if (okCount === 0 && errCount === 0){
    el.parseFeedback.className = "parse-feedback is-error";
    el.parseFeedback.textContent = "No questions detected yet — paste at least one, following the format guide.";
    return;
  }

  let html = "";
  if (okCount > 0){
    html += `<div class="parse-feedback__ok">✓ ${okCount} question${okCount === 1 ? "" : "s"} ready to save.</div>`;
  }
  if (errCount > 0){
    html += `<div class="parse-feedback__warn"><strong>${errCount} question${errCount === 1 ? "" : "s"} will be skipped:</strong><ul>${result.errors.map(e => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`;
  }
  el.parseFeedback.className = okCount > 0 ? "parse-feedback is-mixed" : "parse-feedback is-error";
  el.parseFeedback.innerHTML = html;
}

function refreshSaveButtonState(){
  const nameOk = el.quizNameInput.value.trim().length > 0;
  const questionsOk = !!(lastParsed && lastParsed.questions.length > 0);
  el.btnSaveQuiz.disabled = !(nameOk && questionsOk);
}

el.btnParse.addEventListener("click", runParse);
el.quizNameInput.addEventListener("input", refreshSaveButtonState);

el.btnSaveQuiz.addEventListener("click", () => {
  const name = el.quizNameInput.value.trim();
  if (!name || !lastParsed || !lastParsed.questions.length) return;

  const lib = loadLibrary();
  const id = genId();
  lib[id] = {
    id,
    name,
    createdAt: new Date().toISOString(),
    timePerQuestion: clamp(parseInt(el.quizTimeInput.value, 10) || 20, 5, 120),
    questions: lastParsed.questions,
    attempts: []
  };
  saveLibrary(lib);
  const skipped = lastParsed.errors.length;
  showToast(skipped
    ? `Saved "${name}" — ${lastParsed.questions.length} questions (${skipped} skipped)`
    : `Saved "${name}" — ${lastParsed.questions.length} questions`);
  goLibrary();
});

/* ---------------- import ---------------- */
el.importFileInput.addEventListener("change", e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const { name, timePerQuestion, result } = importQuizFromText(String(reader.result), file.name);
    if (result.questions.length === 0){
      showToast(`Import failed — ${result.errors[0] || "no valid questions found in file"}`);
      return;
    }
    const lib = loadLibrary();
    const id = genId();
    lib[id] = { id, name, createdAt: new Date().toISOString(), timePerQuestion, questions: result.questions, attempts: [] };
    saveLibrary(lib);
    const skipped = result.errors.length;
    showToast(skipped
      ? `Imported "${name}" — ${result.questions.length} questions (${skipped} skipped)`
      : `Imported "${name}" — ${result.questions.length} questions`);
    goLibrary();
  };
  reader.onerror = () => showToast("Couldn't read that file — try again.");
  reader.readAsText(file);
});

/* ---------------- library ---------------- */
function renderLibrary(){
  const lib = loadLibrary();
  const ids = Object.keys(lib).sort((a, b) => new Date(lib[b].createdAt) - new Date(lib[a].createdAt));

  el.libraryEmpty.classList.toggle("is-visible", ids.length === 0);
  el.libraryList.innerHTML = "";

  ids.forEach(id => {
    const q = lib[id];
    const attempts = q.attempts || [];
    const best = attempts.length ? Math.max(...attempts.map(a => a.correctRate)) : null;
    const last = attempts.length ? attempts[attempts.length - 1] : null;

    const card = document.createElement("div");
    card.className = "quiz-card";
    card.innerHTML = `
      <div class="quiz-card__top">
        <h3 class="quiz-card__name">${escapeHtml(q.name)}</h3>
        <span class="quiz-card__badge">${q.questions.length} Qs</span>
      </div>
      <div class="quiz-card__meta">
        <span>${attempts.length} attempt${attempts.length === 1 ? "" : "s"}</span>
        ${best !== null ? `<span>Best <b>${best}%</b></span>` : ""}
        ${last ? `<span>Last ${timeAgo(last.date)}</span>` : ""}
      </div>
      <div class="quiz-card__actions">
        <button class="btn btn--primary" data-action="play" data-id="${id}">Play</button>
        <button class="icon-btn" data-action="export" data-id="${id}" aria-label="Export as text file" title="Export .txt">⬇</button>
        <button class="icon-btn icon-btn--danger" data-action="delete" data-id="${id}" aria-label="Delete quiz" title="Delete">🗑</button>
      </div>
    `;
    el.libraryList.appendChild(card);
  });
}

el.libraryList.addEventListener("click", e => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const { action, id } = btn.dataset;
  const lib = loadLibrary();
  const quiz = lib[id];
  if (!quiz) return;

  if (action === "play") goQuiz(id);
  if (action === "export") exportQuizAsTxt(quiz);
  if (action === "delete"){
    if (confirm(`Delete "${quiz.name}"? This can't be undone.`)){
      delete lib[id];
      saveLibrary(lib);
      renderLibrary();
      showToast(`Deleted "${quiz.name}"`);
    }
  }
});

/* ---------------- quiz engine ---------------- */
let activeQuiz = null;
let TIME_PER_QUESTION = 20;

let state = {
  index: 0,
  score: 0,
  correctCount: 0,
  attempts: 0,
  results: [],
  timeLeft: TIME_PER_QUESTION,
  timerId: null,
  locked: false,
  questionStart: 0
};

function startQuiz(){
  TIME_PER_QUESTION = activeQuiz.timePerQuestion || 20;
  state = {
    index: 0, score: 0, correctCount: 0, attempts: 0, results: [],
    timeLeft: TIME_PER_QUESTION, timerId: null, locked: false, questionStart: 0
  };
  renderQuestion();
}

function renderQuestion(){
  const q = activeQuiz.questions[state.index];
  state.locked = false;
  state.timeLeft = TIME_PER_QUESTION;
  state.questionStart = Date.now();

  el.qIndex.textContent = `Question ${state.index + 1} of ${activeQuiz.questions.length}`;
  el.liveScore.textContent = state.score;
  el.qCategory.textContent = q.category;
  el.qText.textContent = q.question;
  el.progressFill.style.width = `${(state.index / activeQuiz.questions.length) * 100}%`;

  el.feedback.className = "feedback";
  el.feedback.textContent = "";

  el.options.innerHTML = "";
  const letters = ["A", "B", "C", "D", "E", "F"];
  q.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.setAttribute("data-index", i);
    btn.innerHTML = `<span class="option__letter">${letters[i]}</span><span>${escapeHtml(opt)}</span>`;
    btn.addEventListener("click", () => submitAnswer(i, false));
    el.options.appendChild(btn);
  });

  resetTimerVisual();
  startTimer();
}

function startTimer(){
  clearInterval(state.timerId);
  updateTimerDisplay();
  state.timerId = setInterval(() => {
    state.timeLeft -= 1;
    updateTimerDisplay();
    if (state.timeLeft <= 0){
      clearInterval(state.timerId);
      submitAnswer(null, false, true);
    }
  }, 1000);
}

function resetTimerVisual(){
  el.timer.classList.remove("is-warning", "is-critical");
  el.timerProgress.style.transition = "none";
  el.timerProgress.style.strokeDasharray = RING_CIRCUMFERENCE;
  el.timerProgress.style.strokeDashoffset = 0;
  void el.timerProgress.offsetWidth;
  el.timerProgress.style.transition = "stroke-dashoffset 1s linear, stroke 400ms ease";
}

function updateTimerDisplay(){
  el.timerNum.textContent = state.timeLeft;
  const ratio = state.timeLeft / TIME_PER_QUESTION;
  el.timerProgress.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - ratio);
  el.timer.classList.toggle("is-warning", state.timeLeft <= Math.ceil(TIME_PER_QUESTION * 0.5) && state.timeLeft > Math.ceil(TIME_PER_QUESTION * 0.25));
  el.timer.classList.toggle("is-critical", state.timeLeft <= Math.ceil(TIME_PER_QUESTION * 0.25));
}

function submitAnswer(selectedIndex, wasSkipped, wasTimeout){
  if (state.locked) return;
  state.locked = true;
  clearInterval(state.timerId);

  const q = activeQuiz.questions[state.index];
  const timeTaken = Math.min(TIME_PER_QUESTION, (Date.now() - state.questionStart) / 1000);
  const isCorrect = selectedIndex === q.correct;

  const optionButtons = [...el.options.querySelectorAll(".option")];
  optionButtons.forEach(btn => {
    btn.disabled = true;
    const idx = Number(btn.getAttribute("data-index"));
    if (idx === q.correct) btn.classList.add("is-correct");
    else if (idx === selectedIndex) btn.classList.add("is-incorrect");
    else btn.classList.add("is-faded");
  });

  let pointsEarned = 0;

  if (wasSkipped){
    el.feedback.textContent = "Skipped — no penalty";
    el.feedback.className = "feedback is-visible is-skip";
    vibrate(10);
  } else {
    state.attempts += 1;
    if (isCorrect){
      const timeBonus = Math.round((state.timeLeft / TIME_PER_QUESTION) * MAX_TIME_BONUS);
      pointsEarned = BASE_POINTS + timeBonus;
      state.score += pointsEarned;
      state.correctCount += 1;
      el.feedback.textContent = `Correct! +${pointsEarned} pts`;
      el.feedback.className = "feedback is-visible is-correct";
      vibrate(18);
    } else {
      el.feedback.textContent = wasTimeout ? "Time's up!" : "Not quite";
      el.feedback.className = "feedback is-visible is-incorrect";
      vibrate([12, 40, 12]);
    }
  }

  el.liveScore.textContent = state.score;

  state.results.push({
    question: q.question,
    category: q.category,
    skipped: !!wasSkipped,
    correct: !wasSkipped && isCorrect,
    timeTaken: wasSkipped ? 0 : Math.round(timeTaken * 10) / 10,
    pointsEarned
  });

  setTimeout(() => {
    if (state.index < activeQuiz.questions.length - 1){
      state.index += 1;
      renderQuestion();
    } else {
      finishQuiz();
    }
  }, wasSkipped ? 450 : 1100);
}

/* ---------------- results ---------------- */
function finishQuiz(){
  el.progressFill.style.width = "100%";

  const total = activeQuiz.questions.length;
  const attempts = state.attempts;
  const correct = state.correctCount;

  const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;   // correct / attempts
  const correctRate = Math.round((correct / total) * 100);                     // correct / total questions

  const totalTime = state.results.reduce((sum, r) => sum + r.timeTaken, 0);
  const avgTime = attempts > 0
    ? state.results.filter(r => !r.skipped).reduce((s, r) => s + r.timeTaken, 0) / attempts
    : 0;

  const lib = loadLibrary();
  if (lib[activeQuiz.id]){
    lib[activeQuiz.id].attempts = lib[activeQuiz.id].attempts || [];
    lib[activeQuiz.id].attempts.push({
      date: new Date().toISOString(),
      score: state.score, correct, attempts, total, accuracy, correctRate
    });
    if (lib[activeQuiz.id].attempts.length > 25) lib[activeQuiz.id].attempts = lib[activeQuiz.id].attempts.slice(-25);
    saveLibrary(lib);
  }

  goResults();

  animateNumber(el.resultsScore, state.score, 700);
  el.statAccuracy.textContent = `${accuracy}%`;
  el.statCorrectRate.textContent = `${correctRate}%`;
  el.statCorrect.textContent = `${correct} / ${total}`;
  el.statAttemptsNote.textContent = `${attempts} attempted, ${total - attempts} skipped`;
  el.statAvgTime.textContent = `${avgTime.toFixed(1)}s`;
  el.statTotalTime.textContent = `${Math.round(totalTime)}s`;

  requestAnimationFrame(() => {
    el.barAccuracy.style.width = `${accuracy}%`;
    el.barCorrectRate.style.width = `${correctRate}%`;
  });

  const tier = getTier(correctRate);
  el.resultsEmoji.textContent = tier.emoji;
  el.resultsTier.textContent = tier.label;
  el.resultsSub.textContent = tier.message;

  el.confetti.innerHTML = "";
  if (correctRate >= 90) launchConfetti();

  renderReview();
}

function getTier(correctRate){
  if (correctRate >= 90) return { emoji: "🏆", label: "Outstanding", message: "Near-perfect run — that's mastery." };
  if (correctRate >= 75) return { emoji: "🎉", label: "Excellent", message: "Strong performance across the board." };
  if (correctRate >= 60) return { emoji: "👍", label: "Solid", message: "Good grasp — a little polish and you're golden." };
  if (correctRate >= 40) return { emoji: "🙂", label: "Fair", message: "Decent start — worth another lap." };
  return { emoji: "💪", label: "Keep going", message: "Every attempt sharpens the next one — try again." };
}

function launchConfetti(){
  const emojis = ["🎉", "✨", "🎊", "⭐"];
  for (let i = 0; i < 18; i++){
    const span = document.createElement("span");
    span.textContent = emojis[i % emojis.length];
    span.style.left = Math.random() * 100 + "%";
    span.style.animationDuration = (2.2 + Math.random() * 1.4) + "s";
    span.style.animationDelay = (Math.random() * 0.4) + "s";
    span.style.fontSize = (14 + Math.random() * 10) + "px";
    el.confetti.appendChild(span);
  }
  setTimeout(() => { el.confetti.innerHTML = ""; }, 4200);
}

function animateNumber(node, target, duration){
  const startTime = performance.now();
  function tick(now){
    const progress = Math.min(1, (now - startTime) / duration);
    node.textContent = Math.round(target * progress);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function renderReview(){
  el.reviewList.innerHTML = "";
  state.results.forEach((r, i) => {
    const li = document.createElement("li");
    let statusClass, icon, timeLabel;
    if (r.skipped){ statusClass = "skipped"; icon = "–"; timeLabel = "skipped"; }
    else if (r.correct){ statusClass = "correct"; icon = "✓"; timeLabel = `${r.timeTaken}s · +${r.pointsEarned} pts`; }
    else { statusClass = "incorrect"; icon = "✕"; timeLabel = `${r.timeTaken}s`; }

    li.className = `review-item ${statusClass}`;
    li.innerHTML = `
      <span class="review-item__icon">${icon}</span>
      <div class="review-item__body">
        <p class="review-item__q">${i + 1}. ${escapeHtml(r.question)}</p>
        <span class="review-item__meta"><b>${escapeHtml(r.category)}</b> · ${timeLabel}</span>
      </div>
    `;
    el.reviewList.appendChild(li);
  });
}

el.btnSkip.addEventListener("click", () => submitAnswer(null, true));
el.btnRetry.addEventListener("click", () => goQuiz(activeQuiz.id));
el.btnExportResults.addEventListener("click", () => exportQuizAsTxt(activeQuiz));
el.btnBackLibrary.addEventListener("click", goLibrary);

/* ---------------- init ---------------- */
function init(){
  seedDemoIfNeeded();
  updateStorageNote();
  goHome();
}
document.addEventListener("DOMContentLoaded", init);
