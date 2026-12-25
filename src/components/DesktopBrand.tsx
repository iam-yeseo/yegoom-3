/** The arcade's name beside the app column, on a window wide enough for it.
 * It belongs to the window and not to a screen: whatever comes and goes in the
 * column (src/passage.ts), this stands still. A screen that covers the window
 * with a column of its own (the escape room's front page) shows it again. */
export function DesktopBrand() {
  return <aside className="desktop-brand" aria-hidden="true">
    <span className="wordmark">
      예굼방 아케이드<span>3</span>
    </span>
    <p>
      조금 더 가까워지는
      <br />
      우리만의 작은 놀이터.
    </p>
    <div className="brand-dots">
      <i />
      <i />
      <i />
    </div>
  </aside>;
}
