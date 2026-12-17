import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { FPS, HEIGHT, WIDTH, drawReelFrame } from './reelRenderer';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;

/**
 * Fetch or read an audio source and render an exact-duration 44.1kHz stereo AudioBuffer
 * (looping with gentle crossfade if shorter, plus smooth 1.2s fade-out at the end).
 */
export async function prepareAudioBuffer(audioSource, durationSec) {
  if (!audioSource || audioSource.type === 'mute') return null;

  let arrayBuf;
  if (audioSource.type === 'builtin') {
    const res = await fetch('/audio/default-song.mp3');
    if (!res.ok) throw new Error('Could not load built-in audio track.');
    arrayBuf = await res.arrayBuffer();
  } else if (audioSource.file) {
    arrayBuf = await audioSource.file.arrayBuffer();
  } else {
    return null;
  }

  const decodeCtx = new (window.AudioContext || window.webkitAudioContext)();
  let decoded;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    await decodeCtx.close();
  }

  const totalSamples = Math.round(durationSec * SAMPLE_RATE);
  const offline = new OfflineAudioContext(CHANNELS, totalSamples, SAMPLE_RATE);

  const srcDur = decoded.duration;
  const fadeOutStart = Math.max(0, durationSec - 1.2);

  const masterGain = offline.createGain();
  masterGain.gain.setValueAtTime(1.0, 0);
  masterGain.gain.setValueAtTime(1.0, fadeOutStart);
  masterGain.gain.linearRampToValueAtTime(0.0, durationSec);
  masterGain.connect(offline.destination);

  let cursor = 0;
  const overlap = srcDur > 2.0 ? 0.6 : 0;
  while (cursor < durationSec) {
    const src = offline.createBufferSource();
    src.buffer = decoded;
    const segGain = offline.createGain();
    if (cursor > 0 && overlap > 0) {
      segGain.gain.setValueAtTime(0, cursor);
      segGain.gain.linearRampToValueAtTime(1, cursor + overlap);
    } else {
      segGain.gain.setValueAtTime(1, cursor);
    }
    src.connect(segGain);
    segGain.connect(masterGain);
    src.start(cursor);
    cursor += Math.max(0.5, srcDur - overlap);
  }

  return offline.startRendering();
}

async function pickVideoCodec() {
  const candidates = ['avc1.4d001f', 'avc1.42001f', 'avc1.64001f', 'avc1.42E01E'];
  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: WIDTH,
        height: HEIGHT,
        bitrate: 4_500_000,
        framerate: FPS,
      });
      if (support.supported) return codec;
    } catch {
      // try next
    }
  }
  return null;
}

async function isAacSupported() {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: CHANNELS,
      bitrate: 128_000,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

export async function exportReelMP4({ preparedPhotos, config, audioSource, onProgress }) {
  const duration = config.duration || 17;
  const totalFrames = Math.round(duration * FPS);

  const audioBuffer = await prepareAudioBuffer(audioSource, duration);
  const videoCodec = typeof VideoEncoder !== 'undefined' ? await pickVideoCodec() : null;

  if (!videoCodec) {
    // Fallback for browsers without WebCodecs H.264 support
    return exportViaMediaRecorder({ preparedPhotos, config, audioBuffer, totalFrames, onProgress });
  }

  const useAudio = Boolean(audioBuffer) && (await isAacSupported());

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: WIDTH,
      height: HEIGHT,
    },
    ...(useAudio
      ? {
          audio: {
            codec: 'aac',
            sampleRate: SAMPLE_RATE,
            numberOfChannels: CHANNELS,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encodeError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });

  videoEncoder.configure({
    codec: videoCodec,
    width: WIDTH,
    height: HEIGHT,
    bitrate: 4_500_000,
    framerate: FPS,
  });

  let audioEncoder = null;
  if (useAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err;
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: CHANNELS,
      bitrate: 128_000,
    });
  }

  const offCanvas = document.createElement('canvas');
  offCanvas.width = WIDTH;
  offCanvas.height = HEIGHT;
  const ctx = offCanvas.getContext('2d');

  const frameDurationUs = Math.round(1_000_000 / FPS);

  for (let i = 0; i < totalFrames; i++) {
    if (encodeError) throw encodeError;
    const t = i / FPS;
    drawReelFrame(ctx, preparedPhotos, config, t);

    const frame = new VideoFrame(offCanvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % 50 === 0 });
    frame.close();

    if (videoEncoder.encodeQueueSize > 8) {
      await new Promise((r) => setTimeout(r, 12));
    } else if (i % 5 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }

    if (onProgress) {
      onProgress({
        phase: 'video',
        frame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * (useAudio ? 88 : 98)),
      });
    }
  }

  if (useAudio && audioEncoder && audioBuffer) {
    if (onProgress) {
      onProgress({ phase: 'audio', frame: totalFrames, totalFrames, percent: 92 });
    }
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
    const chunkFrames = 1024;

    for (let offset = 0; offset < audioBuffer.length; offset += chunkFrames) {
      if (encodeError) throw encodeError;
      const count = Math.min(chunkFrames, audioBuffer.length - offset);
      const planar = new Float32Array(count * CHANNELS);
      planar.set(ch0.subarray(offset, offset + count), 0);
      planar.set(ch1.subarray(offset, offset + count), count);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: SAMPLE_RATE,
        numberOfChannels: CHANNELS,
        numberOfFrames: count,
        timestamp: Math.round((offset / SAMPLE_RATE) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  await videoEncoder.flush();
  videoEncoder.close();

  if (encodeError) throw encodeError;
  muxer.finalize();

  if (onProgress) {
    onProgress({ phase: 'done', frame: totalFrames, totalFrames, percent: 100 });
  }

  return new Blob([target.buffer], { type: 'video/mp4' });
}

async function exportViaMediaRecorder({ preparedPhotos, config, audioBuffer, totalFrames, onProgress }) {
  const offCanvas = document.createElement('canvas');
  offCanvas.width = WIDTH;
  offCanvas.height = HEIGHT;
  const ctx = offCanvas.getContext('2d');

  const stream = offCanvas.captureStream(FPS);
  let audioCtx = null;

  if (audioBuffer) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const dest = audioCtx.createMediaStreamDestination();
    const src = audioCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(dest);
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    src.start();
  }

  const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm;codecs=vp9';
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start();

  const frameMs = 1000 / FPS;
  const startTime = performance.now();
  for (let i = 0; i < totalFrames; i++) {
    drawReelFrame(ctx, preparedPhotos, config, i / FPS);
    if (onProgress) {
      onProgress({
        phase: 'video',
        frame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * 98),
      });
    }
    const targetMs = startTime + (i + 1) * frameMs;
    const wait = Math.max(0, targetMs - performance.now());
    await new Promise((r) => setTimeout(r, wait));
  }

  recorder.stop();
  await stopped;
  if (audioCtx) await audioCtx.close();

  if (onProgress) {
    onProgress({ phase: 'done', frame: totalFrames, totalFrames, percent: 100 });
  }
  return new Blob(chunks, { type: mime });
}
