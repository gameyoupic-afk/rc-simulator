import {preferences} from '../cloud/Preferences.js';
import { StickCalibration } from './StickCalibration.js';

const clamp = (v, min = -1, max = 1) => Math.max(min, Math.min(max, v));
const noCommand = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0 });
const names = { roll: '에일러론', pitch: '엘리베이터', yaw: '러더', throttle: '스로틀' };
const channels = Object.keys(names);
const keys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyX', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

function profile(mode) {
  return {
    mode, rate: 90, expo: 25,
    axis: { roll: 2, pitch: mode === 2 ? 3 : 1, yaw: 0, throttle: mode === 2 ? 1 : 3 },
    trim: noCommand(), reverse: {}, calibration: {}
  };
}

const craftPrefix = 'sagot.tx.craft.v1.';
const modeKey = 'sagot.stickMode';
function savedMode() {
  try {
    const mode = Number(preferences.getItem(modeKey));
    return mode === 1 || mode === 2 ? mode : null;
  } catch { return null; }
}

// Preserve custom horizontal assignments and per-axis calibration when
// exchanging the physical vertical axes. The throttle has no neutral detent.
function changeLayout(settings, mode) {
  if (mode === settings.mode) return;
  const {axis} = settings;
  [axis.pitch, axis.throttle] = [axis.throttle, axis.pitch];
  settings.mode = mode;
}

function readPads() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter(pad => pad?.connected && pad.axes.length >= 4);
  } catch {
    return [];
  }
}

// A calibrated channel can have unequal movement on either side of neutral.
// The throttle uses only its endpoints; the default assumes an upward stick.
function decode(axes, settings, sticks, rawProfile=false) {
  const output = noCommand();
  for (const key of channels) {
    const index = settings.axis[key];
    const value = axes[index];
    if (!Number.isFinite(value)) return null;
    const { min, max, center } = settings.calibration[index] ?? { min: -1, max: 1, center: 0 };
    const sign = settings.reverse[key] ? -1 : 1;
    if (key === 'throttle') {
      output.throttle = clamp(0.5 - sign * ((value - min) / (max - min) - 0.5), 0, 1);
      if (sticks) sticks.throttle = output.throttle;
      continue;
    }
    const raw = (value - center) / (value > center ? max - center : center - min);
    // Show calibrated travel even when trim or a response curve alters the command.
    if (sticks) sticks[key] = sign * clamp(raw);
    const x = sign * Math.sign(raw) * clamp((Math.abs(raw) - 0.035) / 0.965, 0, 1);
    const shaped = x + (x ** 3 - x) * settings.expo / 100;
    output[key] = rawProfile ? clamp(x + settings.trim[key]/100) : clamp((shaped * settings.rate + settings.trim[key]) / 100);
  }
  return output;
}

export class Transmitter {
  constructor(panel, target = window, pads = readPads) {
    this.panel = panel;
    this.pads = pads;
    this.device = null;
    this.settings = profile(savedMode() ?? 1);
    this.held = new Set();
    this.taps = new Set();
    this.reset();
    this.events = new AbortController();
    const listen = (name, listener) => target.addEventListener(name, listener, { signal: this.events.signal });
    listen('keydown', event => {
      if (!keys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'KeyX' && !this.panel?.getClientRects().length) this.reset();
      this.held.add(event.code);
      this.taps.add(event.code);
    });
    listen('keyup', event => this.held.delete(event.code));
    listen('blur', () => this.reset());
    listen('gamepadconnected', () => { this.reconnect(); this.refreshDevices(); });
    listen('gamepaddisconnected', event => {
      if (event.gamepad.index === this.device?.index) this.selectDevice(null);
      this.refreshDevices();
    });
    if (panel) this.mount();
  }

  reset() {
    this.taps.clear();
    this.held.clear();
    this.touch = null;
    this.throttle = 0;
    this.previewThrottle = 0;
    this.armed = false;
    this.stickInput = noCommand();
    this.keyStick = noCommand();
    this.label = this.device ? 'USB · 스로틀 최저로' : '키보드';
  }

  currentPad() {
    return this.pads().find(pad => pad.index === this.device?.index && pad.id === this.device.id);
  }

  setMode(mode) {
    if (this.sweep || ![1,2].includes(mode)) return;
    changeLayout(this.settings, mode);
    try { preferences.setItem(modeKey, String(mode)); } catch { /* session only */ }
    if (this.device) this.save();
    else this.reset();
    this.renderSettings();
  }

  selectDevice(pad) {
    this.device = pad ? { index: pad.index, id: pad.id } : null;
    this.sweep = null;
    this.reset();
    const preferred = savedMode();
    this.settings = profile(preferred ?? this.settings.mode);
    if (pad) {
      this.storageKey = 'sagot.tx.v1.' + pad.id;
      try {
        const saved = JSON.parse(preferences.getItem(this.storageKey));
        const usable = s => s && channels.every(key => Number.isInteger(s.axis[key]) && s.axis[key] < pad.axes.length)
          && s.reverse && s.trim && s.calibration;
        if (usable(saved)) this.settings = saved;
        // An aircraft without settings of its own starts from the old shared ones.
        const own = this.aircraft && JSON.parse(preferences.getItem(this.craftKey)
          ?? (this.base && preferences.getItem(craftPrefix + this.base + '/' + this.device.id)) ?? 'null');
        if (usable(own)) this.settings = { ...own, calibration: this.settings.calibration };
      } catch { /* Device preferences are optional in private browsing. */ }
    }
    if (preferred) changeLayout(this.settings, preferred);
    this.renderSettings();
  }

  // Takes over the settings of another pilot, with the same device if there is one.
  reload() {
    const pad = this.currentPad();
    this.settings = profile(savedMode() ?? 1);
    this.selectDevice(pad ?? null);
    this.reconnect();
    this.refreshDevices();
  }

  // Return to a radio that was used before. Never while flying on the keyboard,
  // and not against an explicit choice of the keyboard.
  reconnect() {
    if (this.device || this.keyboardChosen || this.throttle > 0) return;
    const known = this.pads().find(pad => {
      try { return !!preferences.getItem('sagot.tx.v1.' + pad.id); } catch { return false; }
    });
    if (known) this.selectDevice(known);
  }

  get craftKey() { return craftPrefix + this.aircraft + '/' + this.device.id; }

  // Channels, directions and trims belong to one aircraft. Stick calibration
  // describes the radio and is shared.
  // `base` is the aircraft whose settings this one starts from, if any.
  useAircraft(id, base = null) {
    if (id === this.aircraft) return;
    this.base = base;
    this.sweep = null;
    this.aircraft = id;
    if (this.device) this.selectDevice(this.device && this.currentPad());
  }

  save() {
    this.reset();
    const store = (key, value) => preferences.setItem(key, JSON.stringify(value));
    try {
      if (!this.aircraft) { store(this.storageKey, this.settings); return; }
      const shared = JSON.parse(preferences.getItem(this.storageKey)) ?? profile(this.settings.mode);
      store(this.storageKey, { ...shared, calibration: this.settings.calibration });
      store(this.craftKey, { ...this.settings, calibration: {} });
    } catch { /* Session only. */ }
  }

  read(dt) {
    const down = code => Number(this.held.has(code) || this.taps.has(code));
    const cut = down('KeyX');
    if (cut) {
      this.taps.clear();
      this.armed = false;
      this.throttle = 0;
      this.keyStick = noCommand();
      return noCommand();
    }
    if (this.touch) {
      this.label = '터치';
      this.throttle = 0;
      this.armed = false;
      this.taps.clear();
      const { roll = 0, pitch = 0, yaw = 0, throttle = 0 } = this.touch;
      return { roll: clamp(roll), pitch: clamp(pitch), yaw: clamp(yaw), throttle: clamp(throttle, 0, 1) };
    }
    if (this.device) {
      this.taps.clear();
      const pad = this.currentPad();
      if (!pad) {
        this.selectDevice(null);
        this.refreshDevices();
        return noCommand();
      }
      if (this.sweep) return noCommand();
      const input = decode(pad.axes, this.settings, this.stickInput, this.aircraftProfile);
      if (!input) {
        this.reset();
        return noCommand();
      }
      if (input.throttle <= 0.035) {
        this.armed = true;
        input.throttle = 0;
      }
      this.label = this.armed ? 'USB · Mode ' + this.settings.mode : 'USB · 스로틀 최저로';
      if (!this.armed) input.throttle = 0;
      return input;
    }
    this.label = '키보드';
    const output = this.keyboard(dt, this.throttle, down);
    this.throttle = output.throttle;
    if(this.aircraftProfile)for(const axis of ['roll','pitch','yaw']){
      const tau=output[axis]===0?.10:.055;
      const step=dt>0?dt:1/240;
      this.keyStick[axis]+=(output[axis]-this.keyStick[axis])*(1-Math.exp(-step/tau));
      output[axis]=this.keyStick[axis];
    }
    this.taps.clear();
    return output;
  }

  keyboard(dt, throttle, down) {
    const tapOnly = !this.held.has('KeyW') && !this.held.has('KeyS');
    const seconds = clamp(dt, tapOnly ? 0.035 : 0, 0.1);
    throttle = clamp(throttle + (down('KeyW') - down('KeyS')) * seconds, 0, 1);
    return {
      throttle,
      pitch: 0.52 * (down('ArrowDown') - down('ArrowUp')),
      roll: 0.65 * (down('ArrowRight') - down('ArrowLeft')),
      yaw: 0.5 * (down('KeyD') - down('KeyA'))
    };
  }

  mount() {
    this.panel.innerHTML = `
      <label class="tx-device">입력 장치 <select data-source></select></label>
      <div class="tx-hint" data-guide>USB 송신기를 연결한 뒤 스틱을 움직이거나 버튼을 눌러 주세요.</div>
      <div class="meter-header"><h3>스틱 확인</h3>
        <div class="meter-key"><i></i>스틱 <b></b>출력</div>
        <button type="button" data-calibrate hidden>스틱 보정</button>
      </div>
      <div class="tx-sticks"><div class="meters">
        ${channels.map((key,i) => `
          <div class="channel" data-meter-key="${key}">
            <span>${names[key]}</span><small>${['← →','↑ ↓','A D','W S'][i]}</small>
            <div class="track" aria-hidden="true"><b></b><i></i></div>
            <span class="tx-value" data-value="${key}">0%</span>
          </div>`).join('')}
      </div></div>
      <div class="tx-hint" role="status"></div>
      <section data-wizard hidden>
        <ol><li>1　범위</li><li>2　중립</li><li>3　확인</li></ol>
        <div class="tx-step"></div>
        <div class="tx-actions">
          <button type="button" data-cancel>취소</button>
          <button type="button" data-next>다음</button>
        </div>
      </section>
      <div data-settings hidden></div>`;
    this.meters = Array.from(this.panel.querySelectorAll('.channel'));
    this.start = this.panel.querySelector('[data-calibrate]');
    this.start.onclick = () => this.beginCalibration();
    this.hint = this.panel.querySelector('[role=status]');
    this.wizard = this.panel.querySelector('[data-wizard]');
    this.next = this.panel.querySelector('[data-next]');
    this.next.onclick = () => this.advanceCalibration();
    this.panel.querySelector('[data-cancel]').onclick = () => this.cancelCalibration();
    this.source = this.panel.querySelector('[data-source]');
    this.options = this.panel.querySelector('[data-settings]');
    this.guide = this.panel.querySelector('[data-guide]');
    this.source.onchange = () => {
      const pad = this.pads().find(pad => String(pad.index) === this.source.value);
      this.keyboardChosen = !pad;
      this.selectDevice(pad);
      if (pad) this.save();
    };
    this.source.onfocus = () => this.refreshDevices();
    this.reconnect();
    this.refreshDevices();
    this.renderSettings();
    // The flight loop pauses when settings are open. Keep sampling the
    // transmitter independently so the calibration sweep still sees extrema.
    this.monitor = setInterval(() => {
      if (this.panel.getClientRects().length) this.preview();
    }, 40);
  }

  preview() {
    let input, raw, sticks = noCommand();
    this.onSample?.(this.currentPad());
    if (this.device) {
      const pad = this.currentPad();
      if (!pad) {
        this.selectDevice(null);
        this.refreshDevices();
        return;
      }
      const draft = this.sweep;
      const settings = draft?.step === 2 ? { ...this.settings, calibration: draft.ranges } : this.settings;
      input = decode(pad.axes, settings, sticks, this.aircraftProfile);
      if (draft) {
        const ready = draft.sample(pad.axes);
        this.next.disabled = !Object.values(ready).every(Boolean);
        for (const row of this.meters) {
          const key = row.dataset.meterKey;
          const label = ready[key] ? '확인' : draft.step === 0 ? '이동' : key === 'throttle' ? '내리기' : '중립';
          const tag = row.querySelector('small');
          if (tag.textContent !== label) tag.textContent = label;
          row.classList.toggle('ready', ready[key]);
        }
      }
    } else {
      const now = performance.now();
      const down = code => Number(this.held.has(code) || this.taps.has(code));
      sticks = input = down('KeyX') ? noCommand() : this.keyboard((now - (this.previewTime ?? now)) / 1000, this.previewThrottle, down);
      this.previewTime = now;
      this.previewThrottle = input.throttle;
      this.taps.clear();
    }
    // The servo check takes the stick command; the meters show what expo and
    // rates of the selected aircraft make of it.
    raw = input ?? noCommand();
    this.previewCommand = this.sweep ? noCommand() : raw;
    if (input && this.shape) input = { ...raw, ...Object.fromEntries(['roll', 'pitch', 'yaw'].map(key => [key, this.shape(key, raw[key])])) };
    for (const row of this.meters) {
      const key = row.dataset.meterKey;
      const zero = key === 'throttle' ? 0 : 50;
      const output = (input?.[key] ?? 0) * (100 - zero);
      const position = zero + (input ? sticks[key] : 0) * (100 - zero);
      const label = input ? Math.round(input[key] * 100) + '%' : '—';
      const signature = [output,position,label].join('/');
      if (row.signature === signature) continue;
      row.signature = signature;
      row.style.setProperty('--start', (zero + Math.min(output, 0)) + '%');
      row.style.setProperty('--span', Math.abs(output) + '%');
      row.style.setProperty('--stick', position + '%');
      row.querySelector('[data-value]').textContent = label;
    }
    this.onPreview?.(input ? sticks : noCommand(), input ?? noCommand());
  }

  refreshDevices() {
    if (!this.source) return;
    const options = [new Option('키보드', '')];
    for (const pad of this.pads()) options.push(new Option('USB ' + (pad.index + 1) + ' · ' + pad.id.slice(0, 32), pad.index));
    this.source.replaceChildren(...options);
    this.source.value = this.device?.index ?? '';
  }

  renderSettings() {
    if (!this.options) return;
    this.onLayoutChange?.();
    const pad = this.currentPad();
    this.options.hidden = !pad || !!this.sweep;
    for (const el of this.options.querySelectorAll('select, input, button')) el.disabled = !!this.sweep;
    this.wizard.hidden = !this.sweep;
    this.start.hidden = !pad || !!this.sweep;
    this.hint.textContent = this.sweep ? '' : pad ? '비행 전 스로틀을 최저로 내려 주세요.' : '방향키와 W S · A D로 스틱을 시험하세요. X로 스로틀을 끕니다.';
    this.hint.hidden = !!this.sweep;
    this.source.disabled = !!this.sweep;
    this.meters.forEach((row, i) => {
      row.classList.remove('ready');
      row.querySelector('small').textContent = pad ? '축 ' + (this.settings.axis[channels[i]] + 1) : ['← →','↑ ↓','A D','W S'][i];
    });
    this.guide.hidden = !!pad;
    if (!pad || this.sweep) return;
    const s = this.settings;
    const axisOptions = Array.from(pad.axes, (_, i) => '<option value="' + i + '">축 ' + (i + 1) + (this.placeName?.('axis:' + i) ? ' · ' + this.placeName('axis:' + i) : '') + '</option>').join('');
    this.options.innerHTML = `
      <div class="tx-row"><h3>스틱 채널 설정</h3>
        <button type="button" data-defaults>기본값</button>
      </div>
      <div class="tx-channels">
        <span>채널</span><span>입력</span><span>반전</span><span>트림 %</span>
        ${channels.map(key => `
          <span>${names[key]}</span>
          <select data-axis="${key}" aria-label="${names[key]} 축">${axisOptions}</select>
          <input type="checkbox" data-reverse="${key}" aria-label="${names[key]} 반전">
          ${key === 'throttle' ? '<span>—</span>' : `<input type="number" data-trim="${key}" min="-20" max="20" aria-label="${names[key]} 트림">`}
          `).join('')}
      </div>`;
    for (const el of this.options.querySelectorAll('input[type=number]')) {
      const owner = el.dataset.trim ? s.trim : s;
      const key = el.dataset.trim || el.dataset.setting;
      el.value = owner[key];
      el.onchange = () => {
        el.value = owner[key] = clamp(Math.round(Number(el.value)), Number(el.min), Number(el.max));
        this.save();
      };
    }
    for (const el of this.options.querySelectorAll('[data-axis]')) {
      const key = el.dataset.axis;
      el.value = s.axis[key];
      el.onchange = () => {
        // Swap an already assigned channel, rather than silently duplicating it.
        const index = Number(el.value);
        const previous = channels.find(k => s.axis[k] === index);
        if (previous) s.axis[previous] = s.axis[key];
        s.axis[key] = index;
        // Calibration belongs to the axis, which other aircraft may use as well.
        if (!this.aircraft) s.calibration = {};
        this.save();
        this.renderSettings();
      };
    }
    for (const el of this.options.querySelectorAll('[data-reverse]')) {
      const key = el.dataset.reverse;
      el.checked = !!s.reverse[key];
      el.onchange = () => { s.reverse[key] = el.checked; this.save(); };
    }
    this.options.querySelector('[data-defaults]').onclick = () => this.restoreChannels();
  }

  // Channels, directions and trims of this aircraft. The stick mode stays.
  restoreChannels() {
    if (this.device && !this.sweep) {
      const { mode, calibration } = this.settings;
      this.settings = { ...profile(mode), ...(this.aircraft ? { calibration } : {}) };
      this.save();
    }
    this.sweep = null;
    this.renderSettings();
  }

  beginCalibration() {
    const pad = this.currentPad();
    if (!pad || this.sweep) return;
    this.reset();
    this.sweep = new StickCalibration(this.settings);
    this.renderSettings();
    this.showStep();
  }

  showStep() {
    const step = this.sweep.step;
    this.wizard.querySelectorAll('li').forEach((el, i) => el.setAttribute('aria-current', i === step ? 'step' : 'false'));
    this.wizard.querySelector('.tx-step').textContent = [
      '두 스틱을 네 모서리까지 천천히 돌리세요. 네 채널 모두 양 끝까지 움직인 뒤 다음을 누르세요.',
      '스로틀을 맨 아래로 내리고 나머지 축을 가운데에 놓으세요. 방향이 반대라면 취소 후 채널 반전을 확인하세요.',
      '스틱을 다시 움직여 보정된 출력을 확인하세요. 저장하려면 스로틀을 맨 아래로 내리세요.'
    ][step];
    this.next.textContent = ['다음 →', '중립 확인 →', '보정 저장'][step];
    this.preview();
    this.wizard.scrollIntoView({block:'nearest'});
  }

  advanceCalibration() {
    const pad = this.currentPad();
    if (!pad || !this.sweep?.advance(pad.axes)) return;
    if (this.sweep.step < 3) return this.showStep();
    this.settings.calibration = { ...this.settings.calibration, ...this.sweep.ranges };
    this.sweep = null;
    this.save();
    this.renderSettings();
    this.hint.textContent = '보정 완료 · 비행 전 스로틀을 최저로 내려 주세요.';
  }

  cancelCalibration() {
    this.previewThrottle = 0;
    this.previewTime = null;
    if (!this.sweep) return;
    this.sweep = null;
    this.renderSettings();
  }

  dispose() {
    clearInterval(this.monitor);
    this.events.abort();
    if (this.panel) this.panel.replaceChildren();
  }
}
