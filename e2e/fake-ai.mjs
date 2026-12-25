// Stands in for Groq so the AI paths can be tested without a key or internet.
import { createServer } from "node:http";
createServer((req, res) => {
  let body = "";
  req.setEncoding("latin1");
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const send = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    const chat = (o) => send({ choices: [{ message: { content: JSON.stringify(o) } }] });
    if (req.url.endsWith("/transcriptions")) console.log("audio bytes", body.length);
    if (req.url.endsWith("/transcriptions")) return send(body.includes("filename=\"speech.webm\"") ? { text: "do kilo chawal, ek Parle-G, Ramesh ke khaate mein" } : { text: "" });
    if (!req.url.endsWith("/completions")) return send({});
    if (body.includes("image_url")) return chat({ lines: [{ name: "SUGAR S-30 50KG", qty: 50, unit: "kg", line_total: 2050 }, { name: "Mystery Item", qty: 3, unit: "pc", line_total: null }] });
    if (body.includes("Pick the one report")) return chat({ tool: "who_owes", period: "all", limit: 5 });
    return chat({ items: [{ n: 9999, qty: 1, unit: "kg" }, { n: 0, qty: 2, unit: "pc" }] });
  });
}).listen(3212, "127.0.0.1");
