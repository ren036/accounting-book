import { useId } from 'react'

// The book cover and the miniature swatches share a scene. Each instance
// inherits its own landscape colours from the nearest palette.
export function LedgerLandscape() {
  const fir = useId()
  const tree = useId()
  return (
    <svg className="ledger-landscape" viewBox="0 0 260 142" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <g id={fir}>
          <path d="M0 1v-28" stroke="#665839" strokeWidth="1.4"/>
          <path d="m0-35-5.2 15 2.6-1.6-5.2 12 3.6-2-5.6 9.8L0-4l9 2.3L4-12l3.9 2.4-5.4-12 2.5 1.4Z" fill="currentColor"/>
          <path d="M0-32v28l8 2L3-12l4 1-5-11 3 2Z" fill="#343e32" opacity=".17"/>
        </g>
        <g id={tree}>
          <path d="M0 0v-31" stroke="#665839" strokeWidth="1.7"/>
          <path d="M-.2-45C-6-44-11-20-9-12-7-5 6-4 8-12c2-8-3-33-8.2-33" fill="currentColor"/>
          <path d="M0-4v-30m0 17-5-7m5 2 4-6" stroke="#514936" strokeWidth="1" opacity=".6"/>
        </g>
      </defs>
      <g>
        <circle cx="166" cy="44" r="29" fill="var(--sun)" opacity=".18" />
        <g className="night-stars" fill="#ffe4a6">
          <path d="m135 13 1.4 4.5L141 19l-4.6 1.5L135 25l-1.5-4.5L129 19l4.5-1.5Zm67-5 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>
          <circle cx="121" cy="35" r="1.5"/><circle cx="223" cy="20" r="1.5"/>
          <circle cx="175" cy="11" r="1.2"/><circle cx="99" cy="14" r="1.4"/>
        </g>
        <circle cx="166" cy="44" r="22" fill="var(--sun)"/>
        <g stroke="var(--forest)" strokeWidth="1.5" strokeLinecap="round">
          <path d="M89 37q5-1 8 3 1-5 7-6m-30 13q4-1 6 2 1-4 5-5m23-19q3-1 5 2 1-4 5-5"/>
        </g>
        <path fill="#fff9e6" opacity=".9" d="M126 53q4-6 11-4 6-9 15-4 6-1 8 5l19 2Zm63-15q3-5 9-4 6-8 15-4 3-1 8 4l12 2Z"/>
        <path fill="var(--haze)" d="M0 105Q35 87 58 91c29 4 48-30 75-31 22-2 28 17 60 12 34-5 52-22 67-21v91H0Z"/>
        <path fill="var(--hills)" d="M0 112Q33 85 87 85c28 0 39 9 76 0 40-11 68-40 97-35v92H0Z"/>
        <path fill="var(--slope)" d="M45 130q95-28 129-37 45-9 86-30v79H45Z"/>
        <path fill="var(--fields)" d="M0 132Q69 75 145 91q46 9 115 32v20H0Z"/>
        <path fill="var(--grass)" d="M0 127q103-46 218-15l42 30H0Z"/>
        <g color="var(--forest)">
          <use href={`#${fir}`} transform="translate(153 95) scale(.77)"/>
          <use href={`#${fir}`} transform="translate(145 95) scale(.51)"/>
          <use href={`#${fir}`} transform="translate(203 91) scale(.8)"/>
          <use href={`#${fir}`} transform="translate(211 92) scale(1.08)"/>
        </g>
        <path fill="#fdf0cd" d="m163 82 10-13 12 13v17h-22z"/>
        <path fill="#daba85" d="M185 82h16v17h-16z"/>
        <path fill="#97543c" d="M191 66h4v12h-4Z"/>
        <path fill="var(--roof)" d="m160 83 12-16h21l12 16h-21l-11-13-10 13z"/>
        <path d="M170 99V88h6v11m13-12h4v6h-4zm7 0h3v6h-3zm-25-8h4v4h-4z" fill="#695039"/>
        <path fill="#fff1c9" d="M174 98c-56 8 9 13-11 20-16 6-66 8-94 24h76c8-10 42-14 38-24-1-8-58-10-6-20Z"/>
        <path fill="var(--slope)" d="M0 142q72-46 146-28 18 4 12 6-25 6-48 22Z"/>
        <path fill="var(--trees)" d="M130 143q55-43 130-45v45Z"/>
        <use href={`#${tree}`} color="var(--roof)" transform="translate(135 108) scale(.78)"/>
        <use href={`#${tree}`} color="var(--forest)" transform="translate(222 111) scale(1.22)"/>
        <use href={`#${tree}`} color="var(--grass)" transform="translate(234 111) scale(.84)"/>
        <use href={`#${fir}`} color="var(--forest)" transform="translate(251 110) scale(1.87)"/>
        <path d="M89 141q32-14 58-16m29 14q42-20 84-16m-59-6 10-3m-1-4 18-4m-130 8-24 5" stroke="#fff0cb" strokeWidth="1.8" strokeLinecap="round" opacity=".65"/>
        <path d="M167 142q19-12 34-11 4-10 17-8 10-11 19-6 13-12 23-9v34Z" fill="var(--forest)"/>
        <g stroke="#797052" strokeWidth="1.6"><path d="m78 116 47-9m-44 14-1-11m13 8-1-11m13 9-1-12m13 9-1-10"/></g>
        <path d="M226 142q0-17-10-21m10 15 10-11m8 17-2-13" stroke="var(--fields)" strokeWidth="1.8"/>
        <path fill="var(--sun)" d="M225 134q-11-1-13-7 8-2 13 7m4-2q3-10 10-9-1 7-10 9m-5-3q-9-5-8-11 7 1 8 11"/>
      </g>
    </svg>
  )
}
