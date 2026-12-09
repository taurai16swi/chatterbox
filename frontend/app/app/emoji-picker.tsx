"use client";

import { useMemo, useState } from "react";

type EmojiGroup = { name: string; symbols: string };
type CustomEmojiOption = { id: string; name: string; image_url: string };
export type EmojiSelection =
  | { kind: "unicode"; emoji: string }
  | { kind: "custom"; id: string };

const emojiGroups: EmojiGroup[] = [
  {
    name: "Smileys",
    symbols: "😀 😃 😄 😁 😆 😅 😂 🤣 🥲 🥹 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 🙂‍↕️ 🙂‍↔️ 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🫣 🤗 🫡 🤔 🫢 🤭 🤫 🤥 😶 😶‍🌫️ 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 😵‍💫 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👹 👺 💀 ☠️ 💩 🤡 👻 👽 👾 🤖 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾",
  },
  {
    name: "People",
    symbols: "👋 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦿 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🧏 🙇 🤦 🤷 👮 🕵️ 💂 🥷 👷 🫅 🤴 👸 👳 👲 🧕 🤵 👰 🤰 🫃 🫄 🤱 👼 🎅 🤶 🧑‍🎄 🦸 🦹 🧙 🧚 🧛 🧜 🧝 🧞 🧟 💆 💇 🚶 🧍 🧎 🏃 💃 🕺 🕴️ 👯 🧖 🧗 🤺 🏇 ⛷️ 🏂 🏌️ 🏄 🚣 🏊 ⛹️ 🏋️ 🚴 🚵 🤸 🤼 🤽 🤾 🤹 🧘 🛀 🛌",
  },
  {
    name: "Animals & nature",
    symbols: "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🐣 🐥 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞 🐜 🪰 🪲 🪳 🦟 🦗 🕷️ 🕸️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦞 🦀 🪼 🪸 🐠 🐟 🐡 🐬 🦈 🐳 🐋 🐊 🐆 🐅 🦬 🦣 🦏 🦛 🐘 🦒 🦘 🐃 🐂 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🦮 🐕‍🦺 🐩 🐈 🐈‍⬛ 🪶 🐓 🦃 🦤 🦚 🦜 🪽 🦢 🪿 🦩 🕊️ 🐇 🦝 🦨 🦡 🦫 🦦 🦥 🐁 🐀 🐿️ 🦔 🐾 🌵 🎄 🌲 🌳 🌴 🪹 🪺 🌱 🌿 ☘️ 🍀 🎍 🪴 🎋 🍃 🍂 🍁 🪻 🌷 🌹 🥀 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌜 🌚 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌙 🌎 🌍 🌏 🪐 💫 ⭐ 🌟 ✨ ☄️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 🌪️ 🌫️ 🌈 ☔ 💧 💦 ☂️ ☀️ 🔥 🌊",
  },
  {
    name: "Food & drink",
    symbols: "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🫒 🧄 🧅 🥔 🍠 🫘 🥐 🥯 🍞 🥖 🥨 🧀 🥚 🍳 🧈 🥞 🧇 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🧆 🌮 🌯 🫔 🥗 🥘 🫕 🥫 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🦪 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯 🥛 🍼 ☕ 🫖 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾 🧊 🥄 🍴 🥣 🥡 🥢 🧂",
  },
  {
    name: "Travel & places",
    symbols: "🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🏍️ 🛵 🚲 🛴 🛹 🛼 🚏 🛣️ 🛤️ 🛢️ ⛽ 🛞 🚨 🚥 🚦 🛑 🚧 ⚓ 🛟 ⛵ 🛶 🚤 🛳️ ⛴️ 🛥️ 🚢 ✈️ 🛩️ 🛫 🛬 🪂 💺 🚁 🚟 🚠 🚡 🛰️ 🚀 🛸 🌍 🗺️ 🧭 🏔️ ⛰️ 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🏟️ 🏛️ 🏗️ 🧱 🪨 🪵 🛖 🏘️ 🏚️ 🏠 🏡 🏢 🏣 🏤 🏥 🏦 🏨 🏩 🏪 🏫 🏬 🏭 🏯 🏰 💒 🗼 🗽 ⛪ 🕌 🛕 🕍 ⛩️ 🕋 ⛲ ⛺ 🌁 🌃 🏙️ 🌄 🌅 🌆 🌇 🌉 ♨️ 🎠 🛝 🎡 🎢 💈 🎪",
  },
  {
    name: "Activities",
    symbols: "⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🏹 🎣 🥊 🥋 🥅 ⛳ 🪁 🛝 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🏋️ 🤼 🤸 ⛹️ 🤺 🏌️ 🏇 🧘 🏄 🏊 🚴 🚵 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🪗 🎸 🪕 🎻 🪇 🪈 🎲 ♟️ 🎯 🎳 🎮 🕹️ 🎰 🧩 🪄 🎴 🀄 🃏 🏏 🥍 🏹 🪃 🪅 🪩 🎊 🎉 🎆 🎇 🧨 🎐 🎑 🏮 🎍",
  },
  {
    name: "Objects",
    symbols: "⌚ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 🖲️ 🕹️ 💽 💾 💿 📀 🧮 🎥 🎞️ 📽️ 🎬 📺 📷 📸 📹 📼 🔍 🔎 🕯️ 💡 🔦 🏮 🪔 📔 📕 📖 📗 📘 📙 📚 📓 📒 📃 📜 📄 📰 🗞️ 📑 🔖 🏷️ 💰 🪙 💴 💵 💶 💷 💸 💳 🧾 💹 ✉️ 📧 📨 📩 📤 📥 📦 📫 📪 📬 📭 📮 🗳️ ✏️ ✒️ 🖋️ 🖊️ 🖌️ 🖍️ 📝 💼 📁 📂 🗂️ 📅 📆 🗒️ 🗓️ 📇 📈 📉 📊 📋 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗃️ 🗄️ 🗑️ 🔒 🔓 🔏 🔐 🔑 🗝️ 🔨 🪓 ⛏️ ⚒️ 🛠️ 🗡️ ⚔️ 💣 🪃 🏹 🛡️ 🪚 🔧 🪛 🔩 ⚙️ 🗜️ ⚖️ 🦯 🔗 ⛓️ 🪝 🧰 🧲 🪜 🧪 🧫 🧬 🔬 🔭 📡 💉 🩸 💊 🩹 🩺 🩻 🩼 🚪 🛏️ 🛋️ 🪑 🚽 🚿 🛁 🪠 🧻 🪣 🧼 🫧 🪥 🧽 🧴 🛎️ 🔔 🪇 🎁 🎀 🎈 🪄 🪅 🪆 🧸 🪡 🧵 🧶 🪢 👓 🕶️ 🥽 🥼 🦺 👔 👕 👖 🧣 🧤 🧥 🧦 👗 👘 🥻 🩱 🩲 🩳 👙 👚 👛 👜 👝 🎒 🩴 👞 👟 🥾 🥿 👠 👡 🩰 👢 👑 👒 🎩 🎓 🧢 🪖 📿 💎 💍 🪮",
  },
  {
    name: "Symbols",
    symbols: "❤️ 🧡 💛 💚 💙 🩵 💜 🖤 🩶 🤍 🤎 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ☮️ ✝️ ☪️ 🕉️ ☸️ ✡️ 🔯 🕎 ☯️ ☦️ 🛐 ⛎ ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ 🆔 ⚛️ 🉑 ☢️ ☣️ 📴 📳 🈶 🈚 🈸 🈺 🈷️ ✴️ 🆚 💮 🉐 ㊙️ ㊗️ 🈴 🈵 🈹 🈲 🅰️ 🅱️ 🆎 🅾️ 🆑 🅿️ 🆘 ❌ ⭕ 🛑 ⛔ 📛 🚫 💯 💢 ♨️ 🚷 🚯 🚳 🚱 🔞 📵 🚭 ❗ ❕ ❓ ❔ ‼️ ⁉️ 🔅 🔆 〽️ ⚠️ 🚸 🔱 ⚜️ 🔰 ♻️ ✅ 🈯 💹 ❇️ ✳️ ❎ 🌐 💠 Ⓜ️ 🌀 💤 🏧 🚾 🅿️ 🛗 🛄 🛃 🛂 🚹 🚺 🚻 🚼 🚮 🎦 📶 🈁 🔣 🔤 🔡 🔠 🆕 🆓 🆙 🆒 🆗 🆖 🆛 🆜 🆝 🆞 🆟 🔟 🔢 ▶️ ⏸️ ⏯️ ⏹️ ⏺️ ⏭️ ⏮️ ⏩ ⏪ 🔀 🔁 🔂 ◀️ 🔼 🔽 ⏫ ⏬ ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↙️ ↖️ ↕️ ↔️ 🔄 🔃 🔚 🔙 🔛 🔝 🔜 ☑️ ✔️ ✖️ ➕ ➖ ➗ ➰ ➿〰️ 💱 💲 ⚕️ ♾️ 🔘 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 🔺 🔻 🔸 🔹 🔶 🔷 🔳 🔲 ▪️ ▫️ ◾ ◽ ◼️ ◻️ ⬛ ⬜ 🔈 🔉 🔊 🔇 🔔 🔕 📣 📢 💬 💭 🗯️ ♠️ ♥️ ♦️ ♣️ 🃏 🎴",
  },
  {
    name: "Flags",
    symbols: "🏳️ 🏴 🏁 🚩 🏳️‍🌈 🏳️‍⚧️ 🇺🇳 🇺🇸 🇬🇧 🇨🇦 🇦🇺 🇳🇿 🇿🇲 🇿🇼 🇿🇦 🇳🇬 🇬🇭 🇰🇪 🇹🇿 🇺🇬 🇧🇼 🇲🇼 🇲🇿 🇦🇴 🇨🇩 🇨🇬 🇪🇹 🇪🇬 🇲🇦 🇮🇳 🇵🇰 🇧🇩 🇯🇵 🇨🇳 🇰🇷 🇹🇭 🇻🇳 🇸🇬 🇵🇭 🇮🇩 🇲🇾 🇸🇦 🇦🇪 🇶🇦 🇹🇷 🇮🇱 🇺🇦 🇷🇺 🇫🇷 🇩🇪 🇮🇹 🇪🇸 🇵🇹 🇳🇱 🇧🇪 🇨🇭 🇸🇪 🇳🇴 🇩🇰 🇫🇮 🇮🇪 🇬🇷 🇵🇱 🇧🇷 🇲🇽 🇦🇷 🇨🇴 🇨🇱 🇵🇪 🇯🇲 🇨🇺 🇭🇹 🇩🇴 🇵🇷 🇪🇺",
  },
];

const emojiKeywords: Record<string, string> = {
  "😀": "grinning happy smile face", "😃": "smile happy face", "😄": "smile happy laugh",
  "😁": "grin happy face", "😆": "laugh happy face", "😅": "sweat laugh nervous",
  "😂": "tears joy laugh funny", "🤣": "rolling floor laugh funny", "🥹": "touched grateful face",
  "😊": "smile happy blush", "😉": "wink", "😍": "heart eyes love", "🥰": "love hearts affection",
  "😘": "kiss love", "😎": "cool sunglasses", "🤩": "star struck excited", "🥳": "party celebrate",
  "😏": "smirk", "🥺": "pleading cute please", "😢": "sad cry", "😭": "cry sob sad",
  "😡": "angry mad", "🤬": "swearing angry", "🤔": "think wonder", "🤗": "hug",
  "🤫": "quiet shush", "🤭": "oops giggle", "🫡": "salute respect", "🤷": "shrug",
  "🤦": "facepalm", "👋": "wave hello goodbye", "👍": "thumbs up yes good", "👎": "thumbs down no bad",
  "👏": "clap applause", "🙌": "celebrate praise", "🫶": "heart hands love", "🙏": "pray please thanks",
  "💪": "strong muscle flex", "👀": "eyes look watch", "🧠": "brain smart think",
  "🐶": "dog puppy", "🐱": "cat kitten", "🦊": "fox", "🐼": "panda", "🦄": "unicorn magic",
  "🦋": "butterfly", "🌈": "rainbow", "🌹": "rose flower", "🌻": "sunflower", "🌙": "moon night",
  "⭐": "star", "☀️": "sun sunny", "🔥": "fire hot lit", "🌊": "wave ocean",
  "🍕": "pizza", "🍔": "burger hamburger", "🍟": "fries chips", "🍰": "cake dessert",
  "🎂": "birthday cake", "🍩": "donut doughnut", "🍫": "chocolate", "🍓": "strawberry fruit",
  "🍉": "watermelon fruit", "🍎": "apple fruit", "☕": "coffee tea", "🍵": "tea drink",
  "🍺": "beer drink", "🍷": "wine drink", "🚗": "car drive", "✈️": "plane travel flight",
  "🚀": "rocket launch space", "🏠": "house home", "🏖️": "beach vacation", "🎉": "party celebrate",
  "🎊": "confetti party", "🎁": "gift present", "🎈": "balloon", "🎵": "music note",
  "🎤": "microphone sing karaoke", "🎧": "headphones music", "⚽": "soccer football",
  "🏀": "basketball", "🏆": "trophy win", "🎮": "video game gaming", "📷": "camera photo",
  "📱": "phone mobile", "💻": "computer laptop", "💡": "idea light bulb", "📚": "books reading study",
  "💰": "money cash", "✅": "check yes done", "❌": "cross no wrong", "❤️": "red heart love",
  "🧡": "orange heart love", "💛": "yellow heart love", "💚": "green heart love",
  "💙": "blue heart love", "🩵": "light blue heart love", "💜": "purple heart love",
  "🖤": "black heart love", "🤍": "white heart love", "💔": "broken heart heartbreak",
  "💯": "hundred perfect score", "✨": "sparkles shine magic", "💤": "sleep zzz tired",
};

const seenEmoji = new Set<string>();
const allEmojiOptions = emojiGroups.flatMap((group) =>
  group.symbols.split(/\s+/u)
    .filter((emoji) => {
      if (!emoji || seenEmoji.has(emoji)) return false;
      seenEmoji.add(emoji);
      return true;
    })
    .map((emoji) => ({ emoji, category: group.name })),
);
export const standardEmojiCount = allEmojiOptions.length;

export function EmojiPicker({
  customEmojis,
  purpose = "emoji",
  onSelect,
  onClose,
  onCreateCustomEmoji,
}: {
  customEmojis: CustomEmojiOption[];
  purpose?: "emoji" | "sticker";
  onSelect: (selection: EmojiSelection) => void;
  onClose: () => void;
  onCreateCustomEmoji: () => void;
}) {
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const filteredEmojis = useMemo(() => allEmojiOptions.filter((option) => {
    const matchesCategory = category === "All" || option.category === category;
    const matchesSearch = !query ||
      option.emoji.includes(query) ||
      option.category.toLocaleLowerCase().includes(query) ||
      (emojiKeywords[option.emoji] ?? "").includes(query);
    return matchesCategory && matchesSearch;
  }), [category, query]);
  const filteredCustomEmojis = customEmojis.filter((emoji) =>
    !query || emoji.name.toLocaleLowerCase().includes(query),
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#201A4B]/50 p-3 sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="emoji-picker-title" className="flex max-h-[min(88vh,760px)] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white text-[#201A4B] shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-[#EEEAFB] px-5 py-4 sm:px-6">
          <div>
            <h2 id="emoji-picker-title" className="text-xl font-bold">{purpose === "sticker" ? "Choose a sticker" : "Choose an emoji"}</h2>
            <p className="mt-1 text-xs text-[#8A84A6]">{purpose === "sticker" ? "Send an emoji or one of your custom stickers." : `${standardEmojiCount.toLocaleString()} standard emojis${customEmojis.length ? ` · ${customEmojis.length} custom` : ""}`}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close emoji picker" className="rounded-lg px-3 py-2 text-lg text-[#746E92] hover:bg-[#F3F1FC]">×</button>
        </header>
        <div className="px-4 pt-4 sm:px-5">
          <label className="sr-only" htmlFor="emoji-search">Search emojis</label>
          <input id="emoji-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search emoji or category" className="w-full rounded-xl border border-[#E5E1F4] bg-[#FCFBFF] px-4 py-3 text-sm outline-none focus:border-[#796FE0]" />
        </div>
        <nav aria-label="Emoji categories" className="mt-3 flex gap-1 overflow-x-auto px-4 pb-2 sm:px-5">
          {["All", ...emojiGroups.map((group) => group.name), "Custom"].map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} aria-pressed={category === item} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition ${category === item ? "bg-[#EEEAFE] text-[#5143C9]" : "text-[#746E92] hover:bg-[#F7F6FD]"}`}>
              {item}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-5">
          {category === "Custom" ? (
            <div className="grid grid-cols-7 gap-1 sm:grid-cols-9">
              {filteredCustomEmojis.map((emoji) => (
                <button key={emoji.id} type="button" title={`:${emoji.name}:`} aria-label={`Select custom emoji ${emoji.name}`} onClick={() => onSelect({ kind: "custom", id: emoji.id })} className="flex aspect-square items-center justify-center rounded-xl p-2 hover:bg-[#F0EEFF]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Custom emoji assets are small and stored in Supabase. */}
                  <img src={emoji.image_url} alt="" className="h-8 w-8 object-contain" />
                </button>
              ))}
              {filteredCustomEmojis.length === 0 && <p className="col-span-full py-8 text-center text-sm text-[#8A84A6]">{customEmojis.length ? "No custom emojis match that search." : "No custom emojis yet."}</p>}
              <button type="button" onClick={onCreateCustomEmoji} className="col-span-full mt-3 rounded-xl border border-dashed border-[#CFC8F5] px-4 py-3 text-sm font-semibold text-[#5143C9] hover:bg-[#F8F7FF]">＋ Create a custom emoji</button>
            </div>
          ) : (
            <div className="grid grid-cols-8 gap-1 sm:grid-cols-10">
              {filteredEmojis.map(({ emoji, category: emojiCategory }, index) => (
                <button key={`${emojiCategory}-${emoji}-${index}`} type="button" title={`${emojiKeywords[emoji] ?? emojiCategory} ${emoji}`} aria-label={`Select ${emojiKeywords[emoji] ?? emojiCategory} emoji ${emoji}`} onClick={() => onSelect({ kind: "unicode", emoji })} className="flex aspect-square items-center justify-center rounded-xl text-2xl hover:bg-[#F0EEFF] focus-visible:outline-2 focus-visible:outline-[#796FE0]">
                  {emoji}
                </button>
              ))}
              {filteredEmojis.length === 0 && <p className="col-span-full py-8 text-center text-sm text-[#8A84A6]">No emojis match that search.</p>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
