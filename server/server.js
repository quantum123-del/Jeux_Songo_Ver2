const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');

const app = express();
const path = require('path');
app.use(cors());
app.use(express.json());

// Servir les fichiers clients statiques via /client
app.use('/client', express.static(path.join(__dirname, '..', 'client')));
// Redirection racine vers le client (pratique pour tests)
app.get('/', (req, res) => res.redirect('/client/?player=south'));

// Configuration via variables d'environnement
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const OPPONENT_URL = process.env.OPPONENT_URL || null; // ex: http://localhost:3001

// Etat du jeu (en mémoire)
let game = null;

const players = { south: { other: 'north' }, north: { other: 'south' } };

function initializeGame() {
  game = {
    north: Array(7).fill(5),
    south: Array(7).fill(5),
    scores: { north: 0, south: 0 },
    current: 'south',
    ended: false,
    message: null,
  };
}

// --- Logic adapted from single-player script ---
function getPitNumber(player, index) {
  if (player === 'north') return index + 1;
  return 7 - index;
}

function buildFullLoopSequence(player, sourceIndex) {
  const opponent = players[player].other;
  const ownBefore = [];
  for (let i = sourceIndex - 1; i >= 0; i -= 1) ownBefore.push({ player, index: i });
  const opponentAll = Array.from({ length: 7 }, (_, idx) => ({ player: opponent, index: idx }));
  const ownAfter = [];
  for (let i = 6; i > sourceIndex; i -= 1) ownAfter.push({ player, index: i });
  return [...ownBefore, ...opponentAll, ...ownAfter];
}

function getDistributionTargets(player, sourceIndex, seeds) {
  const opponent = players[player].other;
  const fullLoopTargets = buildFullLoopSequence(player, sourceIndex);
  const basicTargets = fullLoopTargets.slice(0, Math.min(seeds, fullLoopTargets.length));
  if (seeds <= 13) return { targets: basicTargets, fullLoop: false };
  const remainder = seeds - 13;
  const opponentPositions = Array.from({ length: 7 }, (_, idx) => ({ player: opponent, index: idx }));
  const extraTargets = Array.from({ length: remainder }, (_, idx) => opponentPositions[idx % opponentPositions.length]);
  return { targets: fullLoopTargets.concat(extraTargets), fullLoop: true };
}

function willEmptyOpponentAfterSowing(player, targets) {
  const opponent = players[player].other;
  const opponentCopy = game[opponent].slice();
  targets.forEach((target) => {
    if (target.player === opponent) opponentCopy[target.index] += 1;
  });
  const opponentSum = opponentCopy.reduce((s, v) => s + v, 0);
  return opponentSum === 0;
}

function getMoveDetails(player, index) {
  const seeds = game[player][index];
  if (seeds === 0) return null;
  const opponent = players[player].other;
  const isPit7 = index === 0;
  const allTargets = getDistributionTargets(player, index, seeds);
  const targets = allTargets.targets;
  const fullLoop = allTargets.fullLoop;
  const deliveredToOpponent = targets.filter((t) => t.player === opponent).length;
  const emptyOpponentAfter = willEmptyOpponentAfterSowing(player, targets);
  const forbidden = isPit7 && deliveredToOpponent > 0 && deliveredToOpponent <= 2;
  const canCapture = targets.length && targets[targets.length - 1].player === opponent && !emptyOpponentAfter;
  return { player, index, count: seeds, targets, fullLoop, deliveredToOpponent, forbidden, canCapture, emptyOpponentAfterSowing: emptyOpponentAfter };
}

function calculateCapture(player, move) {
  const opponent = players[player].other;
  const lastTarget = move.targets[move.targets.length - 1];
  const opponentPits = game[opponent].slice();
  let captureTotal = 0;
  const captured = [];
  if (lastTarget.player !== opponent) return { total: 0, positions: [] };
  const lastIndex = lastTarget.index;
  const lastCount = opponentPits[lastIndex];
  if (lastIndex === 0 && move.fullLoop) {
    if (lastCount >= 1) {
      captureTotal += 1;
      opponentPits[0] -= 1;
      captured.push({ index: 0, amount: 1 });
    }
  } else if (lastIndex !== 0 && lastCount >= 2 && lastCount <= 4) {
    let pos = lastIndex;
    while (pos >= 0) {
      const count = opponentPits[pos];
      if (count >= 2 && count <= 4) {
        captureTotal += count;
        captured.push({ index: pos, amount: count });
        opponentPits[pos] = 0;
        pos -= 1;
      } else break;
    }
  }
  const opponentRemaining = opponentPits.reduce((s, v) => s + v, 0);
  if (opponentRemaining === 0) return { total: 0, positions: [] };
  if (captureTotal > 0) {
    captured.forEach(({ index, amount }) => { game[opponent][index] -= amount; });
  }
  return { total: captureTotal, positions: captured };
}

function getLegalMoves(player) {
  const opponent = players[player].other;
  const moves = [];
  const opponentEmpty = game[opponent].every((v) => v === 0);
  for (let index = 0; index < 7; index++) {
    const seeds = game[player][index];
    if (seeds === 0) continue;
    const simulated = getMoveDetails(player, index);
    if (!simulated) continue;
    if (simulated.forbidden && !opponentEmpty) continue;
    moves.push({ player, index, delivered: simulated.deliveredToOpponent, forbidden: simulated.forbidden, seeds });
  }
  if (moves.length === 0) return { moves: [], forcedEnd: opponentEmpty, mustDeliverSeven: false, onlyMax: false, allowForcedPit7: false };
  if (!opponentEmpty) return { moves, forcedEnd: false, mustDeliverSeven: false, onlyMax: false, allowForcedPit7: false };
  const sevenPlus = moves.filter((m) => m.delivered >= 7);
  if (sevenPlus.length > 0) {
    const filtered = sevenPlus.filter((m) => !m.forbidden);
    return { moves: filtered.length ? filtered : sevenPlus, forcedEnd: false, mustDeliverSeven: true, onlyMax: false, allowForcedPit7: false };
  }
  const maxDelivered = Math.max(...moves.map((m) => m.delivered));
  const bestMoves = moves.filter((m) => m.delivered === maxDelivered);
  const hasForced = bestMoves.some((m) => m.forbidden);
  return { moves: bestMoves, forcedEnd: false, mustDeliverSeven: false, onlyMax: true, allowForcedPit7: hasForced || bestMoves.every((m) => m.forbidden) };
}

function applyMove(player, index) {
  const move = getMoveDetails(player, index);
  if (!move || move.count === 0) return { error: 'Invalid move' };
  const legal = getLegalMoves(player);
  const canPlay = legal.moves.some((m) => m.index === index && m.player === player);
  if (!canPlay) return { error: 'Move not allowed' };
  if (move.forbidden && !legal.allowForcedPit7) return { error: 'Move forbidden by rule' };
  game[player][index] = 0;
  move.targets.forEach((t) => { game[t.player][t.index] += 1; });
  let captureTotal = 0;
  if (move.canCapture && !move.emptyOpponentAfterSowing) {
    const capture = calculateCapture(player, move);
    captureTotal = capture.total;
    game.scores[player] += capture.total;
  }
  game.current = players[player].other;
  checkEndConditions();
  return { ok: true, captureTotal };
}

function collectRemainingSeeds() {
  const northRemaining = game.north.reduce((s, v) => s + v, 0);
  const southRemaining = game.south.reduce((s, v) => s + v, 0);
  game.scores.north += northRemaining;
  game.scores.south += southRemaining;
  game.north.fill(0);
  game.south.fill(0);
}

function checkEndConditions() {
  const totalSeeds = [...game.north, ...game.south].reduce((s, v) => s + v, 0);
  if (game.scores.south >= 40 || game.scores.north >= 40) {
    game.ended = true; game.message = 'Un joueur a atteint 40 graines.'; return;
  }
  if (totalSeeds < 10) { collectRemainingSeeds(); game.ended = true; game.message = 'Moins de 10 graines sur le plateau.'; return; }
  const nextPlayer = game.current;
  const legal = getLegalMoves(nextPlayer);
  if (legal.forcedEnd && !legal.moves.length) { collectRemainingSeeds(); game.ended = true; game.message = 'Solidarité impossible.'; }
}

// --- HTTP API ---
app.get('/state', (req, res) => {
  res.json(game);
});

// Apply move from client
app.post('/move', async (req, res) => {
  const { player, index } = req.body || {};
  if (!player || typeof index !== 'number') return res.status(400).json({ error: 'player and index required' });
  if (game.ended) return res.status(400).json({ error: 'Game ended' });
  const result = applyMove(player, index);
  if (result.error) return res.status(400).json(result);
  // After applying locally, notify opponent server (if configured)
  if (OPPONENT_URL) {
    try {
      await fetch(`${OPPONENT_URL.replace(/\/$/, '')}/sync`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game })
      });
    } catch (err) {
      console.warn('Failed to notify opponent:', err.message || err);
    }
  }
  res.json({ ok: true, game });
});

// Sync endpoint to receive state from opponent server
app.post('/sync', (req, res) => {
  const payload = req.body;
  if (!payload || !payload.game) return res.status(400).json({ error: 'game required' });
  game = payload.game;
  res.json({ ok: true });
});

// Reset
app.post('/reset', (req, res) => {
  initializeGame();
  if (OPPONENT_URL) {
    // notify opponent
    fetch(`${OPPONENT_URL.replace(/\/$/, '')}/sync`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game })
    }).catch(() => {});
  }
  res.json({ ok: true, game });
});

// Start
initializeGame();
app.listen(PORT, () => {
  console.log(`Songo server listening on port ${PORT}`);
  if (OPPONENT_URL) console.log(`Configured opponent URL: ${OPPONENT_URL}`);
});
