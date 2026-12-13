import React from 'react';

interface MelodicBrandMarkProps {
  className?: string;
}

export const MelodicBrandMark: React.FC<MelodicBrandMarkProps> = ({ className = 'w-9 h-9' }) => {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top crest piece */}
      <path
        d="M8 9.2C8 7.43269 9.43269 6 11.2 6H20.8C27.2 6 32.7 9.6 35.1 15.1C31.2 17.5 27.2 17.4 23.1 14.9C18.3 11.9 13.1 11.8 8 15.1V9.2Z"
        fill="currentColor"
      />
      {/* Middle flowing wave ribbon */}
      <path
        d="M8 18.8C13.1 15.5 18.3 15.6 23.1 18.6C27.4 21.3 31.6 21.3 36 18.5C36.1 19.3 36.2 20.1 36.2 21V22.5C32.1 25.1 27.6 25.1 23.1 22.3C18.3 19.3 13.1 19.2 8 22.5V18.8Z"
        fill="currentColor"
      />
      {/* Bottom crest piece */}
      <path
        d="M8 26.2C13.1 22.9 18.3 23.0 23.1 26.0C27.2 28.6 31.3 28.6 35.3 26.0C33.4 32.8 27.4 38 20.2 38H11.2C9.43269 38 8 36.5673 8 34.8V26.2Z"
        fill="currentColor"
      />
    </svg>
  );
};
