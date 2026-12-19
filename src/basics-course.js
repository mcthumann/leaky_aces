import { cardTiles } from './card-tiles.js';

const seats = [
  ['UTG', 'Under the gun'],
  ['HJ', 'Hijack'],
  ['CO', 'Cutoff'],
  ['BTN', 'Button'],
  ['SB', 'Small blind'],
  ['BB', 'Big blind'],
];

// Each hand drawn as five cards; `make` counts the cards that form the combination (shown bright),
// the rest are kickers (shown dim).
const handRanks = [
  ['Straight flush', 'Five in a row, one suit', 'A♥ K♥ Q♥ J♥ 10♥', 5],
  ['Four of a kind', 'Four of one rank', 'Q♠ Q♥ Q♦ Q♣ 4♠', 4],
  ['Full house', 'Three of a kind plus a pair', 'K♠ K♥ K♦ 7♣ 7♦', 5],
  ['Flush', 'Five of one suit', 'A♦ J♦ 8♦ 5♦ 2♦', 5],
  ['Straight', 'Five in a row', '10♠ 9♦ 8♣ 7♥ 6♠', 5],
  ['Three of a kind', 'Three of one rank', '7♠ 7♥ 7♦ K♣ 2♠', 3],
  ['Two pair', 'Two different pairs', 'J♠ J♦ 4♣ 4♥ A♠', 4],
  ['One pair', 'Two of one rank', 'A♠ A♥ 9♦ 6♣ 3♠', 2],
  ['High card', 'Nothing else: highest card plays', 'A♣ J♦ 8♠ 5♥ 3♣', 1],
];

export const courseContent = {
  lessons: [
    { id: 'positions', title: 'Who acts first?' },
    { id: 'hands', title: 'Which hand wins?' },
    { id: 'actions', title: 'What can you do?' },
  ],
  questions: [
    {
      id: 'six-max-first',
      prompt: 'A six-player hand just started. Who acts first preflop?',
      options: ['Small blind', 'Under the gun', 'Button'],
      correct: 1,
      explanation: 'Preflop starts immediately to the left of the big blind. At a six-player table, that seat is under the gun.',
    },
    {
      id: 'flop-first',
      prompt: 'The cutoff, button, and big blind see the flop. Who acts first?',
      options: ['Big blind', 'Cutoff', 'Button'],
      correct: 0,
      explanation: 'After the flop, start just left of the button. The small blind folded, so the big blind acts first. The button acts last if still in.',
    },
    {
      id: 'heads-up-blinds',
      prompt: 'Only two players were dealt in. Who posts the small blind and acts first preflop?',
      options: ['The player off the button', 'Whoever won the last hand', 'The button'],
      correct: 2,
      explanation: 'At a two-player table the button also posts the small blind. The button acts first preflop and the big blind acts first on later streets.',
    },
    {
      id: 'best-five',
      prompt: 'The board is A♠ K♠ Q♠ J♠ T♠. You have A♥ A♦ and your opponent has 7♣ 6♥. Who wins?',
      options: ['You', 'You split the pot', 'Your opponent'],
      correct: 1,
      explanation: 'The five board cards already make a royal flush. Each player can use all five community cards, so both play the same hand.',
    },
    {
      id: 'hand-order',
      prompt: 'One player has a queen-high flush. The other has an ace-high straight. Which wins?',
      options: ['The flush', 'The straight', 'They tie'],
      correct: 0,
      explanation: 'Compare hand categories first. Any flush outranks a straight in Texas Hold’em, regardless of the cards’ ranks.',
    },
    {
      id: 'kickers',
      prompt: 'The board is Q♠ Q♦ 9♣ 4♥ 2♣. You have A♥ 5♠ and your opponent has K♥ J♦. Who wins?',
      options: ['Your opponent', 'You split the pot', 'You'],
      correct: 2,
      explanation: 'Both players have a pair of queens. Your first kicker is an ace and your opponent’s is a king. That settles the hand before the lower kickers matter.',
    },
    {
      id: 'facing-bet',
      prompt: 'You face the first bet on the turn and have plenty of chips. Which actions are open to you?',
      options: ['Check, bet, or fold', 'Fold, call, or raise', 'Check, call, or raise'],
      correct: 1,
      explanation: 'You owe chips to stay in. Calling pays that price, raising increases it, and folding gives up the hand.',
    },
    {
      id: 'minimum-raise',
      prompt: 'On the flop a player bets 2 BB and another raises to 6 BB. What is your smallest full raise-to size?',
      options: ['10 BB', '8 BB', '12 BB'],
      correct: 0,
      explanation: 'The last raise added 4 BB to the 2 BB bet. A full raise must add at least another 4 BB to the current 6 BB wager.',
    },
  ],
};

// The second course turns rules into decisions: position, which hands to play, the price of a
// call, ranges, and how to read the trainer's review. It uses the trainer's own words (open,
// 3-bet, suited, combos, equity, EV) so nothing in the first hands is new.
export const decisionsContent = {
  title: 'Your first decisions',
  lessons: [
    { id: 'position', title: 'Why the button is the best seat' },
    { id: 'starting', title: 'Which hands do you play?' },
    { id: 'price', title: 'What does a call need?' },
    { id: 'ranges', title: 'Think in ranges' },
    { id: 'review', title: 'Reading the review' },
  ],
  questions: [
    {
      id: 'best-seat',
      prompt: 'After the flop, which seat acts last when the button, small blind and big blind are all in?',
      options: ['Small blind', 'Big blind', 'Button'],
      correct: 2,
      explanation: 'After the flop the button always acts last. Seeing everyone else act first is why late seats can play more hands.',
    },
    {
      id: 'suited',
      prompt: 'What does K♠Q♠ count as in a range chart?',
      options: ['KQo', 'KQs', 'KK'],
      correct: 1,
      explanation: 'Two cards of the same suit are “suited”, written with an s. Different suits are “offsuit”, written with an o.',
    },
    {
      id: 'wider-open',
      prompt: 'Who should open more starting hands: under the gun or the button?',
      options: ['Under the gun', 'The button', 'The same'],
      correct: 1,
      explanation: 'Under the gun has five players left to act, so it needs strong hands. The button has only the blinds behind and acts last after the flop.',
    },
    {
      id: 'pot-odds',
      prompt: 'The pot is 6 BB and your opponent bets 3 BB. How much equity does a call need?',
      options: ['25%', '33%', '50%'],
      correct: 0,
      explanation: 'You call 3 BB to win a final pot of 6 + 3 + 3 = 12 BB. 3 ÷ 12 = 25%, so you need to win at least a quarter of the time.',
    },
    {
      id: 'pair-combos',
      prompt: 'How many ways (combos) can a player hold pocket queens?',
      options: ['4', '6', '12'],
      correct: 1,
      explanation: 'Four queens make six two-card pairs. Each suited hand has 4 combos and each offsuit hand has 12.',
    },
    {
      id: 'even-mix',
      prompt: 'The review shows Fold 54% and Raise 46%, both worth about 0.00 BB. Which play is right?',
      options: ['Only fold', 'Only raise', 'Either one'],
      correct: 2,
      explanation: 'When two plays are worth about the same, either is fine. The strategy mixes them so your hands are hard to read.',
    },
  ],
};

const COURSES = { rules: courseContent, decisions: decisionsContent };
const contentOf = (state) => COURSES[state?.course] ?? courseContent;

export function createBasicsCourse(course = 'rules') {
  const { questions } = COURSES[course] ?? courseContent;
  return { ...(course === 'rules' ? {} : { course }), phase: 'lesson', index: 0, order: questions.map((question) => question.id), answers: {} };
}

function getQuestion(state) {
  return contentOf(state).questions.find((question) => question.id === state.order[state.index]);
}

function missedQuestions(state) {
  return contentOf(state).questions.filter((question) => state.answers[question.id] !== question.correct);
}

export function updateBasicsCourse(state, command, answerId) {
  const { lessons, questions } = contentOf(state);
  if (state.phase === 'lesson') {
    if (command === 'basics-back' && state.index > 0) return { ...state, index: state.index - 1 };
    if (command !== 'basics-next') return state;
    if (state.index < lessons.length - 1) return { ...state, index: state.index + 1 };
    return { ...state, phase: 'quiz', index: 0 };
  }

  if (state.phase === 'quiz') {
    const question = getQuestion(state);
    const answered = Object.hasOwn(state.answers, question.id);
    if (command === 'basics-answer' && !answered && /^[0-2]$/.test(String(answerId))) {
      return { ...state, answers: { ...state.answers, [question.id]: Number(answerId) } };
    }
    if (command === 'basics-back' && state.index === 0 && !answered && state.order.length === questions.length) {
      return { ...state, phase: 'lesson', index: lessons.length - 1 };
    }
    if (command !== 'basics-next' || !answered) return state;
    if (state.index < state.order.length - 1) return { ...state, index: state.index + 1 };
    return { ...state, phase: 'complete', index: 0 };
  }

  if (state.phase === 'complete' && command === 'basics-retry') {
    const missed = missedQuestions(state);
    if (!missed.length) return state;
    const answers = Object.fromEntries(questions
      .filter((question) => state.answers[question.id] === question.correct)
      .map((question) => [question.id, question.correct]));
    return { ...(state.course ? { course: state.course } : {}), phase: 'quiz', index: 0, order: missed.map((question) => question.id), answers };
  }

  return state;
}

// ---------- Drawing helpers ----------

const SUIT = { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' };
const SUIT_WORD = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const RANK_WORD = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', 10: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two' };

/**
 * A row of card faces from text like "A♥ K♥ 10♥". `bright` is how many cards from the left are
 * lit; the rest are dimmed (kickers). Uses the same tile look as the trainer's write-ups.
 */
function cardRow(text, { bright = Infinity, size = '' } = {}) {
  const cards = text.split(/\s+/).filter(Boolean).map((card) => [card.slice(0, -1), SUIT[card.slice(-1)]]);
  const label = cards.map(([rank, suit]) => `${RANK_WORD[rank]} of ${SUIT_WORD[suit]}`).join(', ');
  return `<span class="basics-cards${size ? ` is-${size}` : ''}" role="img" aria-label="${label}">${cards.map(([rank, suit], i) => `<span class="ct ct-${suit}${i >= bright ? ' is-dim' : ''}" data-suit="${suit}">${rank}<span class="ct-suit">${{ s: '♠', h: '♥', d: '♦', c: '♣' }[suit]}\uFE0E</span></span>`).join('')}</span>`;
}
const cardBacks = (n) => `<span class="basics-cards" aria-hidden="true">${'<span class="ct ct-back"></span>'.repeat(n)}</span>`;
const tiles = (text) => cardTiles(text);

// The six seats drawn around a table, in clockwise order, so "clockwise" and "left of the button"
// point at something. Seats sit every 60°; angles are screen angles (0° right, 90° bottom).
const SEAT_ANGLES = { UTG: 210, HJ: 270, CO: 330, BTN: 30, SB: 90, BB: 150 };
function seatOval({ highlight = null, numbered = true } = {}) {
  const at = (code) => {
    const rad = (SEAT_ANGLES[code] * Math.PI) / 180;
    return `--x:${(50 + 47 * Math.cos(rad)).toFixed(1)}%;--y:${(50 + 47 * Math.sin(rad)).toFixed(1)}%`;
  };
  return `<ol class="basics-position-grid basics-seat-oval" aria-label="Clockwise six-player seat order, starting with the first preflop action">
    ${seats.map(([code, label], i) => `<li data-position="${code}" style="${at(code)}" class="${highlight === code ? 'is-highlight' : ''}"><strong>${code}${code === 'BTN' ? ' <i class="basics-dealer" aria-label="dealer button">D</i>' : ''}</strong><span>${label}</span>${numbered ? `<small aria-hidden="true">${i + 1}</small>` : ''}</li>`).join('')}
    <li class="basics-oval-caption" aria-hidden="true">${numbered ? 'Preflop order<br>1 → 6, clockwise' : 'Button acts last<br>after the flop'}</li>
  </ol>`;
}

// One short fact per line, each with a small badge in front.
const facts = (rows) => `<ul class="basics-facts">${rows.map(([badge, title, text]) => `<li><span class="basics-badge">${badge}</span><div><strong>${title}</strong><span>${text}</span></div></li>`).join('')}</ul>`;

// ---------- Rules course ----------

const lessonBodies = {
  positions: () => `
    <div class="basics-table">${seatOval()}</div>
    <ol class="basics-streets" aria-label="The four betting rounds">
      <li><strong>Preflop</strong>${cardBacks(2)}<span>2 cards each</span></li>
      <li><strong>Flop</strong>${cardRow('K♠ 8♦ 3♣')}<span>3 shared</span></li>
      <li><strong>Turn</strong>${cardRow('J♥')}<span>+1</span></li>
      <li><strong>River</strong>${cardRow('5♠')}<span>+1</span></li>
    </ol>
    ${facts([
      ['1', 'Preflop', 'Action starts left of the big blind (UTG).'],
      ['2', 'Flop, turn, river', 'First player left of the button starts.'],
      ['2P', 'Two players dealt in', 'The button posts the small blind, acts first preflop and last after.'],
    ])}`,
  hands: () => `
    <p class="basics-lead">Make your best five cards from your two plus the five on the board.</p>
    <ol class="basics-ranks" aria-label="Poker hands, strongest first">
      ${handRanks.map(([name, detail, cards, make], i) => `<li><span class="basics-rank-n" aria-hidden="true">${i + 1}</span><div class="basics-rank-name"><strong>${name}</strong><span>${detail}</span></div>${cardRow(cards, { bright: make })}</li>`).join('')}
    </ol>
    <div class="basics-example basics-showdown">
      <strong>Kicker example</strong>
      <div class="basics-board"><span>Board</span>${cardRow('K♠ K♦ 8♣ 5♦ 2♠')}</div>
      <div class="basics-hand is-winner"><span>You</span>${cardRow('A♥ J♣')}<em>Wins</em></div>
      <div class="basics-hand"><span>Them</span>${cardRow('Q♥ J♦')}</div>
      <p>Both have a pair of kings. Your ace beats their queen.</p>
    </div>`,
  actions: () => `
    <div class="basics-action-groups">
      <section class="basics-action-group"><h3>Nobody has bet</h3>
        <dl class="basics-action-list">
          <div><dt class="basics-act is-check">Check</dt><dd>Pass, stay in</dd></div>
          <div><dt class="basics-act is-bet">Bet</dt><dd>Put chips in first</dd></div>
        </dl>
      </section>
      <section class="basics-action-group"><h3>Someone bet</h3>
        <dl class="basics-action-list">
          <div><dt class="basics-act is-fold">Fold</dt><dd>Give up the hand</dd></div>
          <div><dt class="basics-act is-call">Call</dt><dd>Match the bet</dd></div>
          <div><dt class="basics-act is-raise">Raise</dt><dd>Make it bigger</dd></div>
        </dl>
      </section>
    </div>
    ${facts([
      ['All', 'All-in', 'Put in every chip you have. It counts as a call, bet or raise.'],
      ['BB', 'Big blind option', 'If nobody raised preflop, the big blind can check or raise.'],
    ])}
    <div class="basics-example">
      <strong>Call 6 BB or raise to 10 BB</strong>
      <ol class="basics-sequence">
        <li><span class="basics-chip">2</span>Bet 2 BB</li>
        <li><span class="basics-chip">6</span>Raise to 6 BB <small>(+4)</small></li>
        <li class="is-you"><span class="basics-chip">10</span>You: call 6, or raise to 10+ <small>(+4 at least)</small></li>
      </ol>
      <p>BB means big blinds. A raise must add at least as much as the last raise did.</p>
    </div>`,
};

// ---------- First decisions course ----------

const decisionBodies = {
  position: () => `
    <div class="basics-table">${seatOval({ highlight: 'BTN', numbered: false })}</div>
    <div class="basics-compare">
      <div class="is-good"><strong>In position</strong><span>You act after them, so you see their move first.</span></div>
      <div class="is-bad"><strong>Out of position</strong><span>You act first with less to go on. The blinds are here all hand.</span></div>
    </div>`,
  starting: () => `
    <div class="basics-hand-kinds">
      <div>${cardRow('A♠ A♥', { size: 'lg' })}<strong>AA</strong><span>Pair</span></div>
      <div>${cardRow('A♠ K♠', { size: 'lg' })}<strong>AKs</strong><span>Suited, can make flushes</span></div>
      <div>${cardRow('A♠ K♦', { size: 'lg' })}<strong>AKo</strong><span>Offsuit</span></div>
    </div>
    ${facts([
      ['↑', 'Open', 'The first raise into the pot. Raise, don’t limp (just call the big blind).'],
      ['3', '3-bet', 'A reraise of an open. Raising that is a 4-bet.'],
    ])}
    <div class="basics-example">
      <strong>Seat by seat</strong>
      <div class="basics-bars">
        <div><span>UTG</span><i style="--w:17%"></i><b>1 in 6</b></div>
        <div><span>BTN</span><i style="--w:45%"></i><b>almost half</b></div>
      </div>
      <p>The fewer players left behind you, the more hands you can play.</p>
    </div>`,
  price: () => `
    <p class="basics-lead">Equity is how often your hand would win if all the cards came out.</p>
    <div class="basics-example">
      <strong>Pot 6 BB, bet 3 BB</strong>
      <div class="basics-pot" aria-label="6 plus 3 plus your 3 makes a 12 big blind pot">
        <span><b>6</b>pot</span><i>+</i><span><b>3</b>bet</span><i>+</i><span class="is-you"><b>3</b>your call</span><i>=</i><span><b>12</b>final pot</span>
      </div>
      <div class="basics-meter"><i style="--w:25%"></i></div>
      <p>You pay 3 of 12, so you need to win <b>25%</b> of the time. That’s pot odds.</p>
    </div>
    <p class="basics-note">Before the river, more bets can follow, so ask for a little extra. Draws can win more later when they hit (implied odds).</p>`,
  ranges: () => `
    <p class="basics-lead">You never know their exact cards. Think of every hand they’d play this way: their range.</p>
    <div class="basics-range-row">
      ${rangeGrid()}
      <ul class="basics-combos">
        <li>${cardRow('Q♠ Q♥')}<span><b>6</b> combos for a pair</span></li>
        <li>${cardRow('A♠ K♠')}<span><b>4</b> for suited</span></li>
        <li>${cardRow('A♠ K♦')}<span><b>12</b> for offsuit</span></li>
      </ul>
    </div>
    ${facts([
      ['▦', 'The 13 × 13 grid', 'Pairs on the diagonal, suited above, offsuit below. Lit squares are in the range.'],
      ['A', 'Blockers', `Holding ${tiles('A♠')} means they have fewer aces.`],
    ])}`,
  review: () => `
    <p class="basics-lead">After every decision Leaky Aces shows what a strong strategy does and why.</p>
    <div class="basics-grades">
      <div class="is-correct"><strong>Correct</strong><span>The main play</span></div>
      <div class="is-ok"><strong>Defensible</strong><span>Also used, or costs little</span></div>
      <div class="is-poor"><strong>Poor choice</strong><span>Loses chips on average</span></div>
    </div>
    <div class="basics-example">
      <strong>Frequency and EV (BB)</strong>
      <div class="basics-freq"><i class="is-fold" style="--w:54%">Fold 54%</i><i class="is-raise" style="--w:46%">Raise 46%</i></div>
      <p>How often the strategy picks each play, and what each wins on average in big blinds (folding is 0). When two plays are worth the same, either is fine.</p>
    </div>
    ${facts([['<span class="basics-conf"><i></i><i></i><i></i></span>', 'Confidence bars', 'One bar is a quick estimate, three a full solve.']])}`,
};

// A small 13 × 13 chart lighting a tight opening range, so "range" has a picture.
function rangeGrid() {
  // Row i, column j (0 = ace). Above the diagonal is suited, below offsuit.
  const inRange = (i, j) => (i === j ? i <= 8 : i < j ? i === 0 || (i <= 3 && j <= 8) : j <= 1 && i <= 4);
  let cells = '';
  for (let i = 0; i < 13; i += 1) for (let j = 0; j < 13; j += 1) cells += `<i class="${inRange(i, j) ? 'on' : ''}${i === j ? ' pair' : ''}"></i>`;
  return `<div class="basics-grid" role="img" aria-label="Range chart: pairs on the diagonal, suited hands above, offsuit below, the hands in the range lit">${cells}</div>`;
}

// ---------- Screens ----------

function stepper(state) {
  const { lessons } = contentOf(state);
  const total = lessons.length + 1;
  const at = state.phase === 'lesson' ? state.index : state.phase === 'quiz' ? lessons.length : total;
  return `<div class="basics-stepper" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}${i === lessons.length ? ' quiz' : ''}"></i>`).join('')}</div>`;
}

function header(state, label) {
  const title = state.course === 'decisions' ? decisionsContent.title : 'Hold’em basics';
  return `<div class="basics-top">
    <div><span class="basics-course-name">${title}</span><p class="basics-progress">${label}</p></div>
    ${state.phase !== 'complete' ? '<button type="button" class="button button-ghost basics-exit" data-command="basics-exit">Close</button>' : ''}
  </div>${stepper(state)}`;
}

function renderLesson(state) {
  const { lessons } = contentOf(state);
  const lesson = lessons[state.index];
  const bodies = state.course === 'decisions' ? decisionBodies : lessonBodies;
  return `${header(state, `Lesson ${state.index + 1} of ${lessons.length}`)}
    <h2 id="basics-course-title">${lesson.title}</h2>
    <div class="basics-lesson basics-lesson-${lesson.id}">${bodies[lesson.id]()}</div>
    <div class="basics-actions">
      ${state.index > 0 ? '<button type="button" class="button button-ghost" data-command="basics-back">Back</button>' : ''}
      <button type="button" class="button button-primary" data-command="basics-next">${state.index === lessons.length - 1 ? 'Start quiz' : 'Next lesson'}</button>
    </div>`;
}

function renderQuiz(state) {
  const { questions } = contentOf(state);
  const question = getQuestion(state);
  const answer = state.answers[question.id];
  const answered = answer !== undefined;
  const correct = answer === question.correct;
  const last = state.index === state.order.length - 1;
  return `${header(state, `Question ${state.index + 1} of ${state.order.length}`)}
    <h2 id="basics-course-title" class="basics-question">${tiles(question.prompt)}</h2>
    <div class="basics-options">
      ${question.options.map((option, index) => {
        const result = answered && index === question.correct ? 'correct' : answered && index === answer ? 'incorrect' : '';
        return `<button type="button" class="button button-ghost basics-option${result ? ` is-${result}` : ''}" data-command="basics-answer" data-answer="${index}" ${answered ? 'disabled' : ''}><span class="basics-option-key" aria-hidden="true">${'ABC'[index]}</span><span class="basics-option-text">${tiles(option)}</span>${result ? ` <span class="basics-option-result">${result === 'correct' ? 'Correct answer' : 'Your answer'}</span>` : ''}</button>`;
      }).join('')}
    </div>
    ${answered ? `<div class="basics-feedback ${correct ? 'is-correct' : 'is-incorrect'}" role="status"><strong>${correct ? 'Correct' : 'Not quite'}</strong><p>${tiles(question.explanation)}</p></div>` : ''}
    <div class="basics-actions">
      ${state.index === 0 && !answered && state.order.length === questions.length ? '<button type="button" class="button button-ghost" data-command="basics-back">Review lessons</button>' : ''}
      ${answered ? `<button type="button" class="button button-primary" data-command="basics-next">${last ? 'See results' : 'Next question'}</button>` : ''}
    </div>`;
}

function renderComplete(state) {
  const { questions } = contentOf(state);
  const missed = missedQuestions(state).length;
  const right = questions.length - missed;
  const rules = state.course !== 'decisions';
  return `${header(state, 'Course complete')}
    <div class="basics-done">
      <div class="basics-score" style="--p:${Math.round((right / questions.length) * 100)}"><b>${right}</b><span>of ${questions.length}</span></div>
      <div>
        <h2 id="basics-course-title">${rules ? 'Hold’em basics complete' : 'First decisions complete'}</h2>
        <p class="basics-progress">${right} of ${questions.length} correct</p>
      </div>
    </div>
    <p class="basics-lead">${rules ? 'Next: five short lessons that turn the rules into decisions.' : 'Next: the Preflop room. One decision per hand, with the why after each one.'}</p>
    <div class="basics-actions">
      ${rules ? '<button type="button" class="button button-primary" data-command="basics-start" data-course="decisions">Your first decisions</button>' : '<button type="button" class="button button-primary" data-command="basics-exit">Start practicing</button>'}
      ${missed ? '<button type="button" class="button button-ghost" data-command="basics-retry">Retry missed questions</button>' : ''}
      ${rules ? '<button type="button" class="button button-ghost" data-command="basics-exit">Skip to practice</button>' : ''}
    </div>`;
}

export function renderBasicsCourse(state) {
  const renderPhase = { lesson: renderLesson, quiz: renderQuiz, complete: renderComplete };
  return `<section class="basics-course" aria-labelledby="basics-course-title">
    ${renderPhase[state.phase](state)}
  </section>`;
}
