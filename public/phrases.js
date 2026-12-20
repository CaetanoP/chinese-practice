// Phrases to practice. Add new ones here: zh (simplified), en (meaning), group.
// Pinyin is generated automatically.

// Your name, used in the phrases below. To use your own, create public/me.js (git-ignored):
//   window.ME_NAME = { surname: "Li", given: "Ming" };
const MY = Object.assign({ surname: "Silva", given: "Lucas" }, window.ME_NAME);
const PHRASES = [
  { group: "Greeting", zh: "你好！", en: "Hello!" },
  { group: "Greeting", zh: "你好吗？", en: "How are you?" },

  { group: "Surname", zh: "你贵姓？", en: "What's your surname? (polite)" },
  { group: "Surname", zh: "你姓什么？", en: "What's your surname? (casual)" },
  { group: "Surname", zh: `我姓 ${MY.surname}。`, en: `My surname is ${MY.surname}.` },
  { group: "Surname", zh: "你姓李吗？", en: "Is your surname Li?" },
  { group: "Surname", zh: "我不姓李。", en: "My surname isn't Li." },

  { group: "Nationality", zh: "你是美国人吗？", en: "Are you American?" },
  { group: "Nationality", zh: "我是美国人。", en: "I'm American." },
  { group: "Nationality", zh: "我不是美国人。", en: "I'm not American." },
  { group: "Nationality", zh: "我是巴西人。", en: "I'm Brazilian." },
  { group: "Nationality", zh: "我不是美国人，我是巴西人。", en: "I'm not American, I'm Brazilian." },

  { group: "Name", zh: "你叫什么名字？", en: "What's your name?" },
  { group: "Name", zh: `我叫 ${MY.given}。`, en: `My name is ${MY.given}.` },

  { group: "Doubts", zh: `我姓 ${MY.surname}，叫 ${MY.given}。`, en: `My surname is ${MY.surname}, my name is ${MY.given}.` },
  { group: "Doubts", zh: `我是 ${MY.given}。`, en: `I'm ${MY.given}.` },
  { group: "Doubts", zh: `你好，我是 ${MY.given}。`, en: `Hi, I'm ${MY.given}.` },
];

// Notes shown at the top of a topic: questions that came up while studying, with the answer.
const NOTES = {
  Doubts: [
    {
      q: "姓, 叫 or 是: which one do I use to say my name?",
      a: `<ul>
        <li><b>姓 (xìng)</b>: only your <b>surname</b>. 我姓 ${MY.surname}. = "My surname is ${MY.surname}."</li>
        <li><b>叫 (jiào)</b>: your <b>full or given name</b>. 我叫 ${MY.given}. = "My name is ${MY.given}."</li>
        <li><b>是 (shì)</b>: just "I am". 我是 ${MY.given}. = "I'm ${MY.given}."</li>
      </ul>
      <p><b>Can I use 是 for everything?</b> Pretty much: 我是 ${MY.given} is always understood.
      But <b>我叫 ${MY.given}</b> is the most natural way to introduce yourself to someone new, and <b>是</b> fits best
      when you're pointing yourself out: answering the phone, or "Hi, I'm the one who emailed you."</p>`,
    },
  ],
};

// Dialogue challenge: the teacher asks (spoken aloud), you answer.
// Any answer in `answers` counts. Latin names (like your name) aren't scored.
const DIALOGUE = [
  { q: "你好！", qen: "Hello!", answers: ["你好！"] },
  { q: "你贵姓？", qen: "What's your surname?", answers: [`我姓 ${MY.surname}。`] },
  { q: "你姓李吗？", qen: "Is your surname Li?", answers: ["我不姓李。"] },
  { q: "你叫什么名字？", qen: "What's your name?", answers: [`我叫 ${MY.given}。`] },
  { q: "你是美国人吗？", qen: "Are you American?", answers: ["我不是美国人，我是巴西人。"] },
];

// Role-play: you answer about yourself (`me`). The lists below are what the teacher may wrongly guess
// ("你姓李吗？", "你叫王明吗？", "你是法国人吗？"); every question has exactly one correct answer.
const ROLEPLAY = {
  me: { surname: MY.surname, given: MY.given, land: { zh: "巴西", en: "Brazilian", flag: "🇧🇷" } },
  surnames: [
    { zh: "李", en: "Li" }, { zh: "王", en: "Wang" }, { zh: "张", en: "Zhang" },
    { zh: "陈", en: "Chen" }, { zh: "刘", en: "Liu" },
  ],
  given: [{ zh: "明", en: "Ming" }, { zh: "华", en: "Hua" }, { zh: "文", en: "Wen" }, { zh: "静", en: "Jing" }],
  countries: [
    { zh: "美国", en: "American", flag: "🇺🇸" }, { zh: "巴西", en: "Brazilian", flag: "🇧🇷" },
    { zh: "中国", en: "Chinese", flag: "🇨🇳" }, { zh: "英国", en: "British", flag: "🇬🇧" },
    { zh: "法国", en: "French", flag: "🇫🇷" }, { zh: "德国", en: "German", flag: "🇩🇪" },
  ],
};
