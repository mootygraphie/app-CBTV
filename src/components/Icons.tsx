const P = (d: string, fill = false) => () => (
  <svg viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
export const IHome = P('M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z')
export const IHeart = P('M12 20.5s-8-4.6-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 6-8 10.6-8 10.6z')
export const IUser = P('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5')
export const IPlay = P('M8 5.5v13l11-6.5z', true)
export const ICal = P('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4')
export const IChat = P('M4 5h16v11H9l-5 4z')
export const IMic = P('M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3')
export const ICoffee = P('M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3')
export const IExpand = P('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')
export const IShrink = P('M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5')
export const IShare = P('M12 3v12M7 8l5-5 5 5M5 14v6h14v-6')
export const IBell = P('M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4')
export const IExt = P('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6')
export const IShield = P('M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z')
export const IVideos = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M7 3h10" /><path d="M10.5 10v6l5-3z" fill="currentColor" /></svg>
)
export const ILive = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2.4" fill="currentColor" /><path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6" /><path d="M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6" /></svg>
)
export const Brand = {
  web: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20zm0 2a8 8 0 1 1 0 16a8 8 0 1 1 0-16z|M3 11h18v2H3z|M12 2.5c-2.6 2.6-3.9 5.8-3.9 9.5s1.3 6.9 3.9 9.5c2.6-2.6 3.9-5.8 3.9-9.5S14.6 5.1 12 2.5zm0 3.2c1.2 1.8 1.9 3.9 1.9 6.3s-.7 4.5-1.9 6.3c-1.2-1.8-1.9-3.9-1.9-6.3s.7-4.5 1.9-6.3z',
  twitch: 'M4 3h16v11l-4 4h-4l-3 3v-3H4zm6 4v5h2V7zm5 0v5h2V7z',
  youtube: 'M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.6 2.6 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.6 2.6 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z',
  discord: 'M19.3 5.4A17 17 0 0 0 15 4l-.5 1a15.8 15.8 0 0 0-5 0L9 4a17 17 0 0 0-4.3 1.4C2 9.5 1.3 13.5 1.6 17.4A17.2 17.2 0 0 0 6.9 20l1.1-1.8a11 11 0 0 1-1.7-.8l.4-.3a12.3 12.3 0 0 0 10.6 0l.4.3-1.7.8L17.1 20a17.2 17.2 0 0 0 5.3-2.6c.4-4.6-.7-8.5-3.1-12zM8.5 15c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1zm7 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1z',
  kofi: 'M3 6h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zm14 1.5h1.5a3 3 0 0 1 0 6H17zM10 9.5c-1-1.2-3-.6-3 1 0 1.6 3 3.5 3 3.5s3-1.9 3-3.5c0-1.6-2-2.2-3-1z',
  x: 'M4 4h4l4.5 6.2L17.5 4H20l-6.4 7.6L20.5 20h-4l-4.9-6.6L5.9 20H3.5l6.8-8z',
  tiktok: 'M14 3h3a4 4 0 0 0 4 4v3a7 7 0 0 1-4-1.3V15a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3z',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm0 2a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm5 3.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm0 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM17.2 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
  soop: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-3 5.5h6v2H11v1h4v4H9v-2h4v-1H9z',
  battlenet: 'M12 2c1.5 2 2.3 4 2.5 6 3-.3 5.5.4 6.5 2-1.6-.8-3.6-1-5.9-.6.4 1.7.3 3.3-.3 4.8 2.5 1.5 4 3.4 4 5.2-1-1.5-2.7-2.7-4.9-3.4-.9 1.3-2.2 2.3-3.8 2.8.2 2.8-.6 5-2.1 5.9.6-1.7.6-3.7 0-5.8-1.6-.2-3.1-.8-4.3-1.9-2.4 1.5-4.8 2-6.4 1.3 1.7-.3 3.4-1.3 5-2.9-.8-1.3-1.2-2.9-1.1-4.5C2.6 9.7 1.2 7.8 1.4 6c.8 1.5 2.4 2.8 4.6 3.6.9-1.3 2.1-2.2 3.6-2.8C9.4 4.7 10.3 2.9 12 2z',
}
export const BrandIcon = ({ k }: { k: keyof typeof Brand }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{Brand[k].split('|').map((d, i) => <path key={i} d={d} fillRule="evenodd" />)}</svg>
export const IMenu = P('M4 7h16M4 12h16M4 17h16')
export const IClose = P('M6 6l12 12M18 6 6 18')
export const ITrophy = P('M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6')
export const IStar = P('M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z')
export const IGear = P('M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10.3 3h3.4l.5 2.4 1.7 1 2.3-.8 1.7 2.9-1.8 1.6v2l1.8 1.6-1.7 2.9-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-2.9L5.6 13v-2L3.8 9.4l1.7-2.9 2.3.8 1.7-1z')
export const ICheck = P('M5 12.5l4.5 4.5L19 7.5')
export const IGrid = P('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')
export const ILink = P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1')
export const IBellD = P('M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4')
