const STORAGE_WRONG = "wordapp.wrong";
const STORAGE_THEME = "wordapp.theme";

let words = [];

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ---------- 테마 ---------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("#themeToggle").textContent = theme === "dark" ? "☀️" : "🌙";
  localStorage.setItem(STORAGE_THEME, theme);
}
function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));
  $("#themeToggle").addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
}

/* ---------- 오답 저장소 ---------- */
function getWrong() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_WRONG)) || [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function setWrong(list) {
  localStorage.setItem(STORAGE_WRONG, JSON.stringify(list));
  $("#wrongBadge").textContent = list.length;
}
function addWrong(word) {
  const list = getWrong();
  if (!list.includes(word)) setWrong([...list, word]);
}
function removeWrong(word) {
  setWrong(getWrong().filter((w) => w !== word));
}
const wrongWords = () => {
  const set = new Set(getWrong());
  return words.filter((w) => set.has(w.word));
};

/* ---------- 탭 ---------- */
function showTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
  if (!words.length) return;
  if (name === "wrong") renderWrong();
  if (name === "quiz" && !quizState.quiz) startQuiz(words, $("#tab-quiz"), false);
}

/* ---------- 1. 단어 카드 ---------- */
function cardHtml(w) {
  return `<article class="card">
    <h3>${esc(w.word)}</h3>
    <span class="pos">${esc(w.pos)}</span>
    <p class="meaning">${esc(w.meaning)}</p>
    <p class="example">${esc(w.example)}</p>
  </article>`;
}
function renderCards() {
  $("#tab-cards").innerHTML = `<div class="grid">${words.slice(0, 10).map(cardHtml).join("")}</div>`;
}

/* ---------- 2. 퀴즈 엔진 (퀴즈/오답노트 공용) ---------- */
const quizState = { quiz: null, wrong: null };

function blankSentence(w) {
  const re = new RegExp("\\b" + w.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\w*", "i");
  return esc(w.example).replace(re, '<span class="blank">_____</span>');
}

function startQuiz(pool, container, isRetry) {
  const key = isRetry ? "wrong" : "quiz";
  quizState[key] = { pool: shuffle(pool), idx: 0, score: 0, container, isRetry, answered: false };
  renderQuestion(key);
}

function renderQuestion(key) {
  const s = quizState[key];
  if (s.idx >= s.pool.length) return renderResult(key);
  const q = s.pool[s.idx];
  const distractors = shuffle(words.filter((w) => w.word !== q.word)).slice(0, 3);
  const options = shuffle([q, ...distractors]).map((w) => w.word);
  s.answered = false;
  s.container.innerHTML = `<div class="card quiz-box">
    <div class="progress">${s.isRetry ? "오답 복습 · " : ""}${s.idx + 1} / ${s.pool.length}</div>
    <p class="sentence">${blankSentence(q)}</p>
    <p class="hint">힌트: ${esc(q.meaning)} (${esc(q.pos)})</p>
    <div class="options">${options.map((o) => `<button class="option" data-word="${esc(o)}">${esc(o)}</button>`).join("")}</div>
    <div class="feedback"></div>
    <div class="next-area"></div>
  </div>`;
  s.container.querySelectorAll(".option").forEach((btn) =>
    btn.addEventListener("click", () => answer(key, btn.dataset.word, q))
  );
}

function answer(key, chosen, q) {
  const s = quizState[key];
  if (s.answered) return;
  s.answered = true;
  const correct = chosen === q.word;
  s.container.querySelectorAll(".option").forEach((b) => {
    b.disabled = true;
    if (b.dataset.word === q.word) b.classList.add("correct");
    else if (b.dataset.word === chosen) b.classList.add("wrong");
  });
  if (correct) {
    s.score++;
    if (s.isRetry) removeWrong(q.word);
  } else {
    addWrong(q.word);
  }
  s.container.querySelector(".feedback").innerHTML = correct
    ? "✅ 정답!" + (s.isRetry ? " 오답노트에서 삭제했어요." : "")
    : `❌ 오답! 정답은 <b>${esc(q.word)}</b> — 오답노트에 저장됨`;
  const last = s.idx + 1 >= s.pool.length;
  s.container.querySelector(".next-area").innerHTML = `<button class="btn" id="nextBtn">${last ? "결과 보기" : "다음"}</button>`;
  s.container.querySelector("#nextBtn").addEventListener("click", () => { s.idx++; renderQuestion(key); });
}

function renderResult(key) {
  const s = quizState[key];
  s.container.innerHTML = `<div class="card quiz-box result">
    <div>결과</div>
    <div class="score">${s.score} / ${s.pool.length}</div>
    <button class="btn" id="againBtn">${s.isRetry ? "오답노트로 돌아가기" : "다시 풀기"}</button>
  </div>`;
  s.container.querySelector("#againBtn").addEventListener("click", () => {
    if (s.isRetry) { quizState.wrong = null; renderWrong(); }
    else startQuiz(words, s.container, false);
  });
}

/* ---------- 3. 오답노트 ---------- */
function renderWrong() {
  const container = $("#tab-wrong");
  if (quizState.wrong) return; // 복습 진행 중이면 화면 유지
  const list = wrongWords();
  if (!list.length) {
    container.innerHTML = `<div class="empty">오답노트가 비어 있어요. 퀴즈에서 틀린 단어가 여기에 쌓입니다. 🎉</div>`;
    return;
  }
  container.innerHTML = `<div class="toolbar">
      <button class="btn" id="retryBtn">오답 다시 풀기 (${list.length})</button>
      <button class="btn secondary" id="clearBtn">전체 삭제</button>
    </div>
    <div class="grid">${list.map((w) => `<div>${cardHtml(w)}<button class="btn secondary" data-remove="${esc(w.word)}" style="margin-top:8px">삭제</button></div>`).join("")}</div>`;
  $("#retryBtn").addEventListener("click", () => startQuiz(list, container, true));
  $("#clearBtn").addEventListener("click", () => { setWrong([]); renderWrong(); });
  container.querySelectorAll("[data-remove]").forEach((b) =>
    b.addEventListener("click", () => { removeWrong(b.dataset.remove); renderWrong(); })
  );
}

/* ---------- 초기화 ---------- */
async function init() {
  initTheme();
  setWrong(getWrong());
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  try {
    const res = await fetch("words.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    words = await res.json();
    renderCards();
  } catch (e) {
    document.querySelectorAll(".panel").forEach((p) => {
      p.innerHTML = `<div class="error">words.json을 불러오지 못했어요.<br>
        file:// 로 직접 열면 브라우저가 차단합니다. 폴더에서 <code>python -m http.server</code> 실행 후
        <code>http://localhost:8000</code> 으로 접속하세요.</div>`;
    });
  }
}
init();
