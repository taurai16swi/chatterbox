const paths = {
  chats: <><path d="M20.2 11.5a7.3 7.3 0 0 1-7.3 7.3H6l-3.1 2.1.8-4.1A7.3 7.3 0 1 1 20.2 11.5Z" /><path d="M8 10h7M8 13.5h4" /></>,
  status: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /><path d="M12 2v2M22 12h-2M12 22v-2M2 12h2" /></>,
  people: <><path d="M16 20v-1.4a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20" /><circle cx="9.5" cy="7" r="3.5" /><path d="M17 4.2a3.5 3.5 0 0 1 0 6.8M21 20v-1.4a4 4 0 0 0-3-3.9" /></>,
  requests: <><path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h13A2.5 2.5 0 0 1 21 5.5v9a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.3a2.5 2.5 0 0 1-3-2.2Z" /><path d="M8 9h8M8 12.5h5" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.2" /><path d="m15.4 15.4 4.1 4.1" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  settings: <><path d="M4 7h8M16 7h4M4 17h4M12 17h8" /><circle cx="14" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  back: <><path d="m14.5 5-7 7 7 7" /><path d="M8 12h12" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  send: <><path d="m21 3-7.2 18-3.9-7.9L2 9.2Z" /><path d="M21 3 9.9 13.1" /></>,
  download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M5 17v3h14v-3" /></>,
  archive: <><path d="M3 5h18v4H3z" /><path d="M5 9v11h14V9M9 13h6" /></>,
  unarchive: <><path d="M3 5h18v4H3z" /><path d="M5 9v11h14V9M12 16v-6m0 0-3 3m3-3 3 3" /></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 22h4" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  feed: <><path d="M5 3h11l4 4v14H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M16 3v5h5M7 12h10M7 16h7" /></>,
  channels: <><path d="M4 4.5h16v15H4z" /><path d="M8 8h8M8 11.5h8M8 15h4" /><circle cx="6" cy="8" r=".4" fill="currentColor" /><circle cx="6" cy="11.5" r=".4" fill="currentColor" /><circle cx="6" cy="15" r=".4" fill="currentColor" /></>,
  sparkles: <><path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16ZM5 2l.7 2.3L8 5l-2.3.7L5 8l-.7-2.3L2 5l2.3-.7L5 2Z" /></>,
  edit: <><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5Z" /><path d="m13.8 6.7 3.5 3.5" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
  mic: <><rect x="9" y="2.5" width="6" height="12" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7" /></>,
  chevron: <><path d="m6 9 6 6 6-6" /></>,
  video: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
  phone: <><path d="M7 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2a14 14 0 0 1-6-6l2-2Z" /></>,
  more: <><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></>,
  group: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1.5A4.5 4.5 0 0 1 7.5 14h3a4.5 4.5 0 0 1 4.5 4.5V20M16 5.3a3 3 0 0 1 0 5.8M17 14h1.5a3.5 3.5 0 0 1 3.5 3.5V20" /></>,
} as const;

export type ChatIconName = keyof typeof paths;

export function ChatIcon({
  name,
  size = 20,
  className,
}: {
  name: ChatIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}
