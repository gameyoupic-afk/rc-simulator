"""Bakes the English timer calls into assets/voice/timer.mp3 and src/audio/TimerVoiceData.js.

python3 tools/bake-voice.py MODEL.onnx VOICE.bin CONFIG.json
Speech model: Kokoro-82M (Apache-2.0), voice af_heart. Needs numpy, onnxruntime, ffmpeg.
"""
import json, subprocess, sys, tempfile, wave
from pathlib import Path
import numpy as np, onnxruntime as ort

model, voice, config = sys.argv[1:4]
root = Path(__file__).resolve().parent.parent
RATE = 24000
vocab = json.load(open(config))['vocab']
styles = np.fromfile(voice, np.float32).reshape(-1, 1, 256)
session = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
names = [i.name for i in session.get_inputs()]

numbers = ['wˈʌn', 'tˈu', 'θɹˈi', 'fˈɔɹ', 'fˈIv', 'sˈɪks', 'sˈɛvən', 'ˈAt', 'nˈIn', 'tˈɛn', 'əlˈɛvən', 'twˈɛlv', 'θˌɜɹtˈin',
           'fˌɔɹtˈin', 'fˌɪftˈin', 'sˌɪkstˈin', 'sˌɛvəntˈin', 'ˌAtˈin', 'nˌIntˈin']
lines = {f'm{i + 1}': f'{n} {"mˈɪnəts" if i else "mˈɪnət"}.' for i, n in enumerate(numbers)}
lines |= {f'c{i + 1}': f'{n}.' for i, n in enumerate(numbers[:10])}
lines['over'] = 'tˈImz ˈʌp. plˈiz lˈænd nˈW.'

def speak(phonemes, pace):
    ids = [vocab[c] for c in phonemes]
    feed = {names[0]: np.array([[0, *ids, 0]], np.int64), names[1]: styles[len(ids)], names[2]: np.full(1, pace, np.float32)}
    a = session.run(None, feed)[0].ravel()
    # Speech only: a call has to sound on its second, not after a pause.
    size = 120
    level = np.sqrt(np.mean(a[:len(a) // size * size].reshape(-1, size) ** 2, 1))
    loud = np.flatnonzero(level > level.max() * .02)
    a = a[max(0, loud[0] * size - 480):loud[-1] * size + 1920].copy()
    a[:120] *= np.linspace(0, 1, 120); a[-960:] *= np.linspace(1, 0, 960)
    spoken = level[level > level.max() * .1]
    a *= .17 / np.sqrt(np.mean(spoken ** 2))
    return np.tanh(a * 1.1) * .9

gap, parts, clips, at = np.zeros(RATE // 5), [], {}, 0
for name, text in lines.items():
    a = speak(text, 1 if name[0] == 'c' else .9)
    clips[name] = [round(at / RATE, 4), round(len(a) / RATE, 4)]
    parts += [a, gap]; at += len(a) + len(gap)
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / 'timer.wav'
    with wave.open(str(wav), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((np.concatenate(parts) * 32767).astype('<i2').tobytes())
    out = root / 'assets/voice/timer.mp3'
    out.parent.mkdir(exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-b:a', '64k', out], check=True)
(root / 'src/audio/TimerVoiceData.js').write_text(
    '// Written by tools/bake-voice.py: [start, length] in seconds within assets/voice/timer.mp3.\n'
    'export const timerClips=' + json.dumps(clips).replace(' ', '') + ';\n')
print(clips)
