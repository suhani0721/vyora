import type { Unit } from "./types";

/** Sample catalogue for demo shops and the voice tests. Prices are made up but realistic. */
export interface SampleProduct {
  name: string; unit: Unit; price: number; cost: number; low: number; category: string; aliases: string;
  /** Average units sold per day, used only to generate sample sales. */
  daily: number;
}
const p = (name: string, unit: Unit, price: number, cost: number, low: number, daily: number, category: string, aliases: string): SampleProduct =>
  ({ name, unit, price, cost, low, daily, category, aliases });

export const CATALOGUE: SampleProduct[] = [
  p("Rice Sona Masoori", "kg", 58, 50, 15, 7, "Staples", "rice, chawal, biyyam, akki, चावल, బియ్యం, ಅಕ್ಕಿ"),
  p("Wheat Atta", "kg", 46, 40, 10, 5, "Staples", "atta, aata, flour, godhuma pindi, godhi hittu, आटा, గోధుమ పిండి, ಗೋಧಿ ಹಿಟ್ಟು"),
  p("Toor Dal", "kg", 165, 148, 5, 2, "Staples", "dal, daal, tur dal, arhar dal, kandi pappu, pappu, togari bele, दाल, तूर दाल, కంది పప్పు, పప్పు, ತೊಗರಿ ಬೇಳೆ"),
  p("Moong Dal", "kg", 130, 115, 3, 0.8, "Staples", "moong, pesara pappu, hesaru bele, मूंग दाल, పెసర పప్పు, ಹೆಸರು ಬೇಳೆ"),
  p("Sugar", "kg", 45, 41, 10, 4, "Staples", "chini, cheeni, shakkar, chakkera, panchadara, sakkare, चीनी, शक्कर, చక్కెర, పంచదార, ಸಕ್ಕರೆ"),
  p("Salt Tata", "pc", 28, 25, 10, 2, "Staples", "salt, namak, uppu, नमक, ఉప్పు, ಉಪ್ಪು"),
  p("Sunflower Oil", "l", 145, 132, 8, 3, "Staples", "oil, tel, nune, noone, enne, तेल, నూనె, ಎಣ್ಣೆ"),
  p("Sooji Rava", "kg", 48, 42, 4, 1, "Staples", "sooji, suji, rava, ravva, rave, सूजी, రవ్వ, ರವೆ"),
  p("Besan", "kg", 98, 86, 3, 0.7, "Staples", "gram flour, senaga pindi, kadale hittu, बेसन, శనగ పిండి, ಕಡಲೆ ಹಿಟ್ಟು"),
  p("Poha", "kg", 60, 52, 3, 0.6, "Staples", "atukulu, avalakki, पोहा, అటుకులు, ಅವಲಕ್ಕಿ"),
  p("Onion", "kg", 35, 27, 10, 5, "Vegetables", "pyaz, pyaaz, kanda, ullipaya, ullipayalu, eerulli, प्याज, ఉల్లిపాయ, ఉల్లిపాయలు, ಈರುಳ್ಳಿ"),
  p("Potato", "kg", 30, 23, 10, 4, "Vegetables", "aloo, alu, bangaladumpa, aalugadda, aloogedde, आलू, బంగాళాదుంప, ఆలుగడ్డ, ಆಲೂಗಡ್ಡೆ"),
  p("Tomato", "kg", 32, 24, 6, 3, "Vegetables", "tamatar, tamata, tamate, टमाटर, టమాటా, ಟೊಮೆಟೊ"),
  p("Turmeric Powder", "pc", 32, 27, 6, 0.8, "Spices", "haldi, pasupu, arishina, हल्दी, పసుపు, ಅರಿಶಿನ"),
  p("Chilli Powder", "pc", 55, 47, 6, 0.9, "Spices", "mirchi powder, lal mirch, karam, kharada pudi, लाल मिर्च, మిర్చి పొడి, కారం, ಖಾರದ ಪುಡಿ"),
  p("Coriander Seeds", "kg", 180, 150, 1, 0.3, "Spices", "dhaniya, dhania, dhaniyalu, kottambari, धनिया, ధనియాలు, ಕೊತ್ತಂಬರಿ"),
  p("Jeera", "kg", 340, 290, 1, 0.2, "Spices", "cumin, zeera, jeelakarra, jeerige, जीरा, జీలకర్ర, ಜೀರಿಗೆ"),
  p("Tea Powder", "pc", 140, 126, 6, 1.5, "Drinks", "tea, chai patti, chaipatti, chaya podi, tea pudi, चाय पत्ती, టీ పొడి, ಟೀ ಪುಡಿ"),
  p("Bru Coffee", "pc", 95, 84, 5, 0.8, "Drinks", "coffee, coffee powder, कॉफी, కాఫీ, ಕಾಫಿ"),
  p("Milk Packet", "pc", 28, 26, 15, 18, "Dairy", "milk, doodh, paalu, palu, haalu, दूध, పాలు, పాల, ಹಾಲು"),
  p("Curd Packet", "pc", 30, 27, 8, 7, "Dairy", "curd, dahi, perugu, mosaru, दही, పెరుగు, ಮೊಸರು"),
  p("Eggs", "pc", 7, 6, 30, 24, "Dairy", "egg, anda, ande, guddu, gudlu, motte, अंडा, अंडे, గుడ్డు, గుడ్లు, ಮೊಟ್ಟೆ"),
  p("Bread", "pc", 45, 39, 5, 4, "Dairy", "double roti, ब्रेड, బ్రెడ్, ಬ್ರೆಡ್"),
  p("Parle-G", "pc", 10, 9, 20, 9, "Snacks", "parle g, parle ji, parleji, parle, पारले जी, పార్లే జీ, ಪಾರ್ಲೆ ಜಿ"),
  p("Good Day Biscuit", "pc", 30, 26, 10, 3, "Snacks", "good day, गुड डे, గుడ్ డే, ಗುಡ್ ಡೇ"),
  p("Maggi", "pc", 14, 12, 20, 7, "Snacks", "maggie, noodles, मैगी, మ్యాగీ, ಮ್ಯಾಗಿ"),
  p("Kurkure", "pc", 20, 17, 15, 5, "Snacks", "कुरकुरे, కుర్‌కురే, ಕುರ್ಕುರೆ"),
  p("Lays Chips", "pc", 20, 17, 15, 5, "Snacks", "lays, chips, चिप्स, చిప్స్, ಚಿಪ್ಸ್"),
  p("Lux Soap", "pc", 38, 33, 8, 1.5, "Home", "lux, लक्स, లక్స్, ಲಕ್ಸ್"),
  p("Lifebuoy Soap", "pc", 35, 30, 8, 1.5, "Home", "lifebuoy, लाइफबॉय, లైఫ్‌బాయ్, ಲೈಫ್‌ಬಾಯ್"),
  p("Surf Excel", "pc", 72, 63, 6, 1.2, "Home", "surf, detergent, सर्फ, సర్ఫ్, ಸರ್ಫ್"),
  p("Vim Bar", "pc", 20, 17, 8, 1.6, "Home", "vim, विम, విమ్, ವಿಮ್"),
  p("Colgate Toothpaste", "pc", 62, 54, 6, 1, "Home", "colgate, toothpaste, paste, कोलगेट, కోల్గేట్, ಕೋಲ್ಗೇಟ್"),
  p("Clinic Plus Sachet", "pc", 2, 1.6, 30, 8, "Home", "shampoo, clinic plus, शैंपू, షాంపూ, ಶಾಂಪೂ"),
  p("Agarbatti", "pc", 25, 20, 8, 1, "Home", "incense, agarbathi, agarabatti, अगरबत्ती, అగరబత్తి, ಅಗರಬತ್ತಿ"),
  p("Matchbox", "pc", 2, 1.5, 20, 4, "Home", "maachis, machis, aggipetti, benki pottana, माचिस, అగ్గిపెట్టె, ಬೆಂಕಿ ಪೊಟ್ಟಣ"),
];

export const SAMPLE_CUSTOMERS = ["Ramesh", "Lakshmi", "Suresh", "Fatima", "Venkatesh", "Anita", "Joseph", "Padma"];
