"""Synthesize a soft royalty-free pad (Am - F - C - G) with gentle pulses, 80 s, 44.1 kHz stereo WAV."""
import math, struct, wave
SR, DUR = 44100, 80
CHORDS = [(220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (261.63, 329.63, 392.00), (196.00, 246.94, 293.66)]
BAR = 4.0
frames = bytearray()
for i in range(SR * DUR):
    t = i / SR
    idx = int(t // BAR) % 4
    nxt = (idx + 1) % 4
    pos = (t % BAR) / BAR
    xf = max(0.0, (pos - 0.85) / 0.15)  # crossfade into next chord
    s = 0.0
    for k, (a, b) in enumerate(zip(CHORDS[idx], CHORDS[nxt])):
        f = a * (1 - xf) + b * xf
        s += math.sin(2 * math.pi * f * t + k) * 0.18 + math.sin(2 * math.pi * f * 2 * t) * 0.04
    bass = math.sin(2 * math.pi * CHORDS[idx][0] / 2 * t) * 0.20
    pulse = 0.55 + 0.45 * math.exp(-((t % 0.5) * 6))  # soft eighth-note pump
    env = min(1.0, t / 3.0) * min(1.0, (DUR - t) / 4.0)
    v = (s * pulse + bass) * env * 0.35
    v = max(-1.0, min(1.0, v))
    l = int(v * 32767 * (0.9 + 0.1 * math.sin(t * 0.7)))
    r = int(v * 32767 * (0.9 + 0.1 * math.cos(t * 0.7)))
    frames += struct.pack("<hh", l, r)
with wave.open("public/audio/music.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(bytes(frames))
