/** Word lists for spoken bills: English, Hindi, Telugu and Kannada, in Latin and native script. */

const list = (s: string) => s.split(/\s+/).filter(Boolean);

/** "word word=value" lines -> map */
const nums = (s: string) => {
  const out: Record<string, number> = {};
  for (const line of s.trim().split("\n")) {
    const [value, words] = line.trim().split(":");
    for (const w of list(words)) out[w] = Number(value);
  }
  return out;
};

export const NUMBERS = nums(`
0.25:quarter paav pav paavu pavu kaalu पाव पाउ చౌతు పావు పావుకిలో ಕಾಲು
0.5:half aadha adha aadhi adhi ara ardha arda आधा आधी अर्धा అర అర్ధ ಅರ್ಧ ಅರೆ
0.75:pauna mukkaalu muppaavu पौना पौन ముప్పావు ಮುಕ್ಕಾಲು
1.25:sava सवा
1.5:dedh ded okatinnara ondoovare onduvare onduvari डेढ़ డెడ్ ఒకటిన్నర ఒకటిన్నార ఒకటినర ಒಂದೂವರೆ ಒಂದುವರೆ
2.5:dhai dhaai adhai rendunnara rendunara eraduvare eradoovare ढाई ढाइ రెండున్నర రెండునర ಎರಡೂವರೆ ಎರಡುವರೆ
3.5:moodunnara mooruvare mooroovare మూడున్నర ಮೂರೂವರೆ ಮೂರುವರೆ
4.5:nalugunnara naalkuvare నాలుగున్నర ನಾಲ್ಕೂವರೆ
1:one ek okati oka ondu एक ఒకటి ఒక ఒక్క ಒಂದು
2:two do rendu eradu दो రెండు ಎರಡು
3:three teen tin moodu mudu mooru muru तीन మూడు ಮೂರು
4:four char chaar nalugu naalugu naalku nalku चार నాలుగు ನಾಲ್ಕು
5:five paanch panch aidu ayidu पांच पाँच ఐదు అయిదు ಐದು
6:six chhe cheh chhah che aaru aru छह छे छः छ ఆరు ಆರು
7:seven saat sat edu yedu elu yelu सात ఏడు ಏಳು
8:eight aath enimidi entu आठ ఎనిమిది ಎಂಟು
9:nine nau tommidi thommidi ombattu नौ తొమ్మిది ಒಂಬತ್ತು
10:ten das dus padi hattu दस పది ಹತ್ತು
12:twelve barah baarah pannendu hanneradu बारह పన్నెండు ಹನ್ನೆರಡು
15:fifteen pandrah padihenu padihemu hadinaidu पंद्रह पन्द्रह పదిహేను ಹದಿನೈದು
20:twenty bees iravai iruvai ippattu बीस ఇరవై ಇಪ್ಪತ್ತು
25:pachees pachchees iravaiaidu पच्चीस ఇరవైఐదు ಇಪ್ಪತ್ತೈದು
30:thirty tees muppai mupphai moovattu तीस ముప్పై ಮೂವತ್ತು
40:forty chalis chaalees nalabhai naluvattu nalavattu चालीस నలభై ನಲವತ್ತು
50:fifty pachas pachaas yabhai yaabhai aivattu पचास యాభై ಐವತ್ತು
60:sixty saath aravai aravattu साठ అరవై ಅರವತ್ತು
70:seventy sattar debbai eppattu सत्तर డెబ్బై ಎಪ್ಪತ್ತು
75:pachhattar पचहत्तर
80:eighty assi enabhai embattu अस्सी ఎనభై ಎಂಬತ್ತು
90:ninety nabbe tombhai tombattu नब्बे తొంభై ತೊಂಬತ್ತು
`);

/** Numbers that multiply the one before them: "do sau", "rendu vandala". */
export const HUNDREDS = new Set(list("hundred sau vanda vandala nooru nuru सौ వంద వందల ನೂರು"));
/** Kannada says 200 and 500 as one word. */
export const WHOLE_HUNDREDS = nums(`
200:innooru ಇನ್ನೂರು
250:innooraivattu ಇನ್ನೂರೈವತ್ತು
500:ainooru ಐನೂರು ఐదువందల
`);
/** "saadhe teen" = 3.5, "sava do" = 2.25, "paune do" = 1.75 */
export const BEFORE = { saadhe: 0.5, sadhe: 0.5, साढ़े: 0.5, sava: 0.25, सवा: 0.25, paune: -0.25, पौने: -0.25 } as Record<string, number>;

export type SpokenUnit = "kg" | "g" | "l" | "ml" | "pc" | "dozen" | "rupee";
const unit = (s: string) => {
  const out: Record<string, SpokenUnit> = {};
  for (const line of s.trim().split("\n")) {
    const [u, words] = line.trim().split(":");
    for (const w of list(words)) out[w] = u as SpokenUnit;
  }
  return out;
};
export const UNITS = unit(`
kg:kg kgs kilo kilos kilogram kilograms kilolu kiloolu kejee केजी किलो किलोग्राम కిలో కిలోలు కిలోల కేజీ కేజీలు ಕಿಲೋ ಕಿಲೊ ಕೆಜಿ ಕೇಜಿ
g:g gm gms gram grams graam gramulu graamulu gramula ग्राम గ్రాములు గ్రాముల గ్రామ్ ಗ್ರಾಂ ಗ್ರಾಮ್
l:l ltr litre litres liter liters leetar litaru leetaru लीटर लिटर లీటరు లీటర్ లీటర్లు లీటర్ల ಲೀಟರ್ ಲೀಟರು
ml:ml मिली एमएल ఎంఎల్ మిల్లీ ಎಂಎಲ್
pc:pc pcs piece pieces packet packets pack packs pakit pyaket packetlu packetu packetulu packetgalu pouch pouches bottle bottles bar bars sachet sachets box boxes पैकेट पैकिट पैकेट्स पीस पैक पाउच डिब्बा डिब्बी dabba dabbi ప్యాకెట్ ప్యాకెట్లు ప్యాకెట్ల పాకెట్ పాకెట్లు ముక్క ముక్కలు పీస్ పీసులు ಪ್ಯಾಕೆಟ್ ಪ್ಯಾಕೆಟ್‌ಗಳು ಪಾಕೆಟ್ ಪೀಸ್ ಪ್ಯಾಕ್
dozen:dozen dozens darjan darzan dajanu dozenu दर्जन डजन డజను డజన్ డజన్లు ಡಜನ್ ಡಝನ್
rupee:rs rupee rupees rupay rupaye rupaya rupiya rupaiye rupai rupayala rupayalu roopayala rupayi roopayi ₹ रुपये रुपए रुपया रूपये रुपयों రూపాయల రూపాయలు రూపాయి ರೂಪಾಯಿ ರೂಪಾಯಿಯ ರೂ
`);

export const CREDIT = new Set(list("udhaar udhar udhari udhaari khata khaata khate khaate khaatha khathe khaathe khatalo khaatalo khathege credit account hisaab hisab appu appulo arugu aruvu baaki baki saala sala lekka उधार उधारी खाता खाते हिसाब बाकी క్రెడిట్ ఖాతా ఖాతాలో ఖాతాలోకి అప్పు అప్పుగా అరువు బాకీ లెక్కలో ಖಾತೆ ಖಾತೆಗೆ ಖಾತೆಯಲ್ಲಿ ಸಾಲ ಸಾಲಕ್ಕೆ ಲೆಕ್ಕ ಲೆಕ್ಕಕ್ಕೆ ಬಾಕಿ ಕ್ರೆಡಿಟ್ क्रेडिट अकाउंट అకౌంట్ ಅಕೌಂಟ್"));
export const UPI = new Set(list("upi phonepe gpay googlepay paytm bhim यूपीआई फोनपे जीपे पेटीएम యూపీఐ ఫోన్‌పే ఫోన్పే జీపే పేటీఎం ಯುಪಿಐ ಫೋನ್‌ಪೇ ಫೋನ್ಪೇ ಜಿಪೇ ಪೇಟಿಎಂ"));
export const CASH = new Set(list("cash nakad nagad naqad nagadu कैश नकद नगद క్యాష్ నగదు ಕ್ಯಾಶ್ ನಗದು"));

/** Joining words. A quantity rarely belongs to an item on the other side of one. */
export const JOIN = new Set(list("and aur plus also then mariyu inka alage mattu haagu hagu tatha phir ya और तथा फिर మరియు ఇంకా అలాగే తర్వాత ಮತ್ತು ಹಾಗೂ ಆಮೇಲೆ | next"));

/** Words that carry no billing meaning. Everything else unknown is shown to the shopkeeper. */
export const FILLER = new Set(list(`
a an the of for to in on by with from me my his her please give gimme want need put add write take pay paid paying is it okay ok hi hello bhaiya bhai anna akka amma sir madam ji haan ha yes just only some wala wali vala wale through will can you i we his their worth no number customer name bill make total
ka ki ke ko se mein me main par pe do dena de dijiye dijie chahiye likh likho likhna daal dal dalo dalna karo kar karna kardo kijiye laga lagao jama hai hain ho gaya bhi wo woh yeh ye mera mere mujhe nikal nikalo bana banao
ku lo ni nu ivvu ivvandi ivvandee kavali kaavali kavaali pettu pettandi raayi raayandi rayi rayandi veyi veyyi veyandi cheyandi chey cheyyandi tho toh to matrame peru meeda chesaru chesadu icharu
ge ge alli kodi kodu kodri beku haaki haaku hakki baredu bareyiri bari mele ali maadi madi maadu inda koodi kotru
का की के को से में मे पर दो देना दे दीजिए दीजिये चाहिए लिख लिखो लिखना डाल डालो करो कर करना दो लगा जमा है हैं भी वाला वाली मुझे भैया जी हां और बना बनाओ वो ये नाम
కి కు లో ని ను ఇవ్వు ఇవ్వండి కావాలి పెట్టు పెట్టండి రాయి రాయండి వేయి వేయండి వెయ్యి వెయ్యండి చేయండి చెయ్యండి తో పేరు మీద అన్నా అక్కా అండి గారు గారి గారికి
ಗೆ ಕ್ಕೆ ಕೊಡಿ ಕೊಡು ಬೇಕು ಹಾಕಿ ಹಾಕು ಬರೆಯಿರಿ ಬರಿ ಬರೆದುಕೊಳ್ಳಿ ಮೇಲೆ ಮಾಡಿ ಮಾಡು ಅಲ್ಲಿ ಅಣ್ಣ ಅಕ್ಕ ಅವರ ಅವರಿಗೆ ಹೆಸರಿಗೆ ಇಂದ
biscuit biscuits soap powder bar bars seeds seed tata fresh wala small big chota bada साबुन बिस्किट बिस्कुट पाउडर సబ్బు సబ్బులు బిస్కెట్ బిస్కెట్లు బిస్కట్ ಸೋಪು ಸೋಪ್ ಸಾಬೂನು ಬಿಸ್ಕತ್ತು ಬಿಸ್ಕೆಟ್ sabun sabbu sabbulu sopu
`));
