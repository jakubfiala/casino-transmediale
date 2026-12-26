import { useEffect, useRef } from 'react';
import html from './doom.html?raw';
import './doom.css';

const Doom = () => {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    // Stand in for the input the iframe swallowed, so the host's idle logout sees it.
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow) window.dispatchEvent(new Event('pointermove'));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // No allow-same-origin: js-dos.com's scripts must not reach the player's session.
  return <iframe ref={frame} className='doom-frame' title='DOOM' srcDoc={html} sandbox='allow-scripts allow-pointer-lock' />;
};

export default Doom;
