export class WorldAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private ambience: GainNode | null = null
  private volume = 0.42
  private muted = false
  private lastStep = 0

  async start() {
    if (!this.context) this.create()
    if (this.context?.state === 'suspended') await this.context.resume()
  }

  private create() {
    const AudioContextClass = window.AudioContext
    this.context = new AudioContextClass()
    this.master = this.context.createGain()
    this.master.gain.value = this.muted ? 0 : this.volume
    this.master.connect(this.context.destination)
    this.ambience = this.context.createGain()
    this.ambience.gain.value = 0.12
    this.ambience.connect(this.master)

    const length = this.context.sampleRate * 3
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate)
    const data = buffer.getChannelData(0)
    let seed = 19
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647
      data[i] = ((seed / 2147483647) * 2 - 1) * 0.12
    }
    const wind = this.context.createBufferSource()
    wind.buffer = buffer
    wind.loop = true
    const filter = this.context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 540
    wind.connect(filter).connect(this.ambience)
    wind.start()

    ;[196, 246.94, 293.66].forEach((frequency, index) => {
      const oscillator = this.context!.createOscillator()
      const gain = this.context!.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.value = 0.009 / (index + 1)
      oscillator.connect(gain).connect(this.ambience!)
      oscillator.start()
    })
  }

  setVolume(value: number) {
    this.volume = value
    this.updateGain()
  }

  setMuted(value: boolean) {
    this.muted = value
    this.updateGain()
  }

  private updateGain() {
    if (!this.context || !this.master) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, 0.04)
  }

  chime(kind: 'open' | 'select' | 'travel' = 'open') {
    if (!this.context || !this.master) return
    const now = this.context.currentTime
    const notes = kind === 'travel' ? [261.63, 329.63, 392, 523.25] : kind === 'select' ? [392, 523.25] : [329.63, 440]
    notes.forEach((frequency, index) => {
      const oscillator = this.context!.createOscillator()
      const gain = this.context!.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      const start = now + index * 0.075
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.07, start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38)
      oscillator.connect(gain).connect(this.master!)
      oscillator.start(start)
      oscillator.stop(start + 0.4)
    })
  }

  footstep(now: number, running: boolean) {
    if (!this.context || !this.master || now - this.lastStep < (running ? 0.28 : 0.42)) return
    this.lastStep = now
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(105, this.context.currentTime)
    oscillator.frequency.exponentialRampToValueAtTime(48, this.context.currentTime + 0.07)
    gain.gain.setValueAtTime(0.025, this.context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, this.context.currentTime + 0.09)
    oscillator.connect(gain).connect(this.master)
    oscillator.start()
    oscillator.stop(this.context.currentTime + 0.1)
  }

  dispose() {
    void this.context?.close()
    this.context = null
  }
}
