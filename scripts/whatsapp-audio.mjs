export const sampleRate = 16_000
const maxBufferedBytes = sampleRate * 2 * 60
const playbackBufferMs = 240
const playbackBufferBytes = sampleRate * 2 * playbackBufferMs / 1000

// Windows can round every 20 ms interval up to about 31 ms. Use a
// monotonic deadline so timer rounding does not accumulate between frames.
export function startFrameClock(periodMs, onFrame) {
  let deadline = performance.now() + periodMs
  let timer = setTimeout(tick, periodMs)
  function tick() {
    const now = performance.now()
    deadline = Math.max(deadline + periodMs, now)
    timer = setTimeout(tick, deadline - now)
    onFrame()
  }
  return () => clearTimeout(timer)
}

export function encodePcm(samples) {
  const pcm = Buffer.alloc(samples.length * 2)
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]))
    pcm.writeInt16LE(Math.round(sample * (sample < 0 ? 32_768 : 32_767)), index * 2)
  }
  return pcm
}

// GPT-Live already sends PCM. Feed it directly into the SDK capture callback
// using the sample rate, channels and frame size requested by WhatsApp.
export function createAudioSource() {
  let queue = Buffer.alloc(0)
  let bufferedAt = 0
  let offset = 0
  let playing = false
  let captureStarted = false
  let forwardedAudio = false
  let stopPlayback = () => {}

  function clear() {
    queue = Buffer.alloc(0)
    offset = 0
    playing = false
  }

  return {
    get captureStarted() { return captureStarted },
    get forwardedAudio() { return forwardedAudio },
    clear,
    enqueue(bytes) {
      if (queue.length + bytes.length > maxBufferedBytes) return false
      if (!queue.length) bufferedAt = performance.now()
      queue = Buffer.concat([queue, bytes])
      return true
    },
    createFeeder(captureRate, channels, framesPerChunk, onChunk) {
      const sampleStep = sampleRate / captureRate
      let cancelClock
      const stop = () => {
        cancelClock?.()
        cancelClock = undefined
      }
      return {
        start() {
          if (cancelClock) return
          stopPlayback()
          stopPlayback = stop
          captureStarted = true
          cancelClock = startFrameClock(framesPerChunk * 1000 / captureRate, () => {
            const samples = new Float32Array(framesPerChunk * channels)
            const available = Math.floor(queue.length / 2)
            if (!available) playing = false
            if (!playing && queue.length < playbackBufferBytes && performance.now() - bufferedAt < playbackBufferMs) {
              onChunk(samples)
              return
            }
            playing = available > 0
            let hasSignal = false
            for (let frame = 0; frame < framesPerChunk && offset < available; frame++) {
              const index = Math.floor(offset)
              const left = queue.readInt16LE(index * 2)
              const right = queue.readInt16LE(Math.min(index + 1, available - 1) * 2)
              const value = (left + (right - left) * (offset - index)) / 32_768
              samples.fill(value, frame * channels, (frame + 1) * channels)
              if (Math.abs(value) > 0.0001) hasSignal = true
              offset += sampleStep
            }
            const consumed = Math.min(Math.floor(offset), available)
            queue = queue.subarray(consumed * 2)
            offset = queue.length ? offset - consumed : 0
            onChunk(samples)
            if (hasSignal) forwardedAudio = true
          })
        },
        stop,
      }
    },
    close() {
      stopPlayback()
      clear()
    },
  }
}
