// =========================================================
// CSS地球儀
//
// しくみ：
//   1. 世界地図（map.js）を画像にして、緯度ごとの「帯」に切る
//   2. 帯をさらに縦に何本かの「柱」に切り、柱ごとに地図の伸び縮みを変える
//      （球の端っこほど地図がギュッと縮んで見えるように）
//   3. CSS変数 --rot を変えると、全部の柱の背景が横に流れる＝回って見える
//
// 3Dの計算は一切していない。平らな地図を、球っぽく見える倍率で流しているだけ。
// =========================================================

// ---------- 設定 ----------

// 解像度ごとの設定。
//   map  : 使う地図データ（map.js の WORLD_MAPS のどれか）
//   bands: 緯度方向に何本の帯に切るか
//   cols : 経度方向に何本の柱に切るか（1にすると「ただ横に流れるだけ」の地球になる）
//   smooth: 地図をなめらかに拡大縮小するか（false だとドット絵っぽくカクカク）
// 帯と柱を増やすほど球らしくなるけど、そのぶんdivが増えて重くなる
//   ring : 子午線リング（半円）を何角形で描くか。少ないほどカクカク
//   outline: 地球の輪郭を何角形にするか（0なら本物の円）
const LEVELS = {
  low: { map: 'low', bands: 60, cols: 12, smooth: false, ring: 6, outline: 20 },
  mid: { map: 'mid', bands: 90, cols: 16, smooth: false, ring: 24, outline: 0 },
  // 高は地図のほうが画面より細かいので、カクカクのままだと回すたびにチラつく。なめらかにする
  high: { map: 'high', bands: 120, cols: 20, smooth: true, ring: 120, outline: 0 },
};
const DEFAULT_LEVEL = 'mid';

// 指を離したあとの減速のしやすさ（大きいほどすぐ止まる）
const FRICTION = 1.6;

// 放っておいたときの自転の速さ（1秒あたりの回転数）。
// 本物の地球は24時間で1回転だけど、それだと見ていて退屈なので早め
const IDLE_SPIN = -0.01;

// 色（RGB）
const OCEAN = [29, 95, 168];
const LAND = [79, 154, 60];
const ICE = [230, 238, 242];

// ---------- 要素 ----------

const globeEl = document.getElementById('globe');
const tiltEl = document.getElementById('tilt');
const counterEl = document.getElementById('counter');
const stageEl = document.querySelector('.stage');
const levelButtons = document.querySelectorAll('.levels button');
const standEl = document.getElementById('stand');
const ringEl = document.querySelector('.meridian-ring');

// ---------- 1. 地図データを画像にする ----------

// 緯度によって陸の色を変える（極に近いところは氷）
function landColor(lat) {
  const a = Math.abs(lat);
  if (a > 62) return ICE;
  return LAND;
}

// 地図データ（16進数の行の配列）から、背景に使う画像（PNGのdata URL）を作る。
// canvas を使うのは「地図の画像を1枚作る」ところだけ。描画と回転はCSSの仕事
const textureCache = {};
function makeTexture(mapKey) {
  if (textureCache[mapKey]) return textureCache[mapKey];
  const { w, h, rows } = WORLD_MAPS[mapKey];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const lat = 90 - (y + 0.5) * (180 / h);
    const land = landColor(lat);
    const hex = rows[y];
    for (let x = 0; x < w; x++) {
      // 16進数1文字に4マスぶん入っている。左のマスほど上位ビット
      const nibble = parseInt(hex[x >> 2], 16);
      const isLand = (nibble >> (3 - (x & 3))) & 1;
      const c = isLand ? land : OCEAN;
      const i = (y * w + x) * 4;
      img.data[i] = c[0];
      img.data[i + 1] = c[1];
      img.data[i + 2] = c[2];
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  textureCache[mapKey] = `url("${canvas.toDataURL()}")`;
  return textureCache[mapKey];
}

// ---------- 2. 帯と柱を並べる ----------

const rad = (deg) => (deg * Math.PI) / 180;
let currentLevel = DEFAULT_LEVEL;

function buildGlobe() {
  const { map, bands, cols, smooth } = LEVELS[currentLevel];
  const texture = makeTexture(map);
  globeEl.classList.toggle('smooth', smooth);
  tiltEl.innerHTML = '';
  const size = globeEl.clientWidth;
  const R = size / 2;
  const frag = document.createDocumentFragment();

  for (let j = 0; j < bands; j++) {
    // この帯の上端・下端の緯度
    const latTop = 90 - j * (180 / bands);
    const latBottom = latTop - 180 / bands;
    const latMid = (latTop + latBottom) / 2;

    // 球を真横から見ると、緯度φの高さは R・sinφ。極に近いほど帯が薄くなる
    const yTop = R - R * Math.sin(rad(latTop));
    const yBottom = R - R * Math.sin(rad(latBottom));
    const h = yBottom - yTop;

    // 地図の縦方向の倍率：この帯の「180/bands 度ぶん」が h ピクセルに収まるように
    const mapH = (h * 180) / (180 / bands);
    // 地図のどの高さから表示するか（北極から何度下か）
    const posY = -((90 - latTop) / 180) * mapH;

    // この緯度での球の半径（横幅の半分）
    const r = R * Math.cos(rad(latMid));
    if (r < 0.5) continue; // 極のてっぺんは小さすぎるので省略

    // 見えている半球（経度 -90°〜+90°）を cols 本の柱に分ける
    for (let c = 0; c < cols; c++) {
      const a1 = -90 + (180 / cols) * c; // 柱の左端の経度（画面中央からの角度）
      const a2 = a1 + 180 / cols; // 柱の右端
      // 球を正面から見ると、角度aの点は横に r・sin(a) の位置に来る
      const x1 = R + r * Math.sin(rad(a1));
      const x2 = R + r * Math.sin(rad(a2));
      const w = x2 - x1;

      // この柱には「180/cols 度ぶん」の地図が w ピクセルに収まる。
      // ということは、地図1周（360°）ぶんの幅はこう
      const stripW = (w * 360) / (a2 - a1);

      const el = document.createElement('div');
      el.className = 'band';
      el.style.left = `${x1}px`;
      el.style.top = `${yTop}px`;
      // ほんの少し大きめにして、柱と柱・帯と帯のすき間を埋める
      el.style.width = `${w + 1.5}px`;
      el.style.height = `${h + 1.5}px`;
      el.style.backgroundImage = texture;
      el.style.backgroundSize = `${stripW}px ${mapH}px`;
      el.style.backgroundPositionY = `${posY}px`;
      // CSS側で使う値：--w は地図1周の幅、--a は柱の左端が地図のどこから始まるか（0〜1）
      el.style.setProperty('--w', `${stripW}px`);
      el.style.setProperty('--a', `${(a1 + 180) / 360}`);
      frag.appendChild(el);
    }
  }
  tiltEl.appendChild(frag);
}

// ---------- 子午線リングの形 ----------

// リング（「C」の字の半円）を、segments 角形のポリゴンとして clip-path で切り抜く。
// 角度は「真上が0°、時計回り」。23.4°傾いた地軸の北端から、右側を回って南端まで
function buildRing(segments) {
  const OUTER = 50; // 外側の半径（%）
  const INNER = 48; // 内側の半径（%）。この差がリングの太さ
  const START = 23.4; // 北極側の端
  const END = 23.4 + 180; // 南極側の端
  const point = (deg, r) =>
    `${(50 + r * Math.sin(rad(deg))).toFixed(2)}% ${(50 - r * Math.cos(rad(deg))).toFixed(2)}%`;

  const outer = [];
  const inner = [];
  for (let i = 0; i <= segments; i++) {
    const deg = START + ((END - START) * i) / segments;
    outer.push(point(deg, OUTER));
    inner.unshift(point(deg, INNER)); // 内側は逆回りにたどる
  }
  ringEl.style.clipPath = `polygon(${outer.concat(inner).join(',')})`;
}

// ---------- 地球の輪郭 ----------

// 低のときは、地球の輪郭も多角形にしてカクカクにする
function buildOutline(sides) {
  if (!sides) {
    globeEl.style.clipPath = ''; // 円のまま（border-radius: 50%）
    return;
  }
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const deg = (360 * i) / sides;
    pts.push(`${(50 + 50 * Math.sin(rad(deg))).toFixed(2)}% ${(50 - 50 * Math.cos(rad(deg))).toFixed(2)}%`);
  }
  globeEl.style.clipPath = `polygon(${pts.join(',')})`;
}

// ---------- 解像度の切り替え ----------

function setLevel(level) {
  if (!LEVELS[level]) return;
  currentLevel = level;
  // 台座・リングの描き方を切り替える（CSS の .level-low などが効く）
  standEl.classList.remove('level-low', 'level-mid', 'level-high');
  standEl.classList.add(`level-${level}`);
  buildRing(LEVELS[level].ring);
  buildOutline(LEVELS[level].outline);
  levelButtons.forEach((b) => b.classList.toggle('active', b.dataset.level === level));
  buildGlobe();
  // 次に開いたときも同じ解像度にする（保存できない環境なら気にしない）
  try {
    localStorage.setItem('css-globe-level', level);
  } catch (e) {}
}

levelButtons.forEach((b) => {
  // ボタンを押したときに地球儀のドラッグが始まらないようにする
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', () => setLevel(b.dataset.level));
});

// ---------- 3. 回転 ----------

let rot = 0; // 今の向き（1で1回転）
let velocity = IDLE_SPIN; // 回転の速さ（1秒あたりの回転数）
let travelled = 0; // これまでに回した量の累計（向きは問わない）。下で前回の続きを読み込む
let lastTurns = -1; // 前回表示した回転数（-1にしておくと最初に必ず表示される）

// ---------- 累計回転数の保存 ----------
// ブラウザの localStorage に入れておくと、閉じて開き直しても続きから数えられる。
// （同じ端末・同じブラウザの中だけ。シークレットモードなどでは残らない）
const STORAGE_KEY = 'css-globe-travelled';

function loadTravelled() {
  try {
    const v = parseFloat(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch (e) {
    return 0; // 保存できない環境なら0から
  }
}

function saveTravelled() {
  try {
    localStorage.setItem(STORAGE_KEY, String(travelled));
  } catch (e) {}
}

travelled = loadTravelled();

// 「回転数をリセット」を押したら0に戻して保存する
const resetEl = document.getElementById('reset');
// 押したときに地球儀のドラッグが始まらないようにする
resetEl.addEventListener('pointerdown', (e) => e.stopPropagation());
resetEl.addEventListener('click', () => {
  travelled = 0;
  lastTurns = -1; // 「初回表示」扱いにして、ブルッとさせずに表示だけ書き換える
  saveTravelled();
  applyRotation();
});

// 向きをCSSに渡す。ここが「回転」の全て
function applyRotation() {
  // 数字が大きくなりすぎないよう 0〜1 に丸めてから渡す
  const r = ((rot % 1) + 1) % 1;
  globeEl.style.setProperty('--rot', r.toFixed(5));

  // 回転数カウンター
  const turns = Math.floor(travelled);
  if (turns !== lastTurns) {
    const first = lastTurns === -1;
    lastTurns = turns;
    counterEl.textContent = `累計 ${turns.toLocaleString()} 回転`;
    if (!first) {
      // 1回転ごとにほんの少しだけブルッとさせる（対応している端末だけ）
      if (navigator.vibrate) navigator.vibrate(8);
      // 1回転ごとに保存
      saveTravelled();
    }
  }
}

// ---------- 4. スワイプ ----------

let dragging = false;
let lastX = 0;
let samples = []; // 直近の指の動き（はじく速さを計算するため）

// 指が1ピクセル動いたら何回転ぶん回すか。
// 球の正面では、1周（2πR）ぶん指を動かすとちょうど1回転する
function pxToTurns(px) {
  return px / (Math.PI * globeEl.clientWidth);
}

stageEl.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  samples = [{ x: e.clientX, t: performance.now() }];
  velocity = 0; // つかんだら止まる
  stageEl.classList.add('dragging');
  stageEl.setPointerCapture(e.pointerId);
});

stageEl.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  lastX = e.clientX;
  // 指を右へ動かす → 地表も右へ動く → 地図は左へずれる（＝rotは減る）
  const d = -pxToTurns(dx);
  rot += d;
  travelled += Math.abs(d);

  const now = performance.now();
  samples.push({ x: e.clientX, t: now });
  // 直近100ミリ秒ぶんだけ残す
  while (samples.length > 2 && now - samples[0].t > 100) samples.shift();
});

function endDrag() {
  if (!dragging) return;
  dragging = false;
  stageEl.classList.remove('dragging');

  // 直近の動きから、はじいた速さを出す
  const first = samples[0];
  const last = samples[samples.length - 1];
  const dt = (last.t - first.t) / 1000;
  const sinceLast = performance.now() - last.t;
  if (dt > 0 && sinceLast < 80) {
    velocity = -pxToTurns(last.x - first.x) / dt;
  } else {
    velocity = 0; // 止めてから離した
  }
}
stageEl.addEventListener('pointerup', endDrag);
stageEl.addEventListener('pointercancel', endDrag);

// ---------- 5. 毎フレームの更新 ----------

let prevTime = performance.now();

function tick(now) {
  const dt = Math.min((now - prevTime) / 1000, 0.05); // タブ復帰時の大ジャンプを防ぐ
  prevTime = now;

  if (!dragging) {
    // 速さを、ゆっくり「放置したときの自転」に近づけていく（＝慣性で減速）
    velocity = IDLE_SPIN + (velocity - IDLE_SPIN) * Math.exp(-FRICTION * dt);
    const d = velocity * dt;
    rot += d;
    travelled += Math.abs(d);
  }
  applyRotation();
  requestAnimationFrame(tick);
}

// ---------- はじめる ----------

let savedLevel = null;
try {
  savedLevel = localStorage.getItem('css-globe-level');
} catch (e) {}
setLevel(LEVELS[savedLevel] ? savedLevel : DEFAULT_LEVEL);
applyRotation();
requestAnimationFrame(tick);

// 画面を閉じる・切り替えるときにも、1回転未満の端数まで保存しておく
window.addEventListener('pagehide', saveTravelled);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveTravelled();
});

// 画面の大きさが変わったら（スマホの縦横回転など）作り直す
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(buildGlobe, 150);
});
