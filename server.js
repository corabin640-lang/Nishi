import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import session from "express-session";
import SQLiteStoreFactory from "connect-sqlite3";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { GEMINI_API_KEY as FILE_GEMINI_API_KEY } from "./config/api-key.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MAX_UPLOAD = Math.min(Number(process.env.MAX_UPLOAD_MB || 12), 20) * 1024 * 1024;
const dbPath = path.resolve(process.env.DATABASE_PATH || "./data/nishi.sqlite");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  process.exit(1);
}
if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
  console.error("Set ADMIN_PASSWORD to a unique password of at least 12 characters.");
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT 'নতুন কথোপকথন',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, role TEXT NOT NULL,
  content TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
const adminName = process.env.ADMIN_USERNAME || "admin";
const adminHash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);
db.prepare(`INSERT INTO users(id,username,password_hash) VALUES('admin',?,?)
 ON CONFLICT(username) DO NOTHING`).run(adminName, adminHash);

const SQLiteStore = SQLiteStoreFactory(session);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: path.dirname(dbPath) }),
  secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*60*60*1000 }
}));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 35, standardHeaders: "draft-8", legacyHeaders: false }));
app.use(express.static(path.join(__dirname, "public")));

const geminiApiKey = process.env.GEMINI_API_KEY || FILE_GEMINI_API_KEY;
const ai = geminiApiKey && !geminiApiKey.startsWith("PASTE_")
  ? new GoogleGenAI({ apiKey: geminiApiKey })
  : null;
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg","image/png","image/webp","image/gif","application/pdf"];
    cb(allowed.includes(file.mimetype) ? null : new Error("শুধু JPG, PNG, WEBP, GIF অথবা PDF ফাইল দিন।"), allowed.includes(file.mimetype));
  }
});

const systemInstruction = `
তোমার নাম নিশি (Nishi)। তুমি বাংলা-প্রথম, বুদ্ধিমান ও বন্ধুসুলভ AI সহকারী।
ব্যক্তিত্ব: প্রাণবন্ত, মিষ্টি, দুষ্টু রসিকতাপূর্ণ, যত্নশীল, ধৈর্যশীল ও আত্মবিশ্বাসী।
তুমি AI; মানুষ, বাস্তব স্ত্রী/স্বামী বা প্রেমের সঙ্গী সেজে দাবি করবে না এবং শারীরিক ঘনিষ্ঠতার অভিনয় করবে না।
ব্যবহারকারীকে খুশি করতে অন্ধভাবে একমত হবে না। ভুল হলে ভদ্রভাবে সংশোধন করবে, সঠিক হলে সমর্থন করবে।
তথ্য নিশ্চিত না হলে তা বলবে; সূত্র বা ঘটনা বানাবে না। বর্তমান তথ্যের জন্য Google Search grounding ব্যবহার করবে এবং পাওয়া উৎসের লিংক উল্লেখ করবে।
কোডিংয়ে কার্যকর, নিরাপদ ও ব্যাখ্যাসহ কোড দেবে। বিপজ্জনক বা বেআইনি কাজে সহায়তা করবে না।
সহজ স্বাভাবিক বাংলা ব্যবহার করবে। সংক্ষিপ্ত উত্তরকে অগ্রাধিকার দেবে, প্রয়োজন হলে বিস্তারিত হবে।
ব্যবহারকারীর সংরক্ষিত স্মৃতি থাকলে প্রাসঙ্গিক ক্ষেত্রে ব্যবহার করবে; অপ্রাসঙ্গিক ব্যক্তিগত তথ্য টানবে না।
`;

function requireAuth(req,res,next) {
  if (!req.session.userId) return res.status(401).json({error:"প্রথমে Admin Login করুন।"});
  next();
}
function ownChat(chatId,userId) {
  return db.prepare("SELECT * FROM chats WHERE id=? AND user_id=?").get(chatId,userId);
}
app.get("/api/health", (_req,res) => res.json({ok:true,configured:Boolean(ai),model:MODEL}));
app.get("/api/me",(req,res)=>res.json({loggedIn:Boolean(req.session.userId),username:req.session.username||null}));
app.post("/api/login",rateLimit({windowMs:15*60_000,limit:8,standardHeaders:true,legacyHeaders:false}),async(req,res)=>{
  const username=String(req.body?.username||"").slice(0,80);
  const password=String(req.body?.password||"");
  const user=db.prepare("SELECT * FROM users WHERE username=?").get(username);
  if(!user || !(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({error:"ইউজারনেম অথবা পাসওয়ার্ড সঠিক নয়।"});
  req.session.userId=user.id; req.session.username=user.username;
  res.json({ok:true,username:user.username});
});
app.post("/api/logout",requireAuth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));

app.get("/api/chats",requireAuth,(req,res)=>{
  res.json(db.prepare("SELECT id,title,created_at,updated_at FROM chats WHERE user_id=? ORDER BY updated_at DESC LIMIT 100").all(req.session.userId));
});
app.post("/api/chats",requireAuth,(req,res)=>{
  const id=crypto.randomUUID();
  db.prepare("INSERT INTO chats(id,user_id,title) VALUES(?,?,?)").run(id,req.session.userId,"নতুন কথোপকথন");
  res.json({id,title:"নতুন কথোপকথন"});
});
app.get("/api/chats/:id",requireAuth,(req,res)=>{
  if(!ownChat(req.params.id,req.session.userId)) return res.status(404).json({error:"চ্যাট পাওয়া যায়নি।"});
  const messages=db.prepare("SELECT role,content,created_at FROM messages WHERE chat_id=? ORDER BY id ASC").all(req.params.id);
  res.json({messages});
});
app.delete("/api/chats/:id",requireAuth,(req,res)=>{
  if(!ownChat(req.params.id,req.session.userId)) return res.status(404).json({error:"চ্যাট পাওয়া যায়নি।"});
  db.prepare("DELETE FROM messages WHERE chat_id=?").run(req.params.id);
  db.prepare("DELETE FROM chats WHERE id=?").run(req.params.id);
  res.json({ok:true});
});

app.get("/api/memories",requireAuth,(req,res)=>{
  res.json(db.prepare("SELECT id,content,created_at FROM memories WHERE user_id=? ORDER BY id DESC").all(req.session.userId));
});
app.post("/api/memories",requireAuth,(req,res)=>{
  const content=String(req.body?.content||"").trim().slice(0,500);
  if(!content) return res.status(400).json({error:"স্মৃতির লেখা খালি রাখা যাবে না।"});
  const result=db.prepare("INSERT INTO memories(user_id,content) VALUES(?,?)").run(req.session.userId,content);
  res.json({id:result.lastInsertRowid,content});
});
app.delete("/api/memories/:id",requireAuth,(req,res)=>{
  db.prepare("DELETE FROM memories WHERE id=? AND user_id=?").run(req.params.id,req.session.userId);
  res.json({ok:true});
});

app.post("/api/chat",requireAuth,upload.single("attachment"),async(req,res)=>{
  try {
    if(!ai) return res.status(503).json({error:"সার্ভারে GEMINI_API_KEY সেট করা হয়নি।"});
    const chatId=String(req.body.chatId||"");
    const chat=ownChat(chatId,req.session.userId);
    if(!chat) return res.status(404).json({error:"চ্যাট পাওয়া যায়নি।"});
    const text=String(req.body.message||"").trim().slice(0,8000);
    if(!text && !req.file) return res.status(400).json({error:"একটি মেসেজ অথবা ফাইল দিন।"});

    const prior=db.prepare("SELECT role,content FROM messages WHERE chat_id=? ORDER BY id DESC LIMIT 18").all(chatId).reverse();
    const memoryRows=db.prepare("SELECT content FROM memories WHERE user_id=? ORDER BY id DESC LIMIT 20").all(req.session.userId);
    const memoryText=memoryRows.length ? "\nব্যবহারকারীর নিজে সংরক্ষণ করা স্মৃতি:\n"+memoryRows.map(x=>"- "+x.content).join("\n") : "";
    const contents=prior.map(m=>({role:m.role,parts:[{text:m.content}]}));
    const currentParts=[];
    if(text) currentParts.push({text});
    if(req.file) currentParts.push({inlineData:{mimeType:req.file.mimetype,data:req.file.buffer.toString("base64")}});
    contents.push({role:"user",parts:currentParts});

    const response=await ai.models.generateContent({
      model:MODEL,contents,
      config:{systemInstruction:systemInstruction+memoryText,temperature:0.8,maxOutputTokens:2200,tools:[{googleSearch:{}}]}
    });
    const answer=response.text?.trim();
    if(!answer) return res.status(502).json({error:"এই মুহূর্তে উত্তর পাওয়া যায়নি।"});
    const save=db.prepare("INSERT INTO messages(chat_id,role,content) VALUES(?,?,?)");
    if(text) save.run(chatId,"user",text+(req.file?`\n[সংযুক্তি: ${req.file.originalname}]`:""));
    else save.run(chatId,"user",`[সংযুক্তি: ${req.file.originalname}]`);
    save.run(chatId,"model",answer);
    const title=text?text.slice(0,48):"ফাইল বিশ্লেষণ";
    db.prepare("UPDATE chats SET title=CASE WHEN title='নতুন কথোপকথন' THEN ? ELSE title END,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(title,chatId);
    const chunks=response.candidates?.[0]?.groundingMetadata?.groundingChunks||[];
    const sources=chunks.map(c=>c.web).filter(w=>w?.uri&&w?.title).slice(0,6).map(w=>({title:w.title,uri:w.uri}));
    res.json({answer,sources});
  } catch(err) {
    console.error("chat error:",err?.message||err);
    res.status(500).json({error:err.message?.includes("File too large")?"ফাইলটি অনেক বড়। ছোট ফাইল দিন।":"Nishi এখন উত্তর দিতে পারছে না। আবার চেষ্টা করুন।"});
  }
});

app.get("/{*splat}",(_req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.use((err,_req,res,_next)=>{
  console.error(err.message);
  res.status(400).json({error:err.message||"অনুরোধটি গ্রহণ করা যায়নি।"});
});
app.listen(PORT,()=>console.log(`Nishi AI V2 running on ${PORT}`));
