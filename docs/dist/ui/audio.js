export class WaveAudioMonitor {
          ctx                      = null;
          masterGain                  = null;
          gain1                  = null;
          gain2                  = null;
          osc1                        = null;
          osc2                        = null;
          mod1                  = null;
          mod2                  = null;
  active = false;

  toggle()          {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window                                                          ).webkitAudioContext;
      if (!AudioCtor) return false;
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);

      // Probe 1 (Left-biased stereo): A3 (220 Hz) phase-vibrato optical heterodyne monitor
      const pan1 = ctx.createStereoPanner();
      pan1.pan.value = -0.45;
      const g1 = ctx.createGain();
      g1.gain.value = 0;
      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = 220;
      const sub1 = ctx.createOscillator();
      sub1.type = 'triangle';
      sub1.frequency.value = 440;
      const subG1 = ctx.createGain();
      subG1.gain.value = 0.18;
      sub1.connect(subG1);
      subG1.connect(g1);
      o1.connect(g1);
      g1.connect(pan1);
      pan1.connect(master);

      // Probe 2 (Right-biased stereo): E4 (329.63 Hz) fifth interval heterodyne monitor
      const pan2 = ctx.createStereoPanner();
      pan2.pan.value = 0.45;
      const g2 = ctx.createGain();
      g2.gain.value = 0;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = 329.63;
      const sub2 = ctx.createOscillator();
      sub2.type = 'triangle';
      sub2.frequency.value = 659.25;
      const subG2 = ctx.createGain();
      subG2.gain.value = 0.15;
      sub2.connect(subG2);
      subG2.connect(g2);
      o2.connect(g2);
      g2.connect(pan2);
      pan2.connect(master);

      o1.start();
      sub1.start();
      o2.start();
      sub2.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.gain1 = g1;
      this.gain2 = g2;
      this.osc1 = o1;
      this.osc2 = o2;
      this.mod1 = subG1;
      this.mod2 = subG2;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.active = !this.active;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.active ? 0.24 : 0.0, this.ctx.currentTime, 0.04);
    }
    return this.active;
  }

  updateFromProbes(rms1        , inst1        , rms2        , inst2        , simFreq        )       {
    if (!this.active || !this.ctx || !this.gain1 || !this.gain2 || !this.osc1 || !this.osc2) return;
    const now = this.ctx.currentTime;
    const level1 = Math.tanh(rms1 * 3.2);
    const level2 = Math.tanh(rms2 * 3.2);
    this.gain1.gain.setTargetAtTime(level1 * 0.55, now, 0.03);
    this.gain2.gain.setTargetAtTime(level2 * 0.55, now, 0.03);

    // Subtle pitch & harmonic shimmer coupled directly to instantaneous wave displacement & wave frequency
    const basePitchScale = 0.75 + simFreq * 2.2;
    this.osc1.frequency.setTargetAtTime(220 * basePitchScale + inst1 * 18, now, 0.02);
    this.osc2.frequency.setTargetAtTime(329.63 * basePitchScale + inst2 * 24, now, 0.02);
    if (this.mod1) this.mod1.gain.setTargetAtTime(0.1 + Math.min(0.35, Math.abs(inst1) * 0.4), now, 0.03);
    if (this.mod2) this.mod2.gain.setTargetAtTime(0.1 + Math.min(0.35, Math.abs(inst2) * 0.4), now, 0.03);
  }

  triggerPulsePing(normX        , normY        )       {
    if (!this.active || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.9, Math.min(0.9, (normX - 0.5) * 1.8));
    osc.type = 'sine';
    const pitch = 520 + (1 - normY) * 360;
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.52, now + 0.16);
    env.gain.setValueAtTime(0.28, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(env);
    env.connect(pan);
    pan.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}
