import { useEffect, useRef } from 'react';
import { openLogin } from '../../components/modals/login/LoginModal';
import useMediaQuery from '../../hooks/useMediaQuery';
import { rippleLit } from './dither';

const FRAME_MS = 66;
// Cells along the longer side of the screen.
const CELLS = 112;

const draw = (canvas: HTMLCanvasElement, t: number) => {
  const ctx = canvas.getContext('2d');
  const cell = Math.max(canvas.clientWidth, canvas.clientHeight) / CELLS;
  if (!ctx || !cell) return;
  const w = Math.ceil(canvas.clientWidth / cell);
  const h = Math.ceil(canvas.clientHeight / cell);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Strip blue on message-line grey.
      image.data.set(rippleLit(x, y, w, h, t) ? [0, 0, 170, 255] : [170, 170, 170, 255], (y * w + x) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
};

const DitherWaves = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');

  useEffect(() => {
    const canvas = ref.current!;
    draw(canvas, 0);
    if (still) return undefined;
    let last = 0;
    let request = requestAnimationFrame(function frame(now) {
      if (now - last > FRAME_MS) {
        last = now;
        draw(canvas, now / 1000);
      }
      request = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(request);
  }, [still]);

  return <canvas ref={ref} className='absolute inset-0 h-full w-full object-cover [image-rendering:pixelated]' aria-hidden='true' />;
};

// Shown at /games to logged-out visitors.
const Splash = () => (
  <main className='relative grid min-h-dvh place-items-center overflow-hidden bg-msg p-6 text-on-strip'>
    <DitherWaves />
    <div className='relative flex flex-col items-center gap-8 text-center'>
      <p className='bg-strip px-3 py-0.5 uppercase'>
        Workstation ready<span className='casino-cursor' aria-hidden='true'>_</span>
      </p>
      <h1 className='casino-halo font-wide text-[min(6.5vw,6rem)] uppercase leading-[0.95]'>
        Casino
        <br />
        Transmediale
      </h1>
      <p className='casino-halo max-w-xl font-gothic text-[clamp(1.75rem,3vw,2.75rem)] leading-tight'>Play with the money on your card. Sign in to pick a game.</p>
      <div className='flex flex-wrap justify-center gap-6'>
        {/* Will talk to the NFC card reader. */}
        <button type='button' className='key-yes min-h-16 min-w-56 px-8 text-title-sm'>
          Scan your card
        </button>
        <button type='button' className='key-no min-h-16 min-w-56 px-8 text-title-sm' onClick={openLogin}>
          Sign in
        </button>
      </div>
    </div>
  </main>
);

export default Splash;
