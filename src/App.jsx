import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Heart,
  ImagePlus,
  Lock,
  Music,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { exportReelMP4 } from './engine/mp4Exporter';
import { DEFAULT_LINES, HEIGHT, WIDTH, drawReelFrame, preparePhotoCanvas } from './engine/reelRenderer';

const FIXED_CONFIG = {
  duration: 25,
  swapSpeed: 0.55,
  shakeIntensity: 0.65,
  transparency: 0.35,
  showTheEnd: false,
  headerText: 'NOT THE END OF THE YEAR',
  headerEmojis: '😔 🍂 🥀',
  topBadge: '365/365 GOODBYE',
  yearFrom: '2026',
  yearTo: '2027',
  bottomBadge: 'A NEW BEGINNING',
  lines: DEFAULT_LINES,
};

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export default function App() {
  const [photos, setPhotos] = useState([]); // { id, name, url, overscan }
  const [isDragging, setIsDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);

  const [audioMode, setAudioMode] = useState('builtin'); // 'builtin' | 'custom' | 'mute'
  const [customAudioFile, setCustomAudioFile] = useState(null);
  const [customAudioUrl, setCustomAudioUrl] = useState(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(null);
  const [exportedUrl, setExportedUrl] = useState(null);
  const [exportError, setExportError] = useState(null);
  const [viewMode, setViewMode] = useState('preview'); // 'preview' | 'exported'

  const [tipAmount, setTipAmount] = useState(20);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const UPI_ID = 'lekharajprajapat2523@okaxis';
  const UPI_LINK = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=Manish%20Kumar&am=${tipAmount}&cu=INR`;

  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const rafRef = useRef(null);

  const preparedPhotos = useMemo(() => photos.map((p) => p.overscan), [photos]);

  const previewAudioSrc = useMemo(() => {
    if (audioMode === 'builtin') return '/audio/default-song.mp3';
    if (audioMode === 'custom' && customAudioUrl) return customAudioUrl;
    return null;
  }, [audioMode, customAudioUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    drawReelFrame(ctx, preparedPhotos, FIXED_CONFIG, currentTime);
  }, [preparedPhotos, currentTime, viewMode]);

  useEffect(() => {
    const duration = FIXED_CONFIG.duration;
    if (!isPlaying) {
      if (audioRef.current) audioRef.current.pause();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    const startWall = performance.now();
    const startOffset = currentTime >= duration - 0.05 ? 0 : currentTime;

    if (audioRef.current && previewAudioSrc) {
      try {
        audioRef.current.currentTime = startOffset % (audioRef.current.duration || duration);
        audioRef.current.play().catch(() => {});
      } catch {
        // ignore autoplay block
      }
    }

    const tick = (now) => {
      const elapsed = (now - startWall) / 1000;
      const nextT = startOffset + elapsed;
      if (nextT >= duration) {
        setCurrentTime(0);
        setIsPlaying(false);
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        return;
      }
      setCurrentTime(nextT);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, previewAudioSrc]);

  const handleFilesAdded = async (fileList) => {
    const valid = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (!valid.length) return;

    const loaded = [];
    for (const file of valid) {
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageElement(url);
        const overscan = preparePhotoCanvas(img, 1.2);
        loaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          url,
          overscan,
        });
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    setPhotos((prev) => [...prev, ...loaded].slice(0, 20));
    setExportedUrl(null);
    setViewMode('preview');
  };

  const movePhoto = (idx, dir) => {
    setPhotos((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const makeCover = (idx) => {
    if (idx <= 0) return;
    setPhotos((prev) => {
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      next.unshift(picked);
      return next;
    });
  };

  const removePhoto = (idx) => {
    setPhotos((prev) => {
      const target = prev[idx];
      if (target?.url) URL.revokeObjectURL(target.url);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const clearPhotos = () => {
    photos.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    setPhotos([]);
    setIsPlaying(false);
    setCurrentTime(0);
    setExportedUrl(null);
  };

  const handleAudioUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    const url = URL.createObjectURL(file);
    setCustomAudioFile(file);
    setCustomAudioUrl(url);
    setAudioMode('custom');
  };

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore clipboard permission issues
    }
  };

  const handleExport = async () => {
    if (preparedPhotos.length === 0 || isExporting) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportError(null);
    setExportProgress({ percent: 0, frame: 0, totalFrames: Math.round(FIXED_CONFIG.duration * 25) });

    try {
      const audioSource =
        audioMode === 'builtin'
          ? { type: 'builtin' }
          : audioMode === 'custom' && customAudioFile
            ? { type: 'custom', file: customAudioFile }
            : { type: 'mute' };

      const blob = await exportReelMP4({
        preparedPhotos,
        config: FIXED_CONFIG,
        audioSource,
        onProgress: (p) => setExportProgress(p),
      });

      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      const url = URL.createObjectURL(blob);
      setExportedUrl(url);
      setViewMode('exported');

      const a = document.createElement('a');
      a.href = url;
      a.download = `MemoryReel-25s-${FIXED_CONFIG.yearFrom}-${FIXED_CONFIG.yearTo}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Scroll preview smoothly into view on mobile when export completes
      document.getElementById('preview-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      setExportError(err?.message || 'Unable to export video in this browser.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Film size={21} />
          </div>
          <div>
            <h1>MemoryReel Studio</h1>
            <p>Turn your favorite photos into a 25-second Reel &amp; Shorts story video</p>
          </div>
        </div>
              <span className="trust-pill">
                <ShieldCheck size={14} /> Private • On Your Device
              </span>
            </header>

      <div className="workspace-grid">
        <div>
          {/* Step 1: Photos */}
          <section className="card">
            <div className="card-header">
              <h2 className="step-title">
                <span className="step-num">1</span> Add Your Photos
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="counter-chip">{photos.length} / 10 photos</span>
                {photos.length > 0 && (
                  <button className="btn btn-secondary" onClick={clearPhotos} type="button">
                    <Trash2 size={14} /> Clear
                  </button>
                )}
              </div>
            </div>

            <div
              className={`dropzone ${isDragging ? 'dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFilesAdded(e.dataTransfer.files);
              }}
            >
              <div className="dropzone-icon">
                <ImagePlus size={22} />
              </div>
              <p>Select up to 10 photos or drag &amp; drop them here</p>
              <span>Photo #1 becomes your cover &amp; background. Drag cards to change sequence.</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  handleFilesAdded(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {photos.length > 0 && (
              <div className="photo-grid">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className={`photo-item ${idx === 0 ? 'is-ref' : ''}`}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex === null || dragIndex === idx) return;
                      setPhotos((prev) => {
                        const next = [...prev];
                        const [moved] = next.splice(dragIndex, 1);
                        next.splice(idx, 0, moved);
                        return next;
                      });
                      setDragIndex(null);
                    }}
                  >
                    <img src={photo.url} alt={photo.name} />
                    <span className="photo-badge">{idx === 0 ? '#1 Cover' : `#${idx + 1}`}</span>
                    <button
                      type="button"
                      className="photo-remove"
                      title="Remove photo"
                      onClick={() => removePhoto(idx)}
                    >
                      <X size={13} />
                    </button>
                    <div className="photo-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Move left"
                        onClick={() => movePhoto(idx, -1)}
                        disabled={idx === 0}
                      >
                        <ArrowLeft size={13} />
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          className="icon-btn cover-btn"
                          title="Set as #1 Cover photo"
                          onClick={() => makeCover(idx)}
                        >
                          #1
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        title="Move right"
                        onClick={() => movePhoto(idx, 1)}
                        disabled={idx === photos.length - 1}
                      >
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Step 2: Music */}
          <section className="card">
            <div className="card-header">
              <h2 className="step-title">
                <span className="step-num">2</span> Choose Background Music
              </h2>
            </div>

            <div className="music-options">
              <button
                type="button"
                className={`music-card ${audioMode === 'builtin' ? 'active' : ''}`}
                onClick={() => setAudioMode('builtin')}
              >
                <div className="music-card-top">
                  <Volume2 size={15} /> Default Song
                </div>
                <div className="music-card-sub">Built-in 25s Reel track</div>
              </button>

              <button
                type="button"
                className={`music-card ${audioMode === 'custom' ? 'active' : ''}`}
                onClick={() => audioInputRef.current?.click()}
              >
                <div className="music-card-top">
                  <Upload size={15} /> Custom Song
                </div>
                <div className="music-card-sub">
                  {customAudioFile ? customAudioFile.name : 'Upload MP3, WAV, or MP4'}
                </div>
              </button>

              <button
                type="button"
                className={`music-card ${audioMode === 'mute' ? 'active' : ''}`}
                onClick={() => setAudioMode('mute')}
              >
                <div className="music-card-top">
                  <VolumeX size={15} /> No Audio
                </div>
                <div className="music-card-sub">Add music later on Reels</div>
              </button>
            </div>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,video/mp4,video/*"
              hidden
              onChange={handleAudioUpload}
            />
          </section>

          {/* Trust & Clarity Footer */}
          <div className="info-strip">
            <span className="info-item">
              <Lock size={14} color="#059669" /> Your photos never leave your browser
            </span>
            <span className="info-item">
              <CheckCircle2 size={14} color="#4f46e5" /> Ready in 25s HD vertical MP4 (9:16)
            </span>
            <span className="info-item">
              <Sparkles size={14} color="#4f46e5" /> No sign-up or watermark
            </span>
          </div>
        </div>

        {/* Right Column: Preview, Download & Optional Support Card */}
        <div>
          <aside id="preview-section" className="card preview-card">
            <div className="card-header">
              <h2 className="step-title">
                <Music size={17} color="#4f46e5" /> Live Preview
              </h2>
              {exportedUrl && (
                <div className="segmented">
                  <button
                    type="button"
                    className={`seg-btn ${viewMode === 'preview' ? 'active' : ''}`}
                    onClick={() => setViewMode('preview')}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${viewMode === 'exported' ? 'active' : ''}`}
                    onClick={() => setViewMode('exported')}
                  >
                    Final Video
                  </button>
                </div>
              )}
            </div>

            <div className="phone-bezel">
              <div className="canvas-frame">
                {viewMode === 'exported' && exportedUrl ? (
                  <video src={exportedUrl} controls playsInline autoPlay loop />
                ) : (
                  <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} />
                )}
              </div>
            </div>

            {viewMode === 'preview' && (
              <div className="player-bar">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={preparedPhotos.length === 0}
                  onClick={() => setIsPlaying((p) => !p)}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <input
                  type="range"
                  min="0"
                  max={FIXED_CONFIG.duration}
                  step="0.04"
                  value={currentTime}
                  disabled={preparedPhotos.length === 0}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setCurrentTime(parseFloat(e.target.value));
                  }}
                />
                <span style={{ fontSize: 12, color: 'var(--muted)', minWidth: 42, textAlign: 'right' }}>
                  {currentTime.toFixed(1)}s
                </span>
              </div>
            )}

            {previewAudioSrc && <audio ref={audioRef} src={previewAudioSrc} preload="auto" />}

            <div className="desktop-export-wrap">
              <button
                type="button"
                className="btn btn-primary"
                disabled={preparedPhotos.length === 0 || isExporting}
                onClick={handleExport}
              >
                <Download size={16} />
                {isExporting
                  ? `Creating Video (${exportProgress?.percent || 0}%)...`
                  : 'Create & Download 25s Video'}
              </button>

              {isExporting && exportProgress && (
                <>
                  <div className="progress-wrap">
                    <div className="progress-fill" style={{ width: `${exportProgress.percent}%` }} />
                  </div>
                  <div className="status-note">
                    Processing frame {exportProgress.frame} of {exportProgress.totalFrames}
                  </div>
                </>
              )}

              {exportedUrl && !isExporting && (
                <a
                  className="btn btn-download"
                  href={exportedUrl}
                  download={`MemoryReel-25s-${FIXED_CONFIG.yearFrom}-${FIXED_CONFIG.yearTo}.mp4`}
                >
                  <Download size={16} /> Download MP4 Again
                </a>
              )}
            </div>

            {exportError && <div className="error-box">{exportError}</div>}
          </aside>

          {/* Optional Support Card right below Video Generate section */}
          <section className="card support-card">
            <div className="card-header" style={{ justifyContent: 'center', marginBottom: 10 }}>
              <h2 className="step-title">
                <Heart size={16} color="#ef4444" fill="#ef4444" /> Support Creator (Optional)
              </h2>
            </div>

            <p className="support-hindi">
              अगर वीडियो पसंद आया हो, तो आप अपनी मर्ज़ी से छोटा-सा सपोर्ट कर सकते हैं 🙏
            </p>

            <div className="support-qr-wrap">
              <img src="/images/support-qr-card.png" alt="UPI Support QR Code" />
            </div>

            <div className="tip-chips">
              {[2, 5, 10, 20, 50].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={`tip-chip ${tipAmount === amt ? 'active' : ''}`}
                  onClick={() => setTipAmount(amt)}
                >
                  ₹{amt}
                </button>
              ))}
            </div>

            <div className="support-actions">
              <a className="btn btn-primary support-upi-btn" style={{ marginTop: 0 }} href={UPI_LINK}>
                <ExternalLink size={15} /> Open UPI App (₹{tipAmount})
              </a>
              <button type="button" className="btn btn-secondary" onClick={handleCopyUpi}>
                {copiedUpi ? <Check size={14} color="#059669" /> : <Copy size={14} />}
                {copiedUpi ? 'Copied!' : 'Copy UPI ID'}
              </button>
              <a
                className="btn btn-secondary"
                style={{ textDecoration: 'none' }}
                href="/images/support-qr-card.png"
                download="MemoryReel-UPI-QR.png"
              >
                <Download size={14} /> Save QR
              </a>
            </div>

            <div className="upi-id-caption">UPI ID: {UPI_ID}</div>
          </section>
        </div>
      </div>

      {/* Sticky Thumb-Reach Action Bar for Mobile Phones */}
      <div className="mobile-sticky-bar">
        {isExporting ? (
          <div>
            <button type="button" className="btn btn-primary" disabled>
              <Download size={16} /> Creating Video ({exportProgress?.percent || 0}%)...
            </button>
            {exportProgress && (
              <div className="progress-wrap" style={{ marginTop: 8 }}>
                <div className="progress-fill" style={{ width: `${exportProgress.percent}%` }} />
              </div>
            )}
          </div>
        ) : exportedUrl ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={handleExport}>
              Re-create
            </button>
            <a
              className="btn btn-download"
              href={exportedUrl}
              download={`MemoryReel-25s-${FIXED_CONFIG.yearFrom}-${FIXED_CONFIG.yearTo}.mp4`}
            >
              <Download size={16} /> Save MP4
            </a>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={preparedPhotos.length === 0}
            onClick={handleExport}
          >
            <Download size={16} />
            {preparedPhotos.length === 0
              ? 'Upload Photos to Create Video'
              : `Create 25s Video (${preparedPhotos.length} photos)`}
          </button>
        )}
      </div>
    </div>
  );
}
