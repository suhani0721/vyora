import { describe, expect, it } from "vitest";
import { CATALOGUE, SAMPLE_CUSTOMERS } from "@/lib/shared/catalogue";
import { parseVoiceBill } from "@/lib/shared/voice";

const products = CATALOGUE.map((p) => ({ id: p.name, name: p.name, aliases: p.aliases, unit: p.unit, price_paise: p.price * 100 }));
const customers = SAMPLE_CUSTOMERS.map((n) => ({ id: n, name: n }));

const cases: [string, Record<string, number>, string | null, string | null][] = [
  ["do kilo chawal, ek Parle-G, Ramesh ke khaate mein", { "Rice Sona Masoori": 2000, "Parle-G": 1000 }, "Ramesh", "credit"],
  ["aadha kilo chini aur dhai kilo atta", { Sugar: 500, "Wheat Atta": 2500 }, null, null],
  ["2kg rice and 500 grams moong dal UPI", { "Rice Sona Masoori": 2000, "Moong Dal": 500 }, null, "upi"],
  ["chawal 2 kilo, doodh 3 packet, cash", { "Rice Sona Masoori": 2000, "Milk Packet": 3000 }, null, "cash"],
  ["sadhe teen kilo aloo", { Potato: 3500 }, null, null],
  ["do sau gram jeera", { Jeera: 200 }, null, null],
  ["bees rupaye ka dhaniya", { "Coriander Seeds": 111 }, null, null],
  ["one and a half kg onion and two maggi", { Onion: 1500, Maggi: 2000 }, null, null],
  ["ek darjan ande de do", { Eggs: 12000 }, null, null],
  ["half dozen eggs, one bread", { Eggs: 6000, Bread: 1000 }, null, null],
  ["rendu kilolu biyyam, ara kilo chakkera", { "Rice Sona Masoori": 2000, Sugar: 500 }, null, null],
  ["రెండు కిలోల బియ్యం మరియు ఒక పాల ప్యాకెట్", { "Rice Sona Masoori": 2000, "Milk Packet": 1000 }, null, null],
  ["ఉల్లిపాయలు కిలోన్నర", { Onion: 1500 }, null, null],
  ["दो किलो चावल और आधा किलो चीनी", { "Rice Sona Masoori": 2000, Sugar: 500 }, null, null],
  ["ಎರಡು ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ಅರ್ಧ ಕೆಜಿ ಸಕ್ಕರೆ", { "Rice Sona Masoori": 2000, Sugar: 500 }, null, null],
  ["eradu kg akki, ondu litre enne", { "Rice Sona Masoori": 2000, "Sunflower Oil": 1000 }, null, null],
  ["Lakshmi ki moodu perugu packetlu appu lo raayi", { "Curd Packet": 3000 }, "Lakshmi", "credit"],
  ["surf excel, vim bar and lux soap", { "Surf Excel": 1000, "Vim Bar": 1000, "Lux Soap": 1000 }, null, null],
  ["రమేష్ ఖాతాలో రెండు మ్యాగీ", { Maggi: 2000 }, "Ramesh", "credit"],
  ["लक्ष्मी को दो मैगी", { Maggi: 2000 }, "Lakshmi", null],
  ["Suresh ko do bread de do", { Bread: 2000 }, "Suresh", null],
  ["ಸುರೇಶ್ ಗೆ ಐದು ಮೊಟ್ಟೆ", { Eggs: 5000 }, "Suresh", null],
  ["₹50 sugar", { Sugar: 1111 }, null, null],
];

describe("voice bill, development sentences", () => {
  it.each(cases)("%s", (text, items, customer, mode) => {
    const bill = parseVoiceBill(text, products, customers);
    expect(Object.fromEntries(bill.items.map((i) => [i.productId, i.qtyMilli]))).toEqual(items);
    expect(bill.customerId).toBe(customer);
    expect(bill.mode).toBe(mode);
  });
  it("reports words it does not know", () => {
    expect(parseVoiceBill("ek kilo paneer", products, customers)).toMatchObject({ items: [], unknown: ["paneer"] });
  });
});
