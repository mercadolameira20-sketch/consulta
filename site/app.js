const $ = id => document.getElementById(id);
const key = c => c.trim().replace(/^0+/, '');

// Formato do Play Info, sem cabeçalho: id,descrição,="EAN",NCM,preço,extra
// (a descrição pode conter vírgulas)
function parse(text) {
  const map = new Map(), re = /^\d+,(.*),="(.*?)",[^,]*,([^,]*),[^,\r]*\r?$/;
  for (const line of text.split('\n')) {
    const m = line.match(re);
    if (!m || !key(m[2])) continue;
    const item = { desc: m[1].replace(/^[*\s]+/, ''), price: parseFloat(m[3]) || 0 };
    const list = map.get(key(m[2])) || [];
    if (!list.some(x => x.desc === item.desc && x.price === item.price)) list.push(item);
    map.set(key(m[2]), list);
  }
  return map;
}

const db = fetch('produtos.csv', { cache: 'no-store' })
  .then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
  .then(b => parse(new TextDecoder('windows-1252').decode(b)));
db.then(m => $('base').textContent = m.size.toLocaleString('pt-BR') + ' códigos no sistema')
  .catch(() => $('base').textContent = 'Não foi possível carregar os produtos. Confira a internet e reabra o app.');

let scanner, busy = false, running = false;

async function start() {
  busy = false;
  $('result').hidden = true;
  $('scan').hidden = $('form').hidden = false;
  $('retry').hidden = true;
  $('status').textContent = 'Abrindo a câmera…';
  try {
    const F = Html5QrcodeSupportedFormats;
    scanner ||= new Html5Qrcode('reader', {
      formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF],
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }, verbose: false
    });
    await scanner.start({ facingMode: 'environment' },
      { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * .85), height: Math.floor(Math.min(h * .5, 180)) }) },
      code => show(code));
    running = true;
    if (busy) return stop(); // código digitado enquanto a câmera abria
    $('status').textContent = 'Aponte para o código de barras';
  } catch (e) {
    $('status').textContent = 'Câmera indisponível. Permita o acesso à câmera ou digite o código.';
    $('retry').hidden = false;
  }
}

async function stop() {
  if (!running) return;
  running = false;
  await scanner.stop();
}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

async function show(code) {
  if (busy) return;
  busy = true;
  let map;
  try { map = await db; } catch { busy = false; return; }
  navigator.vibrate?.(80);
  await stop();
  const found = map.get(key(code));
  // mesmo código com dois preços: um card só, o menor é o normal e o maior é o gelado
  const prices = [...new Set((found || []).map(p => p.price).filter(v => v > 0))].sort((a, b) => a - b);
  $('items').replaceChildren(...(found ? [found[0]] : [null]).map(p => {
    const card = el('article', '', 'card item');
    if (!p) {
      card.append(el('h2', 'Produto não existe no sistema'), el('p', 'Código lido: ' + code, 'code'));
      return card;
    }
    const labels = prices.length === 2 ? ['Normal', 'Gelado'] : [];
    card.append(el('h2', p.desc));
    prices.forEach((v, i) => {
      const price = el('p', '', 'price');
      price.append(el('small', 'R$'), v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      if (labels[i]) card.append(el('h3', labels[i]));
      card.append(price);
    });
    if (!prices.length) card.append(el('p', 'Sem preço cadastrado'));
    card.append(el('p', code, 'code'));
    return card;
  }));
  $('scan').hidden = $('form').hidden = $('retry').hidden = true;
  $('result').hidden = false;
}

$('form').onsubmit = e => {
  e.preventDefault();
  const v = $('typed').value.trim();
  if (v) { show(v); $('typed').value = ''; $('typed').blur(); }
};
$('again').onclick = start;
$('retry').onclick = start;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
start();
