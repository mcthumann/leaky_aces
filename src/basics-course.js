const seats = [
  ['UTG', 'Under the gun'],
  ['HJ', 'Hijack'],
  ['CO', 'Cutoff'],
  ['BTN', 'Button'],
  ['SB', 'Small blind'],
  ['BB', 'Big blind'],
];

const handRanks = [
  ['Straight flush', 'Five in sequence, all one suit. A royal flush is the ace-high version.'],
  ['Four of a kind', 'Four cards of one rank.'],
  ['Full house', 'Three of one rank plus a pair.'],
  ['Flush', 'Five cards of one suit.'],
  ['Straight', 'Five in sequence. A–2–3–4–5 is five-high.'],
  ['Three of a kind', 'Three cards of one rank.'],
  ['Two pair', 'Two cards of one rank and two of another.'],
  ['One pair', 'Two cards of one rank.'],
  ['High card', 'The highest card leads when there is no other combination.'],
];

const actions = [
  ['Check', 'Pass the action when you owe no more chips.'],
  ['Bet', 'Put in the first wager on a street with no wager yet.'],
  ['Fold', 'Give up your hand and any chips you already put in.'],
  ['Call', 'Match what you still owe, up to the chips you have left.'],
  ['Raise', 'Increase the current wager when betting is open to you.'],
  ['All-in', 'Commit your remaining chips. This can be a call, bet, or raise.'],
];

export const courseContent = {
  lessons: [
    { id: 'positions', title: 'Who acts first?' },
    { id: 'hands', title: 'Which hand wins?' },
    { id: 'actions', title: 'What can you play?' },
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

// The six seats drawn around a table, in clockwise order, so "clockwise" and "left of the button"
// point at something. Angles are screen angles (0° right, 90° bottom).
const SEAT_ANGLES = { UTG: 200, HJ: 255, CO: 310, BTN: 15, SB: 85, BB: 145 };
function seatOval({ highlight = null } = {}) {
  const at = (code) => {
    const rad = (SEAT_ANGLES[code] * Math.PI) / 180;
    return `--x:${(50 + 44 * Math.cos(rad)).toFixed(1)}%;--y:${(50 + 40 * Math.sin(rad)).toFixed(1)}%`;
  };
  return `<ol class="basics-position-grid basics-seat-oval" aria-label="Clockwise six-player seat order, starting with the first preflop action">
    ${seats.map(([code, label], i) => `<li data-position="${code}" style="${at(code)}" class="${highlight === code ? 'is-highlight' : ''}"><strong>${code}${code === 'BTN' ? ' <i class="basics-dealer" aria-label="dealer button">D</i>' : ''}</strong><span>${label}</span><small aria-hidden="true">${i + 1}</small></li>`).join('')}
    <li class="basics-oval-caption" aria-hidden="true">Preflop action: 1 → 6, clockwise</li>
  </ol>`;
}

const lessonBodies = {
  positions: () => `
    <div class="basics-table">
      ${seatOval()}
    </div>
    <dl class="basics-positions">
      <div><dt>Preflop</dt><dd>Before the cards come out, the small and big blinds post forced bets. Action starts left of the big blind and goes clockwise.</dd></div>
      <div><dt>Flop, turn, river</dt><dd>Three board cards, then one, then one. Each round starts with the first player still able to act to the left of the button.</dd></div>
      <div><dt>Two players dealt in</dt><dd>The button posts the small blind and acts first preflop. The big blind acts first on every later street.</dd></div>
    </dl>`,
  hands: () => `
    <p>At showdown, play your best five cards using any combination of your two hole cards and the five board cards. Suits have equal rank. Identical winning five-card hands split the pot.</p>
    <ol class="basics-ranks" aria-label="Poker hands, strongest first">
      ${handRanks.map(([name, detail]) => `<li><strong>${name}</strong><span>${detail}</span></li>`).join('')}
    </ol>
    <div class="basics-example">
      <strong>Kicker example</strong>
      <p>On K♠ K♦ 8♣ 5♦ 2♠, A♥ J♣ beats Q♥ J♦. Both have kings, so compare the next highest card in each best five. The ace beats the queen.</p>
    </div>`,
  actions: () => `
    <dl class="basics-positions basics-action-list">
      ${actions.map(([name, detail]) => `<div><dt>${name}</dt><dd>${detail}</dd></div>`).join('')}
    </dl>
    <p>If everyone before the big blind calls or folds preflop, the big blind already paid the current price and can check or raise.</p>
    <div class="basics-example">
      <strong>Call 6 BB or raise to 10 BB</strong>
      <p>If one player bets 2 BB and the next raises to 6 BB, you can call 6 BB if you have put in nothing this street. A full raise must add at least the last 4 BB increase, so your minimum is 10 BB total. BB stands for big blinds.</p>
    </div>`,
};

const decisionBodies = {
  position: () => `
    <div class="basics-table">${seatOval({ highlight: 'BTN' })}</div>
    <p>Before the flop the blinds act last, because they already paid. From the flop on, the player closest to the left of the button acts first and the button acts last.</p>
    <dl class="basics-positions">
      <div><dt>In position</dt><dd>Acting after your opponent. You see what they do before you decide, so you can bet when they show weakness and keep the pot small when they show strength.</dd></div>
      <div><dt>Out of position</dt><dd>Acting first. You decide with less information, so the same hand earns less. The blinds are out of position for the whole hand.</dd></div>
    </dl>`,
  starting: () => `
    <p>There are 169 kinds of starting hands. Good ones make strong pairs, flushes or straights: high cards, pocket pairs, and suited or connected cards.</p>
    <dl class="basics-positions">
      <div><dt>Suited and offsuit</dt><dd>AKs means ace-king of one suit, AKo means different suits, and AA is a pair. Suited hands win more often because they can make flushes.</dd></div>
      <div><dt>Open</dt><dd>The first raise into an unopened pot. Calling the big blind instead is a limp, which Leaky Aces almost never recommends: a raise can win the blinds at once.</dd></div>
      <div><dt>3-bet</dt><dd>A reraise of an open. A raise of a 3-bet is a 4-bet.</dd></div>
      <div><dt>Seat by seat</dt><dd>Under the gun opens about 1 hand in 6. The button opens close to half. The fewer players left behind you, the more hands you can play.</dd></div>
    </dl>`,
  price: () => `
    <p>Equity is how often your hand would win the pot if all the cards were dealt out. A call needs at least as much equity as the share of the final pot you put in.</p>
    <div class="basics-example">
      <strong>Pot 6 BB, bet 3 BB</strong>
      <p>You call 3 BB to win 6 + 3 + 3 = 12 BB. 3 ÷ 12 = 25%. If you win more than 25% of the time, calling makes money in the long run. This is called pot odds.</p>
    </div>
    <p>With more cards to come, more bets can follow, so a call before the river needs a little extra. Draws can also win more later when they hit (implied odds).</p>`,
  ranges: () => `
    <p>You never know your opponent’s exact cards. Instead, think of every hand they would play this way: their range. A raise from under the gun is a strong range; a raise from the button is a wide one.</p>
    <dl class="basics-positions">
      <div><dt>The 13 × 13 grid</dt><dd>Pairs run down the middle, suited hands sit above it and offsuit hands below. Bright squares are hands in the range.</dd></div>
      <div><dt>Combos</dt><dd>The number of card pairs a hand can be: 6 for a pocket pair, 4 for a suited hand, 12 for an offsuit hand. Ranges are counted in combos.</dd></div>
      <div><dt>Blockers</dt><dd>Cards you hold can’t be in their hand. Holding an ace makes their aces less likely.</dd></div>
    </dl>`,
  review: () => `
    <p>After every decision Leaky Aces shows what a strong strategy does here and why.</p>
    <dl class="basics-positions">
      <div><dt>Correct, Defensible, Poor choice</dt><dd>Correct is the strategy’s main play. Defensible is a play it also uses or that costs very little. Poor choice gives up chips on average.</dd></div>
      <div><dt>Frequency</dt><dd>How often the strategy takes each play with this exact hand. Some hands mix: when two plays are worth the same, either is fine.</dd></div>
      <div><dt>EV (BB)</dt><dd>Expected value: what a play wins or loses on average, in big blinds, compared with folding (always 0).</dd></div>
      <div><dt>Confidence bars</dt><dd>One bar means a quick estimate, three a full solve. Trust the reason more than the exact percentages when the bars are low.</dd></div>
    </dl>`,
};

function renderLesson(state) {
  const { lessons } = contentOf(state);
  const lesson = lessons[state.index];
  const bodies = state.course === 'decisions' ? decisionBodies : lessonBodies;
  return `<p class="basics-progress">Lesson ${state.index + 1} of ${lessons.length}</p>
    <h2 id="basics-course-title">${lesson.title}</h2>
    <div class="basics-lesson">${bodies[lesson.id]()}</div>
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
  return `<p class="basics-progress">Question ${state.index + 1} of ${state.order.length}</p>
    <h2 id="basics-course-title">${question.prompt}</h2>
    <div class="basics-options">
      ${question.options.map((option, index) => {
        const result = answered && index === question.correct ? 'correct' : answered && index === answer ? 'incorrect' : '';
        return `<button type="button" class="button button-ghost basics-option${result ? ` is-${result}` : ''}" data-command="basics-answer" data-answer="${index}" ${answered ? 'disabled' : ''}>${option}${result ? ` <span class="basics-option-result">${result === 'correct' ? 'Correct answer' : 'Your answer'}</span>` : ''}</button>`;
      }).join('')}
    </div>
    ${answered ? `<div class="basics-feedback ${correct ? 'is-correct' : 'is-incorrect'}" role="status"><strong>${correct ? 'Correct' : 'Try this reasoning'}</strong><p>${question.explanation}</p></div>` : ''}
    <div class="basics-actions">
      ${state.index === 0 && !answered && state.order.length === questions.length ? '<button type="button" class="button button-ghost" data-command="basics-back">Review lessons</button>' : ''}
      ${answered ? `<button type="button" class="button button-primary" data-command="basics-next">${last ? 'See results' : 'Next question'}</button>` : ''}
    </div>`;
}

function renderComplete(state) {
  const { questions } = contentOf(state);
  const missed = missedQuestions(state).length;
  const rules = state.course !== 'decisions';
  return `<h2 id="basics-course-title">${rules ? 'Hold’em basics complete' : 'First decisions complete'}</h2>
    <p class="basics-progress">${questions.length - missed} of ${questions.length} correct</p>
    <p>${rules ? 'Next: five short lessons that turn the rules into decisions, from position to reading the review.' : 'Next: the Preflop room. You make one decision per hand and see why after each one.'}</p>
    <div class="basics-actions">
      ${missed ? '<button type="button" class="button button-ghost" data-command="basics-retry">Retry missed questions</button>' : ''}
      ${rules ? '<button type="button" class="button button-primary" data-command="basics-start" data-course="decisions">Your first decisions</button><button type="button" class="button button-ghost" data-command="basics-exit">Skip to practice</button>'
        : '<button type="button" class="button button-primary" data-command="basics-exit">Start practicing</button>'}
    </div>`;
}

export function renderBasicsCourse(state) {
  const renderPhase = { lesson: renderLesson, quiz: renderQuiz, complete: renderComplete };
  return `<section class="basics-course" aria-labelledby="basics-course-title">
    ${state.phase !== 'complete' ? '<button type="button" class="button button-ghost basics-exit" data-command="basics-exit">Close</button>' : ''}
    ${renderPhase[state.phase](state)}
  </section>`;
}
