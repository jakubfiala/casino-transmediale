import React from 'react';
import { Link } from 'react-router';

// The wordmark, in the terminal face on the top strip; phones narrower than 400px get "Casino T.".
interface BrandMarkProps {
  showWordmark?: boolean;
  className?: string;
}

const BrandMark = ({ showWordmark = true, className = '' }: BrandMarkProps) => (
  <Link to='/markets' className={`inline-flex shrink-0 items-center gap-2.5 rounded-md ${className}`} aria-label='Casino Transmediale home'>
    {showWordmark && (
      <span className='text-[1.25rem] uppercase leading-none tracking-[0.02em] text-on-strip sm:text-[1.5rem]'>
        Casino<span className='hidden min-[400px]:inline'> Transmediale</span>
        <span className='min-[400px]:hidden'> T.</span>
      </span>
    )}
  </Link>
);

export default BrandMark;
