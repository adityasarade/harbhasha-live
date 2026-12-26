const paths = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M6 5h4v14H6zM14 5h4v14h-4z" fill="currentColor" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />,
  mic: <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  redo: <path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4" />,
  text: <path d="M5 7h14M5 12h14M5 17h8" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />,
  silent: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  back: <path d="M11 6 5 12l6 6M19 6l-6 6 6 6" />,
  forward: <path d="m13 6 6 6-6 6M5 6l6 6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  key: <path d="M11.5 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11.5 12H21M17.5 12v3.5M21 12v3" />,
  tune: <path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

export function Icon({ name, className = "size-5" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`flex-none ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths[name]}
    </svg>
  );
}
