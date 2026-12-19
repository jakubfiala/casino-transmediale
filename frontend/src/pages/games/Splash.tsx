import { openLogin } from '../../components/modals/login/LoginModal';

// Shown at /games to logged-out visitors.
const Splash = () => (
  <div className='casino-splash'>
    <div className='casino-splash-grid' aria-hidden='true' />
    <div className='relative flex flex-col items-center gap-10 text-center'>
      <p className='font-mono text-sm uppercase tracking-[0.4em] text-[color:var(--casino-cyan)]'>
        Workstation ready<span className='casino-cursor'>_</span>
      </p>
      <h1 className='casino-title'>
        Casino
        <br />
        Transmediale
      </h1>
      <p className='max-w-md text-lg text-[color:var(--casino-muted)]'>Play with the money on your card. Sign in to pick a game.</p>
      <div className='flex flex-wrap justify-center gap-4'>
        {/* Will talk to the NFC card reader. */}
        <button type='button' className='casino-btn casino-btn-gold min-w-48 text-lg'>
          Scan your card
        </button>
        <button type='button' className='casino-btn min-w-48 text-lg' onClick={openLogin}>
          Sign in
        </button>
      </div>
    </div>
  </div>
);

export default Splash;
