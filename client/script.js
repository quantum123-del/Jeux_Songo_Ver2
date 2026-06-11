// Client AJAX for peer-to-peer Songo
const params = new URLSearchParams(location.search);
const player = params.get('player') || 'south'; // open page with ?player=south or ?player=north
const serverBase = window.location.origin; // client served from server or file; assume local server mapping

const northRow = document.getElementById('north-row');
const southRow = document.getElementById('south-row');
const playerName = document.getElementById('player-name');
const currentPlayerLabel = document.getElementById('current-player');
const message = document.getElementById('message');
const northScore = document.getElementById('north-score');
const southScore = document.getElementById('south-score');
const resetBtn = document.getElementById('reset');

playerName.textContent = player === 'south' ? 'Sud' : 'Nord';

let state = null;
let polling = null;

async function fetchState() {
  try {
    const res = await fetch('/state');
    if (!res.ok) throw new Error('Erreur réseau');
    const json = await res.json();
    state = json;
    render();
  } catch (err) {
    message.textContent = 'Impossible de contacter le serveur local.';
    console.error(err);
  }
}

function render() {
  if (!state) return;
  northScore.textContent = state.scores.north;
  southScore.textContent = state.scores.south;
  currentPlayerLabel.textContent = state.current === 'south' ? 'Sud' : 'Nord';
  message.textContent = state.message || '';
  renderRow('north');
  renderRow('south');
}

function renderRow(p) {
  const row = p === 'north' ? northRow : southRow;
  row.innerHTML = '';
  const pits = state[p];
  const legal = state.current === player; // quick check; server envoie moves validation
  pits.forEach((count, idx) => {
    const btn = document.createElement('button');
    btn.className = 'pit';
    btn.innerHTML = `<small>Case ${p==='north'?idx+1:7-idx}</small><strong>${count}</strong>`;
    if (!legal || count===0) { btn.classList.add('disabled'); btn.disabled=true; }
    else { btn.classList.add('active'); btn.disabled=false; }
    btn.addEventListener('click', ()=> onPitClick(p, idx));
    row.appendChild(btn);
  });
}

async function onPitClick(p, idx) {
  if (state.current !== player) { message.textContent='Ce n\'est pas ton tour.'; return; }
  try {
    const res = await fetch('/move', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ player: p, index: idx }) });
    const js = await res.json();
    if (!res.ok) { message.textContent = js.error || 'Coup invalide'; }
    else { state = js.game; render(); }
  } catch (err) { message.textContent='Erreur en envoyant le coup.'; }
}

resetBtn.addEventListener('click', async ()=>{
  await fetch('/reset', { method: 'POST' });
  await fetchState();
});

// Poll server every 1s for updates
polling = setInterval(fetchState, 1000);
fetchState();
