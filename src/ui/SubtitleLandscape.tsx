/** A quiet picture of our own behind the made-up line: sky, hills, water. */
export default function SubtitleLandscape() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sub-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f87a6" />
          <stop offset="1" stopColor="#e6cfae" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#sub-sky)" />
      <circle cx="232" cy="74" r="15" fill="#f8e9c8" />
      <path d="M0 116 58 78l42 28 46-44 62 52 40-22 72 30v78H0z" fill="#8a7f86" />
      <path d="M0 138c52-24 92-26 140-6 60 24 118-20 180-6v74H0z" fill="#5c5b55" />
      <path d="M0 162c70-20 150 10 210 0s84-10 110-4v42H0z" fill="#3c3f38" />
    </svg>
  );
}
