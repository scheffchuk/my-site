const PINYIN_BOUNDARIES: readonly (readonly [string, string])[] = [
  ["a", "阿"],
  ["ai", "哎"],
  ["an", "安"],
  ["ang", "肮"],
  ["ao", "凹"],
  ["ba", "八"],
  ["bai", "掰"],
  ["ban", "班"],
  ["bang", "邦"],
  ["bao", "包"],
  ["bei", "杯"],
  ["ben", "奔"],
  ["beng", "崩"],
  ["bi", "逼"],
  ["bian", "边"],
  ["biao", "标"],
  ["bie", "憋"],
  ["bin", "宾"],
  ["bing", "冰"],
  ["bo", "波"],
  ["bu", "逋"],
  ["ca", "擦"],
  ["cai", "猜"],
  ["can", "餐"],
  ["cang", "仓"],
  ["cao", "操"],
  ["ce", "册"],
  ["cen", "岑"],
  ["ceng", "曾"],
  ["cha", "叉"],
  ["chai", "拆"],
  ["chan", "搀"],
  ["chang", "昌"],
  ["chao", "超"],
  ["che", "车"],
  ["chen", "尘"],
  ["cheng", "称"],
  ["chi", "吃"],
  ["chong", "充"],
  ["chou", "抽"],
  ["chu", "出"],
  ["chuai", "揣"],
  ["chuan", "川"],
  ["chuang", "窗"],
  ["chui", "吹"],
  ["chun", "春"],
  ["chuo", "戳"],
  ["ci", "疵"],
  ["cong", "匆"],
  ["cou", "凑"],
  ["cu", "粗"],
  ["cuan", "蹿"],
  ["cui", "催"],
  ["cun", "村"],
  ["cuo", "搓"],
  ["da", "搭"],
  ["dai", "呆"],
  ["dan", "丹"],
  ["dang", "当"],
  ["dao", "刀"],
  ["de", "嘚"],
  ["deng", "登"],
  ["di", "低"],
  ["dia", "嗲"],
  ["dian", "颠"],
  ["diao", "雕"],
  ["die", "爹"],
  ["ding", "丁"],
  ["diu", "丢"],
  ["dong", "东"],
  ["dou", "兜"],
  ["du", "督"],
  ["duan", "端"],
  ["dui", "堆"],
  ["dun", "吨"],
  ["duo", "多"],
  ["e", "婀"],
  ["ei", "诶"],
  ["en", "恩"],
  ["er", "儿"],
  ["fa", "发"],
  ["fan", "帆"],
  ["fang", "方"],
  ["fei", "飞"],
  ["fen", "分"],
  ["feng", "风"],
  ["fo", "坲"],
  ["fou", "缶"],
  ["fu", "夫"],
  ["ga", "嘎"],
  ["gai", "该"],
  ["gan", "甘"],
  ["gang", "刚"],
  ["gao", "高"],
  ["ge", "哥"],
  ["gei", "给"],
  ["gen", "根"],
  ["geng", "耕"],
  ["gong", "工"],
  ["gou", "勾"],
  ["gu", "姑"],
  ["gua", "瓜"],
  ["guai", "乖"],
  ["guan", "关"],
  ["guang", "光"],
  ["gui", "归"],
  ["gun", "滚"],
  ["guo", "锅"],
  ["ha", "哈"],
  ["hai", "嗨"],
  ["han", "鼾"],
  ["hang", "夯"],
  ["hao", "蒿"],
  ["he", "喝"],
  ["hei", "黑"],
  ["hen", "痕"],
  ["heng", "哼"],
  ["hong", "轰"],
  ["hou", "齁"],
  ["hu", "呼"],
  ["hua", "花"],
  ["huai", "怀"],
  ["huan", "欢"],
  ["huang", "荒"],
  ["hui", "灰"],
  ["hun", "昏"],
  ["huo", "豁"],
  ["ji", "机"],
  ["jia", "家"],
  ["jian", "间"],
  ["jiang", "江"],
  ["jiao", "交"],
  ["jie", "阶"],
  ["jin", "斤"],
  ["jing", "京"],
  ["jiong", "扃"],
  ["jiu", "究"],
  ["ju", "居"],
  ["juan", "捐"],
  ["jue", "撅"],
  ["jun", "军"],
  ["ka", "咖"],
  ["kai", "开"],
  ["kan", "刊"],
  ["kang", "康"],
  ["kao", "考"],
  ["ke", "科"],
  ["ken", "肯"],
  ["keng", "坑"],
  ["kong", "空"],
  ["kou", "抠"],
  ["ku", "枯"],
  ["kua", "夸"],
  ["kuai", "蒯"],
  ["kuan", "宽"],
  ["kuang", "筐"],
  ["kui", "亏"],
  ["kun", "昆"],
  ["kuo", "阔"],
  ["la", "拉"],
  ["lai", "来"],
  ["lan", "兰"],
  ["lang", "啷"],
  ["lao", "捞"],
  ["le", "乐"],
  ["lei", "雷"],
  ["leng", "棱"],
  ["li", "哩"],
  ["lia", "俩"],
  ["lian", "连"],
  ["liang", "良"],
  ["liao", "撩"],
  ["lie", "咧"],
  ["lin", "林"],
  ["ling", "灵"],
  ["liu", "溜"],
  ["long", "龙"],
  ["lou", "楼"],
  ["lu", "撸"],
  ["lv", "驴"],
  ["luan", "挛"],
  ["lue", "略"],
  ["lun", "抡"],
  ["luo", "啰"],
  ["ma", "妈"],
  ["mai", "埋"],
  ["man", "蛮"],
  ["mang", "忙"],
  ["mao", "猫"],
  ["me", "么"],
  ["mei", "眉"],
  ["men", "门"],
  ["meng", "蒙"],
  ["mi", "咪"],
  ["mian", "眠"],
  ["miao", "喵"],
  ["mie", "咩"],
  ["min", "民"],
  ["ming", "明"],
  ["miu", "谬"],
  ["mo", "摸"],
  ["mou", "谋"],
  ["mu", "母"],
  ["na", "拿"],
  ["nai", "乃"],
  ["nan", "囡"],
  ["nang", "囔"],
  ["nao", "挠"],
  ["ne", "讷"],
  ["nei", "馁"],
  ["nen", "嫩"],
  ["neng", "能"],
  ["ni", "妮"],
  ["nian", "拈"],
  ["niang", "娘"],
  ["niao", "鸟"],
  ["nie", "捏"],
  ["nin", "您"],
  ["ning", "宁"],
  ["niu", "妞"],
  ["nong", "农"],
  ["nu", "奴"],
  ["nv", "女"],
  ["nuan", "暖"],
  ["nue", "虐"],
  ["nuo", "挪"],
  ["o", "哦"],
  ["ou", "欧"],
  ["pa", "趴"],
  ["pai", "拍"],
  ["pan", "潘"],
  ["pang", "乓"],
  ["pao", "抛"],
  ["pei", "胚"],
  ["pen", "喷"],
  ["peng", "烹"],
  ["pi", "批"],
  ["pian", "偏"],
  ["piao", "飘"],
  ["pie", "撇"],
  ["pin", "拼"],
  ["ping", "乒"],
  ["po", "坡"],
  ["pou", "剖"],
  ["pu", "扑"],
  ["qi", "七"],
  ["qia", "掐"],
  ["qian", "千"],
  ["qiang", "枪"],
  ["qiao", "敲"],
  ["qie", "切"],
  ["qin", "亲"],
  ["qing", "青"],
  ["qiong", "穷"],
  ["qiu", "秋"],
  ["qu", "区"],
  ["quan", "圈"],
  ["que", "缺"],
  ["qun", "群"],
  ["ran", "然"],
  ["rang", "瓤"],
  ["rao", "饶"],
  ["re", "惹"],
  ["ren", "人"],
  ["reng", "扔"],
  ["ri", "日"],
  ["rong", "容"],
  ["rou", "柔"],
  ["ru", "如"],
  ["ruan", "软"],
  ["rui", "蕊"],
  ["run", "润"],
  ["ruo", "弱"],
  ["sa", "撒"],
  ["sai", "腮"],
  ["san", "三"],
  ["sang", "桑"],
  ["sao", "骚"],
  ["se", "色"],
  ["sen", "森"],
  ["seng", "僧"],
  ["sha", "沙"],
  ["shai", "筛"],
  ["shan", "山"],
  ["shang", "商"],
  ["shao", "烧"],
  ["she", "奢"],
  ["shei", "谁"],
  ["shen", "申"],
  ["sheng", "生"],
  ["shi", "诗"],
  ["shou", "收"],
  ["shu", "书"],
  ["shua", "刷"],
  ["shuai", "摔"],
  ["shuan", "栓"],
  ["shuang", "双"],
  ["shui", "水"],
  ["shun", "吮"],
  ["shuo", "说"],
  ["si", "丝"],
  ["song", "松"],
  ["sou", "搜"],
  ["su", "苏"],
  ["suan", "酸"],
  ["sui", "虽"],
  ["sun", "孙"],
  ["suo", "缩"],
  ["ta", "他"],
  ["tai", "胎"],
  ["tan", "贪"],
  ["tang", "汤"],
  ["tao", "涛"],
  ["te", "特"],
  ["teng", "疼"],
  ["ti", "梯"],
  ["tian", "天"],
  ["tiao", "挑"],
  ["tie", "贴"],
  ["ting", "厅"],
  ["tong", "通"],
  ["tou", "偷"],
  ["tu", "突"],
  ["tuan", "湍"],
  ["tui", "推"],
  ["tun", "吞"],
  ["tuo", "托"],
  ["wa", "挖"],
  ["wai", "歪"],
  ["wan", "弯"],
  ["wang", "汪"],
  ["wei", "威"],
  ["wen", "温"],
  ["weng", "翁"],
  ["wo", "窝"],
  ["wu", "乌"],
  ["xi", "西"],
  ["xia", "虾"],
  ["xian", "先"],
  ["xiang", "香"],
  ["xiao", "消"],
  ["xie", "些"],
  ["xin", "心"],
  ["xing", "星"],
  ["xiong", "兄"],
  ["xiu", "休"],
  ["xu", "虚"],
  ["xuan", "宣"],
  ["xue", "靴"],
  ["xun", "勋"],
  ["ya", "丫"],
  ["yan", "烟"],
  ["yang", "央"],
  ["yao", "腰"],
  ["ye", "耶"],
  ["yi", "一"],
  ["yin", "音"],
  ["ying", "英"],
  ["yo", "哟"],
  ["yong", "拥"],
  ["you", "优"],
  ["yu", "迂"],
  ["yuan", "渊"],
  ["yue", "约"],
  ["yun", "晕"],
  ["za", "匝"],
  ["zai", "栽"],
  ["zan", "簪"],
  ["zang", "脏"],
  ["zao", "遭"],
  ["ze", "则"],
  ["zei", "贼"],
  ["zen", "怎"],
  ["zeng", "增"],
  ["zha", "渣"],
  ["zhai", "摘"],
  ["zhan", "占"],
  ["zhang", "张"],
  ["zhao", "招"],
  ["zhe", "遮"],
  ["zhen", "真"],
  ["zheng", "争"],
  ["zhi", "知"],
  ["zhong", "中"],
  ["zhou", "周"],
  ["zhu", "猪"],
  ["zhua", "抓"],
  ["zhuai", "拽"],
  ["zhuan", "专"],
  ["zhuang", "装"],
  ["zhui", "追"],
  ["zhun", "准"],
  ["zhuo", "桌"],
  ["zi", "资"],
  ["zong", "宗"],
  ["zou", "走"],
  ["zu", "租"],
  ["zuan", "钻"],
  ["zui", "嗺"],
  ["zun", "尊"],
  ["zuo", "嘬"],
];

const CJK_PUNCTUATION: Record<string, string> = {
  "\u3000": " ",
  "。": ".",
  "、": ",",
  "，": ",",
  "；": ";",
  "：": ":",
  "！": "!",
  "？": "?",
  "《": "<",
  "》": ">",
  "〈": "<",
  "〉": ">",
  "「": "[",
  "」": "]",
  "『": "[",
  "』": "]",
  "【": "[",
  "】": "]",
  "〔": "[",
  "〕": "]",
  "（": "(",
  "）": ")",
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  "·": ".",
  "・": ".",
  "￥": "$",
  "¥": "$",
  "€": "$",
  "£": "$",
  "〜": "~",
  "¡": "!",
  "¿": "?",
};

const SPECIAL_LATIN: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ø: "o",
  Ø: "O",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "Th",
  ı: "i",
  İ: "I",
};

const HANGUL_CHO = [
  "r",
  "R",
  "s",
  "e",
  "E",
  "f",
  "a",
  "q",
  "Q",
  "t",
  "T",
  "d",
  "w",
  "W",
  "c",
  "z",
  "x",
  "v",
  "g",
] as const;

const HANGUL_JUNG = [
  "k",
  "o",
  "i",
  "O",
  "j",
  "p",
  "u",
  "P",
  "h",
  "hk",
  "ho",
  "hl",
  "y",
  "n",
  "nj",
  "np",
  "nl",
  "b",
  "m",
  "ml",
  "l",
] as const;

const HANGUL_JONG = [
  "",
  "r",
  "R",
  "rt",
  "s",
  "sw",
  "sg",
  "e",
  "f",
  "fr",
  "fa",
  "fq",
  "ft",
  "fx",
  "fv",
  "fg",
  "a",
  "q",
  "qt",
  "t",
  "T",
  "d",
  "w",
  "c",
  "z",
  "x",
  "v",
  "g",
] as const;

const HANGUL_COMPAT_JAMO: Record<string, string> = {
  ㄱ: "r",
  ㄲ: "R",
  ㄳ: "rt",
  ㄴ: "s",
  ㄵ: "sw",
  ㄶ: "sg",
  ㄷ: "e",
  ㄸ: "E",
  ㄹ: "f",
  ㄺ: "fr",
  ㄻ: "fa",
  ㄼ: "fq",
  ㄽ: "ft",
  ㄾ: "fx",
  ㄿ: "fv",
  ㅀ: "fg",
  ㅁ: "a",
  ㅂ: "q",
  ㅃ: "Q",
  ㅄ: "qt",
  ㅅ: "t",
  ㅆ: "T",
  ㅇ: "d",
  ㅈ: "w",
  ㅉ: "W",
  ㅊ: "c",
  ㅋ: "z",
  ㅌ: "x",
  ㅍ: "v",
  ㅎ: "g",
  ㅏ: "k",
  ㅐ: "o",
  ㅑ: "i",
  ㅒ: "O",
  ㅓ: "j",
  ㅔ: "p",
  ㅕ: "u",
  ㅖ: "P",
  ㅗ: "h",
  ㅘ: "hk",
  ㅙ: "ho",
  ㅚ: "hl",
  ㅛ: "y",
  ㅜ: "n",
  ㅝ: "nj",
  ㅞ: "np",
  ㅟ: "nl",
  ㅠ: "b",
  ㅡ: "m",
  ㅢ: "ml",
  ㅣ: "l",
};

const KANA_DIGRAPHS: Record<string, string> = {
  きゃ: "kya",
  きゅ: "kyu",
  きょ: "kyo",
  しゃ: "sha",
  しゅ: "shu",
  しょ: "sho",
  ちゃ: "cha",
  ちゅ: "chu",
  ちょ: "cho",
  にゃ: "nya",
  にゅ: "nyu",
  にょ: "nyo",
  ひゃ: "hya",
  ひゅ: "hyu",
  ひょ: "hyo",
  みゃ: "mya",
  みゅ: "myu",
  みょ: "myo",
  りゃ: "rya",
  りゅ: "ryu",
  りょ: "ryo",
  ぎゃ: "gya",
  ぎゅ: "gyu",
  ぎょ: "gyo",
  じゃ: "ja",
  じゅ: "ju",
  じょ: "jo",
  びゃ: "bya",
  びゅ: "byu",
  びょ: "byo",
  ぴゃ: "pya",
  ぴゅ: "pyu",
  ぴょ: "pyo",
  ふぁ: "fa",
  ふぃ: "fi",
  ふぇ: "fe",
  ふぉ: "fo",
  てぃ: "ti",
  でぃ: "di",
  うぃ: "wi",
  うぇ: "we",
  うぉ: "wo",
  ゔぁ: "va",
  ゔぃ: "vi",
  ゔぇ: "ve",
  ゔぉ: "vo",
};

const KANA_MONOGRAPHS: Record<string, string> = {
  あ: "a",
  い: "i",
  う: "u",
  え: "e",
  お: "o",
  ぁ: "xa",
  ぃ: "xi",
  ぅ: "xu",
  ぇ: "xe",
  ぉ: "xo",
  か: "ka",
  き: "ki",
  く: "ku",
  け: "ke",
  こ: "ko",
  が: "ga",
  ぎ: "gi",
  ぐ: "gu",
  げ: "ge",
  ご: "go",
  さ: "sa",
  し: "shi",
  す: "su",
  せ: "se",
  そ: "so",
  ざ: "za",
  じ: "ji",
  ず: "zu",
  ぜ: "ze",
  ぞ: "zo",
  た: "ta",
  ち: "chi",
  つ: "tsu",
  て: "te",
  と: "to",
  だ: "da",
  ぢ: "di",
  づ: "du",
  で: "de",
  ど: "do",
  な: "na",
  に: "ni",
  ぬ: "nu",
  ね: "ne",
  の: "no",
  は: "ha",
  ひ: "hi",
  ふ: "fu",
  へ: "he",
  ほ: "ho",
  ば: "ba",
  び: "bi",
  ぶ: "bu",
  べ: "be",
  ぼ: "bo",
  ぱ: "pa",
  ぴ: "pi",
  ぷ: "pu",
  ぺ: "pe",
  ぽ: "po",
  ま: "ma",
  み: "mi",
  む: "mu",
  め: "me",
  も: "mo",
  や: "ya",
  ゆ: "yu",
  よ: "yo",
  ゃ: "xya",
  ゅ: "xyu",
  ょ: "xyo",
  ら: "ra",
  り: "ri",
  る: "ru",
  れ: "re",
  ろ: "ro",
  わ: "wa",
  を: "wo",
  ん: "nn",
  ゎ: "xwa",
  ゔ: "vu",
  っ: "xtu",
  ー: "-",
};

const CYRILLIC_TO_QWERTY: Record<string, string> = {
  й: "q",
  ц: "w",
  у: "e",
  к: "r",
  е: "t",
  н: "y",
  г: "u",
  ш: "i",
  щ: "o",
  з: "p",
  х: "[",
  ъ: "]",
  ф: "a",
  ы: "s",
  в: "d",
  а: "f",
  п: "g",
  р: "h",
  о: "j",
  л: "k",
  д: "l",
  ж: ";",
  э: "'",
  я: "z",
  ч: "x",
  с: "c",
  м: "v",
  и: "b",
  т: "n",
  ь: "m",
  б: ",",
  ю: ".",
  ё: "`",
  і: "s",
  ї: "]",
  є: "'",
  ґ: "\\",
};

const GREEK_TO_QWERTY: Record<string, string> = {
  α: "a",
  β: "b",
  ψ: "c",
  δ: "d",
  ε: "e",
  φ: "f",
  γ: "g",
  η: "h",
  ι: "i",
  ξ: "j",
  κ: "k",
  λ: "l",
  μ: "m",
  ν: "n",
  ο: "o",
  π: "p",
  ρ: "r",
  σ: "s",
  ς: "w",
  τ: "t",
  θ: "u",
  ω: "v",
  χ: "x",
  υ: "y",
  ζ: "z",
};

const ARABIC_TO_QWERTY: Record<string, string> = {
  ض: "q",
  ص: "w",
  ث: "e",
  ق: "r",
  ف: "t",
  غ: "y",
  ع: "u",
  ه: "i",
  خ: "o",
  ح: "p",
  ج: "[",
  د: "]",
  ش: "a",
  س: "s",
  ي: "d",
  ب: "f",
  ل: "g",
  ا: "h",
  أ: "h",
  إ: "h",
  آ: "h",
  ت: "j",
  ن: "k",
  م: "l",
  ك: ";",
  ط: "'",
  ئ: "z",
  ء: "x",
  ؤ: "c",
  ر: "v",
  ى: "n",
  ة: "m",
  و: ",",
  ز: ".",
  ظ: "/",
  ذ: "`",
};

const HEBREW_TO_QWERTY: Record<string, string> = {
  ק: "e",
  ר: "r",
  א: "t",
  ט: "y",
  ו: "u",
  ן: "i",
  ם: "o",
  פ: "p",
  ש: "a",
  ד: "s",
  ג: "d",
  כ: "f",
  ע: "g",
  י: "h",
  ח: "j",
  ל: "k",
  ך: "l",
  ף: ";",
  ז: "z",
  ס: "x",
  ב: "c",
  ה: "v",
  נ: "b",
  מ: "n",
  צ: "m",
  ת: ",",
  ץ: ".",
};

const FALLBACK_KEYS = "asdfghjklqwertyuiopzxcvbnm";

const RAW_PINYIN_COLLATOR =
  typeof Intl !== "undefined" ? new Intl.Collator("zh-Hans-u-co-pinyin") : null;

const PINYIN_COLLATOR: Intl.Collator | null =
  RAW_PINYIN_COLLATOR?.resolvedOptions().collation === "pinyin"
    ? RAW_PINYIN_COLLATOR
    : null;

function isHanIdeograph(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x2a6df)
  );
}

function toHiragana(ch: string): string {
  const cp = ch.codePointAt(0);
  if (cp !== undefined && cp >= 0x30a1 && cp <= 0x30f6) {
    return String.fromCodePoint(cp - 0x60);
  }
  return ch;
}

function hanToPinyin(ch: string, cp: number): string {
  const col = PINYIN_COLLATOR;
  if (col) {
    let lo = 0;
    let hi = PINYIN_BOUNDARIES.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (col.compare(PINYIN_BOUNDARIES[mid][1], ch) <= 0) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return PINYIN_BOUNDARIES[ans][0];
  }
  const i1 = cp % FALLBACK_KEYS.length;
  const i2 = (cp * 7 + 3) % FALLBACK_KEYS.length;
  return FALLBACK_KEYS[i1] + FALLBACK_KEYS[i2];
}

function fallbackKeysForCodePoint(cp: number): string {
  const i1 = cp % FALLBACK_KEYS.length;
  const i2 = ((cp >> 4) + cp * 5) % FALLBACK_KEYS.length;
  return FALLBACK_KEYS[i1] + FALLBACK_KEYS[i2];
}

export function transliterateForQwerty(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n");
  const chars = Array.from(normalized);
  const out: string[] = [];
  let hanRun = 0;

  const commitHanRun = () => {
    if (hanRun > 0) {
      out.push(" ");
      hanRun = 0;
    }
  };

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;

    if (isHanIdeograph(cp)) {
      out.push(hanToPinyin(ch, cp));
      hanRun += 1;
      if (hanRun >= 4) {
        const nextCh = chars[i + 1];
        const nextCp = nextCh?.codePointAt(0);
        if (nextCp !== undefined && isHanIdeograph(nextCp)) {
          commitHanRun();
        }
      }
      continue;
    }

    if (hanRun > 0) {
      const isSpace = ch === " " || ch === "\u3000" || ch === "\n";
      if (!isSpace) {
        commitHanRun();
      } else {
        hanRun = 0;
      }
    }

    if (cp >= 0x20 && cp <= 0x7e) {
      out.push(ch);
      continue;
    }

    if (ch === "\n" || ch === "\t") {
      out.push(ch);
      continue;
    }

    if (cp >= 0xff01 && cp <= 0xff5e) {
      out.push(String.fromCharCode(cp - 0xfee0));
      continue;
    }

    const punct = CJK_PUNCTUATION[ch];
    if (punct !== undefined) {
      out.push(punct);
      continue;
    }

    if (cp >= 0xac00 && cp <= 0xd7a3) {
      const sIndex = cp - 0xac00;
      const cho = Math.floor(sIndex / 588);
      const jung = Math.floor((sIndex % 588) / 28);
      const jong = sIndex % 28;
      out.push(HANGUL_CHO[cho], HANGUL_JUNG[jung], HANGUL_JONG[jong]);
      continue;
    }

    const jamo = HANGUL_COMPAT_JAMO[ch];
    if (jamo !== undefined) {
      out.push(jamo);
      continue;
    }

    const hira = toHiragana(ch);
    if (hira === "っ") {
      const nextHira = chars[i + 1] ? toHiragana(chars[i + 1]) : "";
      const nextTwo =
        chars[i + 2] !== undefined ? nextHira + toHiragana(chars[i + 2]) : "";
      const nextRomaji =
        KANA_DIGRAPHS[nextTwo] ?? KANA_MONOGRAPHS[nextHira] ?? "";
      const lead = nextRomaji[0];
      if (lead && lead >= "a" && lead <= "z" && !"aeiou".includes(lead)) {
        out.push(lead);
      } else {
        out.push("xtu");
      }
      continue;
    }

    if (chars[i + 1] !== undefined) {
      const pair = hira + toHiragana(chars[i + 1]);
      const digraph = KANA_DIGRAPHS[pair];
      if (digraph !== undefined) {
        out.push(digraph);
        i += 1;
        continue;
      }
    }

    const mono = KANA_MONOGRAPHS[hira];
    if (mono !== undefined) {
      out.push(mono);
      continue;
    }

    const specialLatin = SPECIAL_LATIN[ch];
    if (specialLatin !== undefined) {
      out.push(specialLatin);
      continue;
    }

    const lower = ch.toLowerCase();
    const isUpper = lower !== ch && ch === ch.toUpperCase();

    const cyr = CYRILLIC_TO_QWERTY[lower];
    if (cyr !== undefined) {
      out.push(isUpper ? cyr.toUpperCase() : cyr);
      continue;
    }

    const grk = GREEK_TO_QWERTY[lower];
    if (grk !== undefined) {
      out.push(isUpper ? grk.toUpperCase() : grk);
      continue;
    }

    const arb = ARABIC_TO_QWERTY[ch];
    if (arb !== undefined) {
      out.push(arb);
      continue;
    }

    const heb = HEBREW_TO_QWERTY[ch];
    if (heb !== undefined) {
      out.push(heb);
      continue;
    }

    const stripped = ch
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e]/g, "");
    if (stripped.length > 0) {
      out.push(stripped);
      continue;
    }

    if (/\s/.test(ch)) {
      out.push(" ");
      continue;
    }

    if (cp >= 0xfe00 && cp <= 0xfe0f) {
      continue;
    }
    if (cp === 0x200d) {
      continue;
    }

    out.push(fallbackKeysForCodePoint(cp));
  }

  commitHanRun();
  return out.join("");
}
