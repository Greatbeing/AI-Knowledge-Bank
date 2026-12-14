/**
 * Decorative particle field shared by the homepage and the vault pages.
 *
 * The animation is purely ornamental: it pauses while the tab is hidden and
 * renders a single static frame when the visitor prefers reduced motion.
 * Keeping it in one module avoids two drifting copies of the same loop.
 */
const PALETTE = ['#0f9f8e', '#2563eb', '#d3912c', '#d96a43', '#6d5bd0'];
const MIN_PARTICLES = 42;
const MAX_PARTICLES = 110;
const AREA_PER_PARTICLE = 16000;
const MAX_DPR = 2;
const LINK_DISTANCE = 150;
const POINTER_DISTANCE = 210;

export function particleCount(width, height) {
  const area = Math.max(0, Number(width) * Number(height));
  return Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, Math.floor(area / AREA_PER_PARTICLE)));
}

function createParticles(width, height) {
  const palette = PALETTE;
  return Array.from({ length: particleCount(width, height) }, (_, index) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.28,
    vy: (Math.random() - 0.5) * 0.28,
    size: Math.random() * 2.1 + 0.8,
    color: palette[index % palette.length]
  }));
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * Start the particle field on `canvas`.
 * @returns {() => void} a stop function that cancels any pending frame.
 */
export function startNetworkCanvas(canvas, options = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  if (!canvas || typeof canvas.getContext !== 'function') return () => {};
  if (typeof requestAnimationFrame !== 'function') return () => {};

  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const reducedMotion = options.reducedMotion ?? prefersReducedMotion();
  const pointer = { x: null, y: null };
  let particles = [];
  let width = 0;
  let height = 0;
  let frame = null;
  let stopped = false;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    particles = createParticles(width, height);
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    particles.forEach((particle, index) => {
      particle.x += particle.vx;
      particle.y += particle.vy;

      if (particle.x < -20) particle.x = width + 20;
      if (particle.x > width + 20) particle.x = -20;
      if (particle.y < -20) particle.y = height + 20;
      if (particle.y > height + 20) particle.y = -20;

      for (let next = index + 1; next < particles.length; next += 1) {
        const other = particles[next];
        const dx = particle.x - other.x;
        const dy = particle.y - other.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < LINK_DISTANCE) {
          const opacity = (1 - distance / LINK_DISTANCE) * 0.18;
          ctx.strokeStyle = `rgba(17, 24, 39, ${opacity})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(particle.x, particle.y);
          ctx.lineTo(other.x, other.y);
          ctx.stroke();
        }
      }

      if (pointer.x !== null) {
        const dx = particle.x - pointer.x;
        const dy = particle.y - pointer.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < POINTER_DISTANCE) {
          const opacity = (1 - distance / POINTER_DISTANCE) * 0.35;
          ctx.strokeStyle = `rgba(15, 159, 142, ${opacity})`;
          ctx.beginPath();
          ctx.moveTo(particle.x, particle.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 0.62;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function loop() {
    draw();
    frame = requestAnimationFrame(loop);
  }

  function start() {
    if (stopped || reducedMotion || frame !== null) return;
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }

  function onVisibilityChange() {
    if (document.hidden) stop();
    else start();
  }

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  window.addEventListener('pointerleave', () => {
    pointer.x = null;
    pointer.y = null;
  });
  document.addEventListener('visibilitychange', onVisibilityChange);

  resize();
  if (reducedMotion) draw();
  else start();

  return () => {
    stopped = true;
    stop();
  };
}
