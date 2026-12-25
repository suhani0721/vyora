import { useSyncExternalStore } from "react";
/** Counter-side words in four languages. Owner reports and settings are in English for now. */
export const LANGS = { en: "English", hi: "हिन्दी", te: "తెలుగు", kn: "ಕನ್ನಡ" } as const;
export type Lang = keyof typeof LANGS;
const words = {
  bill: ["Bill", "बिल", "బిల్లు", "ಬಿಲ್"],
  khata: ["Khata", "खाता", "ఖాతా", "ಖಾತೆ"],
  stock: ["Stock", "स्टॉक", "స్టాక్", "ಸ್ಟಾಕ್"],
  orders: ["Orders", "ऑर्डर", "ఆర్డర్లు", "ಆರ್ಡರ್"],
  report: ["Report", "रिपोर्ट", "రిపోర్ట్", "ವರದಿ"],
  settings: ["Settings", "सेटिंग", "సెట్టింగ్స్", "ಸೆಟ್ಟಿಂಗ್ಸ್"],
  speak: ["Speak the bill", "बिल बोलिए", "బిల్లు చెప్పండి", "ಬಿಲ್ ಹೇಳಿ"],
  listening: ["Listening. Tap to stop", "सुन रहे हैं। रोकने के लिए दबाएँ", "వింటున్నాం. ఆపడానికి నొక్కండి", "ಕೇಳುತ್ತಿದ್ದೇವೆ. ನಿಲ್ಲಿಸಲು ಒತ್ತಿ"],
  thinking: ["Reading it", "समझ रहे हैं", "అర్థం చేసుకుంటున్నాం", "ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇವೆ"],
  type: ["Or type it: 2 kilo rice, 1 milk", "या लिखिए: 2 किलो चावल, 1 दूध", "లేదా టైప్ చేయండి: 2 కిలోల బియ్యం", "ಅಥವಾ ಟೈಪ್ ಮಾಡಿ: 2 ಕೆಜಿ ಅಕ್ಕಿ"],
  search: ["Search items", "सामान खोजें", "వస్తువులు వెతకండి", "ವಸ್ತು ಹುಡುಕಿ"],
  total: ["Total", "कुल", "మొత్తం", "ಒಟ್ಟು"],
  cash: ["Cash", "नकद", "నగదు", "ನಗದು"],
  upi: ["UPI", "UPI", "UPI", "UPI"],
  credit: ["Credit", "उधार", "అప్పు", "ಸಾಲ"],
  customer: ["Customer", "ग्राहक", "కస్టమర్", "ಗ್ರಾಹಕ"],
  noCustomer: ["No customer", "कोई ग्राहक नहीं", "కస్టమర్ లేరు", "ಗ್ರಾಹಕ ಇಲ್ಲ"],
  save: ["Save bill", "बिल सेव करें", "బిల్లు సేవ్ చేయండి", "ಬಿಲ್ ಉಳಿಸಿ"],
  add: ["Add to bill", "बिल में जोड़ें", "బిల్లులో చేర్చండి", "ಬಿಲ್‌ಗೆ ಸೇರಿಸಿ"],
  clear: ["Clear", "हटाएँ", "తీసేయండి", "ತೆಗೆದುಹಾಕಿ"],
  emptyBill: ["Tap an item or speak to start a bill.", "बिल शुरू करने के लिए सामान चुनें या बोलें।", "బిల్లు మొదలుపెట్టడానికి వస్తువు నొక్కండి లేదా చెప్పండి.", "ಬಿಲ್ ಶುರು ಮಾಡಲು ವಸ್ತು ಒತ್ತಿ ಅಥವಾ ಹೇಳಿ."],
  saved: ["Bill saved", "बिल सेव हो गया", "బిల్లు సేవ్ అయింది", "ಬಿಲ್ ಉಳಿಸಲಾಗಿದೆ"],
  share: ["Share on WhatsApp", "WhatsApp पर भेजें", "WhatsApp లో పంపండి", "WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿ"],
  check: ["Check", "जाँचें", "చూడండి", "ಪರಿಶೀಲಿಸಿ"],
  left: ["left", "बाकी", "ఉంది", "ಉಳಿದಿದೆ"],
  gotMoney: ["Got money", "पैसे मिले", "డబ్బు వచ్చింది", "ಹಣ ಬಂತು"],
  owes: ["owes", "देना है", "ఇవ్వాలి", "ಕೊಡಬೇಕು"],
} satisfies Record<string, [string, string, string, string]>;
export type Word = keyof typeof words;

const subs = new Set<() => void>();
const read = (): Lang => { const l = localStorage.getItem("vyora-lang"); return l && l in LANGS ? (l as Lang) : "en"; };
export const setLang = (l: Lang) => { localStorage.setItem("vyora-lang", l); subs.forEach((s) => s()); };
export function useLang() {
  const lang = useSyncExternalStore((s) => (subs.add(s), () => subs.delete(s)), read, () => "en" as Lang);
  const at = Object.keys(LANGS).indexOf(lang);
  return { lang, t: (w: Word) => words[w][at] };
}
