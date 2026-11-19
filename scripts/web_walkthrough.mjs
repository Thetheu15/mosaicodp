// Drive the web build through the agent flow via Chrome DevTools Protocol (Node >= 22, no extra packages) and save
// screenshots. Usage:
//   npx expo export --platform web --output-dir <dir>; python3 -m http.server 8765 --bind 127.0.0.1 -d <dir> &
//   google-chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp> about:blank &
//   (copy a long synthetic vowel to <dir>/vogal.wav: getUserMedia is replaced by a Web Audio stream that plays it,
//    because headless Chrome in WSL has no audio service)
//   node scripts/web_walkthrough.mjs <out_dir>
import { writeFileSync, mkdirSync } from 'fs';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const tabs = await (await fetch('http://127.0.0.1:9333/json/new?http://127.0.0.1:8765/', { method: 'PUT' })).json();
const ws = new WebSocket(tabs.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pend = new Map();
const logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + m.params.exceptionDetails.exception?.description);
});
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await cmd('Runtime.enable');
await cmd('Page.enable');
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext({ sampleRate: 44100 });
    const buf = await ctx.decodeAudioData(await (await fetch('/vogal.wav')).arrayBuffer());
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const dst = ctx.createMediaStreamDestination(); src.connect(dst); src.start();
    return dst.stream;
  };` });
await cmd('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
await cmd('Page.navigate', { url: 'http://127.0.0.1:8765/' });
await sleep(1500);
await cmd('Runtime.evaluate', { expression: 'localStorage.clear()' });
await cmd('Page.reload');
await sleep(2000);

const evalJs = async (expr) => (await cmd('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
let n = 0;
async function shot(nome) {
  await sleep(400);
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}_${nome}.png`, Buffer.from(r.result.data, 'base64'));
}
async function click(texto, idx = 0) {
  const pos = await evalJs(`(() => {
    const els = [...document.querySelectorAll('[role=button],[role=checkbox]')].filter(e => e.innerText.trim() === ${JSON.stringify(texto)} || (${JSON.stringify(texto)}.endsWith('*') && e.innerText.startsWith(${JSON.stringify(texto)}.slice(0, -1))) || e.getAttribute('aria-label') === ${JSON.stringify(texto)});
    const e = els[${idx}]; if (!e) return null; e.scrollIntoView({block:'center'}); const b = e.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, dis: e.getAttribute('aria-disabled') };
  })()`);
  if (!pos) throw new Error('não achei: ' + texto);
  for (const type of ['mousePressed', 'mouseReleased'])
    await cmd('Input.dispatchMouseEvent', { type, x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
  await sleep(250);
}
async function digitar(label, txt) {
  await evalJs(`document.querySelector('[aria-label=${JSON.stringify(label)}]').focus()`);
  await cmd('Input.insertText', { text: txt });
  await sleep(200);
}

// Trace the grey template of the spiral screen with the mouse (~60 Hz), with a small wobble (tremor-like).
async function desenharEspiral(mao, wobble = 1.5) {
  const pts = await evalJs(`(() => {
    const area = document.querySelector('[aria-label="área de desenho da ${mao}"]');
    const pl = [...area.querySelectorAll('polyline')].find(p => p.getAttribute('stroke') === '#B8BEC6');
    const b = area.getBoundingClientRect();
    return pl.getAttribute('points').trim().split(' ').map(s => s.split(',').map(Number)).map(([x, y]) => [x + b.x, y + b.y]);
  })()`);
  const step = 2;
  for (let i = 0; i < pts.length; i += step) {
    const w = wobble * Math.sin(i / 3);
    const [x, y] = [pts[i][0] + w, pts[i][1] - w];
    const type = i === 0 ? 'mousePressed' : 'mouseMoved';
    await cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(16);
  }
  const last = pts[pts.length - 1];
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: last[0], y: last[1], button: 'left', clickCount: 1 });
  await sleep(300);
}

await shot('inicio');
await click('Modo agente');
await shot('pin_criar');
await digitar('PIN', '1234'); await click('Continuar');
await digitar('PIN', '1234'); await click('Entrar');
await shot('lista_vazia');
await digitar('código da visita', 'RUA12-34');
await click('Começar visita');
await click('Sim'); await click('Tremor em mão, braço ou perna, em repouso'); await click('Intestino preso persistente');
await shot('elegibilidade');
await click('Continuar');
await shot('consentimento');
await click('A pessoa concorda');
await digitar('idade em anos', '67'); await click('Masculino'); await click('Direita');
await shot('dados');
await click('Continuar');
await shot('espiral_direita_vazia');
await desenharEspiral('mão direita');
await shot('espiral_direita_desenhada');
await click('Concluir');
await desenharEspiral('mão esquerda', 4);
await shot('espiral_esquerda_desenhada');
await click('Concluir');
await shot('voz_inicio');
await click('Medir o ruído do ambiente'); await sleep(4000);
await shot('voz_ruido');
await click('Começar as gravações');
for (let k = 1; k <= 3; k++) {
  await click(`Gravar “aaa” (${k} de 3)`);
  await sleep(2500);
  if (k === 1) await shot('voz_gravando');
  await sleep(4000);
}
await shot('exclusoes');
await click('Nenhuma: começar o teste');
await click('7 acertos'); await click('Conferir');
await shot('livreto1_confirmar');
await click('Confirmar');
await shot('livreto2');
await click('8 acertos'); await click('Conferir'); await click('Confirmar');
await click('8 acertos'); await click('Conferir'); await click('Confirmar');
await click('8 acertos'); await click('Conferir'); await click('Confirmar');
await shot('resultado_qr');
await click('Voltar à lista (manter)');
await shot('lista_com_visita');
writeFileSync(`${OUT}/visita1.json`, await evalJs(`localStorage.getItem('triagempd_visitas')`) ?? 'null');
// second visit: transient exclusion -> Remarcar
await digitar('código da visita', 'AV3-120');
await click('Começar visita');
await click('Sim'); await click('Perdeu o olfato (sente menos cheiros)'); await click('Continuar');
await click('A pessoa concorda');
await digitar('idade em anos', '72'); await click('Feminino'); await click('Direita'); await click('Continuar');
await click('Não foi possível nesta mão'); await click('Não foi possível nesta mão');
await click('Não foi possível gravar a voz');
await click('Gripe, resfriado ou nariz entupido agora'); await click('Continuar');
await shot('remarcar');
await click('Voltar à lista');
await shot('lista_duas');
// erase the first visit after "export"
await click('RUA12-34*');
await click('QR lido: apagar os dados');
await shot('apagar_confirmar');
await click('Sim, apagar os dados');
await shot('lista_apos_apagar');
const stored = await evalJs(`localStorage.getItem('triagempd_visitas')`);
const qrTxt = await evalJs(`document.body.innerText`);
writeFileSync(`${OUT}/estado.json`, JSON.stringify({ stored: JSON.parse(stored), logs, tela: qrTxt }, null, 1));
console.log('ok', n, 'prints; logs:', logs.length);
ws.close();
