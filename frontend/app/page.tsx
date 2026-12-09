import Image from "next/image";
import Link from "next/link";

function Icon({ name, className = "h-5 w-5" }: { name: "chat" | "phone" | "feed" | "people" | "profile" | "heart" | "arrow"; className?: string }) {
  const paths = {
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.8 8.8 0 0 1-3.7-.8L4 20l1.2-3.7A7.1 7.1 0 0 1 4 12.5 7.5 7.5 0 0 1 12 5a7.5 7.5 0 0 1 8 6.5Z" /><path d="M8.5 12h7M8.5 15h4.5" /></>,
    phone: <><path d="M5 4h3l2 4-2 1.5a14 14 0 0 0 6.5 6.5L16 14l4 2v3c0 1-1 2-2 2C10 21 3 14 3 6c0-1 1-2 2-2Z" /></>,
    feed: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h4" /></>,
    people: <><path d="M16 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 4 18.5V20" /><circle cx="10" cy="7" r="3.5" /><path d="M17 4.2a3.5 3.5 0 0 1 0 6.7M19 14a4.2 4.2 0 0 1 2 3.6V20" /></>,
    profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
    heart: <><path d="M20.8 8.7c0 4.6-8.8 10-8.8 10s-8.8-5.4-8.8-10A4.6 4.6 0 0 1 12 6.2a4.6 4.6 0 0 1 8.8 2.5Z" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  };
  return <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

const features = [
  { icon: "chat" as const, title: "Chats that keep up", copy: "Message one to one or in groups, share photos and contacts, and see when messages are delivered or read." },
  { icon: "phone" as const, title: "Audio and video calls", copy: "Call friends from a conversation, stay connected face to face, and find past calls in your call history." },
  { icon: "feed" as const, title: "A feed for campus life", copy: "Post photos and short videos, discover what people are sharing, and save the moments you want to keep." },
  { icon: "heart" as const, title: "Stories and reactions", copy: "Share a status for 24 hours, react to moments, and choose who can see what you post." },
  { icon: "profile" as const, title: "Profiles that feel like you", copy: "Set up your profile, add links, and help friends find you with your ChatterTag." },
  { icon: "people" as const, title: "Your people, your circle", copy: "Follow friends, manage contact requests, and make group conversations for study sessions or weekend plans." },
];

const faqs = [
  ["What is Chatterbox?", "Chatterbox is a social app for campus life: talk with friends, make group plans, share moments, and keep up with the people around you."],
  ["Do I need to join a waitlist?", "No. Chatterbox is live. Open the app to sign in or create an account."],
  ["Can I make audio and video calls?", "Yes. Start an audio or video call from a conversation. Your browser or device may ask for microphone and camera access."],
  ["Can I choose who sees my posts and status?", "Yes. Posts and stories include audience choices, and you can manage who sees your updates from the app."],
  ["Can I use Chatterbox on my phone?", "Yes. Chatterbox works in a mobile browser as well as on tablets and computers. Add it to your home screen for quick access."],
];

function ChatAppPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[760px]">
      <div className="absolute -right-3 top-8 z-10 hidden items-center gap-3 rounded-2xl border border-white bg-white px-4 py-3 shadow-xl sm:flex lg:-right-6">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#ECE8FF] text-[#5845D3]"><Icon name="phone" className="h-4 w-4" /></span>
        <span><b className="block text-xs text-[#242038]">Ready when you are</b><small className="mt-0.5 block text-[10px] text-[#7E7892]">Calls inside your chats</small></span>
      </div>
      <div className="rounded-[30px] border border-[#332F45] bg-[#101513] p-2.5 shadow-[0_28px_90px_rgba(39,30,93,0.22)] sm:rounded-[34px] sm:p-3">
        <div className="flex h-10 items-center justify-between rounded-t-[22px] border-b border-white/[0.07] px-3 sm:px-4">
          <div className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#F47C76]" /><i className="h-2 w-2 rounded-full bg-[#F4C45D]" /><i className="h-2 w-2 rounded-full bg-[#66C99C]" /></div>
          <span className="text-[10px] font-medium tracking-[0.12em] text-[#74807C]">CHATTERBOX</span><span className="h-5 w-12 rounded-full bg-white/[0.05]" />
        </div>
        <div className="hidden min-h-[405px] overflow-hidden rounded-b-[23px] sm:grid sm:grid-cols-[56px_180px_minmax(0,1fr)] lg:grid-cols-[62px_198px_minmax(0,1fr)]">
          <aside className="flex flex-col items-center gap-4 border-r border-white/[0.06] bg-[#131a18] py-4">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#6C5AE8] text-sm font-bold text-white">c</span>
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#242b29] text-[#BFB5FF]"><Icon name="chat" className="h-4 w-4" /></span>
            <span className="grid h-8 w-8 place-items-center rounded-xl text-[#71807A]"><Icon name="feed" className="h-4 w-4" /></span>
            <span className="grid h-8 w-8 place-items-center rounded-xl text-[#71807A]"><Icon name="phone" className="h-4 w-4" /></span>
            <span className="mt-auto grid h-8 w-8 place-items-center rounded-full bg-[#D8B39A] text-[10px] font-bold text-[#46352D]">M</span>
          </aside>
          <aside className="border-r border-white/[0.06] bg-[#151c1a] p-3">
            <div className="flex items-center justify-between"><span className="text-sm font-bold text-[#F1F4F2]">Messages</span><span className="grid h-6 w-6 place-items-center rounded-lg bg-[#282f2d] text-xs text-[#BFC7C3]">＋</span></div>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#202725] px-2.5 py-2 text-[10px] text-[#86928D]"><span>⌕</span><span>Search chats</span></div>
            <div className="mt-4 flex gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-[#F2CDA7] text-[10px] font-bold text-[#633F2B]">A</span><span className="grid h-8 w-8 place-items-center rounded-full bg-[#C4B9FF] text-[10px] font-bold text-[#4434A4]">J</span><span className="grid h-8 w-8 place-items-center rounded-full bg-[#A6D8C1] text-[10px] font-bold text-[#245B43]">K</span></div>
            <div className="mt-4 space-y-1">
              <div className="flex items-center gap-2 rounded-xl bg-[#282e2c] p-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#C9B9E7] text-[10px] font-bold text-[#4D3F65]">CC</span><span className="min-w-0 flex-1"><b className="block truncate text-[10px] text-white">Campus Crew</b><small className="mt-1 block truncate text-[9px] text-[#98A39F]">Amina: see you at 4</small></span><small className="text-[8px] text-[#86918D]">2m</small></div>
              <div className="flex items-center gap-2 rounded-xl p-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#E8C69A] text-[10px] font-bold text-[#71512C]">JM</span><span className="min-w-0 flex-1"><b className="block truncate text-[10px] text-[#D7DEDA]">Jordan M.</b><small className="mt-1 block truncate text-[9px] text-[#7F8A85]">Sent a photo</small></span></div>
              <div className="flex items-center gap-2 rounded-xl p-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#ABD8C3] text-[10px] font-bold text-[#315E4C]">ST</span><span className="min-w-0 flex-1"><b className="block truncate text-[10px] text-[#D7DEDA]">Study group</b><small className="mt-1 block truncate text-[9px] text-[#7F8A85]">I’ll bring notes</small></span></div>
            </div>
          </aside>
          <div className="flex min-w-0 flex-col bg-[#111715]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3"><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-[#C9B9E7] text-[10px] font-bold text-[#4D3F65]">CC</span><span><b className="block text-[11px] text-[#F0F3F1]">Campus Crew</b><small className="text-[9px] text-[#8B9792]">4 people · 2 online</small></span></div><div className="flex gap-1.5"><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#242b29] text-[#B7C0BC]"><Icon name="phone" className="h-3.5 w-3.5" /></span><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#242b29] text-xs text-[#B7C0BC]">◉</span></div></div>
            <div className="flex flex-1 flex-col justify-end gap-3 px-4 py-4"><p className="self-center rounded-full bg-white/[0.05] px-3 py-1 text-[8px] text-[#77827E]">Today · 3:42 PM</p><div className="max-w-[82%]"><small className="mb-1 ml-1 block text-[8px] text-[#92A09A]">Amina</small><p className="rounded-2xl rounded-tl-md bg-[#252d2a] px-3 py-2 text-[10px] leading-4 text-[#E5EAE7]">Anyone heading to the library after class?</p></div><p className="max-w-[82%] self-end rounded-2xl rounded-tr-md bg-[#6555D9] px-3 py-2 text-[10px] leading-4 text-white">I’m in. Meet you there at 4? <small className="ml-1 text-white/65">✓✓</small></p><div className="max-w-[82%]"><small className="mb-1 ml-1 block text-[8px] text-[#92A09A]">Maya</small><p className="rounded-2xl rounded-tl-md bg-[#252d2a] px-3 py-2 text-[10px] leading-4 text-[#E5EAE7]">Perfect — I’ll bring my notes 📚</p></div><small className="ml-1 text-[8px] text-[#9D91FF]">Amina is typing…</small></div>
            <div className="m-3 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-[#1d2422] px-3 py-2.5"><span className="text-base text-[#8B9691]">＋</span><span className="flex-1 text-[9px] text-[#79847F]">Write a message…</span><span className="text-sm text-[#B0A5FF]">☺</span><span className="grid h-6 w-6 place-items-center rounded-lg bg-[#6555D9] text-[10px] text-white">↑</span></div>
          </div>
        </div>
        <div className="rounded-b-[23px] bg-[#111715] p-4 sm:hidden">
          <div className="flex items-center gap-3 border-b border-white/[0.07] pb-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#C9B9E7] text-[11px] font-bold text-[#4D3F65]">CC</span><span className="flex-1"><b className="block text-xs text-white">Campus Crew</b><small className="text-[10px] text-[#8B9792]">4 people · 2 online</small></span><Icon name="phone" className="h-4 w-4 text-[#C7BDFF]" /></div>
          <div className="flex min-h-[210px] flex-col justify-end gap-3 py-4"><p className="max-w-[82%] rounded-2xl rounded-tl-md bg-[#252d2a] px-3 py-2.5 text-xs leading-5 text-[#E5EAE7]">Anyone heading to the library after class?</p><p className="max-w-[82%] self-end rounded-2xl rounded-tr-md bg-[#6555D9] px-3 py-2.5 text-xs leading-5 text-white">I’m in. Meet you there at 4? <small className="text-white/65">✓✓</small></p><p className="max-w-[82%] rounded-2xl rounded-tl-md bg-[#252d2a] px-3 py-2.5 text-xs leading-5 text-[#E5EAE7]">Perfect — I’ll bring my notes 📚</p></div>
          <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-[#1d2422] px-3 py-3"><span className="text-base text-[#8B9691]">＋</span><span className="flex-1 text-xs text-[#79847F]">Write a message…</span><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#6555D9] text-xs text-white">↑</span></div>
        </div>
      </div>
      <p className="mt-4 text-center text-[10px] font-medium tracking-[0.12em] text-[#8C879F]">A SNEAK PEEK AT THE CHATTERBOX APP</p>
    </div>
  );
}

function ProductScreens() {
  return (
    <div className="mt-9 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <article className="rounded-[28px] border border-white/[0.08] bg-[#1a201d] p-3 sm:p-4">
        <div className="rounded-[22px] border border-white/10 bg-[#151c1a] p-3 text-white">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-3"><b className="text-xs">Campus feed</b><span className="rounded-full bg-[#2b3330] px-2.5 py-1 text-[9px] text-[#B7C1BC]">For you</span></div>
          <div className="mt-3 flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-[#EBC6A1] text-[10px] font-bold text-[#714C30]">AM</span><span><b className="block text-[10px]">Amina M.</b><small className="text-[8px] text-[#84908A]">@amina · 18 min ago</small></span></div>
          <div className="relative mt-3 aspect-[4/3] overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_70%_26%,rgba(250,216,151,0.95)_0%,transparent_18%),radial-gradient(ellipse_at_25%_82%,rgba(85,155,123,0.9)_0%,transparent_32%),linear-gradient(135deg,#7e62ba_0%,#e89e7a_46%,#4a7a68_100%)]"><div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#16201c]/75 to-transparent" /><div className="absolute bottom-4 left-4"><small className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/75">A day on campus</small><p className="mt-1 text-lg font-bold">Between classes ✨</p></div></div>
          <div className="flex items-center gap-3 pt-3 text-[9px] text-[#AAB4AF]"><span className="flex items-center gap-1.5 text-[#E6A6B9]"><Icon name="heart" className="h-3.5 w-3.5" /> 28</span><span>12 comments</span><span className="ml-auto">Save</span></div>
        </div>
        <div className="px-2 pb-1 pt-4"><h3 className="text-sm font-bold">Feed & reels</h3><p className="mt-1 text-xs leading-5 text-[#9CA6A1]">Moments, clips, and campus life from your circle.</p></div>
      </article>
      <article className="rounded-[28px] border border-white/[0.08] bg-[#1a201d] p-3 sm:p-4">
        <div className="rounded-[22px] border border-white/10 bg-[#151c1a] p-4 text-white">
          <div className="flex items-center gap-3"><span className="grid h-[58px] w-[58px] place-items-center rounded-full bg-gradient-to-br from-[#e9bb91] to-[#8b65b5] text-lg font-bold ring-2 ring-[#7b69ec] ring-offset-2 ring-offset-[#151c1a]">M</span><span><b className="block text-sm">Maya L.</b><small className="mt-1 block text-[9px] text-[#A19AFF]">@mayal</small><small className="mt-1 block text-[9px] text-[#7F8B86]">Campus life, one moment at a time</small></span></div>
          <div className="my-4 grid grid-cols-3 rounded-xl bg-[#1d2522] py-3 text-center"><div><b className="block text-xs">18</b><small className="text-[8px] text-[#82908A]">posts</small></div><div><b className="block text-xs">428</b><small className="text-[8px] text-[#82908A]">followers</small></div><div><b className="block text-xs">216</b><small className="text-[8px] text-[#82908A]">following</small></div></div>
          <div className="flex gap-2"><span className="flex-1 rounded-lg bg-[#6656DC] py-2 text-center text-[9px] font-bold">Following</span><span className="flex-1 rounded-lg border border-white/10 py-2 text-center text-[9px] font-semibold">Message</span></div>
          <div className="mt-4 grid grid-cols-3 gap-1.5"><span className="aspect-square rounded-lg bg-[linear-gradient(145deg,#d98467,#6b5a8e)]" /><span className="aspect-square rounded-lg bg-[linear-gradient(145deg,#f2cb8c,#bc7e69)]" /><span className="aspect-square rounded-lg bg-[linear-gradient(145deg,#7e9d82,#d8bd8b)]" /></div>
        </div>
        <div className="px-2 pb-1 pt-4"><h3 className="text-sm font-bold">Your profile</h3><p className="mt-1 text-xs leading-5 text-[#9CA6A1]">A home for your ChatterTag, connections, and posts.</p></div>
      </article>
      <article className="rounded-[28px] border border-white/[0.08] bg-[#1a201d] p-3 sm:p-4 md:col-span-2 xl:col-span-1">
        <div className="rounded-[22px] border border-white/10 bg-[#151c1a] p-3 text-white">
          <div className="flex items-center justify-between px-1 pb-3"><b className="text-xs">Video call</b><span className="flex items-center gap-1.5 text-[9px] text-[#91D2AF]"><span className="h-1.5 w-1.5 rounded-full bg-[#65CA8E]" /> Connected</span></div>
          <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_22%_30%,rgba(178,142,224,0.75),transparent_30%),radial-gradient(circle_at_78%_75%,rgba(91,160,132,0.75),transparent_35%),linear-gradient(135deg,#303939,#4a4649)]"><span className="grid h-20 w-20 place-items-center rounded-full border border-white/25 bg-white/15 text-2xl font-bold shadow-lg backdrop-blur">J</span><span className="absolute bottom-3 left-3 rounded-lg bg-black/35 px-2.5 py-1.5 text-[9px] font-semibold">Jordan M.</span><span className="absolute right-3 top-3 grid h-14 w-11 place-items-center rounded-xl border border-white/20 bg-[#d5ac9f] text-sm font-bold text-[#543e3d] shadow-lg">M</span></div>
          <div className="mt-3 flex items-center justify-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#27302d] text-xs">⌁</span><span className="grid h-9 w-9 place-items-center rounded-full bg-[#27302d] text-xs">◉</span><span className="grid h-9 w-9 place-items-center rounded-full bg-[#E25768] text-sm">☎</span><span className="grid h-9 w-9 place-items-center rounded-full bg-[#27302d] text-xs">•••</span></div>
        </div>
        <div className="px-2 pb-1 pt-4"><h3 className="text-sm font-bold">Audio & video calls</h3><p className="mt-1 text-xs leading-5 text-[#9CA6A1]">Start a call from your conversation and find it in your call history.</p></div>
      </article>
    </div>
  );
}

export default function HomePage() {
  return (
    <main id="home" className="min-h-screen overflow-hidden bg-[#F8F7FF] text-[#211D33]">
      <header className="sticky top-0 z-50 border-b border-[#E9E6F4] bg-[#FBFAFF]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" aria-label="Chatterbox home" className="inline-flex shrink-0 items-center"><Image src="/brand/chatterbox-logo.svg" alt="Chatterbox" width={190} height={64} priority className="h-auto w-[145px] sm:w-[175px]" /></Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-7 md:flex"><a href="#home" className="text-sm font-semibold text-[#5E4BD6]">Home</a><a href="#about" className="text-sm font-medium text-[#625D72] transition hover:text-[#5E4BD6]">About</a><a href="#features" className="text-sm font-medium text-[#625D72] transition hover:text-[#5E4BD6]">Features</a><a href="#faq" className="text-sm font-medium text-[#625D72] transition hover:text-[#5E4BD6]">FAQ</a></nav>
          <div className="hidden items-center gap-2 md:flex"><Link href="/login" className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#5142BD] transition hover:bg-[#F0EDFF]">Sign in</Link><Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-[#5B4BDB] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(91,75,219,0.24)] transition hover:bg-[#4C3CC7]">Open Chatterbox <Icon name="arrow" className="h-4 w-4" /></Link></div>
          <details className="group relative md:hidden"><summary aria-label="Open navigation menu" className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-xl border border-[#E8E5F2] bg-white text-[#312B46] [&::-webkit-details-marker]:hidden"><svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg></summary><nav aria-label="Mobile navigation" className="absolute right-0 top-14 z-50 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-[#E8E5F2] bg-white p-3 shadow-[0_18px_55px_rgba(40,31,91,0.16)]"><a href="#home" className="block rounded-xl px-3 py-3 text-sm font-semibold text-[#5B4BDB]">Home</a><a href="#about" className="block rounded-xl px-3 py-3 text-sm font-medium text-[#514D61] hover:bg-[#F8F7FF]">About</a><a href="#features" className="block rounded-xl px-3 py-3 text-sm font-medium text-[#514D61] hover:bg-[#F8F7FF]">Features</a><a href="#faq" className="block rounded-xl px-3 py-3 text-sm font-medium text-[#514D61] hover:bg-[#F8F7FF]">FAQ</a><Link href="/login" className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-[#5B4BDB] px-4 py-3 text-sm font-semibold text-white">Open Chatterbox <Icon name="arrow" className="h-4 w-4" /></Link></nav></details>
        </div>
      </header>

      <section aria-labelledby="hero-title" className="relative px-4 pb-20 pt-12 sm:px-6 sm:pb-24 sm:pt-16 lg:px-8 lg:pb-28 lg:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-0 h-[28rem] w-[28rem] rounded-full bg-[#DAD4FF]/40 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[0.86fr_1.14fr] lg:gap-8">
          <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#E4DFFF] bg-white/80 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.13em] text-[#5948CC] shadow-sm"><span className="h-2 w-2 rounded-full bg-[#6F5DE6]" /> Made for life around campus</p>
            <h1 id="hero-title" className="mt-6 text-[clamp(2.75rem,6.1vw,5.6rem)] font-bold leading-[0.99] tracking-[-0.065em] text-[#211D33]">Your campus life, <span className="text-[#6551DB]">all in one place.</span></h1>
            <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-[#6E697F] sm:text-lg sm:leading-8 lg:mx-0">Find your people, keep the group chat moving, share what’s happening, and call the friends who make campus feel like home.</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start"><Link href="/login" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#5B4BDB] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_28px_rgba(91,75,219,0.25)] transition hover:-translate-y-0.5 hover:bg-[#4C3CC7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4BDB] focus-visible:ring-offset-2">Open Chatterbox <Icon name="arrow" className="h-4 w-4" /></Link><a href="#features" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#E1DEEC] bg-white/75 px-5 py-3 text-sm font-bold text-[#403B52] transition hover:border-[#C8BFFF] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4BDB] focus-visible:ring-offset-2">Explore the features</a></div>
            <div className="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#827D91] lg:justify-start"><span className="inline-flex items-center gap-1.5"><Icon name="chat" className="h-3.5 w-3.5 text-[#6958DF]" /> Chats</span><span className="inline-flex items-center gap-1.5"><Icon name="feed" className="h-3.5 w-3.5 text-[#6958DF]" /> Feed & stories</span><span className="inline-flex items-center gap-1.5"><Icon name="phone" className="h-3.5 w-3.5 text-[#6958DF]" /> Audio & video</span></div>
          </div>
          <div className="min-w-0 lg:pl-4"><ChatAppPreview /></div>
        </div>
      </section>

      <section id="about" aria-labelledby="about-title" className="scroll-mt-24 border-y border-[#E9E6F2] bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="mx-auto grid max-w-7xl gap-9 lg:grid-cols-[0.8fr_1.2fr] lg:items-end lg:gap-20"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6655D7]">About Chatterbox</p><h2 id="about-title" className="mt-4 max-w-xl text-3xl font-bold leading-tight tracking-[-0.045em] text-[#211D33] sm:text-4xl lg:text-5xl">Campus feels closer when everyone has a place to connect.</h2></div><div className="max-w-2xl"><p className="text-base leading-7 text-[#6E697F] sm:text-lg sm:leading-8">Chatterbox brings the everyday campus conversation together. Catch up in private chats, make plans in group conversations, share the moments between classes, and stay in touch wherever the day takes you.</p><div className="mt-7 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl bg-[#F7F6FC] p-4"><b className="text-sm text-[#2D2840]">Find your people</b><p className="mt-1.5 text-xs leading-5 text-[#7D788C]">Connect with ChatterTags, contacts, and follows.</p></div><div className="rounded-2xl bg-[#F7F6FC] p-4"><b className="text-sm text-[#2D2840]">Share the moment</b><p className="mt-1.5 text-xs leading-5 text-[#7D788C]">Post, react, and share a status with your circle.</p></div><div className="rounded-2xl bg-[#F7F6FC] p-4"><b className="text-sm text-[#2D2840]">Stay in the loop</b><p className="mt-1.5 text-xs leading-5 text-[#7D788C]">Keep chats, updates, and calls close at hand.</p></div></div></div></div>
      </section>

      <section aria-labelledby="screens-title" className="bg-[#121614] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-7xl"><div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#B3A9FF]">Inside Chatterbox</p><h2 id="screens-title" className="mt-4 text-3xl font-bold tracking-[-0.045em] sm:text-4xl lg:text-5xl">The screens that bring it together.</h2></div><p className="max-w-md text-sm leading-6 text-[#A5AEA9]">A closer look at the spaces for chatting, sharing, meeting up, and keeping your profile yours.</p></div><ProductScreens /></div>
      </section>

      <section id="features" aria-labelledby="features-title" className="scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-7xl"><div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6655D7]">Made for everyday connection</p><h2 id="features-title" className="mt-4 text-3xl font-bold tracking-[-0.045em] text-[#211D33] sm:text-4xl lg:text-5xl">Everything you need to stay close.</h2><p className="mt-4 text-sm leading-6 text-[#777286] sm:text-base">From the quick check-in to the plans that bring everyone together.</p></div><div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{features.map((feature, index) => <article key={feature.title} className="group rounded-[24px] border border-[#E9E6F2] bg-white p-6 shadow-[0_8px_30px_rgba(42,35,83,0.035)] transition hover:-translate-y-1 hover:border-[#D3CCFF] hover:shadow-[0_18px_45px_rgba(42,35,83,0.09)] sm:p-7"><span className={index % 3 === 0 ? "grid h-12 w-12 place-items-center rounded-2xl bg-[#EEEAFE] text-[#5B4BDB]" : index % 3 === 1 ? "grid h-12 w-12 place-items-center rounded-2xl bg-[#E8F4EF] text-[#32745A]" : "grid h-12 w-12 place-items-center rounded-2xl bg-[#FFF0E7] text-[#A85B35]"}><Icon name={feature.icon} className="h-5 w-5" /></span><h3 className="mt-5 text-lg font-bold tracking-[-0.025em] text-[#29253B]">{feature.title}</h3><p className="mt-2 text-sm leading-6 text-[#777286]">{feature.copy}</p></article>)}</div></div>
      </section>

      <section className="px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8"><div className="relative mx-auto flex max-w-7xl flex-col items-start gap-7 overflow-hidden rounded-[32px] bg-[#6655D9] px-6 py-10 text-white sm:px-10 sm:py-12 lg:flex-row lg:items-center lg:justify-between lg:px-14 lg:py-14"><div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-28 h-80 w-80 rounded-full border-[48px] border-white/[0.08]" /><div className="relative max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">No waitlist. Chatterbox is live.</p><h2 className="mt-3 text-3xl font-bold tracking-[-0.045em] sm:text-4xl">Your next conversation is waiting.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-white/75">Sign in or create an account to find your people and get the conversation started.</p></div><Link href="/login" className="relative inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#4939C6] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#F6F4FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#6655D9]">Open Chatterbox <Icon name="arrow" className="h-4 w-4" /></Link></div></section>

      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24 border-t border-[#E9E6F2] bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24"><div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6655D7]">FAQ</p><h2 id="faq-title" className="mt-4 text-3xl font-bold tracking-[-0.045em] text-[#211D33] sm:text-4xl">A few things to know.</h2><p className="mt-4 max-w-sm text-sm leading-6 text-[#777286]">Still have a question? Open Chatterbox and get started.</p><Link href="/login" className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#5847D0] hover:text-[#3929B2]">Go to Chatterbox <Icon name="arrow" className="h-4 w-4" /></Link></div><div className="divide-y divide-[#ECEAF2]">{faqs.map(([question, answer], index) => <details key={question} className="group py-5" open={index === 0}><summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-sm font-bold text-[#302B41] marker:content-none [&::-webkit-details-marker]:hidden sm:text-base">{question}<span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F4F2FB] text-lg leading-none text-[#5B4BDB] transition group-open:rotate-45">+</span></summary><p className="max-w-2xl pr-10 pt-3 text-sm leading-6 text-[#777286]">{answer}</p></details>)}</div></div></section>

      <footer className="bg-[#121614] px-4 py-8 text-white sm:px-6 lg:px-8"><div className="mx-auto flex max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between"><Link href="/" aria-label="Chatterbox home" className="inline-flex items-center rounded-lg bg-white px-3 py-1.5"><Image src="/brand/chatterbox-logo.svg" alt="Chatterbox" width={150} height={50} className="h-auto w-[132px]" /></Link><nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#B3BCB7]"><a href="#home" className="hover:text-white">Home</a><a href="#about" className="hover:text-white">About</a><a href="#features" className="hover:text-white">Features</a><a href="#faq" className="hover:text-white">FAQ</a></nav><Link href="/login" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#BDB4FF] hover:text-white">Open the app <Icon name="arrow" className="h-3.5 w-3.5" /></Link></div><div className="mx-auto mt-6 max-w-7xl border-t border-white/10 pt-5 text-[10px] text-[#7F8984]">© Chatterbox. Conversations that stay close.</div></footer>
    </main>
  );
}
