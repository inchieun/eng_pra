const STORAGE_WRONG = "wordapp.wrong";
const STORAGE_THEME = "wordapp.theme";
const STORAGE_DAILY = "wordapp.daily";
const STORAGE_SEEN = "wordapp.seen";
const DAILY_SIZE = 10;

let words = [];       // 전체 단어 (words.json)
let dailyWords = [];  // 오늘의 단어 (최대 DAILY_SIZE개)
let dailyDate = "";   // dailyWords가 만들어진 날짜 키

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

/* ---------- 일별 단어 선택 ---------- */
function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch { return fallback; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 불가 환경은 무시 */ }
}

// 로컬 시간 기준 YYYY-MM-DD
function todayKey() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 문자열 시드 기반 난수 (FNV-1a 해시 + mulberry32)
function seededRandom(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seededShuffle(arr, seed) {
  const rnd = seededRandom(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 사용 이력(wordapp.seen)에 없는 단어를 우선 count개 뽑는다.
// 남은 단어가 부족하면 이력을 초기화하고 새 순환을 시작한다.
function drawWords(count, chosen, seed) {
  const names = words.map((w) => w.word);
  const nameSet = new Set(names);
  let seen = new Set(readJson(STORAGE_SEEN, []).filter((n) => nameSet.has(n)));
  const taken = new Set(chosen);
  const result = [];
  const fill = (candidates) => {
    for (const n of seededShuffle(candidates, seed)) {
      if (result.length >= count) break;
      result.push(n);
      taken.add(n);
      seen.add(n);
    }
  };
  fill(names.filter((n) => !seen.has(n) && !taken.has(n)));
  if (result.length < count) {
    seen = new Set(taken); // 한 바퀴 완료: 이력 초기화 (오늘 단어부터 새 순환에 기록)
    fill(names.filter((n) => !taken.has(n)));
  }
  writeJson(STORAGE_SEEN, [...seen]);
  return result;
}

// 오늘의 단어 로드: 같은 날이면 저장본을 최신 words 기준으로 동기화, 날짜가 바뀌면 새로 선택
function loadDaily(forceNew = false) {
  const today = todayKey();
  const allNames = words.map((w) => w.word);
  const target = Math.min(DAILY_SIZE, words.length);
  const stored = readJson(STORAGE_DAILY, null);
  let names;

  if (words.length <= DAILY_SIZE) {
    names = allNames;
  } else if (!forceNew && stored && stored.date === today && Array.isArray(stored.words)) {
    const valid = new Set(allNames);
    names = [...new Set(stored.words.map((x) => (typeof x === "string" ? x : x && x.word)))]
      .filter((n) => valid.has(n))
      .slice(0, target);
    if (names.length < target) {
      names = [...names, ...drawWords(target - names.length, names, today + ":sync")];
    }
  } else {
    const seed = forceNew ? `${today}:${Date.now()}` : today;
    names = drawWords(target, [], seed);
  }

  writeJson(STORAGE_DAILY, { date: today, words: names });
  dailyDate = today;
  const byName = new Map(words.map((w) => [w.word, w]));
  return names.map((n) => byName.get(n)).filter(Boolean);
}

// 페이지를 연 채로 자정이 지난 경우 오늘 세트를 교체
function refreshDailyIfNeeded() {
  if (!words.length || dailyDate === todayKey()) return;
  dailyWords = loadDaily();
  quizState.quiz = null;
  renderCards();
}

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
  refreshDailyIfNeeded();
  if (name === "wrong") renderWrong();
  if (name === "quiz" && !quizState.quiz) startQuiz(dailyWords, $("#tab-quiz"), false);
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
// 개발/확인용: 주소 뒤에 ?dev 를 붙이면 "오늘 세트 다시 뽑기" 버튼이 나타난다.
const DEV_MODE = new URLSearchParams(location.search).has("dev");

function renderCards() {
  $("#tab-cards").innerHTML = `
    <div class="daily-status">
      <span>📅 ${esc(dailyDate)}</span>
      <span>오늘 ${dailyWords.length}개 / 전체 ${words.length}개</span>
      ${DEV_MODE ? '<button class="btn secondary" id="rerollBtn">오늘 세트 다시 뽑기</button>' : ""}
    </div>
    <div class="grid">${dailyWords.map(cardHtml).join("")}</div>`;
  if (DEV_MODE) {
    $("#rerollBtn").addEventListener("click", () => {
      dailyWords = loadDaily(true);
      quizState.quiz = null;
      renderCards();
    });
  }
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
    else startQuiz(dailyWords, s.container, false);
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
    dailyWords = loadDaily();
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
