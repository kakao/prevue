// KMP 표식은 JetBrains 공식 아이콘의 모양 그대로이고 색은 공식 단색판(--art-kmp)만 쓴다(D-134).
const glyph = {
  file: <path d="M4 2h5.5L12 4.5V14H4z" />,
  kmp: <><path d="M7 13H2.5V1.5h5L10 4V7" /><path className="mk-kmp" fill="currentColor" stroke="none" transform="translate(7.2 7.2) scale(.18333)"
    d="M0 22.5629V0.0835311L22.4794 22.5629H0ZM0 25.4372V48H0.0572568L22.6201 25.4372H0ZM25.9906 22.0094L48 0H3.98128L25.9906 22.0094ZM26.0193 26.1028L4.1221 48H47.9164L26.0193 26.1028Z" /></>,
};

export function FileIcon({ shared }: { shared: boolean }) {
  return <svg className="rt-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{glyph[shared ? 'kmp' : 'file']}</svg>;
}

export function AllIcon() {
  return <svg className="rt-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z" /></svg>;
}

export function OpenIcon() {
  return <svg className="rt-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3.25 3.25" /></svg>;
}
