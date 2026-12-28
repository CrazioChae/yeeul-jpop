// 경험치를 얻으면 화면 왼쪽에서 둥근 게이지가 나와 차오르고 다시 들어갑니다. 경험치를 얻은 순간에만 side.js가 불러옵니다. 글은 문구/14-회원.md에서 옵니다.
import { rateOf, xpText } from './grade.js';
import { el, grades, levelOf, t } from './ui.js';

const ROUND = 2 * Math.PI * 50, still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const lv = el('small'), got = el('b'), sum = el('small'), said = el('p', { className: 'xp-said', role: 'status' });
const box = el('div', { className: 'xp', ariaHidden: 'true', innerHTML: '<svg viewBox="0 0 116 116"><circle cx="58" cy="58" r="50"/><circle class="xp-fg" cx="58" cy="58" r="50"/></svg>' }, el('div', {}, lv, got, sum));
const line = box.querySelector('.xp-fg').style;
line.strokeDasharray = ROUND;
document.body.append(box, said);

let turn = 0, shown = 0; // turn은 지금 몇 번째 움직임인지, shown은 게이지가 보이는 동안 얻은 경험치의 합
const fill = (rate) => { line.strokeDashoffset = ROUND * (1 - rate); };
const label = (xp) => { lv.textContent = grades[levelOf(xp) - 1].short; sum.textContent = xpText(xp); };
// 0부터 to까지 ms 동안 채웁니다. 그사이 경험치를 또 얻으면(turn이 바뀌면) 멈춥니다.
const sweep = (to, ms, id, step) => new Promise((done) => {
  if (still.matches) { fill(to); step?.(1); return done(); }
  const start = performance.now();
  const frame = (now) => {
    if (id !== turn) return done();
    const p = Math.min(1, Math.max(0, (now - start) / ms)), e = 1 - (1 - p) ** 3;
    fill(to * e);
    step?.(e);
    return p < 1 ? requestAnimationFrame(frame) : done();
  };
  return requestAnimationFrame(frame);
});
export async function play({ from, to, gain }) {
  const id = ++turn, up = levelOf(to) > levelOf(from), title = () => { box.classList.remove('is-up'); got.textContent = `${shown} ${t('회원/경험치를 얻은 뒤')}`; };
  shown = box.classList.contains('is-show') ? shown + gain : gain;
  title();
  label(from);
  fill(0);
  box.classList.add('is-show');
  said.textContent = `${got.textContent}. ${up ? `${t('회원/등급이 오른 뒤')} ${grades[levelOf(to) - 1].name}` : xpText(to)}`;
  await wait(still.matches ? 0 : 260);
  if (id !== turn) return;
  if (up) {
    await sweep(1, 800, id);
    if (id !== turn) return;
    box.classList.add('is-up');
    lv.textContent = '';
    got.textContent = t('회원/등급이 오른 뒤');
    sum.textContent = grades[levelOf(to) - 1].short;
    await wait(1100);
    if (id !== turn) return;
    title();
    label(to);
    await sweep(rateOf(to), 500, id);
  } else await sweep(rateOf(to), 950, id, (e) => label(Math.round(from + (to - from) * e)));
  if (id !== turn) return;
  await wait(1100);
  if (id === turn) box.classList.remove('is-show');
}
