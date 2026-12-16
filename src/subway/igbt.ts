// VVVF Sound Lab (https://vvvf-sound-lab.iam-yesir.chatgpt.site), TrainDrive,
// mode "igbt": Line 1 KORAIL 310000 series, late Toshiba IGBT. Only the
// braking and coasting paths. The game supplies rolling and friction audio
// separately, equivalent to turning down the Lab's rail channel to zero.
// The frequencies are the Lab's acoustic estimates, not equipment specs.
class Resonance {
  private b: number;
  private a1: number;
  private a2: number;
  private s1 = 0;
  private s2 = 0;

  constructor(rate: number, hz: number, q: number) {
    const w = 2 * Math.PI * hz / rate;
    const alpha = Math.sin(w) / (2 * q);
    this.b = alpha / (1 + alpha);
    this.a1 = 2 * Math.cos(w) / (1 + alpha);
    this.a2 = (alpha - 1) / (1 + alpha);
  }
  filter(x: number) {
    const out = this.b * x + this.s1;
    this.s1 = this.a1 * out + this.s2;
    this.s2 = this.a2 * out - this.b * x;
    return out;
  }
}

// Integrate the crossing within the sample for all three PWM comparators.
function high(prev: number, now: number) {
  if (prev >= 0) return now >= 0 ? 1 : prev / (prev - now);
  return now <= 0 ? 0 : now / (now - prev);
}

export interface DriveTarget {
  /** km/h, from the simulation rather than the rounded HUD. */
  speed: number;
  /** N = 0, B1–B7 = 1–7, EB = 8. */
  notch: number;
}

export class IgbtDrive {
  target: DriveTarget = { speed: 0, notch: 0 };
  private dt: number;
  private slew: number;
  private envelope: number;
  private volSlew: number;
  private notchSlew: number;
  private lowpass: number;
  private dcBlock: number;
  private attack: number;
  private muffle: number;
  private box: Resonance;
  private core: Resonance;
  private shell: Resonance;
  private frame: Resonance;
  private gearBody: Resonance;
  private slot: Resonance;
  private ring: Float32Array;
  private early: number;
  private late: number;
  private rear: number;
  private side: number;
  private pos = 0;
  private enabled = false;
  private speed = 0;
  private effort = 1;
  private load = 0;
  private volume = 0;
  private level = 0;
  private prevPulse = -1;
  private gate = 1;
  private centre = 0;
  private sideBand = 0;
  private six = 0;
  private higher = 0;
  private lower = 0;
  private phase = 0;
  private carrier = 0;
  private gearPhase = 0;
  private rotorPhase = 0;
  private wheelPhase = 0;
  private wobble = 0;
  private prevU = 0;
  private prevV = 0;
  private prevW = 0;
  private pwm1 = 0;
  private pwm2 = 0;
  private driveLp = 0;
  private driveLp2 = 0;
  private hp = 0;
  private passL = 0;
  private passR = 0;

  constructor(rate: number) {
    this.dt = 1 / rate;
    const coef = (t: number) => 1 - Math.exp(-1 / (rate * t));
    this.slew = coef(.022);
    this.envelope = coef(.062);
    this.volSlew = coef(.009);
    this.notchSlew = coef(.035);
    this.lowpass = coef(1 / (2 * Math.PI * 2050));
    this.dcBlock = coef(1 / (2 * Math.PI * 32));
    this.attack = coef(.005);
    this.muffle = coef(1 / (2 * Math.PI * 982));
    this.box = new Resonance(rate, 242, 4.1);
    this.core = new Resonance(rate, 563, 6.9);
    this.shell = new Resonance(rate, 692, 5.4);
    this.frame = new Resonance(rate, 1289, 6);
    this.gearBody = new Resonance(rate, 422, 3.9);
    this.slot = new Resonance(rate, 872, 3.6);
    this.ring = new Float32Array(Math.ceil(rate * .124));
    this.early = Math.round(rate * .0087);
    this.late = Math.round(rate * .0208);
    this.rear = Math.round(rate * .037);
    this.side = Math.round(rate * .0735);
  }

  render(left: Float32Array, right: Float32Array) {
    const { speed, notch } = this.target;
    const braking = notch > 0;
    // The Lab's handle tops out at B7. EB adds cylinder pressure in the
    // game while the electric brake stays at full effort.
    const effort = braking ? Math.min(1, notch / 7) : 1;
    const load = braking ? .13 + .77 * effort : 0;
    const outGain = speed > 0 && braking ? .60 : 0;
    if (outGain === 0 && this.volume < .000008) {
      if (this.enabled) { this.ring.fill(0); this.enabled = false; }
      left.fill(0); right.fill(0);
      return;
    }
    if (!this.enabled) {
      this.enabled = true;
      this.speed = speed;
      this.load = load;
      this.prevPulse = -1;
      this.effort = effort;
      this.level = this.hp = this.pwm1 = this.pwm2 = this.passL = this.passR = 0;
    }

    const tau = Math.PI * 2, dt = this.dt;
    let wheel = 0, meshHz = 0, rotorHz = 0, f = 0, fc = 0, pulses = 0, level = 0;
    let mod = 0, centre = 0, six = 0, side = 0, lower = 0, higher = 0, geared = 0, scale = 0;
    for (let i = 0; i < left.length; i++) {
      this.speed += (speed - this.speed) * this.slew;
      this.effort += (effort - this.effort) * this.notchSlew;
      this.load += (load - this.load) * this.envelope;
      this.volume += (outGain - this.volume) * this.volSlew;

      // Recalculate the switching region every 16 samples without changing
      // phase. The shaft follows the wheels, only electrical slip follows load.
      if ((i & 15) === 0) {
        if (Math.abs(this.speed - speed) < .0001) this.speed = speed;
        if (Math.abs(this.effort - effort) < .00001) this.effort = effort;
        wheel = this.speed / (3.6 * Math.PI * .86);
        meshHz = wheel * 99;
        rotorHz = meshHz / 14;
        f = Math.max(.01, 2 * rotorHz - (braking ? 1.45 * this.effort : 0));
        level = braking ? Math.min(1, Math.max(0, (this.speed - 5.4) / (2.2 + 3 * (1 - this.effort)))) : 0;
        fc = pulses = 0;
        if (braking && this.speed >= 5.4) {
          if (f < 42) {
            fc = 366 + 134 * Math.min(1, Math.max(0, (f - 19.3) / 10.2));
          } else {
            pulses = f < 56.5 ? 9 : f < 71 ? 5 : f < 86 ? 3 : 1;
            if (pulses > 1) fc = pulses * f;
          }
        }
        if (this.prevPulse !== pulses) {
          if (this.prevPulse >= 0) this.gate = .68;
          this.prevPulse = pulses;
        }

        // Relative amplitudes of the carrier, sidebands and shaft orders.
        const p = pulses;
        centre = p === 9 ? .089 : p === 5 ? .011 : p === 3 ? .009 : 0;
        side = p === 9 ? .013 : p === 5 ? .014 : p === 3 ? .008 : 0;
        lower = p === 9 ? .052 : p === 5 ? .058 : p === 3 ? .015 : 0;
        higher = p === 9 ? .028 : p === 5 ? .083 : p === 3 ? .014 : p === 1 ? .009 : .002;
        six = p === 1 ? .034 : p === 3 ? .035 : p === 5 ? .01 : 0;
        if (braking && p === 0) {
          side = .013;
          centre = .046 + .058 * Math.min(1, (f - 7) / 20);
        } else if (!braking) {
          const rise = Math.max(0, Math.min(1, (f - 18) / 29));
          centre = f < 12 ? .052 : .054 - .043 * rise;
          side = f < 12 ? .005 : .006 + .057 * rise;
        }
        const light = 1 - this.effort;
        higher *= 1 - .44 * light;
        side *= 1 - .28 * light;
        mod = Math.min(.982, .058 + f * .0123) * (1 - .16 * light);
        geared = Math.min(1, this.speed / 17);
        scale = .91 * (braking ? Math.min(1.03, .42 + f / 62) : 1);
      }
      this.gate += (1 - this.gate) * this.attack;
      this.level += (level - this.level) * this.envelope;
      this.centre += (centre - this.centre) * this.attack;
      this.sideBand += (side - this.sideBand) * this.attack;
      this.six += (six - this.six) * this.attack;
      this.higher += (higher - this.higher) * this.attack;
      this.lower += (lower - this.lower) * this.attack;
      this.phase += f * dt; this.carrier += fc * dt;
      this.gearPhase += meshHz * dt; this.rotorPhase += rotorHz * dt;
      this.wheelPhase += wheel * dt; this.wobble += 1.27 * dt;
      if (this.phase >= 1) this.phase--;
      if (this.carrier >= 1) this.carrier--;
      if (this.gearPhase >= 1) this.gearPhase--;
      if (this.rotorPhase >= 1) this.rotorPhase--;
      if (this.wheelPhase >= 1) this.wheelPhase--;
      if (this.wobble >= 1) this.wobble--;

      // Compare the three legs with a triangular carrier, remove common mode
      // and project the residual onto the rotating field.
      const a = tau * this.phase, b = tau * this.carrier;
      const sa = Math.sin(a), ca = Math.cos(a);
      const tri = pulses === 1 ? 0 : 4 * Math.abs(this.carrier - .5) - 1;
      const cu = sa * mod - tri, cv = (-.5 * sa - .8660254 * ca) * mod - tri, cw = (-.5 * sa + .8660254 * ca) * mod - tri;
      const x = high(this.prevU, cu), y = high(this.prevV, cv), z = high(this.prevW, cw);
      this.prevU = cu; this.prevV = cv; this.prevW = cw;
      const alpha = (2 * x - y - z) / 3, beta = (z - y) * .57735027;
      const radial = alpha * sa + beta * ca - (pulses === 1 ? .63662 : .5 * mod);
      const tangential = alpha * ca - beta * sa;
      const source = (radial + .26 * tangential) * (.16 / (.24 + mod));
      this.pwm1 += (source - this.pwm1) * this.lowpass;
      this.pwm2 += (this.pwm1 - this.pwm2) * this.lowpass;
      const wob = Math.sin(this.wobble * tau);
      const centreWave = .92 * Math.sin(2 * b) + .080 * Math.sin(4 * b + .45) + .10 * Math.sin(2 * b + 2 * a) + .13 * Math.sin(2 * b - 2 * a);
      const band = Math.sin(b - 3 * a) + .55 * Math.sin(b + 3 * a + .8) + .17 * Math.sin(b + a);
      const harmonic = this.centre * centreWave + this.sideBand * band
        + (this.six + this.lower) * Math.sin(6 * a) + this.higher * Math.sin(12 * a);
      const flutter = 1 + .084 * wob + .06 * Math.sin(tau * this.wobble * 4) + .044 * Math.sin(2 * a);
      const raw = harmonic * flutter + this.pwm2 * .68 * .63 + (.009 * Math.sin(2 * a) + .004 * Math.sin(18 * a));
      const pressure = this.gate * scale * raw;
      const metal = .78 * pressure + .46 * this.box.filter(pressure) + .96 * this.core.filter(pressure)
        + .42 * this.shell.filter(pressure) + .72 * this.frame.filter(pressure);
      this.driveLp += (metal - this.driveLp) * this.muffle;
      this.driveLp2 += (this.driveLp - this.driveLp2) * this.muffle;
      const contour = braking ? 1.03 : Math.min(.78, .39 + .009 * f);
      const inverter = this.level * this.load * contour * (.21 * metal + .67 * this.driveLp2);

      const rotor = this.rotorPhase * tau, gr = this.gearPhase * tau + .038 * Math.sin(rotor);
      const mesh = .056 * Math.sin(gr) + .012 * Math.sin(2 * gr + .43) + .005 * Math.sin(3 * gr)
        + .010 * Math.sin(gr - rotor * 2) + .016 * Math.sin(gr + rotor * 2);
      const shaft = .019 * Math.sin(6 * rotor) + .012 * Math.sin(8 * rotor) + .007 * Math.sin(18 * rotor)
        + .012 * Math.sin(46 * rotor + .30 * Math.sin(2 * rotor));
      const gearTone = .74 * mesh + .47 * this.gearBody.filter(mesh) + .048 * Math.sin(4 * rotor) + shaft + .014 * this.slot.filter(Math.sin(46 * rotor));
      const transmission = .7 * geared * gearTone * (.48 + .44 * this.load) * (1 + .046 * Math.sin(tau * this.wheelPhase));

      // Lab default stereo reflections, space = 45%.
      const central = inverter + transmission;
      this.hp += (central - this.hp) * this.dcBlock;
      const dry = central - this.hp;
      const ring = this.ring, k = this.pos, size = ring.length;
      const early = ring[(k + size - this.early) % size], late = ring[(k + size - this.late) % size];
      const far = ring[(k + size - this.rear) % size], echo = ring[(k + size - this.side) % size];
      ring[k] = dry + .45 * (.30 * far + .32 * echo - .11 * early);
      if (++this.pos >= size) this.pos = 0;
      const l = dry + .45 * (.43 * early - .17 * late + .26 * far + .21 * echo);
      const r = dry + .45 * (.42 * late + .12 * early - .13 * far + .35 * echo);
      this.passL += (l - this.passL) * this.lowpass;
      this.passR += (r - this.passR) * this.lowpass;
      left[i] = this.volume * .84 * Math.tanh(1.65 * this.passL);
      right[i] = this.volume * .84 * Math.tanh(1.65 * this.passR);
    }
  }
}
