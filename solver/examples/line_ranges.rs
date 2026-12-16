//! Offline ranges for a fixed betting line. Solves the whole hand from the flop, then follows
//! the line (dealing the given turn and river) and prints both players' range at each requested
//! point: every combo's starting weight times the solved chance that it played the line so far.
//! Reads one JSON request on stdin. Built with `--features native`. Licensed under the GNU AGPL
//! v3 or later, like postflop-solver.
use postflop_solver::*;
use serde::Deserialize;
use std::io::Read;

#[derive(Deserialize)]
struct Act { a: String, #[serde(default)] to: i32 }

#[derive(Deserialize)]
struct Line {
    /// Flop, turn and river as far as the line reaches ("Qd7s2c9s3c").
    board: String,
    /// Player actions only. Turn and river cards are dealt from `board` when a street ends.
    actions: Vec<Act>,
    /// Points to report, as a count of line actions taken (0 is the flop root).
    marks: Vec<usize>,
}

#[derive(Deserialize)]
struct Req {
    /// The flop all the lines share.
    flop: String,
    /// Starting ranges, out of position first.
    ranges: (String, String),
    pot: i32,
    stack: i32,
    sizes: [(String, String); 3],
    lines: Vec<Line>,
    max_iter: u32,
    target_pct: f32,
}

fn to_action(a: &Act, stack: i32) -> Action {
    match a.a.as_str() {
        "fold" => Action::Fold,
        "check" => Action::Check,
        "call" => Action::Call,
        "bet" => Action::Bet(a.to),
        "raise" => Action::Raise(a.to),
        "allin" => Action::AllIn(stack),
        other => panic!("unknown action {other}"),
    }
}

fn same(h: &Action, w: &Action) -> bool {
    matches!((h, w), (Action::AllIn(_), Action::AllIn(_))) || h == w
}

fn main() {
    let mut s = String::new();
    std::io::stdin().read_to_string(&mut s).unwrap();
    let q: Req = serde_json::from_str(&s).unwrap();
    let b = q.flop.as_str();
    let card_config = CardConfig {
        range: [q.ranges.0.parse().unwrap(), q.ranges.1.parse().unwrap()],
        flop: flop_from_str(&b[0..6]).unwrap(), turn: NOT_DEALT, river: NOT_DEALT,
    };
    let opt = |i: usize| BetSizeOptions::try_from((q.sizes[i].0.as_str(), q.sizes[i].1.as_str())).unwrap();
    let tree_config = TreeConfig {
        initial_state: BoardState::Flop,
        starting_pot: q.pot,
        effective_stack: q.stack,
        rake_rate: 0.0, rake_cap: 0.0,
        flop_bet_sizes: [opt(0), opt(0)],
        turn_bet_sizes: [opt(1), opt(1)],
        river_bet_sizes: [opt(2), opt(2)],
        turn_donk_sizes: None, river_donk_sizes: None,
        add_allin_threshold: 1.5, force_allin_threshold: 0.15, merging_threshold: 0.1,
    };
    let mut tree = ActionTree::new(tree_config).unwrap();
    // Every bet in the line is an option at its node, whatever the general sizes.
    for line in &q.lines {
        tree.back_to_root();
        for a in &line.actions {
            let want = to_action(a, q.stack);
            if !tree.available_actions().iter().any(|h| same(h, &want)) { tree.add_action(want).unwrap(); }
            let have = *tree.available_actions().iter().find(|h| same(h, &want)).unwrap();
            tree.play(have).unwrap();
        }
    }
    tree.back_to_root();
    let mut game = PostFlopGame::with_config(card_config, tree).unwrap();
    let (mem, cmem) = game.memory_usage();
    eprintln!("memory {:.0} MB ({:.0} MB compressed)", mem as f64 / 1048576.0, cmem as f64 / 1048576.0);
    game.allocate_memory(mem > 9 << 30);
    let t = std::time::Instant::now();
    let target = q.pot as f32 * q.target_pct / 100.0;
    let mut expl = compute_exploitability(&game);
    let mut iters = 0;
    while iters < q.max_iter && expl > target {
        solve_step(&game, iters);
        iters += 1;
        if iters % 10 == 0 { expl = compute_exploitability(&game); eprintln!("it {iters}: {:.3}% of pot", expl / q.pot as f32 * 100.0); }
    }
    finalize(&mut game);

    let report = |game: &mut PostFlopGame, taken: usize| {
        let mut players = Vec::new();
        for player in 0..2 {
            let w = game.weights(player);
            let mut hands = serde_json::Map::new();
            for (h, &(c1, c2)) in game.private_cards(player).iter().enumerate() {
                if w[h] <= 0.0 { continue; }
                let key = format!("{}{}", card_to_string(c2).unwrap(), card_to_string(c1).unwrap());
                hands.insert(key, serde_json::json!((w[h] as f64 * 1e5).round() / 1e5));
            }
            players.push(hands);
        }
        serde_json::json!({ "taken": taken, "ranges": players })
    };
    let mut out = Vec::new();
    for line in &q.lines {
    let b = line.board.as_str();
    let cards: Vec<Card> = (0..b.len() / 2).map(|i| card_from_str(&b[i * 2..i * 2 + 2]).unwrap()).collect();
    let mut marks = Vec::new();
    game.back_to_root();
    let mut dealt = 3;
    for (i, a) in line.actions.iter().enumerate() {
        if line.marks.contains(&i) { marks.push(report(&mut game, i)); }
        while game.is_chance_node() {
            game.play(cards[dealt] as usize);
            dealt += 1;
        }
        let want = to_action(a, q.stack);
        let k = game.available_actions().iter().position(|h| same(h, &want)).unwrap();
        game.play(k);
    }
    while game.is_chance_node() && dealt < cards.len() {
        game.play(cards[dealt] as usize);
        dealt += 1;
    }
    if line.marks.contains(&line.actions.len()) { marks.push(report(&mut game, line.actions.len())); }
    out.push(marks);
    }
    println!("{}", serde_json::json!({
        "exploitabilityPct": ((expl / q.pot as f32 * 100.0) as f64 * 1000.0).round() / 1000.0,
        "iterations": iters, "seconds": t.elapsed().as_secs(), "lines": out,
    }));
}
