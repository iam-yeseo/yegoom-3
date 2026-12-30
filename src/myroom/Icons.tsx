const paths = {
  guestbook: 'M8 18 4 21l.8-5A8.5 8.5 0 0 1 3 11c0-4.4 4-8 9-8s9 3.6 9 8-4 8-9 8c-1.4 0-2.8-.3-4-1Z',
  back: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  close: 'm6 6 12 12M18 6 6 18',
  undo: 'M8 4 3.5 8.5 8 13M4 8.5h10a5.5 5.5 0 0 1 0 11h-4',
  redo: 'm16 4 4.5 4.5L16 13M20 8.5H10a5.5 5.5 0 0 0 0 11h4',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  drawers: 'M5 4.5h14A1.5 1.5 0 0 1 20.5 6v11a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V6A1.5 1.5 0 0 1 5 4.5ZM3.5 11.5h17M11 8h2M11 15h2M7 18.5V20.5M17 18.5V20.5',
  home: 'M4 11l8-7 8 7v8a2 2 0 0 1-2 2h-3v-6H9v6H6a2 2 0 0 1-2-2z',
  person: 'M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM4.5 20c1.4-3.6 4.6-5 7.5-5s6.1 1.4 7.5 5',
  chart: 'M4 19h16M5 14l4-4 4 3 6-7M15 6h4v4',
  picture: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3.5 17l5-5 4 4 3-3 5 4M16 9h.01',
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}
