// Drive the web build through the DOCTOR mode (etapa 5: paste the QR text, since headless Chrome has no camera) via Chrome DevTools Protocol (Node >= 22, no extra packages) and save
// screenshots. Usage:
//   npx expo export --platform web --output-dir <dir>; python3 -m http.server 8765 --bind 127.0.0.1 -d <dir> &
//   google-chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp> about:blank &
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
    const els = [...document.querySelectorAll('[role=button],[role=checkbox],[role=radio]')].filter(e => e.innerText.trim() === ${JSON.stringify(texto)} || (${JSON.stringify(texto)}.endsWith('*') && e.innerText.startsWith(${JSON.stringify(texto)}.slice(0, -1))) || e.getAttribute('aria-label') === ${JSON.stringify(texto)});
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


const CASOS = {
 "com_espiral": "TPD1:{\"v\":1,\"mc\":\"f2e903f\",\"d\":\"2026-11-19\",\"i\":68,\"s\":1,\"h\":\"D\",\"q\":[\"tremor\",\"olfato\"],\"x\":[],\"b1\":3,\"b234\":null,\"r\":\"E\",\"t\":{\"elegibilidade\":40,\"consentimento\":55,\"dados\":30,\"espiral_d\":48,\"espiral_e\":52,\"exclusoes\":25,\"livreto1\":190,\"voz\":95},\"e\":{\"D\":[9.12,655.0,0.402,15.8,0.0081,0,1],\"E\":[11.4,540.0,0.515,24.3,0.031,1,1]},\"vz\":{\"r\":[[121.6,0.00412,0.0345,23.9,0.98],[122.3,0.00398,0.0331,24.4,0.99],[120.9,0.0044,0.0362,23.1,0.97]],\"n\":-56,\"fs\":44100,\"fm\":44102}}",
 "livreto1_encaminhar": "TPD1:{\"v\":1,\"mc\":\"f2e903f\",\"d\":\"2026-11-19\",\"i\":68,\"s\":1,\"h\":\"D\",\"q\":[\"tremor\",\"olfato\"],\"x\":[],\"b1\":3,\"b234\":null,\"r\":\"E\",\"t\":{\"elegibilidade\":40,\"consentimento\":55,\"dados\":30,\"exclusoes\":25,\"livreto1\":190}}",
 "livretos234_reavaliar": "TPD1:{\"v\":1,\"mc\":\"f2e903f\",\"d\":\"2026-11-19\",\"i\":68,\"s\":1,\"h\":\"D\",\"q\":[\"lentidao\"],\"x\":[],\"b1\":7,\"b234\":[7,8,8],\"r\":\"R\",\"t\":{\"elegibilidade\":35,\"consentimento\":50,\"dados\":28,\"exclusoes\":20,\"livreto1\":180,\"livretos234\":510}}",
 "exclusao_permanente": "TPD1:{\"v\":1,\"mc\":\"f2e903f\",\"d\":\"2026-11-19\",\"i\":74,\"s\":0,\"h\":\"E\",\"q\":[\"sono\"],\"x\":[\"cirurgia\"],\"b1\":null,\"b234\":null,\"r\":\"E\",\"t\":{\"elegibilidade\":30,\"consentimento\":45,\"dados\":25,\"exclusoes\":20}}",
 "adulterado": "TPD1:{\"v\":1,\"mc\":\"f2e903f\",\"d\":\"2026-11-19\",\"i\":68,\"s\":1,\"h\":\"D\",\"q\":[\"tremor\"],\"x\":[],\"b1\":3,\"b234\":null,\"r\":\"R\",\"t\":{\"livreto1\":100}}"
};

await shot('inicio');
await click('Sobre os modelos');
await shot('sobre_modelos');
await click('Voltar');
await click('Modo médico (ler QR)');
await shot('leitor');
await digitar('texto do QR', 'isto não é um QR do app');
await click('Ler texto');
await shot('qr_invalido');
let primeiro = true;
for (const [nome, txt] of Object.entries(CASOS)) {
  if (!primeiro) await click('Ler outro QR');
  primeiro = false;
  await evalJs(`(() => { const e = document.querySelector('[aria-label="texto do QR"]'); e.focus(); e.select && e.select(); })()`);
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  await digitar('texto do QR', txt);
  await click('Ler texto');
  await shot(nome);
  if (nome === 'com_espiral') {
    await evalJs(`(() => { const e=[...document.querySelectorAll('div')].find(d=>d.scrollHeight>d.clientHeight+20 && getComputedStyle(d).overflowY!=='visible'); const t=[...document.querySelectorAll('div')].find(d=>d.innerText && d.innerText.startsWith('Espiral (Fase 1)')); if (t) t.scrollIntoView({block:'start'}); })()`);
    await shot(nome + '_modulo');
  }
  if (nome === 'livreto1_encaminhar') {
    await click('prevalência 20%');
    await shot(nome + '_prev20');
    const pos = await evalJs(`(() => { const e=[...document.querySelectorAll('div')].reverse().find(d=>d.scrollHeight>d.clientHeight+20); if(e){e.scrollTop=e.scrollHeight;} return !!e; })()`);
    await shot(nome + '_fim');
  }
}
const tela = await evalJs(`document.body.innerText`);
writeFileSync(`${OUT}/estado_medico.json`, JSON.stringify({ logs, tela, guardado: await evalJs('JSON.stringify(localStorage)') }, null, 1));
console.log('ok', n, 'prints; logs:', logs.length);
ws.close();
